import { describe, expect, it } from 'vitest'
import type { ChangeEvent } from '../../api/events'
import type { TaxTemplate, TaxYear } from '../../api/modules/taxes'
import { MemoryFileStore } from '../../utils/memoryFileStore'
import { diffFiles, openVault, snapshotFiles } from '../../test/golden/vault'
import { FileStoreAdapter } from '../storage/adapters/fileStoreAdapter'
import { createTaxesRepository } from './taxes'

const setup = (store: MemoryFileStore = new MemoryFileStore()) => {
  const events: ChangeEvent[] = []
  const repo = createTaxesRepository({ storage: new FileStoreAdapter(store), emit: e => events.push(e) })
  return { store, repo, events }
}

const bytes = (...values: number[]) => new Uint8Array(values).buffer as ArrayBuffer

const year: TaxYear = {
  items: [
    {
      id: 'i1',
      label: 'W-2',
      owner: 'primary',
      category: 'paystub',
      accountIds: [],
      files: [{ id: 'f1', name: 'W-2.pdf', content: undefined, ext: 'pdf', uploadedAt: '2024-01-01' }],
    },
  ],
}

describe('taxes repository: years', () => {
  it('writes and reads a single year, announcing the change', async () => {
    const { repo, events } = setup()
    expect((await repo.saveYear(2024, year)).ok).toBe(true)
    const loaded = await repo.loadYear(2024)
    expect(loaded.ok && loaded.value.value).toEqual(year)
    expect(events).toMatchObject([{ module: 'taxes', scope: '2024', cause: 'local' }])
  })

  it('reads a missing year as an empty year', async () => {
    const loaded = await setup().repo.loadYear(1999)
    expect(loaded.ok && loaded.value.value).toEqual({ items: [] })
  })

  it('reads a file with the wrong shape as an empty year', async () => {
    const store = new MemoryFileStore()
    await store.writeJSON('taxes/2024.json', { nope: true })
    const loaded = await setup(store).repo.loadYear(2024)
    expect(loaded.ok && loaded.value.value).toEqual({ items: [] })
  })

  it('lists years newest first and ignores templates and other files', async () => {
    const { repo, store } = setup()
    await repo.saveYear(2023, year)
    await repo.saveYear(2024, year)
    await repo.saveTemplates([])
    await store.writeBinary('taxes/notes.txt', bytes(1))
    const years = await repo.listYears()
    expect(years.ok && years.value).toEqual([2024, 2023])
  })

  it('does not overwrite a year file that cannot be parsed', async () => {
    const store = new MemoryFileStore()
    await store.writeCSV('taxes/2024.json', [['{broken']])
    const { repo } = setup(store)
    const loaded = await repo.loadYear(2024)
    expect(!loaded.ok && loaded.error.code).toBe('Corrupt')
    const saved = await repo.saveYear(2024, year)
    expect(saved.ok).toBe(false)
  })

  it('deletes the documents the year lists, then the year file', async () => {
    const { repo, store } = setup()
    await repo.saveYear(2024, year)
    await repo.writeFile(2024, 'W-2.pdf', bytes(1))
    await repo.writeFile(2024, 'unlisted.pdf', bytes(2))
    expect((await repo.deleteYear(2024)).ok).toBe(true)
    expect(await store.exists('taxes/2024.json')).toBe(false)
    expect(await store.exists('taxes/2024/files/W-2.pdf')).toBe(false)
    expect(await store.exists('taxes/2024/files/unlisted.pdf')).toBe(true)
  })

  it('deletes a document by its storedName rather than its display name', async () => {
    const { repo, store } = setup()
    const stored: TaxYear = {
      items: [{ ...year.items[0], files: [{ ...year.items[0].files[0], name: 'Alex_W-2.pdf', storedName: 's.pdf' }] }],
    }
    await repo.saveYear(2024, stored)
    await repo.writeFile(2024, 's.pdf', bytes(1))
    await repo.deleteYear(2024)
    expect(await store.exists('taxes/2024/files/s.pdf')).toBe(false)
  })

  it('keeps the year file when a document cannot be deleted', async () => {
    const { repo, store } = setup()
    await repo.saveYear(2024, year)
    await repo.writeFile(2024, 'W-2.pdf', bytes(1))
    const real = store.delete.bind(store)
    store.delete = async (path: string) => {
      if (path.endsWith('W-2.pdf')) throw new Error('disk gone')
      return real(path)
    }
    const result = await repo.deleteYear(2024)
    expect(result.ok).toBe(false)
    expect(await store.exists('taxes/2024.json')).toBe(true)
  })
})

describe('taxes repository: templates', () => {
  const templates: TaxTemplate[] = [
    { id: '1', name: 'Standard', items: [{ label: 'W-2', owner: 'primary', category: 'paystub' }] },
  ]

  it('reads no file as no templates', async () => {
    const loaded = await setup().repo.loadTemplates()
    expect(loaded.ok && loaded.value.value).toEqual([])
  })

  it('returns the templates written to taxes/templates.json', async () => {
    const { repo, store } = setup()
    await repo.saveTemplates(templates)
    expect(await store.readJSON('taxes/templates.json', null)).toEqual(templates)
    const loaded = await repo.loadTemplates()
    expect(loaded.ok && loaded.value.value[0].items[0].label).toBe('W-2')
  })

  it('overwrites the existing templates', async () => {
    const { repo, store } = setup()
    await repo.saveTemplates(templates)
    await repo.saveTemplates([{ id: '2', name: 'Second', items: [] }])
    expect(await store.readJSON<TaxTemplate[]>('taxes/templates.json', [])).toMatchObject([{ name: 'Second' }])
  })

  it('reads a file that is not a list as no templates', async () => {
    const store = new MemoryFileStore()
    await store.writeJSON('taxes/templates.json', { nope: true })
    const loaded = await setup(store).repo.loadTemplates()
    expect(loaded.ok && loaded.value.value).toEqual([])
  })

  it('reports a templates file that cannot be parsed as corrupt', async () => {
    const store = new MemoryFileStore()
    await store.writeCSV('taxes/templates.json', [['{broken']])
    const loaded = await setup(store).repo.loadTemplates()
    expect(!loaded.ok && loaded.error.code).toBe('Corrupt')
  })
})

describe('taxes repository: documents', () => {
  it('round trips bytes, including a csv named document, and lists them', async () => {
    const { repo } = setup()
    expect((await repo.writeFile(2024, 'statement.csv', bytes(0, 255, 10, 13))).ok).toBe(true)
    const read = await repo.readFile(2024, 'statement.csv')
    expect(read.ok && Array.from(new Uint8Array(read.value as ArrayBuffer))).toEqual([0, 255, 10, 13])
    const names = await repo.listFiles(2024)
    expect(names.ok && names.value).toEqual(['statement.csv'])
  })

  it('reads a missing document as null', async () => {
    const read = await setup().repo.readFile(2024, 'nope.pdf')
    expect(read.ok && read.value).toBeNull()
  })

  it('deletes a document', async () => {
    const { repo, store } = setup()
    await repo.writeFile(2024, 'a.pdf', bytes(1))
    expect((await repo.deleteFile(2024, 'a.pdf')).ok).toBe(true)
    expect(await store.exists('taxes/2024/files/a.pdf')).toBe(false)
  })

  it('answers with an error when the store cannot write', async () => {
    const { repo, store } = setup()
    store.writeBinary = async () => {
      throw new Error('disk full')
    }
    const result = await repo.writeFile(2024, 'a.pdf', bytes(1))
    expect(!result.ok && result.error.module).toBe('taxes')
  })
})

describe('taxes repository: legacy-v0 vault', () => {
  it('reads every year, the templates and the stored document without touching the files', async () => {
    const store = openVault('legacy-v0')
    const before = snapshotFiles(store)
    const { repo } = setup(store)
    const years = await repo.listYears()
    expect(years.ok && years.value).toEqual([2026, 2025])
    const templates = await repo.loadTemplates()
    expect(templates.ok && templates.value.value.length).toBeGreaterThan(0)
    expect(await store.exists('taxes/2024/files/w2-primary.pdf')).toBe(true)
    expect(diffFiles(before, snapshotFiles(store))).toEqual([])
  })

  it('rewrites every year and the templates byte for byte', async () => {
    const store = openVault('legacy-v0')
    const before = snapshotFiles(store)
    const { repo } = setup(store)
    const years = await repo.listYears()
    for (const y of years.ok ? years.value : []) {
      const loaded = await repo.loadYear(y)
      if (loaded.ok) await repo.saveYear(y, loaded.value.value)
    }
    const templates = await repo.loadTemplates()
    if (templates.ok) await repo.saveTemplates(templates.value.value)
    expect(diffFiles(before, snapshotFiles(store))).toEqual([])
  })
})
