import { describe, expect, it } from 'vitest'
import { err, ok, valueOr } from './result'

describe('Result helpers', () => {
  it('ok wraps a value', () => {
    expect(ok(5)).toEqual({ ok: true, value: 5 })
  })

  it('err carries the code, message and module', () => {
    expect(err('Corrupt', 'bad file', 'accounts')).toEqual({
      ok: false,
      error: { code: 'Corrupt', message: 'bad file', module: 'accounts' },
    })
  })

  it('valueOr returns the value on success and the fallback on error', () => {
    expect(valueOr(ok(1), 0)).toBe(1)
    expect(valueOr<number>(err('NotFound', 'missing'), 0)).toBe(0)
  })
})
