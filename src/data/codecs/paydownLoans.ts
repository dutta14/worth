import type { PaydownLoan } from '../../api/modules/tools'
import { DecodeError } from '../repositories/fileValueRepository'
import type { ValueCodec } from '../repositories/fileValueRepository'
import { joinList, keysOf, splitList } from './extra'
import type { ListExtra } from './extra'

const KNOWN = keysOf<PaydownLoan>({
  id: true,
  type: true,
  name: true,
  principal: true,
  annualRate: true,
  termMonths: true,
  startDate: true,
  linkedAccountId: true,
  monthlyPayment: true,
})

/** paydown-loans.json is an array of loans. Fields of a loan this version does not know are kept aside (by loan id). */
export const paydownLoansCodec: ValueCodec<readonly PaydownLoan[], ListExtra | undefined> = {
  decode: raw => {
    if (raw === undefined) return { known: [], extra: undefined }
    if (!Array.isArray(raw)) throw new DecodeError('paydown-loans.json must hold an array')
    return splitList<PaydownLoan>(raw, KNOWN)
  },
  encode: (value, extra) => joinList(value, extra),
}
