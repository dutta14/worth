import type { ExpectedSchedule } from '../../api/modules/calculations'
import type { PaydownLoan } from '../../api/modules/tools'

const CREDIT_CARD_MONTHS_FALLBACK = 600

const parseMonth = (value: string) => {
  const [yearPart, monthPart] = value.split('-')
  const year = Number.parseInt(yearPart, 10)
  const month = Number.parseInt(monthPart, 10)

  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return null
  }

  return { year, month }
}

const addMonths = (value: string, offset: number) => {
  const parsed = parseMonth(value)
  if (!parsed) return value

  const totalMonths = parsed.year * 12 + (parsed.month - 1) + offset
  const nextYear = Math.floor(totalMonths / 12)
  const nextMonth = (totalMonths % 12) + 1

  return `${nextYear}-${String(nextMonth).padStart(2, '0')}`
}

/**
 * The balance expected at the end of each month from the loan's start. A fixed loan pays the standard
 * amortizing payment (principal over the term when the rate is 0); a credit card pays the entered payment for
 * its term, or up to 600 months when it has none. The schedule stops once the balance reaches 0.
 */
export const buildExpectedSchedule = (loan: PaydownLoan): ExpectedSchedule => {
  const monthlyRate = loan.annualRate / 100 / 12
  let monthlyPayment: number

  if (loan.type === 'credit-card') {
    monthlyPayment = loan.monthlyPayment ?? 0
  } else {
    monthlyPayment =
      monthlyRate === 0
        ? loan.principal / loan.termMonths
        : (loan.principal * (monthlyRate * (1 + monthlyRate) ** loan.termMonths)) /
          ((1 + monthlyRate) ** loan.termMonths - 1)
  }

  const maxMonths = loan.type === 'credit-card' ? loan.termMonths || CREDIT_CARD_MONTHS_FALLBACK : loan.termMonths
  const schedule = new Map<string, number>()
  let balance = loan.principal
  schedule.set(loan.startDate, Number(balance.toFixed(2)))

  for (let monthIndex = 1; monthIndex <= maxMonths; monthIndex += 1) {
    balance = balance * (1 + monthlyRate) - monthlyPayment
    balance = Math.max(0, Number(balance.toFixed(2)))
    schedule.set(addMonths(loan.startDate, monthIndex), balance)
    if (balance <= 0) break
  }

  return schedule
}
