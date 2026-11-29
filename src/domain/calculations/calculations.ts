import type { CalculationsApi } from '../../api/modules/calculations'
import { calculateFI } from './fiCalculations'
import { delta } from './savingsCalc'

/** The pure calculations the Tools screens use. Members that need stored data are added with their module. */
export const createToolsCalculations = (): Pick<CalculationsApi, 'fiProjection' | 'yoyDelta'> => ({
  fiProjection: calculateFI,
  yoyDelta: delta,
})
