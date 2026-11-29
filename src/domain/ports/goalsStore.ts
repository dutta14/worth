import type { GoalsData, GoalsPart } from '../../api/modules/goals'
import type { Result } from '../../api/result'
import type { SaveOptions, Snapshot } from '../../api/types'

export interface GoalsStore {
  load(): Promise<Result<Snapshot<GoalsData>>>
  /** Read-modify-write of one part, serialized by the repository. Replaces saveGoalsPart. */
  savePart(part: GoalsPart, value: readonly unknown[], opts?: SaveOptions): Promise<Result<Snapshot<GoalsData>>>
}
