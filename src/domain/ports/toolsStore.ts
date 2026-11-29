import type { CustomRatio, FISim, LeverageSettings, ManualYearLog, PaydownLoan } from '../../api/modules/tools'
import type { ValueStore } from './store'

export interface ToolsStore {
  fiSimulations: ValueStore<readonly FISim[]>
  savingsOverrides: ValueStore<Record<number, ManualYearLog>>
  leverage: ValueStore<LeverageSettings>
  paydownLoans: ValueStore<readonly PaydownLoan[]>
  allocationRatios: ValueStore<readonly CustomRatio[]>
}
