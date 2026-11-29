import { GoalOwner, RatioGoal } from '../types'
import { useApi } from '../../../app/ApiContext'
import { useProfile } from '../../../hooks/useProfile'

export function useGoals() {
  const { calculations } = useApi()
  const { profile } = useProfile()

  const getAge = (owner: GoalOwner): number | null =>
    calculations.ageOn(owner === 'partner' ? profile.partner?.birthday : profile.birthday, new Date())

  const computeGoalPcts = (goal: RatioGoal, numGroups: number): number[] | null =>
    calculations.goalPercentages(goal, numGroups, goal.type === 'gradual' ? getAge(goal.owner) : null)

  return { profile, getAge, computeGoalPcts }
}
