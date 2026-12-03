import { test, expect } from '@playwright/test'
import type { Browser, BrowserContext, Page } from '@playwright/test'
import { NetWorthPage } from './pages/net-worth.page'
import { ACCOUNTS, BALANCES } from './fixtures/net-worth.fixtures'
import { balanceEntriesToEntries } from './fixtures/seed-filestore'
import { serializeCSV } from '../src/utils/csvUtils'

/*
 * The data safety net against a REAL FileSystemDirectoryHandle.
 *
 * `showDirectoryPicker` is replaced (init script, per browser context) by a function that returns a sub-folder of the
 * browser's origin-private file system (`navigator.storage.getDirectory()`). That is a genuine Chromium handle:
 * `createWritable()` writes a swap file and commits it on `close()`, `getFile().lastModified` is the real modified
 * time, and `queryPermission`/`requestPermission` exist. Nothing in the app changes: no test hook, no `_e2eMode`.
 * Two pages in one context share the folder, BroadcastChannel('filestore-sync') and Web Locks like two tabs do.
 *
 * What it does not prove: iCloud Drive, Dropbox or network-drive behaviour (sync clients rewriting files, coarse
 * modified times), a real permission prompt, or revocation. Permission loss is covered by src/data/faults.test.ts.
 */

const FLAGS_URL = 'https://api.github.com/repos/dutta14/worth/contents/feature-flags.json'
const DASHBOARD = '/worth/#/net-worth/dashboard'
const CORRUPT = '[{"id":1,"name":"Half a fil'
const BACKUP_PATH = '_backups/accounts/20261101T120000000Z.json'
const BACKUP = JSON.stringify([
  {
    id: 1,
    name: 'Backup Savings',
    type: 'liquid',
    owner: 'primary',
    status: 'active',
    goalType: 'gw',
    nature: 'asset',
    allocation: 'cash',
  },
])

let sequence = 0
const folderName = (): string => `safety-${process.pid}-${Date.now()}-${sequence++}`

/** A context whose directory picker hands out `folder` inside the origin-private file system. */
async function openContext(browser: Browser, folder: string): Promise<BrowserContext> {
  const context = await browser.newContext()
  await context.route(FLAGS_URL, route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        content: Buffer.from(JSON.stringify({ flags: {} })).toString('base64'),
        encoding: 'base64',
      }),
    }),
  )
  await context.addInitScript(name => {
    window.showDirectoryPicker = async () => {
      const root = await navigator.storage.getDirectory()
      return root.getDirectoryHandle(name, { create: true })
    }
  }, folder)
  return context
}

/* ── the folder, read and written the way another program would: straight through the real handle ── */

async function putFile(page: Page, folder: string, path: string, text: string): Promise<void> {
  await page.evaluate(
    async ({ folder, path, text }) => {
      const segments = path.split('/')
      const name = segments.pop() as string
      let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(folder, { create: true })
      for (const segment of segments) dir = await dir.getDirectoryHandle(segment, { create: true })
      const writable = await (await dir.getFileHandle(name, { create: true })).createWritable()
      await writable.write(text)
      await writable.close()
    },
    { folder, path, text },
  )
}

async function getFile(page: Page, folder: string, path: string): Promise<{ text: string; modified: number } | null> {
  return page.evaluate(
    async ({ folder, path }) => {
      try {
        const segments = path.split('/')
        const name = segments.pop() as string
        let dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(folder)
        for (const segment of segments) dir = await dir.getDirectoryHandle(segment)
        const file = await (await dir.getFileHandle(name)).getFile()
        return { text: await file.text(), modified: file.lastModified }
      } catch {
        return null
      }
    },
    { folder, path },
  )
}

async function listFiles(page: Page, folder: string, prefix = ''): Promise<string[]> {
  return page.evaluate(
    async ({ folder, prefix }) => {
      const found: string[] = []
      const walk = async (dir: FileSystemDirectoryHandle, base: string): Promise<void> => {
        for await (const [name, entry] of dir as unknown as AsyncIterable<[string, FileSystemHandle]>) {
          if (entry.kind === 'directory') await walk(entry as FileSystemDirectoryHandle, `${base}${name}/`)
          else found.push(`${base}${name}`)
        }
      }
      try {
        await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle(folder), '')
      } catch {
        return []
      }
      return found.filter(path => path.startsWith(prefix)).sort()
    },
    { folder, prefix },
  )
}

async function removeFolder(page: Page, folder: string): Promise<void> {
  await page.evaluate(async name => {
    await (await navigator.storage.getDirectory()).removeEntry(name, { recursive: true }).catch(() => {})
  }, folder)
}

/** A page on the app's origin that never runs the app, for reading and writing the folder like another program. */
async function openObserver(context: BrowserContext): Promise<Page> {
  const page = await context.newPage()
  await page.goto('/worth/favicon.svg')
  return page
}

/**
 * Opens the app on a page, optionally seeds the folder first, and connects it. A page opened after a folder was
 * chosen in the same browser profile restores it from IndexedDB instead (`restored`), so there is no picker to click.
 */
async function openTab(
  context: BrowserContext,
  folder: string,
  {
    seed = {},
    url = DASHBOARD,
    restored = false,
  }: { seed?: Record<string, string>; url?: string; restored?: boolean } = {},
): Promise<Page> {
  const page = await context.newPage()
  await page.goto(url)
  for (const [path, text] of Object.entries(seed)) await putFile(page, folder, path, text)
  if (!restored) {
    await page.getByRole('button', { name: 'Get Started' }).first().click()
    await page.getByRole('dialog').getByRole('button', { name: 'Choose folder' }).click()
  }
  await expect(page.locator('#main-content')).toBeVisible()
  return page
}

const banner = (page: Page) => page.getByRole('region', { name: 'Data safety' })
const external = (page: Page) =>
  banner(page)
    .getByRole('status')
    .filter({ hasText: /changed on disk|deleted outside this tab/ })
const focusWindow = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('focus')))

async function addAccount(page: Page, name: string): Promise<void> {
  const nw = new NetWorthPage(page)
  await nw.openAccountsModal()
  await nw.addAccount(name, 'Chase')
}

/** From the empty state, and with the modal closed again so the page behind it can be used. */
async function addFirstAccount(page: Page, name: string): Promise<void> {
  const nw = new NetWorthPage(page)
  await nw.emptyAddBtn.click()
  await expect(nw.modal).toBeVisible()
  await nw.addAccount(name, 'Chase')
  await nw.modalCloseBtn.click()
  await expect(nw.modal).toBeHidden()
}

const seedFor = (accounts: unknown[]): Record<string, string> => ({
  'accounts.json': JSON.stringify(accounts),
  ...Object.fromEntries(balanceEntriesToEntries(BALANCES).map(e => [e.path, serializeCSV(e.data as string[][])])),
})

/** Enough accounts that the file takes a moment to write. */
const bigAccounts = Array.from({ length: 400 }, (_, i) => ({ ...ACCOUNTS[0], id: i + 1, name: `Account ${i + 1}` }))

test.describe('Data safety net on a real directory handle', () => {
  test.describe.configure({ mode: 'serial' })

  test('a page closed in the middle of a save leaves the old or the new complete file, never a torn one', async ({
    browser,
  }) => {
    const delays = [0, 40, 100, 130, 220]
    for (const delay of delays) {
      const folder = folderName()
      const context = await openContext(browser, folder)
      const writer = await openTab(context, folder, { seed: seedFor(bigAccounts) })
      const observer = await openObserver(context)

      await addAccount(writer, 'Mid Save')
      await writer.waitForTimeout(delay)
      await writer.close({ runBeforeUnload: false })

      // Give a commit that was already under way time to finish; a half-written file would show up now.
      await observer.waitForTimeout(500)
      const file = await getFile(observer, folder, 'accounts.json')
      expect(file, `accounts.json after closing ${delay} ms into the save`).not.toBeNull()
      const parsed = JSON.parse(file?.text ?? '') as { name: string }[]
      expect([400, 401], `account count after closing ${delay} ms into the save`).toContain(parsed.length)
      if (parsed.length === 401) expect(parsed.at(-1)?.name).toBe('Mid Save')
      test.info().annotations.push({
        type: 'outcome',
        description: `closed ${delay} ms after Save: ${parsed.length === 401 ? 'new' : 'old'} file, complete`,
      })
      expect((await listFiles(observer, folder)).filter(path => path.includes('.corrupt-'))).toEqual([])

      // The next session reads it without any complaint.
      const next = await openTab(context, folder, { restored: true })
      await expect(banner(next).getByRole('alert')).toHaveCount(0)
      await next.close()
      await removeFolder(observer, folder)
      await context.close()
    }
  })

  test('flags a file edited outside the app, holds the stale tab’s save and keeps the outside edit', async ({
    browser,
  }) => {
    const folder = folderName()
    const context = await openContext(browser, folder)
    const tab = await openTab(context, folder, { seed: seedFor([]) })
    const other = await openObserver(context)

    // A different program saves the file: real handle, real modified time, no BroadcastChannel message.
    await tab.waitForTimeout(50)
    await putFile(other, folder, 'accounts.json', BACKUP)
    await focusWindow(tab)

    const status = external(tab)
    await expect(status).toContainText('accounts.json changed on disk.')
    await expect(status).toContainText('Saving to it is paused so nothing gets overwritten.')

    await addFirstAccount(tab, 'Rainy Day Fund')
    await tab.waitForTimeout(800)

    const file = await getFile(other, folder, 'accounts.json')
    expect(file?.text).toBe(BACKUP)
    expect(file?.text).not.toContain('Rainy Day Fund')

    await tab.getByRole('button', { name: 'Reload' }).click()
    await expect(status).toBeHidden()
    expect((await getFile(other, folder, 'accounts.json'))?.text).toBe(BACKUP)
    // The edit that was held is kept beside the other version.
    const unsaved = (await listFiles(other, folder, '_backups/accounts/')).filter(path =>
      path.endsWith('-unsaved.json'),
    )
    expect(unsaved).toHaveLength(1)
    expect((await getFile(other, folder, unsaved[0]))?.text).toContain('Rainy Day Fund')

    await removeFolder(other, folder)
    await context.close()
  })

  test('copies a corrupt file, never writes defaults or edits over it, and restores the latest backup', async ({
    browser,
  }) => {
    const folder = folderName()
    const context = await openContext(browser, folder)
    const tab = await openTab(context, folder, { seed: { 'accounts.json': CORRUPT, [BACKUP_PATH]: BACKUP } })

    const alert = banner(tab).getByRole('alert')
    await expect(alert).toContainText("Couldn't read accounts.json.")
    const [copy] = await listFiles(tab, folder, 'accounts.json.corrupt-')
    expect(copy).toMatch(/^accounts\.json\.corrupt-\d{8}T\d{9}Z$/)
    expect((await getFile(tab, folder, copy))?.text).toBe(CORRUPT)
    const before = await getFile(tab, folder, 'accounts.json')
    expect(before?.text).toBe(CORRUPT)

    await addFirstAccount(tab, 'Rainy Day Fund')
    await tab.waitForTimeout(800)

    // Neither the defaults nor the edit reached the file: same bytes, same modified time.
    expect(await getFile(tab, folder, 'accounts.json')).toEqual(before)
    await expect(alert).toBeVisible()

    await tab.getByRole('button', { name: 'Restore latest backup' }).click()
    await expect(alert).toBeHidden()
    await expect.poll(async () => (await getFile(tab, folder, 'accounts.json'))?.text).toBe(BACKUP)
    expect((await getFile(tab, folder, copy))?.text).toBe(CORRUPT)
    const unsaved = (await listFiles(tab, folder, '_backups/accounts/')).filter(path => path.endsWith('-unsaved.json'))
    expect(unsaved).toHaveLength(1)
    expect((await getFile(tab, folder, unsaved[0]))?.text).toContain('Rainy Day Fund')

    await removeFolder(tab, folder)
    await context.close()
  })

  test('keeps a copy of the previous file when a save replaces it, and restores that copy from Settings', async ({
    browser,
  }) => {
    const folder = folderName()
    const context = await openContext(browser, folder)
    const tab = await openTab(context, folder, { seed: { 'accounts.json': '[]' } })

    await addFirstAccount(tab, 'Rainy Day Fund')
    await expect.poll(async () => (await getFile(tab, folder, 'accounts.json'))?.text).toContain('Rainy Day Fund')
    await expect
      .poll(async () => (await listFiles(tab, folder, '_backups/accounts/')).length, { timeout: 10_000 })
      .toBe(1)
    const [copy] = await listFiles(tab, folder, '_backups/accounts/')
    expect((await getFile(tab, folder, copy))?.text).toBe('[]')

    await tab.getByRole('button', { name: 'Settings', exact: true }).click()
    const dialog = tab.getByRole('dialog', { name: 'Settings' })
    await dialog.getByRole('tab', { name: 'Data Folder' }).click()
    await dialog.getByRole('button', { name: /^Restore accounts\.json from / }).click()
    await dialog.getByRole('button', { name: 'Restore this copy' }).click()

    await expect(dialog.getByRole('status').filter({ hasText: /^Restored accounts\.json from / })).toBeVisible()
    expect((await getFile(tab, folder, 'accounts.json'))?.text).toBe('[]')
    // What was replaced is kept too.
    expect(await listFiles(tab, folder, '_backups/accounts/')).toHaveLength(2)

    await removeFolder(tab, folder)
    await context.close()
  })

  test('two tabs saving different files both land, and each tab sees the other’s change', async ({ browser }) => {
    const folder = folderName()
    const context = await openContext(browser, folder)
    const first = await openTab(context, folder, { seed: seedFor(ACCOUNTS) })
    const second = await openTab(context, folder, { restored: true })

    await addAccount(first, 'From Tab One')
    await expect.poll(async () => (await getFile(first, folder, 'accounts.json'))?.text).toContain('From Tab One')

    const nw = new NetWorthPage(second)
    await nw.spreadsheetTab.click()
    await nw.addEntryBtn.click()
    await nw.addEntryContinueBtn.click()
    await nw.getInlineBalanceInput(0).fill('777777')
    await nw.inlineSaveBtn.click()
    await expect
      .poll(async () => {
        const files = await listFiles(second, folder, 'balances/')
        const texts = await Promise.all(files.map(async path => (await getFile(second, folder, path))?.text ?? ''))
        return texts.some(text => text.includes('777777'))
      })
      .toBe(true)

    // Neither save touched the other's file, and nothing was flagged.
    expect((await getFile(second, folder, 'accounts.json'))?.text).toContain('From Tab One')
    await expect(banner(first).getByRole('alert')).toHaveCount(0)
    await expect(banner(second).getByRole('alert')).toHaveCount(0)
    await expect(external(first)).toHaveCount(0)
    await expect(external(second)).toHaveCount(0)

    // The first tab's change reached the second tab through BroadcastChannel without a reload.
    await nw.openAccountsModal()
    await expect(nw.modal).toContainText('From Tab One')

    await removeFolder(first, folder)
    await context.close()
  })
})
