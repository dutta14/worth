import { describe, expect, it, vi } from 'vitest'
import { MemoryFileStore } from '../../../utils/memoryFileStore'
import { openVault } from '../../../test/golden/vault'
import { FileStoreAdapter } from './fileStoreAdapter'

const text = (bytes: Uint8Array | null) => (bytes ? new TextDecoder().decode(bytes) : null)
const bytes = (s: string) => new TextEncoder().encode(s)

describe('FileStoreAdapter', () => {
  it('returns null for a missing file', async () => {
    const adapter = new FileStoreAdapter(new MemoryFileStore())
    expect(await adapter.read('profile.json')).toBeNull()
    expect(await adapter.read('balances/2024.csv')).toBeNull()
    expect(await adapter.read('notes.txt')).toBeNull()
    expect(await adapter.stat('profile.json')).toBeNull()
  })

  it('writes and reads JSON through the FileStore', async () => {
    const store = new MemoryFileStore()
    const adapter = new FileStoreAdapter(store)
    await adapter.write('profile.json', bytes('{"a":1}'))
    expect(await store.readJSON('profile.json', null)).toEqual({ a: 1 })
    expect(JSON.parse(text(await adapter.read('profile.json')) as string)).toEqual({ a: 1 })
  })

  it('writes and reads CSV through the FileStore', async () => {
    const store = new MemoryFileStore()
    const adapter = new FileStoreAdapter(store)
    await adapter.write('balances/2024.csv', bytes('a,b\n1,2\n'))
    expect(await store.readCSV('balances/2024.csv')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ])
    expect(text(await adapter.read('balances/2024.csv'))).toContain('a,b')
  })

  it('stores other files as bytes', async () => {
    const adapter = new FileStoreAdapter(new MemoryFileStore())
    await adapter.write('taxes/2024/files/a.pdf', new Uint8Array([1, 2, 3]))
    expect(Array.from((await adapter.read('taxes/2024/files/a.pdf')) as Uint8Array)).toEqual([1, 2, 3])
    expect(await adapter.stat('taxes/2024/files/a.pdf')).toEqual({ size: 3 })
  })

  it('lists, deletes and watches by delegating', async () => {
    const store = new MemoryFileStore()
    const adapter = new FileStoreAdapter(store)
    await adapter.write('balances/2023.csv', bytes('a\n1\n'))
    await adapter.write('balances/2024.csv', bytes('a\n1\n'))
    expect(await adapter.list('balances')).toEqual(['2023.csv', '2024.csv'])
    await adapter.delete('balances/2023.csv')
    expect(await adapter.list('balances')).toEqual(['2024.csv'])

    const cb = vi.fn()
    const off = adapter.watch('balances/2024.csv', cb)
    expect(typeof off).toBe('function')
    off()
  })

  it('reads JSON and CSV by extension without touching the binary cache', async () => {
    const store = new MemoryFileStore()
    await store.writeJSON('a.json', { a: 1 })
    const readBinary = vi.spyOn(store, 'readBinary')
    const adapter = new FileStoreAdapter(store)
    expect(text(await adapter.read('a.json'))).toBe(JSON.stringify({ a: 1 }, null, 2))
    expect(readBinary).not.toHaveBeenCalled()
  })

  it('throws a Corrupt StorageError for a JSON file that exists but cannot be parsed', async () => {
    const store = openVault('corrupt-tools')
    const adapter = new FileStoreAdapter(store)
    await expect(adapter.read('profile.json')).rejects.toMatchObject({ code: 'Corrupt' })
  })

  it('maps a held write to the matching error code', async () => {
    const store = new MemoryFileStore()
    vi.spyOn(store, 'writeJSON').mockRejectedValue(Object.assign(new Error('x'), { code: 'stale-blocked' }))
    await expect(new FileStoreAdapter(store).write('a.json', bytes('{}'))).rejects.toMatchObject({ code: 'Stale' })
  })

  it('declares only the capabilities FileStore actually has', () => {
    const { capabilities } = new FileStoreAdapter(new MemoryFileStore())
    expect(capabilities.watch).toBe(true)
    expect(capabilities.conditionalWrite).toBe(false)
  })
})
