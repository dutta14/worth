import type { DataErrorCode, DomainApi } from '../index'

/*
 * Domain API conformance (design 11.1). A scenario is plain data, so another language can run the same files.
 * The vocabulary is deliberately small and fixed:
 *   { call: 'module.method', args? }   calls a method (dotted path, e.g. 'budget.import.loadFormats')
 *   { expect: {...} }                  checks the result of the previous call
 *   { expectFiles: {...} }             checks which vault files exist afterwards
 * `args` is spread when it is an array and passed as the single argument otherwise.
 */

export interface ExpectStep {
  ok?: boolean
  code?: DataErrorCode
  /** Dotted path into the call result, e.g. 'value.value' for the payload of a Result<Snapshot<T>>. */
  at?: string
  equals?: unknown
  minLength?: number
}

export type Step =
  { call: string; args?: unknown } | { expect: ExpectStep } | { expectFiles: { present?: string[]; absent?: string[] } }

export interface Scenario {
  name: string
  /** Fixture vault under fixtures/vaults. */
  vault: string
  /** Why the scenario cannot run yet, e.g. 'M4'. A skipped scenario is reported, not executed. */
  skip?: string
  steps: Step[]
}

export interface ScenarioHarness {
  api: DomainApi
  /** Required only by scenarios that use expectFiles. */
  fileExists?: (path: string) => Promise<boolean>
}

export type HarnessFactory = (vault: string) => Promise<ScenarioHarness>

export interface ScenarioResult {
  name: string
  status: 'passed' | 'failed' | 'skipped'
  failures: string[]
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

const deepEqual = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, i) => deepEqual(item, b[i]))
  }
  if (!isRecord(a) || !isRecord(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(key => key in b && deepEqual(a[key], b[key]))
}

const readPath = (root: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((node, key) => (isRecord(node) ? node[key] : undefined), root)

const callPath = async (api: DomainApi, path: string, args: unknown): Promise<unknown> => {
  const segments = path.split('.')
  const method = segments.pop() as string
  const owner = segments.length > 0 ? readPath(api, segments.join('.')) : api
  const fn = isRecord(owner) || typeof owner === 'function' ? (owner as Record<string, unknown>)[method] : undefined
  if (typeof fn !== 'function') throw new Error(`no such method: ${path}`)
  const list = args === undefined ? [] : Array.isArray(args) ? args : [args]
  return fn.apply(owner, list)
}

const checkExpect = (expect: ExpectStep, result: unknown): string[] => {
  const failures: string[] = []
  const isResult = isRecord(result) && typeof result.ok === 'boolean'
  if (expect.ok !== undefined) {
    const ok = isResult ? result.ok : true
    if (ok !== expect.ok) failures.push(`expected ok=${expect.ok}, got ok=${ok}`)
  }
  if (expect.code !== undefined) {
    const code = isResult ? readPath(result, 'error.code') : undefined
    if (code !== expect.code) failures.push(`expected error code ${expect.code}, got ${String(code)}`)
  }
  if (expect.at !== undefined) {
    const actual = readPath(result, expect.at)
    if (expect.equals !== undefined && !deepEqual(actual, expect.equals)) {
      failures.push(`expected ${expect.at} to equal ${JSON.stringify(expect.equals)}, got ${JSON.stringify(actual)}`)
    }
    if (expect.minLength !== undefined && !(Array.isArray(actual) && actual.length >= expect.minLength)) {
      failures.push(`expected ${expect.at} to be a list of at least ${expect.minLength}`)
    }
  } else if (expect.equals !== undefined && !deepEqual(result, expect.equals)) {
    failures.push(`expected result to equal ${JSON.stringify(expect.equals)}, got ${JSON.stringify(result)}`)
  }
  return failures
}

export const runScenario = async (scenario: Scenario, factory: HarnessFactory): Promise<ScenarioResult> => {
  if (scenario.skip) return { name: scenario.name, status: 'skipped', failures: [] }
  const failures: string[] = []
  const harness = await factory(scenario.vault)
  let last: unknown

  for (const [index, step] of scenario.steps.entries()) {
    const label = `step ${index + 1}`
    try {
      if ('call' in step) {
        last = await callPath(harness.api, step.call, step.args)
      } else if ('expect' in step) {
        failures.push(...checkExpect(step.expect, last).map(f => `${label}: ${f}`))
      } else {
        const { present = [], absent = [] } = step.expectFiles
        if (!harness.fileExists) throw new Error('this harness cannot check files')
        for (const path of present) {
          if (!(await harness.fileExists(path))) failures.push(`${label}: expected ${path} to exist`)
        }
        for (const path of absent) {
          if (await harness.fileExists(path)) failures.push(`${label}: expected ${path} to be absent`)
        }
      }
    } catch (cause) {
      failures.push(`${label}: ${cause instanceof Error ? cause.message : String(cause)}`)
    }
  }
  return { name: scenario.name, status: failures.length === 0 ? 'passed' : 'failed', failures }
}
