import type { RawEntry, RawIO } from '../../middleware/safety/backupManager'

const isNotFound = (error: unknown): boolean => (error as { name?: string } | null)?.name === 'NotFoundError'

/** `RawIO` over a File System Access directory handle. Only the browser-folder adapter reaches a handle. */
export function createHandleIO(root: FileSystemDirectoryHandle): RawIO {
  const resolveDir = async (segments: string[], create: boolean): Promise<FileSystemDirectoryHandle | null> => {
    let current = root
    for (const segment of segments) {
      try {
        current = await current.getDirectoryHandle(segment, { create })
      } catch (error) {
        if (isNotFound(error)) return null
        throw error
      }
    }
    return current
  }
  const split = (path: string): { dirs: string[]; name: string } => {
    const segments = path.split('/').filter(Boolean)
    const name = segments.pop() ?? ''
    return { dirs: segments, name }
  }

  return {
    async read(path) {
      const { dirs, name } = split(path)
      const dir = await resolveDir(dirs, false)
      if (!dir) return null
      try {
        const file = await (await dir.getFileHandle(name)).getFile()
        return new Uint8Array(await file.arrayBuffer())
      } catch (error) {
        if (isNotFound(error)) return null
        throw error
      }
    },
    async write(path, data) {
      const { dirs, name } = split(path)
      const dir = await resolveDir(dirs, true)
      if (!dir) throw new Error(`Cannot create the folder for ${path}.`)
      const writable = await (await dir.getFileHandle(name, { create: true })).createWritable()
      await writable.write(typeof data === 'string' ? data : new Blob([data.slice()]))
      await writable.close()
    },
    async list(path) {
      const dir = await resolveDir(path.split('/').filter(Boolean), false)
      if (!dir) return []
      const entries: RawEntry[] = []
      try {
        for await (const entry of dir.values()) {
          if (entry.kind === 'directory') entries.push({ name: entry.name, kind: 'directory' })
          else
            entries.push({
              name: entry.name,
              kind: 'file',
              size: (await (entry as FileSystemFileHandle).getFile()).size,
            })
        }
      } catch (error) {
        if (!isNotFound(error)) throw error
      }
      return entries
    },
    async remove(path) {
      const { dirs, name } = split(path)
      const dir = await resolveDir(dirs, false)
      if (!dir) return
      try {
        await dir.removeEntry(name)
      } catch (error) {
        if (!isNotFound(error)) throw error
      }
    },
  }
}
