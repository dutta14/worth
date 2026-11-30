import type { ChangeEvent } from '../../api/events'
import type { BudgetConfigData, BudgetSummary, BudgetTargetsFile } from '../../api/modules/budget'
import { err, ok } from '../../api/result'
import type { Result } from '../../api/result'
import type { BudgetStore } from '../../domain/ports/budgetStore'
import { categoriesCodec, decodeSummary, targetsCodec } from '../codecs/budget'
import { PATHS } from '../format/paths'
import { storageErrorCode } from '../storage/errors'
import type { StoragePort } from '../storage/port'
import { createFileValueRepository } from './fileValueRepository'

const decoder = new TextDecoder()
const encoder = new TextEncoder()

const messageOf = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

const notMigrated = (): Promise<Result<never>> => Promise.resolve(err('Internal', 'not migrated', 'budget'))

/*
 * budget/categories.json, budget/targets.json and budget/summary-cache.json behind the BudgetStore port. The first two
 * are one-value files: a save reads first and never overwrites a file it could not read. The summary cache is derived
 * and rebuilt whenever the Budget page computes it, so reading it never fails (a missing or damaged cache is no
 * summary), saving it replaces it without reading first, and it announces nothing: the page that writes it also
 * reads the budget, and an event for each write would make it reload itself.
 * TODO(M6.C): import-formats.json and category-rules.json move here.
 */
export const createBudgetRepository = (deps: {
  storage: StoragePort
  emit: (event: ChangeEvent) => void
}): BudgetStore & { watch(): () => void } => {
  const { storage } = deps
  const config = createFileValueRepository<BudgetConfigData>({
    module: 'budget',
    scope: 'categories',
    path: PATHS.budgetCategories,
    codec: categoriesCodec,
    ...deps,
  })
  const targets = createFileValueRepository<BudgetTargetsFile>({
    module: 'budget',
    scope: 'targets',
    path: PATHS.budgetTargets,
    codec: targetsCodec,
    ...deps,
  })

  const loadSummary = async (): Promise<Result<BudgetSummary | null>> => {
    try {
      const bytes = await storage.read(PATHS.budgetSummaryCache)
      return ok(bytes ? decodeSummary(JSON.parse(decoder.decode(bytes))) : null)
    } catch (cause) {
      const code = storageErrorCode(cause)
      return code === 'Corrupt' || cause instanceof SyntaxError
        ? ok(null)
        : err(code, `The summary could not be read: ${messageOf(cause)}`, 'budget')
    }
  }

  const saveSummary = async (summary: BudgetSummary): Promise<Result<void>> => {
    try {
      await storage.write(PATHS.budgetSummaryCache, encoder.encode(JSON.stringify(summary, null, 2)))
      return ok(undefined)
    } catch (cause) {
      return err(storageErrorCode(cause), `The summary could not be saved: ${messageOf(cause)}`, 'budget')
    }
  }

  return {
    loadConfig: config.load,
    saveConfig: (value, opts) => config.save(value, opts).then(saved => (saved.ok ? ok(undefined) : saved)),
    loadTargets: targets.load,
    saveTargets: (value, opts) => targets.save(value, opts).then(saved => (saved.ok ? ok(undefined) : saved)),
    loadFormats: notMigrated,
    saveFormats: notMigrated,
    loadRules: notMigrated,
    saveRules: notMigrated,
    loadSummary,
    saveSummary,
    watch: () => {
      const stops = [config.watch(), targets.watch()]
      return () => stops.forEach(stop => stop())
    },
  }
}
