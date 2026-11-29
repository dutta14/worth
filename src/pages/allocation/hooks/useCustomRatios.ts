import { useState, useCallback, useEffect, useRef } from 'react'
import { Scope, CustomRatio, RatioPreset, RatioGoal } from '../types'
import { AssetAllocation } from '../../data/types'
import { makeDefaultRatio } from '../utils'
import { useApi } from '../../../app/ApiContext'
import { useModuleSnapshot } from '../../../app/useModuleSnapshot'
import type { DomainApi } from '../../../api'

const selectRatios = (api: DomainApi) => api.tools.allocationRatios.get()

export function useCustomRatios() {
  const api = useApi()
  const snapshot = useModuleSnapshot('tools', selectRatios)
  const { reload } = snapshot
  const loaded = snapshot.status === 'ready' ? snapshot.value : null
  const [customRatios, setCustomRatios] = useState<CustomRatio[]>([])
  const latest = useRef<CustomRatio[]>([])
  const pending = useRef(0)
  const [activeRatioId, setActiveRatioId] = useState<string | null>(null)
  const [activePreset, setActivePreset] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [createMenuOpen, setCreateMenuOpen] = useState(false)
  const createMenuRef = useRef<HTMLDivElement>(null)

  const activeRatio = customRatios.find(r => r.id === activeRatioId) ?? null

  useEffect(() => {
    if (snapshot.status === 'error') console.error('Failed to load custom ratios:', snapshot.error.message)
  }, [snapshot.status, snapshot.error])

  useEffect(() => {
    // A save in flight owns the state; its own change event brings the file back in afterwards.
    if (!loaded || pending.current > 0) return
    const saved = [...loaded]
    latest.current = saved
    setCustomRatios(saved)
    setActiveRatioId(prev => prev ?? (saved.length > 0 ? saved[0].id : null))
  }, [loaded])

  const persist = useCallback(
    (next: CustomRatio[]) => {
      latest.current = next
      setCustomRatios(next)
      pending.current++
      api.tools.allocationRatios
        .replace(next)
        .then(result => {
          if (!result.ok) {
            console.error('Failed to save custom ratios:', result.error.message)
            reload()
          }
        })
        .catch(console.error)
        .finally(() => {
          pending.current--
        })
    },
    [api, reload],
  )

  const updateActiveRatio = useCallback(
    (updater: (r: CustomRatio) => CustomRatio) => {
      if (!activeRatioId) return
      setActivePreset(null)
      persist(latest.current.map(r => (r.id === activeRatioId ? updater(r) : r)))
    },
    [activeRatioId, persist],
  )

  const createRatio = () => {
    const nr = makeDefaultRatio(api.tools.allocationRatios.newId())
    const next = [...customRatios, nr]
    persist(next)
    setActiveRatioId(nr.id)
    setActivePreset(null)
  }

  const requestDeleteRatio = (id: string) => {
    setConfirmDeleteId(id)
  }

  const doDeleteRatio = (id: string) => {
    const next = customRatios.filter(r => r.id !== id)
    persist(next)
    if (activeRatioId === id) {
      setActiveRatioId(next.length > 0 ? next[0].id : null)
    }
    setActivePreset(null)
    setConfirmDeleteId(null)
  }

  /* Sync active selection if ratios change externally */
  useEffect(() => {
    if (activeRatioId && !customRatios.find(r => r.id === activeRatioId)) {
      setActiveRatioId(customRatios.length > 0 ? customRatios[0].id : null)
    }
  }, [customRatios, activeRatioId])

  /* Close create menu on outside click */
  useEffect(() => {
    if (!createMenuOpen) return
    const handler = (e: MouseEvent) => {
      if (createMenuRef.current && !createMenuRef.current.contains(e.target as Node)) setCreateMenuOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [createMenuOpen])

  const createFromPreset = (preset: RatioPreset) => {
    const nr: CustomRatio = {
      id: api.tools.allocationRatios.newId(),
      name: preset.name,
      scope: preset.scope,
      groups: preset.groups.map(g => ({ label: g.label, classes: [...g.classes] })),
    }
    persist([...customRatios, nr])
    setActiveRatioId(nr.id)
    setCreateMenuOpen(false)
  }

  /* ── ratio mutation helpers ──────────────────────────────── */

  const applyPreset = (preset: RatioPreset) => {
    setActivePreset(preset.id)
    updateActiveRatio(r => ({
      ...r,
      scope: preset.scope,
      name: preset.name,
      groups: preset.groups.map(g => ({ label: g.label, classes: [...g.classes] })),
    }))
  }

  const updateGroupLabel = (idx: number, label: string) => {
    updateActiveRatio(r => ({
      ...r,
      groups: r.groups.map((g, i) => (i === idx ? { ...g, label } : g)),
    }))
  }

  const toggleClass = (groupIdx: number, cls: AssetAllocation) => {
    updateActiveRatio(r => {
      const next = r.groups.map((g, i) => {
        if (i === groupIdx) {
          const has = g.classes.includes(cls)
          return { ...g, classes: has ? g.classes.filter(c => c !== cls) : [...g.classes, cls] }
        }
        return g
      })
      const used = new Set(next[groupIdx].classes)
      return {
        ...r,
        groups: next.map((g, i) => (i === groupIdx ? g : { ...g, classes: g.classes.filter(c => !used.has(c)) })),
      }
    })
  }

  const addGroup = () => {
    if (!activeRatio || activeRatio.groups.length >= 6) return
    updateActiveRatio(r => ({
      ...r,
      groups: [...r.groups, { label: `Group ${String.fromCharCode(65 + r.groups.length)}`, classes: [] }],
    }))
  }

  const removeGroup = (idx: number) => {
    if (!activeRatio || activeRatio.groups.length <= 2) return
    updateActiveRatio(r => ({
      ...r,
      groups: r.groups.filter((_, i) => i !== idx),
    }))
  }

  const updateRatioName = (name: string) => {
    updateActiveRatio(r => ({ ...r, name }))
  }

  const updateRatioScope = (s: Scope) => {
    setActivePreset(null)
    updateActiveRatio(r => ({ ...r, scope: s }))
  }

  const setGoalForScope = (scopeKey: Scope, goal: RatioGoal | null) => {
    updateActiveRatio(r => {
      const prev = r.goals ?? {}
      if (goal === null) {
        const { [scopeKey]: _, ...rest } = prev
        return { ...r, goals: rest }
      }
      return { ...r, goals: { ...prev, [scopeKey]: goal } }
    })
  }

  return {
    customRatios,
    activeRatioId,
    setActiveRatioId,
    activePreset,
    setActivePreset,
    activeRatio,
    confirmDeleteId,
    setConfirmDeleteId,
    createMenuOpen,
    setCreateMenuOpen,
    createMenuRef,
    createRatio,
    createFromPreset,
    requestDeleteRatio,
    doDeleteRatio,
    applyPreset,
    updateGroupLabel,
    toggleClass,
    addGroup,
    removeGroup,
    updateRatioName,
    updateRatioScope,
    setGoalForScope,
  }
}
