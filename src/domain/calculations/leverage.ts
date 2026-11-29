import type { AcquisitionResult, LeverageTotals } from '../../api/modules/calculations'

/** Assets divided by liabilities; null when there are no liabilities to divide by. */
export const leverageRatio = (totalAssets: number, totalLiabilities: number): number | null =>
  totalLiabilities > 0 ? totalAssets / totalLiabilities : null

/**
 * What to borrow and buy so the assets-to-liabilities ratio falls to `targetRatio`. The target must lie
 * between 1 and the current ratio, and the down payment is a fraction of the price in [0, 1).
 */
export const computeAcquisition = (
  { totalAssets, totalLiabilities, netWorth }: LeverageTotals,
  targetRatio: number,
  downPaymentPct: number,
): AcquisitionResult | null => {
  const currentRatio = leverageRatio(totalAssets, totalLiabilities)

  if (currentRatio === null || targetRatio <= 1 || targetRatio >= currentRatio) return null
  if (downPaymentPct < 0 || downPaymentPct >= 1) return null

  const acquisitionAmount = (totalAssets - targetRatio * totalLiabilities) / (targetRatio - 1)
  if (!Number.isFinite(acquisitionAmount) || acquisitionAmount <= 0) return null

  const purchasePrice = acquisitionAmount / (1 - downPaymentPct)
  const downPayment = purchasePrice * downPaymentPct
  const newAssets = totalAssets + acquisitionAmount
  const newLiabilities = totalLiabilities + acquisitionAmount
  const newRatio = newAssets / newLiabilities

  return { acquisitionAmount, purchasePrice, downPayment, newAssets, newLiabilities, newRatio, netWorth }
}
