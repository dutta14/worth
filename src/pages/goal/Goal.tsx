import { FC, useState, useEffect, useRef } from 'react'
import { useLocation, useNavigate, Routes, Route, Navigate } from 'react-router-dom'
import { FinancialGoal } from '../../types'
import { useGoals } from '../../contexts/GoalsContext'
import { useLayout } from '../../contexts/LayoutContext'
import GoalFormModal from './components/GoalFormModal'
import GoalsSection from './components/GoalsSection'
import GoalMixer from './components/GoalMixer'
import GoalDetail from './components/GoalDetail'
import GoalActionsMenu from './components/GoalActionsMenu'
import { useFormData } from './hooks/useFormData'
import { useEditingState } from './hooks/useEditingState'
import { useGrowthSettings } from '../../hooks/useGrowthSettings'
import GrowthSettingsPanel from '../../components/GrowthSettingsPanel'
import MonthPicker from '../../components/MonthPicker'
import { useLeverageSettings } from '../../hooks/useLeverage'
import { useData } from '../../contexts/DataContext'
import { renameGoal } from '../../app/goalRules'

import FICalculator from '../tools/components/FICalculator'
import '../../styles/Goal.css'
import LeverageGoal from './components/LeverageGoal'
import PayDown from './components/PayDown'
import { getNavTitle } from '../../components/sidebarNavConfig'

const Goal: FC = () => {
  const {
    visibleGoals: goals,
    gwGoals,
    profile,
    createGoal,
    updateGoal,
    handleDeleteGoal: deleteGoal,
    handleDeleteWithUndo: onDeleteMultipleGoals,
    reorderGoals,
    handleCopyGwGoals: onCopyGwGoals,
    createGwGoal: onCreateGwGoal,
    updateGwGoal: onUpdateGwGoal,
    deleteGwGoal: onDeleteGwGoal,
  } = useGoals()
  const { handleOpenProfile: onOpenProfile } = useLayout()
  const profileBirthday = profile.birthday
  const location = useLocation()
  const navigate = useNavigate()
  const growthCtx = useGrowthSettings()
  const { allMonths } = useData()
  const { settings: leverageSettings, setSettings: setLeverageSettings } = useLeverageSettings()
  const leverageStartMonth = leverageSettings.chartStart || allMonths[0] || ''
  const subPath = location.pathname.replace('/goal', '').replace(/^\//, '') || 'plans'
  const isDetailView = /^plans\/\d+$/.test(subPath)
  const { formData, setFormData, error, setError, handleInputChange, populateFromGoal, resetForm } = useFormData()
  const { editingGoalId, stopEditing } = useEditingState()
  const [showForm, setShowForm] = useState(false)
  const [copySourceGoalId, setCopySourceGoalId] = useState<number | null>(null)
  const [mixerOpen, setMixerOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [renamingGoalId, setRenamingGoalId] = useState<number | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const renameInputRef = useRef<HTMLInputElement>(null)

  // Close drawer when leaving detail view
  useEffect(() => {
    if (!isDetailView) setDrawerOpen(false)
  }, [isDetailView])

  useEffect(() => {
    if (renamingGoalId === null) return
    const frame = requestAnimationFrame(() => {
      renameInputRef.current?.select()
    })
    return () => cancelAnimationFrame(frame)
  }, [renamingGoalId])

  const handleCreateGoal = (goal: FinancialGoal): void => {
    if (editingGoalId) {
      updateGoal(editingGoalId, goal)
      stopEditing()
    } else {
      createGoal(goal)
      if (copySourceGoalId !== null) {
        onCopyGwGoals(copySourceGoalId, goal.id)
        setCopySourceGoalId(null)
      }
    }
    resetForm()
    setShowForm(false)
  }

  const handleCopyGoal = (goal: FinancialGoal): void => {
    setCopySourceGoalId(goal.id)
    populateFromGoal(goal, '- Duplicate')
    stopEditing()
    setShowForm(true)
  }

  const handleRenameGoal = (goalId: number, name: string): void => {
    const goal = goals.find(p => p.id === goalId)
    const renamed = goal && renameGoal(goal, name)
    if (renamed) updateGoal(goalId, renamed)
  }

  const handleCancelEdit = (): void => {
    resetForm()
    stopEditing()
    setCopySourceGoalId(null)
    setShowForm(false)
  }

  return (
    <section className="goal">
      <div className="goal-content">
        <div className="goal-header">
          <h1>
            {isDetailView
              ? (goals.find(g => String(g.id) === subPath.replace('plans/', ''))?.goalName ??
                getNavTitle('goal', location.pathname))
              : getNavTitle('goal', location.pathname)}
          </h1>
          {(subPath === 'calculator' || isDetailView) && (
            <div className="goal-header-actions">
              {isDetailView && (
                <button
                  type="button"
                  className="growth-settings-toggle"
                  onClick={() => setDrawerOpen(o => !o)}
                  aria-label={drawerOpen ? 'Close goal drawer' : 'Open goal drawer'}
                >
                  Switch Plan
                </button>
              )}
              <GrowthSettingsPanel settings={growthCtx.settings} onUpdate={growthCtx.updateSettings} />
            </div>
          )}
          {subPath === 'leverage' && (
            <div className="goal-header-actions">
              <MonthPicker
                compact
                allMonths={allMonths}
                selectedMonth={leverageStartMonth}
                onMonthChange={(v: string) => setLeverageSettings(prev => ({ ...prev, chartStart: v }))}
              />
            </div>
          )}
        </div>

        <Routes>
          <Route index element={<Navigate to="/goal/plans" replace />} />
          <Route
            path="plans/*"
            element={
              <>
                {/* Right-side drawer for goal navigation */}
                {isDetailView && (
                  <>
                    <div
                      className={`goal-drawer-backdrop${drawerOpen ? ' goal-drawer-backdrop--visible' : ''}`}
                      onClick={() => setDrawerOpen(false)}
                    />
                    <aside className={`goal-drawer${drawerOpen ? ' goal-drawer--open' : ''}`}>
                      <div className="goal-drawer-header">
                        <button
                          type="button"
                          className="goal-drawer-back"
                          onClick={() => {
                            setDrawerOpen(false)
                            navigate('/goal/plans')
                          }}
                        >
                          ← All Plans
                        </button>
                      </div>
                      <ul className="goal-drawer-list">
                        {goals.map(g => {
                          const isActive = String(g.id) === subPath.replace('plans/', '')
                          return (
                            <li key={g.id} className={`goal-drawer-item${isActive ? ' goal-drawer-item--active' : ''}`}>
                              {renamingGoalId === g.id ? (
                                <span className="goal-drawer-rename" onClick={e => e.stopPropagation()}>
                                  <input
                                    ref={renameInputRef}
                                    autoFocus
                                    className="goal-drawer-rename-input"
                                    aria-label={`Rename ${g.goalName}`}
                                    value={renameValue}
                                    onChange={e => setRenameValue(e.target.value)}
                                    onKeyDown={e => {
                                      if (e.key === 'Enter') {
                                        if (renameValue.trim()) handleRenameGoal(g.id, renameValue.trim())
                                        setRenamingGoalId(null)
                                      } else if (e.key === 'Escape') {
                                        setRenamingGoalId(null)
                                      }
                                    }}
                                  />
                                  <button
                                    type="button"
                                    className="goal-drawer-rename-btn goal-drawer-rename-confirm"
                                    onClick={() => {
                                      if (renameValue.trim()) handleRenameGoal(g.id, renameValue.trim())
                                      setRenamingGoalId(null)
                                    }}
                                    aria-label={`Confirm rename for ${g.goalName}`}
                                  >
                                    ✓
                                  </button>
                                  <button
                                    type="button"
                                    className="goal-drawer-rename-btn goal-drawer-rename-cancel"
                                    onClick={() => setRenamingGoalId(null)}
                                    aria-label={`Cancel rename for ${g.goalName}`}
                                  >
                                    ✕
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  className="goal-drawer-item-trigger"
                                  aria-current={isActive ? 'page' : undefined}
                                  aria-label={isActive ? `${g.goalName}, current plan` : `Open ${g.goalName}`}
                                  onClick={() => {
                                    navigate(`/goal/plans/${g.id}`)
                                    setDrawerOpen(false)
                                  }}
                                >
                                  <span className="goal-drawer-item-name">{g.goalName}</span>
                                </button>
                              )}
                              {isActive && renamingGoalId !== g.id && (
                                <span onClick={e => e.stopPropagation()}>
                                  <GoalActionsMenu
                                    onRename={() => {
                                      setRenamingGoalId(g.id)
                                      setRenameValue(g.goalName)
                                    }}
                                    onDuplicate={() => handleCopyGoal(g)}
                                    onDelete={() => {
                                      deleteGoal(g.id)
                                      const other = goals.find(x => x.id !== g.id)
                                      navigate(other ? `/goal/plans/${other.id}` : '/goal/plans')
                                    }}
                                  />
                                </span>
                              )}
                            </li>
                          )
                        })}
                      </ul>
                    </aside>
                  </>
                )}

                {/* Cards grid — visible when NOT in detail view, animates out */}
                <div className={`goal-cards-container${isDetailView ? ' goal-cards-container--collapsed' : ''}`}>
                  <div className="goal-container">
                    <GoalsSection
                      goals={goals}
                      profileBirthday={profileBirthday}
                      gwGoals={gwGoals}
                      growthSettings={growthCtx}
                      onUpdateGoal={updateGoal}
                      onCopyGoal={handleCopyGoal}
                      onDeleteGoal={deleteGoal}
                      onDeleteMultiple={onDeleteMultipleGoals}
                      onReorderGoals={reorderGoals}
                      onRenameGoal={handleRenameGoal}
                      onCreateGwGoal={onCreateGwGoal}
                      onUpdateGwGoal={onUpdateGwGoal}
                      onDeleteGwGoal={onDeleteGwGoal}
                      onMixMatch={() => setMixerOpen(true)}
                      onNewGoal={() => {
                        resetForm()
                        stopEditing()
                        setShowForm(true)
                      }}
                    />
                  </div>
                </div>

                {/* Detail panel — slides up when in detail view */}
                <div className={`goal-detail-panel${isDetailView ? ' goal-detail-panel--visible' : ''}`}>
                  {isDetailView && (
                    <GoalDetail
                      goals={goals}
                      profileBirthday={profileBirthday}
                      partnerBirthday={profile.partner?.birthday || ''}
                      gwGoals={gwGoals}
                      growthSettings={growthCtx}
                      onUpdateGoal={updateGoal}
                      onCopyGoal={handleCopyGoal}
                      onDeleteGoal={deleteGoal}
                      onRenameGoal={handleRenameGoal}
                      onCreateGwGoal={onCreateGwGoal}
                      onUpdateGwGoal={onUpdateGwGoal}
                      onDeleteGwGoal={onDeleteGwGoal}
                    />
                  )}
                </div>

                {showForm && (
                  <GoalFormModal
                    formData={formData}
                    error={error}
                    editingGoalId={editingGoalId}
                    profileBirthday={profileBirthday}
                    onOpenProfile={onOpenProfile}
                    onInputChange={handleInputChange}
                    onSetFormFields={fields => setFormData(prev => ({ ...prev, ...fields }))}
                    onSubmit={handleCreateGoal}
                    onCancel={handleCancelEdit}
                    setError={setError}
                    inflation={growthCtx.settings.inflation}
                  />
                )}
                {mixerOpen && (
                  <GoalMixer
                    goals={goals}
                    gwGoals={gwGoals}
                    profileBirthday={profileBirthday}
                    inflation={growthCtx.settings.inflation}
                    onCreateGoal={createGoal}
                    onCreateGwGoal={onCreateGwGoal}
                    onClose={() => setMixerOpen(false)}
                    onGoToGoal={goalId => navigate(`/goal/plans/${goalId}`)}
                  />
                )}
              </>
            }
          />
          <Route path="leverage" element={<LeverageGoal />} />
          <Route path="calculator" element={<FICalculator />} />
          <Route path="paydown" element={<PayDown />} />
        </Routes>
      </div>
    </section>
  )
}

export default Goal
