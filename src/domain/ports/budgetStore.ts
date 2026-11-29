import type {
  BudgetConfigData,
  BudgetStore as BudgetData,
  BudgetSummary,
  BudgetTargetsFile,
  CategoryRule,
  SavedFormat,
} from '../../api/modules/budget'
import type { Result } from '../../api/result'
import type { SaveOptions, Snapshot } from '../../api/types'

export type { BudgetData }

export interface BudgetStore {
  loadConfig(): Promise<Result<Snapshot<BudgetConfigData>>>
  saveConfig(c: BudgetConfigData, o?: SaveOptions): Promise<Result<void>>
  loadTargets(): Promise<Result<Snapshot<BudgetTargetsFile>>>
  saveTargets(t: BudgetTargetsFile, o?: SaveOptions): Promise<Result<void>>
  loadFormats(): Promise<Result<Snapshot<readonly SavedFormat[]>>>
  saveFormats(f: readonly SavedFormat[], o?: SaveOptions): Promise<Result<void>>
  loadRules(): Promise<Result<Snapshot<readonly CategoryRule[]>>>
  saveRules(r: readonly CategoryRule[], o?: SaveOptions): Promise<Result<void>>
  loadSummary(): Promise<Result<BudgetSummary | null>>
  saveSummary(s: BudgetSummary): Promise<Result<void>>
}
