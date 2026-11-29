import type { CustomRatio, ConstantGoal, GoalOwner, GradualGoal, RatioGoal, Scope } from '../../api/modules/tools'
import { AssetAllocation } from '../data/types'

export type { CustomRatio, ConstantGoal, GoalOwner, GradualGoal, RatioGoal, Scope }

export interface RatioPreset {
  id: string
  name: string
  scope: Scope
  groups: { label: string; classes: AssetAllocation[]; color: string }[]
}
