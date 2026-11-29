import { describe, expect, it, vi } from 'vitest'
import { ok, err } from '../../../api/result'
import type { ValueStore } from '../../ports/store'
import { createValueApi, validateFiSimulations, validateSavingsOverrides } from './valueApi'

const storeOf = <T>(): ValueStore<T> => ({
  load: vi.fn(),
  save: vi.fn((value: T) => Promise.resolve(ok({ value, revision: 'r' }))),
})

describe('createValueApi', () => {
  it('passes a valid value on to the store', async () => {
    const store = storeOf<number[]>()

    const result = await createValueApi(store, 'tools').replace([1], { expectedRevision: 'r0' })

    expect(result.ok).toBe(true)
    expect(store.save).toHaveBeenCalledWith([1], { expectedRevision: 'r0' })
  })

  it('reads through the store', () => {
    const store = storeOf<number[]>()
    createValueApi(store, 'tools').get()
    expect(store.load).toHaveBeenCalled()
  })
})

describe('tools value validation', () => {
  it('refuses a simulation with a blank name and never calls the store', async () => {
    const store = storeOf<{ name: string }[]>()
    const api = createValueApi(store, 'tools', sims => validateFiSimulations(sims as never))

    const result = await api.replace([{ name: '  ' }])

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('Validation')
    expect(store.save).not.toHaveBeenCalled()
  })

  it('accepts named simulations', () => {
    expect(validateFiSimulations([{ name: 'Base' }] as never)).toBeNull()
  })

  it('refuses an override that is not a finite number', async () => {
    const store = storeOf<Record<number, Record<string, number>>>()
    const api = createValueApi(store, 'tools', o => validateSavingsOverrides(o as never))

    const result = await api.replace({ 2025: { savings: Number.NaN } })

    expect(result.ok).toBe(false)
    expect(store.save).not.toHaveBeenCalled()
  })

  it('refuses a key that is not a year', () => {
    expect(validateSavingsOverrides({ abc: { savings: 1 } } as never)).toMatch(/not a year/)
  })

  it('accepts finite figures under year keys', () => {
    expect(validateSavingsOverrides({ 2025: { savings: 1, taxes: -2 } })).toBeNull()
  })

  it('returns the store error unchanged', async () => {
    const store: ValueStore<number> = {
      load: vi.fn(),
      save: vi.fn(() => Promise.resolve(err('Stale', 'changed'))),
    }
    const result = await createValueApi(store, 'tools').replace(1)
    expect(result.ok).toBe(false)
  })
})
