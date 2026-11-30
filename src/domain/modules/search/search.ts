import type { AccountsApi } from '../../../api/modules/accounts'
import type { BudgetApi } from '../../../api/modules/budget'
import type { GoalsApi } from '../../../api/modules/goals'
import type { SearchApi, SearchIndexData, TaxYearIndex } from '../../../api/modules/search'
import type { TaxesApi } from '../../../api/modules/taxes'
import type { ToolsApi } from '../../../api/modules/tools'
import { ok } from '../../../api/result'

export interface SearchDeps {
  accounts: Pick<AccountsApi, 'list'>
  goals: Pick<GoalsApi, 'get'>
  budget: Pick<BudgetApi, 'getConfig'>
  taxes: Pick<TaxesApi, 'listYears' | 'getYear' | 'getTemplates'>
  tools: { allocationRatios: Pick<ToolsApi['allocationRatios'], 'get'> }
}

/**
 * What the universal search can surface. Best effort: a slice that cannot be read is left out, so one damaged file
 * never empties the whole palette. The index itself stays pure (search/searchIndex).
 */
export const createSearchApi = (deps: SearchDeps): SearchApi => {
  const { accounts, goals, budget, taxes, tools } = deps

  const loadTaxYears = async (): Promise<TaxYearIndex> => {
    const years: TaxYearIndex = {}
    const listed = await taxes.listYears()
    if (!listed.ok) return years
    const loaded = await Promise.all(listed.value.map(async year => [year, await taxes.getYear(year)] as const))
    for (const [year, result] of loaded) if (result.ok) years[year] = result.value.value
    return years
  }

  return {
    indexData: async () => {
      const [accountsResult, goalsResult, configResult, templates, ratios, taxYears] = await Promise.all([
        accounts.list(),
        goals.get(),
        budget.getConfig(),
        taxes.getTemplates(),
        tools.allocationRatios.get(),
        loadTaxYears(),
      ])
      const data: SearchIndexData = {
        accounts: accountsResult.ok ? [...accountsResult.value.value] : [],
        goals: goalsResult.ok ? [...goalsResult.value.value.financialGoals] : [],
        gwGoals: goalsResult.ok ? [...goalsResult.value.value.gwGoals] : [],
        categoryGroups: configResult.ok ? [...configResult.value.value.categoryGroups] : [],
        taxYears,
        taxTemplates: templates.ok ? [...templates.value.value] : [],
        allocationRatios: ratios.ok ? [...ratios.value.value] : [],
      }
      return ok(data)
    },
  }
}
