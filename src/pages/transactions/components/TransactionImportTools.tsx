import { FC, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useApi } from '../../../app/ApiContext'
import { EMPTY_STORE } from '../../../app/budgetRules'
import { useFileStore } from '../../../contexts/FileStoreContext'
import type { BudgetStore } from '../../budget/types'
import ApplyRulesDialog from '../../budget/import/components/ApplyRulesDialog'
import CreateRuleDialog, { type CreateRuleOutcome } from '../../budget/import/components/CreateRuleDialog'
import RulesDialog from '../../budget/import/components/RulesDialog'
import { canUndoImport, executeImport, executeUndo, type UndoRecord } from '../../budget/import/commitImport'
import { useCategoryRules } from '../../budget/import/hooks/useCategoryRules'
import { useImportWizard, type ImportBudgetApi } from '../../budget/import/hooks/useImportWizard'
import {
  executeRecategorize,
  planRecategorize,
  toImpactRows,
  type RecategorizePlan,
  type RecategorizeResult,
} from '../../budget/import/recategorize'
import {
  APPLY_BUTTON_LABEL,
  applyFailureMessage,
  MANAGE_RULES_LABEL,
  rulesSaveFailure,
} from '../../budget/import/ruleMessages'
import { STORE_UNREADABLE_MESSAGE as IMPORT_PAUSED_MESSAGE } from '../../budget/import/messages'
import { addRule, categoryResolver, type RuleDraft } from '../../budget/import/rules'

/** The transaction a rule is being made from. */
export interface RuleSource {
  description: string
  category: string
}

interface TransactionImportToolsProps {
  transactions: { description?: string; category: string }[]
  ruleSource: RuleSource | null
  onRuleSourceClose: () => void
  /** Drops the page's cached transactions; called before and after anything is written. */
  onInvalidate: () => void
}

const INITIAL_STORE: BudgetStore = { ...EMPTY_STORE, categoryGroups: [] }

type Panel = 'rules' | 'apply' | null

/**
 * The import-wizard additions to the Transactions toolbar: Import, Apply rules to uncategorized and Rules, kept in one
 * overflow menu, plus the dialogs they open. It keeps its own snapshot of the budget (refreshed on every change) because the page's cache is not shared.
 */
const TransactionImportTools: FC<TransactionImportToolsProps> = ({
  transactions,
  ruleSource,
  onRuleSourceClose,
  onInvalidate,
}) => {
  const { fileStore } = useFileStore()
  const api = useApi()
  const [store, setStore] = useState<BudgetStore>(INITIAL_STORE)
  const [loaded, setLoaded] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [reloadTick, setReloadTick] = useState(0)
  const storeRef = useRef(store)
  const [panel, setPanel] = useState<Panel>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const [applyPlan, setApplyPlan] = useState<RecategorizePlan | null>(null)
  const [createReady, setCreateReady] = useState(false)
  const createUndo = useRef<UndoRecord | null>(null)
  const { rules, load: loadRules, change: changeRules } = useCategoryRules()

  useEffect(() => {
    let cancelled = false
    const refresh = () => {
      // Strict: an unreadable folder must not look like an empty one, or an import would write over real months.
      api.budget
        .getStore()
        .then(result => {
          if (!result.ok) throw new Error(result.error.message)
          const next = result.value.value
          if (cancelled) return
          storeRef.current = next
          setStore(next)
          setLoadFailed(false)
          setLoaded(true)
        })
        .catch(error => {
          console.error(error)
          if (cancelled) return
          setLoadFailed(true)
          setLoaded(false)
        })
    }
    refresh()
    // TODO(M6.C): moves to api.subscribe with the import flow; until then the file and the window say a write happened.
    const unsubscribe = fileStore.subscribe('budget/categories.json', refresh)
    window.addEventListener('budget-changed', refresh)
    return () => {
      cancelled = true
      unsubscribe()
      window.removeEventListener('budget-changed', refresh)
    }
  }, [api, fileStore, reloadTick])

  useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setMenuOpen(false)
      menuButtonRef.current?.focus()
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen])

  const runFromMenu = (action: () => void) => () => {
    setMenuOpen(false)
    // Dialogs return focus to whatever opened them, and the menu item is about to unmount.
    menuButtonRef.current?.focus()
    action()
  }

  const adopt = useCallback(
    (next: BudgetStore | null) => {
      if (next) {
        storeRef.current = next
        setStore(next)
      }
      // The first event can be answered from the page's cache before it knows the files changed.
      onInvalidate()
      window.dispatchEvent(new Event('budget-changed'))
    },
    [onInvalidate],
  )

  const budget = useMemo<ImportBudgetApi>(
    () => ({
      store,
      blocked: !loaded,
      commitImport: async (plan, snapshot) => {
        onInvalidate()
        const { result, store: next } = await executeImport({ fileStore, store: storeRef.current, plan, snapshot })
        adopt(next)
        return result
      },
      undoImport: async record => {
        onInvalidate()
        const { result, store: next } = await executeUndo({ fileStore, store: storeRef.current, record })
        adopt(next)
        return result
      },
    }),
    [store, loaded, fileStore, onInvalidate, adopt],
  )
  const wizard = useImportWizard(budget)

  const groups = useMemo(() => store.categoryGroups ?? [], [store.categoryGroups])
  const resolve = useMemo(() => categoryResolver(groups), [groups])

  const runPlan = useCallback(
    async (plan: RecategorizePlan): Promise<RecategorizeResult> => {
      onInvalidate()
      const { result, store: next } = await executeRecategorize({ fileStore, store: storeRef.current, plan })
      adopt(next)
      return result
    },
    [fileStore, onInvalidate, adopt],
  )

  const undoRecord = useCallback(
    async (record: UndoRecord): Promise<boolean> => {
      onInvalidate()
      const { result, store: next } = await executeUndo({ fileStore, store: storeRef.current, record })
      adopt(next)
      return result.ok
    },
    [fileStore, onInvalidate, adopt],
  )

  const openRules = async () => {
    await loadRules()
    setPanel('rules')
  }

  const openApply = async () => {
    const current = await loadRules()
    setApplyPlan(
      current.state === 'ready'
        ? planRecategorize(storeRef.current.csvs, current.file.rules, resolve)
        : { months: {}, changed: 0, skippedRules: 0 },
    )
    setPanel('apply')
  }

  const closePanel = useCallback(() => {
    setPanel(null)
    setApplyPlan(null)
  }, [])

  useEffect(() => {
    if (!ruleSource) {
      setCreateReady(false)
      createUndo.current = null
      return
    }
    let cancelled = false
    void loadRules().then(() => {
      if (!cancelled) setCreateReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [ruleSource, loadRules])

  const impactRows = useMemo(() => (ruleSource ? toImpactRows(transactions) : []), [ruleSource, transactions])

  const createRule = async (draft: RuleDraft, apply: boolean): Promise<CreateRuleOutcome> => {
    if (rules?.state !== 'ready') return { ok: false, message: rulesSaveFailure('unreadable') }
    const next = addRule(rules.file.rules, draft)
    const saved = await changeRules(next)
    if (!saved.ok) return { ok: false, message: rulesSaveFailure(saved.reason) }
    if (!apply) return { ok: true, applied: null, canUndo: false }

    const plan = planRecategorize(storeRef.current.csvs, next, resolve, next[next.length - 1].id)
    if (plan.changed === 0) return { ok: true, applied: 0, canUndo: false }
    const result = await runPlan(plan)
    if (!result.ok) {
      return {
        ok: true,
        applied: null,
        canUndo: false,
        warning: applyFailureMessage(result.reason, result.failedMonths, result.restored),
      }
    }
    createUndo.current = result.undo
    return { ok: true, applied: result.changed, canUndo: true }
  }

  const undoCreate = async (): Promise<boolean> => {
    const record = createUndo.current
    if (!record || !canUndoImport(record, storeRef.current)) return false
    return undoRecord(record)
  }

  const dialogs = (
    <>
      {wizard.element}
      {panel === 'rules' && rules && (
        <RulesDialog rules={rules} categoryGroups={groups} onChange={changeRules} onClose={closePanel} />
      )}
      {panel === 'apply' && rules && applyPlan && (
        <ApplyRulesDialog
          rules={rules}
          count={applyPlan.changed}
          skippedRules={applyPlan.skippedRules}
          onApply={() => runPlan(applyPlan)}
          onUndo={result => undoRecord(result.undo)}
          canUndo={result => canUndoImport(result.undo, store)}
          onClose={closePanel}
        />
      )}
      {ruleSource && createReady && rules && (
        <CreateRuleDialog
          description={ruleSource.description}
          currentCategory={ruleSource.category}
          rules={rules}
          categoryGroups={groups}
          rows={impactRows}
          onCreate={createRule}
          onUndo={undoCreate}
          onClose={onRuleSourceClose}
        />
      )}
    </>
  )

  return (
    <>
      <div className="txn-more" ref={menuRef}>
        <button
          ref={menuButtonRef}
          type="button"
          className="txn-filter-btn txn-more-btn"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label="More actions"
          onClick={() => setMenuOpen(open => !open)}
        >
          <span aria-hidden="true">⋯</span>
        </button>
        {menuOpen && (
          <div className="txn-more-menu" role="menu" aria-label="More actions">
            <button
              type="button"
              role="menuitem"
              className="txn-more-item"
              disabled={!loaded}
              onClick={runFromMenu(() => wizard.open({ multiple: true }))}
            >
              Import
            </button>
            <button
              type="button"
              role="menuitem"
              className="txn-more-item"
              disabled={!loaded}
              onClick={runFromMenu(() => void openApply())}
            >
              {APPLY_BUTTON_LABEL}
            </button>
            <button
              type="button"
              role="menuitem"
              className="txn-more-item"
              onClick={runFromMenu(() => void openRules())}
            >
              {MANAGE_RULES_LABEL}
            </button>
          </div>
        )}
      </div>
      {loadFailed && (
        <>
          <span className="txn-import-error" role="alert">
            {IMPORT_PAUSED_MESSAGE}
          </span>
          <button type="button" className="txn-filter-btn" onClick={() => setReloadTick(tick => tick + 1)}>
            <span className="txn-filter-btn-key">Try again</span>
          </button>
        </>
      )}
      {createPortal(dialogs, document.body)}
    </>
  )
}

export default TransactionImportTools
