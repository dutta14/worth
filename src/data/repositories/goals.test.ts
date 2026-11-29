import { describe, expect, it, vi } from 'vitest'
import type { ChangeEvent } from '../../api/events'
import type { FinancialGoal, GwGoal } from '../../api/modules/goals'
import { MemoryFileStore } from '../../utils/memoryFileStore'
import { snapshotFiles } from '../../test/golden/vault'
import { FileStoreAdapter } from '../storage/adapters/fileStoreAdapter'
import { createGoalsRepository } from './goals'

const goal = (id: number, goalName = `Goal ${id}`) => ({ id, goalName, fiGoal: 1 }) as unknown as FinancialGoal
const gw = (id: number, fiGoalId = 1) => ({ id, fiGoalId, label: `GW ${id}` }) as unknown as GwGoal

const setup = (store: MemoryFileStore = new MemoryFileStore()) => {
  const events: ChangeEvent[] = []
  const repo = createGoalsRepository({ storage: new FileStoreAdapter(store), emit: e => events.push(e) })
  return { store, repo, events }
}

const read = (store: MemoryFileStore) => store.readJSON<Record<string, unknown>>('goals.json', {})

describe('goals repository', () => {
  it('reads a missing file as two empty halves', async () => {
    const result = await setup().repo.load()
    expect(result.ok && result.value.value).toEqual({ financialGoals: [], gwGoals: [] })
  })

  it('migrates legacy field names on load, without touching the file', async () => {
    const store = new MemoryFileStore()
    await store.writeJSON('goals.json', {
      financialGoals: [{ id: 1, planName: 'Old' }],
      gwGoals: [{ id: 2, fiPlanId: 1 }],
    })
    const before = snapshotFiles(store)
    const result = await setup(store).repo.load()
    expect(result.ok && result.value.value.financialGoals[0]).toMatchObject({ goalName: 'Old' })
    expect(result.ok && result.value.value.gwGoals[0]).toMatchObject({ fiGoalId: 1 })
    expect(snapshotFiles(store)).toEqual(before)
  })

  it('saves one half and keeps the other, announcing the change', async () => {
    const { repo, store, events } = setup()
    await store.writeJSON('goals.json', { financialGoals: [goal(1)], gwGoals: [gw(10)] })
    const result = await repo.savePart('financial', [goal(2)])
    expect(result.ok).toBe(true)
    expect(await read(store)).toEqual({ financialGoals: [goal(2)], gwGoals: [gw(10)] })
    expect(events).toMatchObject([{ module: 'goals', cause: 'local' }])
  })

  it('writes the half that is not being saved back as it was read, not migrated', async () => {
    const { repo, store } = setup()
    await store.writeJSON('goals.json', {
      financialGoals: [{ id: 1, planName: 'Old' }],
      gwGoals: [{ id: 2, fiPlanId: 1 }],
    })
    await repo.savePart('financial', [goal(3)])
    expect(await read(store)).toEqual({ financialGoals: [goal(3)], gwGoals: [{ id: 2, fiPlanId: 1 }] })
  })

  it('migrates the half that is being saved', async () => {
    const { repo, store } = setup()
    await repo.savePart('financial', [{ id: 1, planName: 'Old' }])
    expect(((await read(store)).financialGoals as Record<string, unknown>[])[0]).toEqual({ id: 1, goalName: 'Old' })
  })

  it('keeps both parts when two are saved at the same time', async () => {
    const { repo, store } = setup()
    await Promise.all([repo.savePart('financial', [goal(1), goal(2)]), repo.savePart('gw', [gw(10), gw(11)])])
    expect(await read(store)).toEqual({ financialGoals: [goal(1), goal(2)], gwGoals: [gw(10), gw(11)] })
  })

  it('keeps both parts when many saves interleave, ending with the last of each', async () => {
    const { repo, store } = setup()
    const saves: Promise<unknown>[] = []
    for (let i = 1; i <= 5; i++) {
      saves.push(repo.savePart('financial', [goal(i)]))
      saves.push(repo.savePart('gw', [gw(i * 10)]))
    }
    await Promise.all(saves)
    expect(await read(store)).toEqual({ financialGoals: [goal(5)], gwGoals: [gw(50)] })
  })

  it('keeps accepting saves after one failed', async () => {
    const { repo, store } = setup()
    const write = vi.spyOn(store, 'writeJSON').mockRejectedValueOnce(new Error('disk full'))
    const failed = await repo.savePart('financial', [goal(1)])
    expect(failed.ok).toBe(false)
    write.mockRestore()
    expect((await repo.savePart('financial', [goal(2)])).ok).toBe(true)
    expect((await read(store)).financialGoals).toEqual([goal(2)])
  })

  it('drops an unknown top-level key when it writes, as the old writer did', async () => {
    const { repo, store } = setup()
    await store.writeJSON('goals.json', { financialGoals: [], gwGoals: [], extra: 1 })
    await repo.savePart('gw', [])
    expect(Object.keys(await read(store))).toEqual(['financialGoals', 'gwGoals'])
  })

  it('does not overwrite a file that cannot be read', async () => {
    const store = new MemoryFileStore()
    ;(store as unknown as { files: Map<string, string> }).files.set('goals.json', '{not json')
    const { repo } = setup(store)
    const before = snapshotFiles(store).get('goals.json')
    const saved = await repo.savePart('gw', [gw(1)])
    expect(!saved.ok && saved.error.code).toBe('Unavailable')
    expect(snapshotFiles(store).get('goals.json')).toBe(before)
  })

  it('reports a change made outside the repository once it is watching', async () => {
    const { repo, store, events } = setup()
    const stop = repo.watch()
    await store.writeJSON('goals.json', { financialGoals: [goal(1)], gwGoals: [] })
    await new Promise(resolve => setTimeout(resolve, 0))
    stop()
    expect(events).toMatchObject([{ module: 'goals', cause: 'external' }])
  })
})
