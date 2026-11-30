import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { compose } from '../../app/compose'
import { createPreferenceStore } from '../../platform/preferenceStore'
import { createIdGenerator } from '../../platform/idGenerator'
import { systemClock } from '../../platform/clock'
import type { FileStore } from '../../data/storage/fileStore'
import { openBrowserVault, openVault } from '../../test/golden/vault'
import { err, ok } from '../result'
import type { DomainApi } from '../index'
import { runScenario, type HarnessFactory, type Scenario } from './run'

const fakeApi = (): DomainApi => {
  const api = {
    accounts: {
      list: async () => ok({ value: [{ id: 1 }, { id: 2 }], revision: 'r1' }),
      broken: async () => err('Corrupt', 'bad file'),
      echo: async (...args: unknown[]) => ok(args),
    },
    budget: { import: { loadFormats: async () => ok([]) } },
  }
  return api as unknown as DomainApi
}

const factory =
  (files: string[] = []): HarnessFactory =>
  async () => ({ api: fakeApi(), fileExists: async p => files.includes(p) })

const scenario = (steps: Scenario['steps'], extra: Partial<Scenario> = {}): Scenario => ({
  name: 's',
  vault: 'legacy-v0',
  steps,
  ...extra,
})

describe('runScenario', () => {
  it('passes when every expectation holds', async () => {
    const result = await runScenario(
      scenario([
        { call: 'accounts.list' },
        { expect: { ok: true } },
        { expect: { at: 'value.value', minLength: 2 } },
        { expect: { at: 'value.revision', equals: 'r1' } },
        { call: 'budget.import.loadFormats' },
        { expect: { ok: true } },
      ]),
      factory(),
    )
    expect(result).toEqual({ name: 's', status: 'passed', failures: [] })
  })

  it('reports error code and ok mismatches', async () => {
    const result = await runScenario(
      scenario([{ call: 'accounts.broken' }, { expect: { ok: true } }, { expect: { code: 'NotFound' } }]),
      factory(),
    )
    expect(result.status).toBe('failed')
    expect(result.failures).toEqual([
      'step 2: expected ok=true, got ok=false',
      'step 3: expected error code NotFound, got Corrupt',
    ])
  })

  it('accepts the expected error code', async () => {
    const result = await runScenario(
      scenario([{ call: 'accounts.broken' }, { expect: { ok: false, code: 'Corrupt' } }]),
      factory(),
    )
    expect(result.status).toBe('passed')
  })

  it('spreads array args and passes other values as the single argument', async () => {
    const result = await runScenario(
      scenario([
        { call: 'accounts.echo', args: [1, 2] },
        { expect: { at: 'value', equals: [1, 2] } },
        { call: 'accounts.echo', args: { removeYear: 2018 } },
        { expect: { at: 'value', equals: [{ removeYear: 2018 }] } },
      ]),
      factory(),
    )
    expect(result.failures).toEqual([])
  })

  it('reports equals and minLength failures', async () => {
    const result = await runScenario(
      scenario([
        { call: 'accounts.list' },
        { expect: { at: 'value.value', minLength: 5 } },
        { expect: { at: 'value.revision', equals: 'r2' } },
        { expect: { equals: 1 } },
      ]),
      factory(),
    )
    expect(result.failures).toHaveLength(3)
  })

  it('compares nested values structurally', async () => {
    const result = await runScenario(
      scenario([
        { call: 'accounts.list' },
        { expect: { at: 'value.value', equals: [{ id: 1 }, { id: 2 }] } },
        { expect: { at: 'value.value', equals: [{ id: 1 }, { id: 3 }] } },
      ]),
      factory(),
    )
    expect(result.failures).toHaveLength(1)
  })

  it('checks which files exist', async () => {
    const result = await runScenario(
      scenario([{ expectFiles: { present: ['a.json', 'missing.json'], absent: ['a.json', 'b.json'] } }]),
      factory(['a.json']),
    )
    expect(result.failures).toEqual(['step 1: expected missing.json to exist', 'step 1: expected a.json to be absent'])
  })

  it('fails a file check when the harness cannot look at files', async () => {
    const result = await runScenario(scenario([{ expectFiles: { present: ['a.json'] } }]), async () => ({
      api: fakeApi(),
    }))
    expect(result.failures).toEqual(['step 1: this harness cannot check files'])
  })

  it('fails a call to a method that does not exist', async () => {
    const result = await runScenario(scenario([{ call: 'accounts.nope' }, { call: 'ghost' }]), factory())
    expect(result.failures).toEqual(['step 1: no such method: accounts.nope', 'step 2: no such method: ghost'])
  })

  it('skips a scenario without building a harness', async () => {
    const result = await runScenario(scenario([{ call: 'accounts.list' }], { skip: 'M4' }), async () => {
      throw new Error('harness must not be built')
    })
    expect(result.status).toBe('skipped')
  })
})

const SCENARIOS_DIR = path.resolve(__dirname, '../../../fixtures/scenarios')
const scenarios = fs
  .readdirSync(SCENARIOS_DIR)
  .filter(file => file.endsWith('.json'))
  .map(file => JSON.parse(fs.readFileSync(path.join(SCENARIOS_DIR, file), 'utf8')) as Scenario)

/** The implementation under test; M4 onward it is the composed API over the vault, today it is still the stub. */
const composedHarness =
  (open: (vault: string) => FileStore): HarnessFactory =>
  async vault => {
    const fileStore = open(vault)
    const api = compose({
      fileStore,
      clock: systemClock,
      ids: createIdGenerator(systemClock),
      prefs: createPreferenceStore(),
      createManifest: true,
    })
    return { api, fileExists: p => fileStore.exists(p) }
  }

/** The browser adapter debounces writes by 300 ms; a scenario runs on fake timers that are moved along until it ends. */
const runOnFakeTimers = async (s: Scenario, harness: HarnessFactory): Promise<ReturnType<typeof runScenario>> => {
  vi.useFakeTimers()
  try {
    const pending = runScenario(s, harness)
    let settled = false
    void pending.finally(() => {
      settled = true
    })
    while (!settled) await vi.advanceTimersByTimeAsync(100)
    return await pending
  } finally {
    vi.useRealTimers()
  }
}

describe('conformance scenarios (fixtures/scenarios)', () => {
  for (const s of scenarios) {
    const run = s.skip ? it.skip : it
    run(`${s.name}${s.skip ? ` [skipped until ${s.skip}]` : ''}`, async () => {
      const result = await runScenario(s, composedHarness(openVault))
      expect(result.failures).toEqual([])
    })
  }

  it('finds at least one scenario file', () => {
    expect(scenarios.length).toBeGreaterThan(0)
  })
})

/*
 * The one allowed difference between the adapters (design 7.8): a store that holds a write for a file it could not
 * read rejects it as Corrupt, where the memory store leaves the refusal to the repository (Unavailable).
 */
const HELD_WRITE_SCENARIO = 'a failed load of accounts.json disables save and leaves the file alone'
const asHeldWrite = (s: Scenario): Scenario =>
  s.name !== HELD_WRITE_SCENARIO
    ? s
    : {
        ...s,
        steps: s.steps.map(step =>
          'expect' in step && step.expect.code === 'Unavailable'
            ? { expect: { ...step.expect, code: 'Corrupt' } }
            : step,
        ),
      }

describe('conformance scenarios on the browser-folder adapter (fake directory handle)', () => {
  for (const s of scenarios) {
    const run = s.skip ? it.skip : it
    run(`${s.name}${s.skip ? ` [skipped until ${s.skip}]` : ''}`, async () => {
      const result = await runOnFakeTimers(asHeldWrite(s), composedHarness(openBrowserVault))
      expect(result.failures).toEqual([])
    })
  }
})
