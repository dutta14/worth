import type { PaydownLoan } from '../../api/modules/tools'
import { DecodeError } from '../repositories/fileValueRepository'
import type { ValueCodec } from '../repositories/fileValueRepository'

/** paydown-loans.json is an array of loans. Entries pass through untouched so unknown fields survive. */
export const paydownLoansCodec: ValueCodec<readonly PaydownLoan[]> = {
  decode: raw => {
    if (raw === undefined) return []
    if (!Array.isArray(raw)) throw new DecodeError('paydown-loans.json must hold an array')
    return raw as PaydownLoan[]
  },
  encode: value => value,
}
