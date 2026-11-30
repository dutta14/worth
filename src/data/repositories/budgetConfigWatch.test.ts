import { describe, expect, it, vi } from 'vitest'
import type { ChangeEvent } from '../../api/events'
import { watchBudgetConfigFile } from './budgetConfigWatch'

describe('watchBudgetConfigFile', () => {
  it('reports a write of the category config file as an external change of the config and the transactions', () => {
    const events: ChangeEvent[] = []
    let fire = () => {}
    const watch = vi.fn((_path: string, cb: () => void) => {
      fire = cb
      return () => {}
    })
    watchBudgetConfigFile({ watch }, event => events.push(event))
    fire()

    expect(watch).toHaveBeenCalledWith('budget/categories.json', expect.any(Function))
    expect(events.map(e => [e.module, e.scope, e.cause])).toEqual([
      ['budget', 'categories', 'external'],
      ['transactions', undefined, 'external'],
    ])
  })

  it('gives each report its own revision', () => {
    const revisions: string[] = []
    let fire = () => {}
    watchBudgetConfigFile(
      {
        watch: (_path, cb) => {
          fire = cb
          return () => {}
        },
      },
      event => revisions.push(event.revision),
    )
    fire()
    fire()
    expect(new Set(revisions).size).toBe(2)
  })

  it('stops watching when stopped', () => {
    const stop = vi.fn()
    watchBudgetConfigFile({ watch: () => stop }, vi.fn())()
    expect(stop).toHaveBeenCalledTimes(1)
  })

  it('does nothing on storage that cannot watch', () => {
    expect(() => watchBudgetConfigFile({}, vi.fn())()).not.toThrow()
  })
})
