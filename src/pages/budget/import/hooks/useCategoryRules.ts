import { useCallback, useState } from 'react'
import { useApi } from '../../../../app/ApiContext'
import { loadRules, saveRules, type RulesLoad, type RulesSaveResult } from '../importStorage'
import { emptyRulesFile, type CategoryRule } from '../../../../app/importRules'

/**
 * The rules file for a page that manages rules outside the import wizard. Nothing is read until `load()` is
 * called, so a host that never opens a rules dialog does no I/O. Saves go through the rules API, which refuses
 * to overwrite a file this version cannot read.
 */
export function useCategoryRules() {
  const api = useApi().budget
  const [rules, setRules] = useState<RulesLoad | null>(null)

  const load = useCallback(async (): Promise<RulesLoad> => {
    const next = await loadRules(api)
    setRules(next)
    return next
  }, [api])

  const change = useCallback(
    async (next: CategoryRule[]): Promise<RulesSaveResult> => {
      const outcome = await saveRules(api, next)
      if (outcome.ok) setRules({ state: 'ready', file: { ...emptyRulesFile(), rules: next } })
      return outcome
    },
    [api],
  )

  return { rules, load, change }
}
