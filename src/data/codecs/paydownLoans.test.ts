import { describe, expect, it } from 'vitest'
import { openVault } from '../../test/golden/vault'
import { DecodeError } from '../repositories/fileValueRepository'
import { paydownLoansCodec } from './paydownLoans'

describe('paydownLoansCodec', () => {
  it('reads a missing file as no loans', () => {
    expect(paydownLoansCodec.decode(undefined).known).toEqual([])
  })

  it('rejects JSON that is not an array', () => {
    expect(() => paydownLoansCodec.decode({})).toThrow(DecodeError)
  })

  it.each(['legacy-v0', 'legacy-v0-unknown-fields'])(
    'decodes then encodes the %s paydown-loans.json to the identical bytes',
    async vault => {
      const text = await openVault(vault).readJSON<unknown>('paydown-loans.json', null)
      const { known, extra } = paydownLoansCodec.decode(text)
      expect(JSON.stringify(paydownLoansCodec.encode(known, extra), null, 2)).toBe(JSON.stringify(text, null, 2))
    },
  )

  it('keeps fields this version does not know out of the value and writes them back with the loan', async () => {
    const text = await openVault('legacy-v0-unknown-fields').readJSON<unknown>('paydown-loans.json', null)
    const { known, extra } = paydownLoansCodec.decode(text)
    expect(JSON.stringify(known)).not.toContain('futureField')
    expect(JSON.stringify(paydownLoansCodec.encode(known, extra))).toContain('futureField')
  })
})
