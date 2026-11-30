import { describe, expect, it } from 'vitest'
import ts from 'typescript'
import { eventNames, listSourceFiles, readSource, type Violation } from '../test/enforcement/scan'

/** The window events that used to carry data changes between screens (design 13.4). The change feed replaced them. */
const DATA_EVENTS = new Set([
  'data-changed',
  'budget-changed',
  'tax-store-changed',
  'allocation-changed',
  'tools-changed',
  'growth-settings-changed',
  'labs-changed',
])

/**
 * The one place allowed to listen for a legacy name: e2e/annual-review.spec.ts dispatches `budget-changed` on window
 * to announce a rewrite it made behind the app's back, and e2eVault turns it into a store announcement. It only
 * runs in e2e mode.
 */
const ALLOWED = new Map<string, Set<string>>([['app/e2eVault.ts', new Set(['budget-changed'])]])

const collect = (): Violation[] =>
  listSourceFiles().flatMap(file =>
    eventNames(readSource(file))
      .filter(name => DATA_EVENTS.has(name) && !ALLOWED.get(file)?.has(name))
      .map(name => ({ file, detail: name })),
  )

const parse = (text: string): ts.SourceFile => ts.createSourceFile('x.ts', text, ts.ScriptTarget.Latest, true)

describe('data events', () => {
  it('are no longer dispatched or listened for on the window', () => {
    expect(collect()).toEqual([])
  })

  it('keeps the e2e allowance to a single listener in the composition root', () => {
    expect([...ALLOWED.keys()]).toEqual(['app/e2eVault.ts'])
    expect(eventNames(readSource('app/e2eVault.ts'))).toEqual(['budget-changed', 'budget-changed'])
  })
})

describe('eventNames', () => {
  it('finds listeners and event constructors that name an event with a literal', () => {
    const source = parse(`
      window.addEventListener('a', f)
      document.removeEventListener("b", f)
      window.dispatchEvent(new CustomEvent('c', { detail: 1 }))
      new Event(\`d\`)
    `)
    expect(eventNames(source)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('ignores names that are not literals and unrelated calls', () => {
    const source = parse(`
      window.addEventListener(name, f)
      emitter.on('a', f)
      new Map('b')
    `)
    expect(eventNames(source)).toEqual([])
  })
})
