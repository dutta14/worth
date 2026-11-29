import { describe, expect, it } from 'vitest'
import { computeAcquisition, leverageRatio } from './leverage'

const totals = { totalAssets: 1_000_000, totalLiabilities: 250_000, netWorth: 750_000 }

describe('leverageRatio', () => {
  it('divides assets by liabilities', () => {
    expect(leverageRatio(1_000_000, 250_000)).toBe(4)
  })

  it('is null when there are no liabilities', () => {
    expect(leverageRatio(1_000_000, 0)).toBeNull()
  })
})

describe('computeAcquisition', () => {
  it('finds the purchase that brings the ratio to the target', () => {
    const result = computeAcquisition(totals, 2, 0.2)

    expect(result).not.toBeNull()
    expect(result!.acquisitionAmount).toBeCloseTo(500_000)
    expect(result!.newRatio).toBeCloseTo(2)
    expect(result!.purchasePrice).toBeCloseTo(625_000)
    expect(result!.downPayment).toBeCloseTo(125_000)
    expect(result!.newAssets).toBeCloseTo(1_500_000)
    expect(result!.newLiabilities).toBeCloseTo(750_000)
    expect(result!.netWorth).toBe(750_000)
  })

  it('needs liabilities to start from', () => {
    expect(computeAcquisition({ ...totals, totalLiabilities: 0 }, 2, 0.2)).toBeNull()
  })

  it.each([
    ['a target of 1', 1],
    ['a target below 1', 0.5],
    ['a target equal to the current ratio', 4],
    ['a target above the current ratio', 5],
  ])('refuses %s', (_name, target) => {
    expect(computeAcquisition(totals, target, 0.2)).toBeNull()
  })

  it.each([
    ['a negative down payment', -0.1],
    ['a down payment of 100%', 1],
    ['a down payment above 100%', 1.5],
  ])('refuses %s', (_name, pct) => {
    expect(computeAcquisition(totals, 2, pct)).toBeNull()
  })

  it('accepts a down payment of 0%', () => {
    const result = computeAcquisition(totals, 2, 0)
    expect(result?.downPayment).toBe(0)
    expect(result?.purchasePrice).toBeCloseTo(500_000)
  })

  it('refuses a target that is not finite', () => {
    expect(computeAcquisition(totals, Number.NaN, 0.2)).toBeNull()
  })
})
