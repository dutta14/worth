import type { Lifecycle } from '../../../platform/lifecycle'
import { createWebLifecycle } from '../../../platform/lifecycle'
import type { FolderPort } from '../../storage/folderPort'
import type { StorageCapabilities, StoragePort } from '../../storage/port'
import { createBackupManager } from './backupManager'
import type { BackupManager, RawIO } from './backupManager'
import { saveCorruptCopy } from './corruptCopy'
import {
  EMPTY_SAFETY_SNAPSHOT,
  FileStoreError,
  compareFingerprint,
  errorKind,
  fingerprintBytes,
  isBackupEligible,
  snapshotsEqual,
} from './safetyNet'
import type {
  BackupEntry,
  CorruptAction,
  ExternalAction,
  Fingerprint,
  SafetySnapshot,
  WriteFailureKind,
} from './safetyNet'

/** Shrinks the window for a write lost on tab close; the plain port keeps its own, longer, queue. */
const SAFE_WRITE_DEBOUNCE_MS = 120
/** A cloud placeholder can block `getFile()` for a long time; such a path is skipped for this check. */
const STAT_TIMEOUT_MS = 10_000
const STAT_CONCURRENCY = 6

interface FailedWrite {
  bytes: Uint8Array
  kind: WriteFailureKind
}

/** A JSON file that did not parse. Its bytes are kept in memory until the user resolves it. */
interface CorruptEntry {
  bytes: Uint8Array
  copyPath: string | null
  hasBackup: boolean
  /** False until the copy and the backup lookup have finished, so the banner never shows a half-known state. */
  ready: boolean
  settled: Promise<void>
}

/** A file that changed on disk after this tab loaded it. Writes to it are held until the user chooses. */
interface StaleEntry {
  /** The file is gone from the disk. */
  deleted: boolean
  /** The newest edit that was refused, so "Keep my version" can still write it. */
  held: Uint8Array | null
  /** A delete of a file this tab never loaded was refused; "Keep my version" performs it. */
  wantsDelete: boolean
}

type DiskStatus = 'same' | 'changed' | 'deleted'

interface PendingWrite {
  timer: ReturnType<typeof setTimeout>
  bytes: Uint8Array
  waiters: { resolve: () => void; reject: (reason: unknown) => void }[]
}

export interface SafetyOptions {
  /** Flushes queued writes when the page is hidden. Defaults to the browser's page lifecycle when there is one. */
  lifecycle?: Lifecycle | null
}

const isJsonPath = (path: string): boolean => path.toLowerCase().endsWith('.json')

/** Text payloads are the JSON and CSV files; everything else (tax documents) is binary and never checked. */
const isTextPath = (path: string): boolean => isJsonPath(path) || path.toLowerCase().endsWith('.csv')

/**
 * JSON files whose loss matters. Derived caches (`budget/summary-cache.json`) and anything else that is not
 * backup-eligible behave as before: a bad read falls back and the next write replaces it.
 */
const isGuardedPath = (path: string): boolean => isJsonPath(path) && isBackupEligible(path)

const bytesEqual = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((v, i) => v === b[i])

const decoder = new TextDecoder()

/** Backup and corrupt-copy code runs over a plain `RawIO`; here it is the port underneath. */
const portIO = (inner: FolderPort): RawIO => ({
  read: path => inner.read(path),
  write: (path, data) => inner.writeNow(path, data),
  list: dir => inner.listEntries(dir),
  remove: path => inner.removeNow(path),
})

/**
 * The data safety net (docs/specs/data-safety-net.md) as middleware around a folder-backed `StoragePort`: write
 * coalescing, fingerprint staleness checks, backups, corrupt-file quarantine, held writes and permission recovery.
 *
 * Inert until `configureSafety({ enabled: true })`: every call then passes straight through to the port, so the
 * timing and behavior underneath are unchanged. A write the middleware holds back (a corrupt or externally changed
 * file) rejects with a `FileStoreError`, which `storageErrorCode` maps to `Corrupt` or `Stale` for API callers.
 */
export class SafetyMiddleware implements StoragePort {
  /** One object for the life of the middleware; `holdsFailedWrites` is true only while the safety net is on. */
  readonly capabilities: StorageCapabilities
  watch?: StoragePort['watch']
  private enabled = false
  private readonly lifecycle: Lifecycle | null
  private unhook: (() => void) | null = null
  private pending = new Map<string, PendingWrite>()
  private inFlight = new Map<string, number>()
  private failed = new Map<string, FailedWrite>()
  private permissionLost = false
  private backupsHealthy = true
  private backupManager: BackupManager | null = null
  private snapshot: SafetySnapshot = EMPTY_SAFETY_SNAPSHOT
  private subscribers = new Set<() => void>()
  private corrupt = new Map<string, CorruptEntry>()
  /** Latest bytes for each path whose write was refused because the file on disk is corrupt. */
  private held = new Map<string, Uint8Array>()
  /** JSON paths whose bytes on disk are known to parse, so a write needs no check first. */
  private verified = new Set<string>()
  /** Paths the user resolved while the bytes on disk may still be unreadable; not flagged again until rewritten. */
  private acknowledged = new Set<string>()
  private resolving = new Map<string, Promise<BackupEntry | null>>()
  /** What each watched file looked like when this tab last read or wrote it. */
  private baselines = new Map<string, Fingerprint>()
  /** Files that changed on disk since this tab loaded them. */
  private stale = new Map<string, StaleEntry>()
  /** Bumped by every write to a path so a read of that path that overlapped one does not record an out-of-date baseline. */
  private writeSeq = new Map<string, number>()

  constructor(
    private readonly inner: FolderPort,
    options: SafetyOptions = {},
  ) {
    this.capabilities = { ...inner.capabilities, holdsFailedWrites: false }
    const { watch } = inner
    if (watch) this.watch = (path, cb) => watch.call(inner, path, cb)
    this.lifecycle =
      options.lifecycle !== undefined ? options.lifecycle : typeof window === 'undefined' ? null : createWebLifecycle()
  }

  /* ── StoragePort ───────────────────────────────────────────── */

  /** Disk reads of a loaded file record its baseline; a JSON file that does not parse is quarantined. */
  async read(path: string): Promise<Uint8Array | null> {
    if (!this.enabled) return this.inner.read(path)
    const seq = this.writeSeq.get(path)
    const file = await this.inner.readFile(path)
    if (file === null) {
      this.baselines.delete(path)
      return null
    }
    const bytes = new Uint8Array(await file.arrayBuffer())
    // A write that finished meanwhile recorded the newer baseline; this read may have seen the older bytes.
    if (this.enabled && isBackupEligible(path) && seq === this.writeSeq.get(path)) {
      this.baselines.set(path, fingerprintBytes(bytes, file.lastModified))
    }
    if (this.enabled && isJsonPath(path)) this.checkParses(path, bytes)
    return bytes
  }

  /**
   * Queues synchronously, before anything is awaited: a page-hide flush that runs right after the caller's turn
   * must already see the write.
   */
  write(path: string, bytes: Uint8Array): Promise<void> {
    if (!this.enabled) return this.inner.write(path, bytes)
    return this.queueWrite(path, bytes, SAFE_WRITE_DEBOUNCE_MS)
  }

  async delete(path: string): Promise<void> {
    if (!this.enabled) return this.inner.delete(path)
    await this.assertDeletable(path)
    this.inner.dropCached(path)
    if (this.failed.delete(path)) this.refreshSnapshot()
    const queued = this.pending.get(path)
    if (queued) {
      clearTimeout(queued.timer)
      this.pending.delete(path)
      queued.waiters.forEach(w => w.resolve())
    }
    if (!this.inner.attached()) return
    await this.inner.withLock(path, async () => {
      const unreadable = this.corrupt.get(path)
      if (unreadable) await this.preserveCorruptBytes(path, unreadable)
      // Always copy before a delete: a snapshot taken earlier this session may already be out of date.
      await this.snapshotBeforeWrite(path, true)
      await this.inner.removeNow(path)
      this.baselines.delete(path)
      if (unreadable) {
        this.clearCorrupt(path)
        this.refreshSnapshot()
      }
    })
    this.inner.announce(path)
  }

  list(dir: string): Promise<string[]> {
    return this.inner.list(dir)
  }

  stat(path: string): Promise<{ size: number; modifiedTime?: number } | null> {
    return this.inner.stat(path)
  }

  /** Starts every queued write immediately; resolves once each has settled. */
  async flush(): Promise<void> {
    const paths = [...this.pending.keys()]
    await Promise.all([
      this.inner.flush(),
      ...paths.map(path => {
        const entry = this.pending.get(path)
        if (!entry) return Promise.resolve()
        clearTimeout(entry.timer)
        return this.flushPath(path)
      }),
    ])
  }

  /* ── Safety net ───────────────────────────────────────────── */

  /** A new folder was attached: nothing known about the old one applies. */
  reset(): void {
    this.failed.clear()
    this.permissionLost = false
    this.backupsHealthy = true
    this.backupManager = null
    this.resetCorruptState()
    this.resetExternalState()
    this.refreshSnapshot()
  }

  configureSafety(opts: { enabled: boolean }): void {
    this.enabled = opts.enabled
    this.capabilities.holdsFailedWrites = opts.enabled
    if (opts.enabled) {
      if (this.lifecycle && !this.unhook) {
        const offHide = this.lifecycle.onHide(() => this.flushOnLeave())
        // The browser does not wait for async writes, so flushing here only shortens the window; the prompt is the real protection.
        const offUnload = this.lifecycle.onBeforeUnload(() => {
          this.flushOnLeave()
          return this.hasUnsavedWork()
        })
        this.unhook = () => {
          offHide()
          offUnload()
        }
      }
      return
    }
    this.unhook?.()
    this.unhook = null
    this.failed.clear()
    this.resetCorruptState()
    this.resetExternalState()
    this.permissionLost = false
    this.backupsHealthy = true
    this.refreshSnapshot()
  }

  /** Starts every pending write without waiting, as the page is hidden or unloading. */
  private flushOnLeave(): void {
    this.flush().catch(error => console.error('Flush on page hide failed:', error))
  }

  getSafetySnapshot(): SafetySnapshot {
    return this.snapshot
  }

  subscribeSafety(cb: () => void): () => void {
    this.subscribers.add(cb)
    return () => {
      this.subscribers.delete(cb)
    }
  }

  hasUnsavedWork(): boolean {
    return (
      this.pending.size > 0 ||
      this.inFlight.size > 0 ||
      this.failed.size > 0 ||
      this.held.size > 0 ||
      [...this.stale.values()].some(entry => entry.held !== null) ||
      this.inner.hasPendingWrites()
    )
  }

  /** Re-queues every failed payload immediately; resolves once each attempt has settled. */
  async retryFailed(): Promise<void> {
    if (!this.enabled) return
    const retries = [...this.failed].filter(([path]) => !this.pending.has(path))
    await Promise.allSettled(retries.map(([path, { bytes }]) => this.queueWrite(path, bytes, 0)))
  }

  async checkPermission(): Promise<void> {
    if (!this.enabled) return
    let state: PermissionState | null
    try {
      state = await this.inner.queryPermission()
    } catch (error) {
      console.error('FileStore permission check failed:', error)
      return
    }
    if (state === null || !this.enabled) return
    if (state !== 'granted') {
      this.setPermissionLost(true)
      return
    }
    this.setPermissionLost(false)
    if (this.failed.size > 0) await this.retryFailed()
  }

  async requestReconnect(): Promise<PermissionState> {
    const state = await this.inner.requestPermission()
    if (state === 'granted') {
      this.setPermissionLost(false)
      await this.retryFailed()
    }
    return state
  }

  /** Every copy in `_backups/`, newest first. */
  async listBackups(): Promise<BackupEntry[]> {
    return this.requireBackups().list()
  }

  /**
   * Replaces a file with one of its backups. The current disk version is copied aside first, and any edit
   * still waiting to be saved is kept as an `-unsaved` copy, so nothing is lost. The file is untouched if
   * any step fails.
   */
  async restoreBackup(entry: BackupEntry): Promise<void> {
    const backups = this.requireBackups()
    const path = entry.path
    // Taken before the lock so a debounced write cannot land after the restore and undo it.
    const queued = this.pending.get(path)
    if (queued) {
      clearTimeout(queued.timer)
      this.pending.delete(path)
    }
    // A write that already failed lives only in `failed`, so it needs the same protection as a queued one.
    const unsaved =
      queued?.bytes ?? this.failed.get(path)?.bytes ?? this.held.get(path) ?? this.stale.get(path)?.held ?? undefined
    try {
      await this.inner.withLock(path, async () => {
        if (unsaved && isTextPath(path)) await backups.snapshot(path, unsaved, { tag: 'unsaved', force: true })
        await backups.restore(entry)
        await this.rebaselineAfterWrite(path, null)
      })
    } catch (error) {
      if (queued) this.requeue(path, queued)
      throw error
    }
    queued?.waiters.forEach(w => w.resolve())
    this.inner.dropCached(path)
    // A restore replaces whatever was wrong with the file, so a corrupt hold on it ends here.
    const hadHold = this.corrupt.has(path)
    this.clearCorrupt(path)
    this.acknowledged.add(path)
    // Same for a changed-on-disk hold: the user chose the file's content, so nothing is left to decide.
    const hadStale = this.stale.delete(path)
    if (this.failed.delete(path) || hadHold || hadStale) this.refreshSnapshot()
    this.setBackupsHealthy(true)
    this.inner.announce(path)
  }

  /**
   * Ends the hold on a corrupt JSON file. The unreadable bytes are copied aside first (to a `.corrupt-` file,
   * or to `_backups/` when that fails) and the file is left alone if neither copy can be made.
   */
  resolveCorrupt(path: string, action: CorruptAction): Promise<BackupEntry | null> {
    const running = this.resolving.get(path)
    if (running) return running
    const attempt = this.runResolveCorrupt(path, action).finally(() => this.resolving.delete(path))
    this.resolving.set(path, attempt)
    return attempt
  }

  private async runResolveCorrupt(path: string, action: CorruptAction): Promise<BackupEntry | null> {
    const entry = this.corrupt.get(path)
    if (!entry || !this.enabled || !this.inner.attached()) return null
    await entry.settled
    let restoredFrom: BackupEntry | null = null
    await this.inner.withLock(path, async () => {
      if (this.corrupt.get(path) !== entry) return
      await this.preserveCorruptBytes(path, entry)
      const held = this.held.get(path)
      if (action === 'restore-latest') {
        const backups = this.requireBackups()
        const latest = await backups.latestValid(path)
        if (!latest) throw new Error(`There is no valid backup of ${path}.`)
        if (held && isTextPath(path)) await backups.snapshot(path, held, { tag: 'unsaved', force: true })
        await backups.restore(latest, { snapshotCurrent: false })
        await this.rebaselineAfterWrite(path, null)
        restoredFrom = latest
      } else if (held) {
        await this.writeBytes(path, held)
        await this.rebaselineAfterWrite(path, isTextPath(path) ? held : null)
      }
      this.clearCorrupt(path)
      this.acknowledged.add(path)
    })
    if (this.corrupt.has(path)) return null
    if (restoredFrom) this.inner.dropCached(path)
    this.refreshSnapshot()
    this.inner.announce(path)
    return restoredFrom
  }

  /* ── External changes ─────────────────────────────────────── */

  /**
   * Looks at every file this tab holds loaded data for (those with a baseline and a cache entry) and flags the
   * ones whose bytes on disk changed or vanished. Metadata only, plus one read when just the modified time moved.
   */
  async checkExternalChanges(): Promise<void> {
    if (!this.enabled || !this.inner.attached()) return
    const watched = new Set([...this.baselines.keys(), ...this.inner.loadedPaths()])
    const queue = [...watched].filter(
      path =>
        this.inner.isLoaded(path) && !this.stale.has(path) && (this.baselines.has(path) || isBackupEligible(path)),
    )
    const worker = async (): Promise<void> => {
      for (let path = queue.shift(); path !== undefined; path = queue.shift()) await this.checkPath(path)
    }
    await Promise.all(Array.from({ length: Math.min(STAT_CONCURRENCY, queue.length) }, worker))
  }

  /** Never rejects: one unreadable file must not hide a change in another. */
  private async checkPath(path: string): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined
    const work = this.inner
      .withLock(path, async () => {
        if (!this.enabled || !this.inner.isLoaded(path) || this.stale.has(path)) return
        const baseline = this.baselines.get(path)
        if (!baseline) {
          await this.baselineLoadedFile(path)
          return
        }
        const status = await this.diskStatus(path, baseline)
        if (this.enabled && status !== 'same') this.markStale(path, status === 'deleted')
      })
      .catch(error => {
        if (errorKind(error) === 'permission') this.setPermissionLost(true)
        else console.error(`FileStore external change check of "${path}" failed:`, error)
      })
    const timeout = new Promise<void>(resolve => {
      timer = setTimeout(resolve, STAT_TIMEOUT_MS)
    })
    await Promise.race([work, timeout])
    clearTimeout(timer)
  }

  /**
   * Discards this tab's version of every externally changed file. A queued, failed or held edit is kept as an
   * `-unsaved` copy first, and a file stays flagged if that copy cannot be made.
   */
  async reloadFromDisk(): Promise<void> {
    if (!this.enabled) return
    for (const path of [...this.stale.keys()]) await this.resolveStale(path, 'reload')
  }

  /**
   * Overwrites every externally changed file with this tab's version. The bytes on disk are copied to
   * `_backups/` first, and a file is left alone if that copy cannot be made.
   */
  async keepLocal(): Promise<void> {
    if (!this.enabled) return
    for (const path of [...this.stale.keys()]) await this.resolveStale(path, 'keep')
  }

  /** `reloadFromDisk` or `keepLocal` for one file; a file that is not flagged as changed is left alone. */
  async resolveExternal(path: string, action: ExternalAction): Promise<void> {
    if (!this.enabled || !this.stale.has(path)) return
    await this.resolveStale(path, action)
  }

  private async resolveStale(path: string, action: ExternalAction): Promise<void> {
    // Taken before the lock so a debounced write cannot land between the decision and its effect.
    const queued = this.pending.get(path)
    if (queued) {
      clearTimeout(queued.timer)
      this.pending.delete(path)
    }
    try {
      await this.inner.withLock(path, async () => {
        if (!this.stale.has(path)) return
        await (action === 'reload' ? this.reloadPath(path, queued) : this.keepPath(path, queued))
      })
    } catch (error) {
      if (queued) this.requeue(path, queued)
      throw error
    }
    queued?.waiters.forEach(w => w.resolve())
    this.refreshSnapshot()
    if (action === 'reload') this.inner.notify(path)
    else this.inner.announce(path)
  }

  private async reloadPath(path: string, queued: PendingWrite | undefined): Promise<void> {
    const unsaved =
      queued?.bytes ?? this.stale.get(path)?.held ?? this.held.get(path) ?? this.failed.get(path)?.bytes ?? undefined
    if (unsaved && isTextPath(path)) {
      await this.requireBackups().snapshot(path, unsaved, { tag: 'unsaved', force: true })
    }
    this.stale.delete(path)
    this.failed.delete(path)
    this.clearCorrupt(path)
    this.inner.dropCached(path)
    this.baselines.delete(path)
    this.verified.delete(path)
    this.acknowledged.delete(path)
  }

  private async keepPath(path: string, queued: PendingWrite | undefined): Promise<void> {
    const entry = this.stale.get(path)
    if (!entry || !this.inner.attached()) return
    const backups = this.requireBackups()
    const unreadable = this.corrupt.get(path)
    if (unreadable) await this.preserveCorruptBytes(path, unreadable)
    const onDisk = await this.inner.read(path)
    if (onDisk && onDisk.length > 0) await backups.snapshot(path, onDisk, { force: true })

    const payload = queued?.bytes ?? entry.held ?? this.held.get(path) ?? this.inner.cachedBytes(path)
    if (payload) {
      await this.writeBytes(path, payload)
      await this.rebaselineAfterWrite(path, isTextPath(path) ? payload : null)
      if (isJsonPath(path)) this.markReadable(path)
    } else if (entry.wantsDelete) {
      await this.inner.removeNow(path)
      this.inner.dropCached(path)
      this.baselines.delete(path)
    } else {
      await this.rebaselineAfterWrite(path, null)
    }
    this.stale.delete(path)
    this.failed.delete(path)
    this.clearCorrupt(path)
  }

  private markStale(path: string, deleted: boolean, wantsDelete = false): void {
    const existing = this.stale.get(path)
    if (existing) {
      if (wantsDelete) existing.wantsDelete = true
      return
    }
    this.stale.set(path, { deleted, held: null, wantsDelete })
    this.refreshSnapshot()
  }

  /** Compares the file on disk with a baseline; a touch that left the content alone re-baselines silently. */
  private async diskStatus(path: string, baseline: Fingerprint): Promise<DiskStatus> {
    const file = await this.inner.readFile(path)
    if (file === null) return 'deleted'
    const comparison = compareFingerprint(baseline, file)
    if (comparison === 'same') return 'same'
    if (comparison === 'size-changed') return 'changed'
    const current = fingerprintBytes(new Uint8Array(await file.arrayBuffer()), file.lastModified)
    if (current.hash !== baseline.hash) return 'changed'
    this.baselines.set(path, current)
    return 'same'
  }

  /**
   * A loaded file whose baseline could not be recorded (a failed read-back after a write) starts being watched
   * from what is on disk now. Any earlier change cannot be told apart, but the pre-write snapshot still covers it.
   */
  private async baselineLoadedFile(path: string): Promise<void> {
    if (!isBackupEligible(path)) return
    const file = await this.inner.readFile(path)
    if (file === null || !this.enabled || this.baselines.has(path)) return
    this.baselines.set(path, fingerprintBytes(new Uint8Array(await file.arrayBuffer()), file.lastModified))
  }

  /** Holds a write back when the file changed on disk after this tab last saw it. */
  private async assertNotStale(path: string): Promise<void> {
    if (!this.enabled || !isTextPath(path) || !isBackupEligible(path)) return
    if (!this.stale.has(path)) {
      // No baseline: either never read by this tab, or loaded but not yet baselined. Nothing to compare with, and
      // the snapshot taken before the write covers whatever is on disk.
      const baseline = this.baselines.get(path)
      if (!baseline) return
      const status = await this.diskStatus(path, baseline)
      if (status === 'same') return
      this.markStale(path, status === 'deleted')
    }
    throw new FileStoreError('stale-blocked', `${path} changed on disk, so the write was held.`)
  }

  /** Refuses to delete a file that changed on disk, or that this tab never loaded and so never saw. */
  private async assertDeletable(path: string): Promise<void> {
    if (!this.enabled || !this.inner.attached() || !isBackupEligible(path)) return
    await this.inner.withLock(path, async () => {
      const baseline = this.baselines.get(path)
      if (baseline) {
        if ((await this.diskStatus(path, baseline)) === 'changed') {
          this.markStale(path, false)
          throw new FileStoreError('stale-blocked', `${path} changed on disk, so it was not deleted.`)
        }
        return
      }
      // Loaded by this tab but not baselined (a failed read-back): the tab did see it, so a deliberate delete stands.
      if (this.inner.isLoaded(path)) return
      // An empty file (a sync placeholder, or a create whose write failed) holds nothing to lose.
      const file = await this.inner.readFile(path)
      if (file === null || file.size === 0) return
      this.markStale(path, false, true)
      throw new FileStoreError('unseen-file', `${path} was never loaded by this tab, so it was not deleted.`)
    })
  }

  /**
   * Records what the file looks like now, right after this tab wrote it. `bytes` is what was written; when it
   * is unknown the file is read back. A failure only drops the baseline, which makes the next write snapshot first.
   */
  private async rebaselineAfterWrite(path: string, bytes: Uint8Array | null): Promise<void> {
    this.writeSeq.set(path, (this.writeSeq.get(path) ?? 0) + 1)
    if (!this.enabled || !isBackupEligible(path)) return
    try {
      const file = await this.inner.readFile(path)
      if (file === null) {
        this.baselines.delete(path)
        return
      }
      const content = bytes ?? new Uint8Array(await file.arrayBuffer())
      this.baselines.set(path, fingerprintBytes(content, file.lastModified))
    } catch (error) {
      console.error(`FileStore baseline of "${path}" failed:`, error)
      this.baselines.delete(path)
    }
  }

  private resetExternalState(): void {
    this.baselines.clear()
    this.writeSeq.clear()
    this.stale.clear()
  }

  /** Makes sure what is on disk right now is saved somewhere else before the file is replaced or removed. */
  private async preserveCorruptBytes(path: string, entry: CorruptEntry): Promise<void> {
    if (!this.inner.attached()) return
    const io = portIO(this.inner)
    const current = await io.read(path)
    if (current === null || current.length === 0) return
    if (entry.copyPath !== null && bytesEqual(current, entry.bytes)) return
    try {
      entry.copyPath = await saveCorruptCopy(io, path, current)
      entry.bytes = current
      return
    } catch (error) {
      console.error(`FileStore corrupt copy of "${path}" failed:`, error)
    }
    // Last resort: the backups folder, so the bytes are never replaced without a second copy.
    const backups = this.getBackups()
    if (!backups) throw new Error(`Could not save a copy of ${path}, so it was left untouched.`)
    await backups.snapshot(path, current, { force: true })
    // `snapshot` also resolves null when it wrote nothing; that is only fine if a copy already holds these bytes.
    if (!(await backups.hasCopy(path, current))) {
      throw new Error(`Could not save a copy of ${path}, so it was left untouched.`)
    }
    entry.bytes = current
  }

  /** Called with the bytes a JSON read returned: what parses clears a hold, what does not is quarantined. */
  private checkParses(path: string, bytes: Uint8Array): void {
    const text = decoder.decode(bytes)
    try {
      JSON.parse(text)
      this.markReadable(path)
    } catch {
      // Zero-byte and whitespace-only files count as missing: a sync client may have left a placeholder.
      if (text.trim() !== '' && isGuardedPath(path) && !this.acknowledged.has(path)) this.markCorrupt(path, bytes)
    }
  }

  private markReadable(path: string): void {
    this.verified.add(path)
    this.acknowledged.delete(path)
    const entry = this.corrupt.get(path)
    // The file parses now (fixed outside the app); a held edit still needs the user's say before it lands.
    if (entry && !this.held.has(path)) {
      this.corrupt.delete(path)
      this.refreshSnapshot()
    }
  }

  private markCorrupt(path: string, bytes: Uint8Array): void {
    this.verified.delete(path)
    if (this.corrupt.has(path)) return
    const entry: CorruptEntry = { bytes, copyPath: null, hasBackup: false, ready: false, settled: Promise.resolve() }
    this.corrupt.set(path, entry)
    entry.settled = this.quarantine(path, entry)
  }

  private async quarantine(path: string, entry: CorruptEntry): Promise<void> {
    if (this.inner.attached()) {
      try {
        entry.copyPath = await saveCorruptCopy(portIO(this.inner), path, entry.bytes)
      } catch (error) {
        console.error(`FileStore corrupt copy of "${path}" failed:`, error)
      }
      try {
        entry.hasBackup = (await this.getBackups()?.latestValid(path)) != null
      } catch (error) {
        console.error(`FileStore backup lookup for "${path}" failed:`, error)
      }
    }
    if (this.corrupt.get(path) !== entry) return
    entry.ready = true
    this.refreshSnapshot()
  }

  private clearCorrupt(path: string): void {
    this.corrupt.delete(path)
    this.held.delete(path)
  }

  private resetCorruptState(): void {
    this.corrupt.clear()
    this.held.clear()
    this.verified.clear()
    this.acknowledged.clear()
    this.resolving.clear()
  }

  private requireBackups(): BackupManager {
    const backups = this.getBackups()
    if (!backups) throw new Error('Backups are not available.')
    return backups
  }

  private getBackups(): BackupManager | null {
    if (!this.enabled || !this.inner.attached()) return null
    this.backupManager ??= createBackupManager(portIO(this.inner))
    return this.backupManager
  }

  private setBackupsHealthy(value: boolean): void {
    if (this.backupsHealthy === value) return
    this.backupsHealthy = value
    this.refreshSnapshot()
  }

  /**
   * Copies the bytes on disk into `_backups/` right before they are overwritten or deleted. A failed copy
   * is reported through `backupsHealthy` and never blocks the user's write.
   */
  private async snapshotBeforeWrite(path: string, force = false): Promise<void> {
    const backups = this.getBackups()
    // Checked first so a binary or tax document is never read just to be skipped.
    if (!backups || !isBackupEligible(path) || (!force && !backups.isDue(path))) return
    try {
      const bytes = await this.inner.read(path)
      if (bytes === null) return
      await backups.snapshot(path, bytes, { force })
      this.setBackupsHealthy(true)
    } catch (error) {
      console.error(`FileStore backup of "${path}" failed:`, error)
      this.setBackupsHealthy(false)
    }
  }

  private requeue(path: string, entry: PendingWrite): void {
    const newer = this.pending.get(path)
    if (newer) {
      newer.waiters.push(...entry.waiters)
      return
    }
    entry.timer = setTimeout(() => void this.flushPath(path), SAFE_WRITE_DEBOUNCE_MS)
    this.pending.set(path, entry)
  }

  private setPermissionLost(value: boolean): void {
    if (this.permissionLost === value) return
    this.permissionLost = value
    this.refreshSnapshot()
  }

  private recordFailure(path: string, bytes: Uint8Array, error: unknown): void {
    if (!this.enabled) return
    const kind = errorKind(error)
    // A newer edit queued while this write was in flight supersedes it.
    this.failed.set(path, { bytes: this.pending.get(path)?.bytes ?? bytes, kind })
    if (kind === 'permission') this.permissionLost = true
    this.refreshSnapshot()
  }

  private clearFailure(path: string): void {
    if (this.pending.has(path) || !this.failed.delete(path)) return
    this.refreshSnapshot()
  }

  private refreshSnapshot(): void {
    const next: SafetySnapshot = {
      failed: [...this.failed].map(([path, { kind }]) => ({ path, kind })),
      corrupt: [...this.corrupt]
        .filter(([, entry]) => entry.ready)
        .map(([path, { copyPath, hasBackup }]) => ({ path, copyPath, hasBackup })),
      stale: [...this.stale].map(([path, { deleted }]) => ({ path, deleted })),
      permissionLost: this.permissionLost,
      backupsHealthy: this.backupsHealthy,
    }
    if (snapshotsEqual(next, this.snapshot)) return
    this.snapshot =
      next.failed.length === 0 &&
      next.corrupt.length === 0 &&
      next.stale.length === 0 &&
      !next.permissionLost &&
      next.backupsHealthy
        ? EMPTY_SAFETY_SNAPSHOT
        : next
    for (const cb of this.subscribers) {
      try {
        cb()
      } catch (error) {
        console.error('FileStore safety subscriber error:', error)
      }
    }
  }

  /* ── Write queue ───────────────────────────────────────────── */

  private queueWrite(path: string, bytes: Uint8Array, delay: number): Promise<void> {
    const failedEntry = this.failed.get(path)
    // The newest edit replaces the failed payload so an older value is never retried over it.
    if (failedEntry) failedEntry.bytes = bytes
    return new Promise<void>((resolve, reject) => {
      const existing = this.pending.get(path)
      if (existing) {
        clearTimeout(existing.timer)
        existing.bytes = bytes
        existing.waiters.push({ resolve, reject })
        existing.timer = setTimeout(() => void this.flushPath(path), delay)
        return
      }
      this.pending.set(path, {
        bytes,
        waiters: [{ resolve, reject }],
        timer: setTimeout(() => void this.flushPath(path), delay),
      })
    })
  }

  private async flushPath(path: string): Promise<void> {
    const entry = this.pending.get(path)
    if (!entry) return
    this.pending.delete(path)
    this.inFlight.set(path, (this.inFlight.get(path) ?? 0) + 1)
    try {
      await this.persist(path, entry.bytes)
    } catch (error) {
      this.releaseInFlight(path)
      if (error instanceof FileStoreError) this.holdWrite(path, entry.bytes, error)
      else this.recordFailure(path, entry.bytes, error)
      entry.waiters.forEach(w => w.reject(error))
      return
    }
    this.releaseInFlight(path)
    this.clearFailure(path)
    this.inner.announce(path)
    entry.waiters.forEach(w => w.resolve())
  }

  /** Keeps a refused write so the user can still choose what happens to it. */
  private holdWrite(path: string, bytes: Uint8Array, error: FileStoreError): void {
    if (error.code === 'corrupt-blocked') this.held.set(path, bytes)
    else {
      const entry = this.stale.get(path)
      // The hold was resolved while this write was failing; keep the edit visible as a failure instead of losing it.
      if (!entry) return this.recordFailure(path, bytes, error)
      entry.held = bytes
    }
    // A path is held or failed, never both: otherwise the write-failed banner would outrank the hold's own banner.
    if (this.failed.delete(path)) this.refreshSnapshot()
  }

  private releaseInFlight(path: string): void {
    const remaining = (this.inFlight.get(path) ?? 1) - 1
    if (remaining > 0) this.inFlight.set(path, remaining)
    else this.inFlight.delete(path)
  }

  private async persist(path: string, bytes: Uint8Array): Promise<void> {
    if (!this.inner.attached()) return
    await this.inner.withLock(path, async () => {
      await this.assertNotStale(path)
      await this.assertNotCorrupt(path)
      await this.snapshotBeforeWrite(path)
      await this.writeBytes(path, bytes)
      if (this.enabled && isTextPath(path)) {
        if (isJsonPath(path)) this.markReadable(path)
        await this.rebaselineAfterWrite(path, bytes)
      }
    })
  }

  /** Text files go down as text and everything else as bytes, as they always have. */
  private writeBytes(path: string, bytes: Uint8Array): Promise<void> {
    return this.inner.writeNow(path, isTextPath(path) ? decoder.decode(bytes) : bytes)
  }

  /**
   * Refuses to overwrite a JSON file that does not parse. A path never read this session (or read before the
   * safety net switched on) is checked once, so a blind write cannot replace bytes nobody has looked at.
   */
  private async assertNotCorrupt(path: string): Promise<void> {
    if (!this.enabled || !isTextPath(path) || !isGuardedPath(path)) return
    if (!this.corrupt.has(path)) {
      if (this.verified.has(path) || this.acknowledged.has(path)) return
      const onDisk = await this.inner.read(path)
      if (onDisk === null) return
      const text = decoder.decode(onDisk)
      try {
        if (text.trim() !== '') JSON.parse(text)
        this.verified.add(path)
        return
      } catch {
        this.markCorrupt(path, onDisk)
      }
    }
    throw new FileStoreError('corrupt-blocked', `${path} is not valid JSON, so the write was held.`)
  }
}
