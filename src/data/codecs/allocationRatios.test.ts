import { describe, expect, it } from 'vitest'
import { openVault } from '../../test/golden/vault'
import { MemoryFileStore } from '../../utils/memoryFileStore'
import { FileStoreAdapter } from '../storage/adapters/fileStoreAdapter'
import { createAllocationRatiosRepository } from '../repositories/tools'
import { DecodeError } from '../repositories/fileValueRepository'
import { allocationRatiosCodec } from './allocationRatios'

describe('allocationRatiosCodec', () => {
  it('reads a missing file as no ratios', () => {
    expect(allocationRatiosCodec.decode(undefined).known).toEqual([])
  })

  it('rejects JSON that is not an array', () => {
    expect(() => allocationRatiosCodec.decode({})).toThrow(DecodeError)
  })

  it.each(['legacy-v0', 'legacy-v0-unknown-fields'])(
    'decodes then encodes the %s allocation.json to the identical bytes',
    async vault => {
      const text = await openVault(vault).readJSON<unknown>('allocation.json', null)
      const { known, extra } = allocationRatiosCodec.decode(text)
      expect(JSON.stringify(allocationRatiosCodec.encode(known, extra), null, 2)).toBe(JSON.stringify(text, null, 2))
    },
  )

  it('writes a field this version does not know back with its ratio', () => {
    const { known, extra } = allocationRatiosCodec.decode([{ id: 'a', name: 'R', scope: 'fi', groups: [], future: 1 }])
    expect(JSON.stringify(known)).not.toContain('future')
    expect(allocationRatiosCodec.encode([{ ...known[0], name: 'R2' }], extra)).toEqual([
      { id: 'a', name: 'R2', scope: 'fi', groups: [], future: 1 },
    ])
  })
})

describe('allocation ratios repository', () => {
  const setup = () => {
    const store = new MemoryFileStore()
    const events: unknown[] = []
    const repo = createAllocationRatiosRepository({
      storage: new FileStoreAdapter(store),
      emit: e => events.push(e),
    })
    return { store, repo, events }
  }

  it('reads an empty vault as no ratios', async () => {
    const { repo } = setup()
    const read = await repo.load()
    expect(read.ok && read.value.value).toEqual([])
  })

  it('writes the ratios to allocation.json and announces the change to tools', async () => {
    const { store, repo, events } = setup()
    const ratios = [{ id: 'a', name: 'R1', scope: 'fi' as const, groups: [] }]
    const saved = await repo.save(ratios)
    expect(saved.ok).toBe(true)
    expect(await store.readJSON('allocation.json', [])).toEqual(ratios)
    expect(events).toEqual([expect.objectContaining({ module: 'tools', scope: 'allocationRatios', cause: 'local' })])
  })

  it('reads a corrupt file as an error and does not overwrite it', async () => {
    const { store, repo } = setup()
    await store.writeCSV('allocation.json', [['broken{']])
    const read = await repo.load()
    expect(read.ok).toBe(false)
    const saved = await repo.save([])
    expect(saved.ok).toBe(false)
    expect(await store.exists('allocation.json')).toBe(true)
  })
})
