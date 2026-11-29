import { describe, expect, it } from 'vitest'
import type { TaxYear } from '../../../api/modules/taxes'
import { err, ok } from '../../../api/result'
import type { Result } from '../../../api/result'
import type { TaxStore } from '../../ports/taxStore'
import { createTaxesApi } from './taxes'

const emptyYear = (): TaxYear => ({
  items: [{ id: 'i1', label: 'W-2', owner: 'primary', category: 'paystub', accountIds: [], files: [] }],
})

const bytes = (length: number): ArrayBuffer => new ArrayBuffer(length)

/** An in-memory TaxStore that can be told to fail one operation. */
const fakeStore = (failing: { saveYear?: boolean; writeFile?: boolean; listFiles?: boolean } = {}) => {
  const years = new Map<number, TaxYear>([[2024, emptyYear()]])
  const files = new Map<string, ArrayBuffer>()
  const key = (year: number, name: string) => `${year}/${name}`
  const unavailable = (): Result<never> => err('Unavailable', 'nope', 'taxes')
  const store: TaxStore = {
    listYears: async () => ok([...years.keys()].sort((a, b) => b - a)),
    loadYear: async year => ok({ value: years.get(year) ?? { items: [] }, revision: 'r' }),
    saveYear: async (year, value) => {
      if (failing.saveYear) return unavailable()
      years.set(year, value)
      return ok(undefined)
    },
    deleteYear: async year => {
      years.delete(year)
      return ok(undefined)
    },
    loadTemplates: async () => ok({ value: [], revision: 'r' }),
    saveTemplates: async () => ok(undefined),
    listFiles: async year =>
      failing.listFiles
        ? unavailable()
        : ok([...files.keys()].filter(k => k.startsWith(`${year}/`)).map(k => k.slice(`${year}/`.length))),
    writeFile: async (year, name, data) => {
      if (failing.writeFile) return unavailable()
      files.set(key(year, name), data)
      return ok(undefined)
    },
    readFile: async (year, name) => ok(files.get(key(year, name)) ?? null),
    deleteFile: async (year, name) => {
      files.delete(key(year, name))
      return ok(undefined)
    },
  }
  const api = createTaxesApi({
    store,
    ids: { numeric: () => 1, unique: (prefix = '') => `${prefix}id` },
    clock: { now: () => new Date('2025-06-01T10:00:00.000Z') },
  })
  return { api, years, files }
}

const upload = (api: ReturnType<typeof fakeStore>['api'], name = 'w2.pdf', size = 4, extra = {}) =>
  api.putDocument({
    year: 2024,
    itemId: 'i1',
    owner: 'primary',
    label: 'W-2',
    file: { name, bytes: bytes(size) },
    ...extra,
  })

describe('createTaxesApi: documents', () => {
  it('writes the bytes, then lists the document on its item', async () => {
    const { api, years, files } = fakeStore()
    const result = await upload(api)
    expect(result).toEqual({
      ok: true,
      value: {
        id: 'fid',
        name: 'w2.pdf',
        content: undefined,
        storedName: 'w2.pdf',
        ext: 'pdf',
        uploadedAt: '2025-06-01T10:00:00.000Z',
      },
    })
    expect(files.has('2024/w2.pdf')).toBe(true)
    expect(years.get(2024)?.items[0].files).toHaveLength(1)
  })

  it('gives a second document of the same name a (2) suffix, then (3)', async () => {
    const { api } = fakeStore()
    await upload(api)
    const second = await upload(api)
    const third = await upload(api)
    expect(second.ok && second.value.storedName).toBe('w2 (2).pdf')
    expect(third.ok && third.value.storedName).toBe('w2 (3).pdf')
  })

  it('names the document Owner_Label.ext when an owner name is given', async () => {
    const { api } = fakeStore()
    const named = await upload(api, 'scan.PDF', 4, { ownerName: 'Alex' })
    expect(named.ok && named.value.name).toBe('Alex_W-2.PDF')
    const joint = await upload(api, 'scan.pdf', 4, { ownerName: 'Alex', owner: 'joint' })
    expect(joint.ok && joint.value.name).toBe('Joint_W-2.pdf')
  })

  it('keeps an id the caller supplies', async () => {
    const { api } = fakeStore()
    const result = await upload(api, 'a.pdf', 4, { id: 'mine' })
    expect(result.ok && result.value.id).toBe('mine')
  })

  it('accepts exactly 10 MB and rejects one byte more, without writing anything', async () => {
    const { api, files } = fakeStore()
    expect((await upload(api, 'ok.pdf', 10 * 1024 * 1024)).ok).toBe(true)
    files.clear()
    const big = await upload(api, 'big.pdf', 10 * 1024 * 1024 + 1)
    expect(!big.ok && big.error.code).toBe('Validation')
    expect(files.size).toBe(0)
  })

  it('answers NotFound, leaving no bytes behind, when the item is not in the year', async () => {
    const { api, files } = fakeStore()
    const result = await upload(api, 'a.pdf', 4, {}).then(() =>
      api.putDocument({
        year: 2024,
        itemId: 'ghost',
        owner: 'primary',
        label: 'x',
        file: { name: 'b.pdf', bytes: bytes(1) },
      }),
    )
    expect(!result.ok && result.error.code).toBe('NotFound')
    expect([...files.keys()]).toEqual(['2024/a.pdf'])
  })

  it('returns the error and changes nothing when the bytes cannot be written', async () => {
    const { api, years } = fakeStore({ writeFile: true })
    const result = await upload(api)
    expect(!result.ok && result.error.code).toBe('Unavailable')
    expect(years.get(2024)?.items[0].files).toHaveLength(0)
  })

  it('returns the error when the existing files cannot be listed', async () => {
    const { api, files } = fakeStore({ listFiles: true })
    expect((await upload(api)).ok).toBe(false)
    expect(files.size).toBe(0)
  })

  it('deletes the orphan bytes and returns the error when the metadata cannot be written', async () => {
    const { api, files, years } = fakeStore({ saveYear: true })
    const result = await upload(api)
    expect(!result.ok && result.error.code).toBe('Unavailable')
    expect(files.size).toBe(0)
    expect(years.get(2024)?.items[0].files).toHaveLength(0)
  })

  it('reads a document back by its stored name, falling back to its name', async () => {
    const { api } = fakeStore()
    const stored = await upload(api, 'a.pdf')
    if (!stored.ok) throw new Error('upload failed')
    const read = await api.readDocument(2024, stored.value)
    expect(read.ok && read.value?.byteLength).toBe(4)
    const legacy = await api.readDocument(2024, { ...stored.value, storedName: undefined })
    expect(legacy.ok && legacy.value?.byteLength).toBe(4)
  })

  it('removes the metadata first, then the bytes', async () => {
    const { api, files, years } = fakeStore()
    const stored = await upload(api)
    if (!stored.ok) throw new Error('upload failed')
    expect((await api.removeDocument(2024, 'i1', stored.value.id)).ok).toBe(true)
    expect(years.get(2024)?.items[0].files).toHaveLength(0)
    expect(files.size).toBe(0)
  })

  it('keeps the bytes when the metadata cannot be saved', async () => {
    const { api, files } = fakeStore()
    const stored = await upload(api)
    if (!stored.ok) throw new Error('upload failed')
    const failing = fakeStore({ saveYear: true })
    failing.years.set(2024, {
      items: [{ ...emptyYear().items[0], files: [stored.value] }],
    })
    failing.files.set('2024/w2.pdf', bytes(4))
    const result = await failing.api.removeDocument(2024, 'i1', stored.value.id)
    expect(result.ok).toBe(false)
    expect(failing.files.size).toBe(1)
    expect(files.size).toBe(1)
  })

  it('answers NotFound for a document the year does not list', async () => {
    const { api } = fakeStore()
    const result = await api.removeDocument(2024, 'i1', 'nope')
    expect(!result.ok && result.error.code).toBe('NotFound')
  })
})

describe('createTaxesApi: ids', () => {
  it('counts up from the clock so ids in the same millisecond differ', () => {
    const { api } = fakeStore()
    const start = new Date('2025-06-01T10:00:00.000Z').getTime()
    expect([api.nextId(), api.nextId()]).toEqual([String(start + 1), String(start + 2)])
  })
})
