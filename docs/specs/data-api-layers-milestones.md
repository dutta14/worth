# Data and API Layers: Milestones

- **Status:** Proposed. Delivery plan for [`data-api-layers-technical-design.md`](./data-api-layers-technical-design.md) (the design) under [`data-api-layers.md`](./data-api-layers.md) (the parent spec).
- **Numbering:** M1 to M9 are the nine slices in section 15 of the parent spec, in the same order. Nothing was renumbered.
- **Audience:** the engineer doing the work. Each milestone says what to build, which files to touch, how to test, and when you are done.
- **Evidence date:** 2026-11-29, `main` at `2a7fc41`.

## 1. How the work is organized

```mermaid
flowchart LR
  M1["M1 Golden vaults + format doc"] --> M2["M2 Skeleton"]
  M2 --> M3["M3 Leaf modules: profile, tools, growth settings"]
  M3 --> M4["M4 Accounts, balances, calculations"]
  M4 --> M5["M5 Goals and taxes"]
  M5 --> M6["M6 Budget and transactions"]
  M6 --> M7["M7 Manifest + compatibility"]
  M7 --> M8["M8 Port purification + safety middleware"]
  M8 --> M9["M9 Enforcement + cleanup"]
```

The order is chosen so the riskiest, most valuable code (the safety net, M8) moves last and the safest, smallest modules move first, while every PR leaves the app working.

| Milestone | Size | Risk     | One-line outcome                                                                               |
| --------- | ---- | -------- | ---------------------------------------------------------------------------------------------- |
| M1        | S    | Low      | We can prove, by test, that the on-disk files do not change.                                   |
| M2        | M-L  | Low      | The five-layer skeleton exists and the app runs through it with no module migrated.            |
| M3        | L    | Medium   | profile, tools and growth settings live behind the Domain API. The direct UI writers are gone. |
| M4        | M-L  | Medium   | accounts and balances behind the API; calculations module born.                                |
| M5        | L    | Medium   | goals and taxes behind the API (documents included).                                           |
| M6        | L    | High     | budget, transactions, import, drive, search, annual review behind the API.                     |
| M7        | M    | Medium   | `worth.json`, unknown-field preservation, version refusal.                                     |
| M8        | L    | **High** | The safety net becomes middleware on the storage port; no file handles in shared code.         |
| M9        | S-M  | Low      | Lint and tests enforce the boundaries; shims and legacy exports are deleted.                   |

**Sizes** assume one engineer who is new to the codebase, a reviewer who answers within a day, and no other large refactors landing. S is 1 to 2 days, M is 3 to 5, L is 1 to 2 weeks. Total: roughly 8 to 11 weeks. These are planning numbers, not commitments; the exit checks are the contract.

## 2. Rules for every milestone

1. **Behavior-preserving.** The only allowed behavior changes are in 12.3 of the design document, and each is listed in the milestone that makes it.
2. **Green at every commit that merges.** `npm run typecheck`, `npm run lint`, `npm run test:run` pass. For the touched feature, `npx playwright test e2e/<feature>.spec.ts` passes.
3. **Moves and changes in separate commits.** A pure move (`git mv` plus import fixes) is reviewed with `git diff -M`. Behavior changes go in the next commit.
4. **PR-sized.** A milestone is several PRs. Each PR migrates one module or one concern. If a PR touches more than about 25 files, split it.
5. **Tests migrate with the code.** Do not delete or loosen an existing test to make it pass. If a test breaks, decide whether the test or the code is wrong and say so in the PR.
6. **No feature work, no style churn, no unrelated fixes.** Found a bug? Write a failing test, open an issue, and move on.
7. **The golden vault test is never skipped** (except the two cases explicitly marked with a milestone number).
8. **Every PR reports the progress counters** (section 3) before and after.

### The bridge rule (read this before M3)

While modules are migrated one at a time, a migrated module sometimes needs data from one that has not been migrated yet. Example: the FI calculator (M3) needs last year's expenses, which come from the budget (M6).

Do **not** leave a `fileStore` call in the UI, and do **not** let the Domain reach into the old code. Instead, add a **bridge** in layer 1: a repository that implements the **final** Layer 2 store interface, but is backed by the **old** loader function.

```ts
// src/data/legacy/budgetBridge.ts   (TODO(M6): delete; replaced by BudgetRepo)
export const createLegacyBudgetStore = (fileStore: FileStore): BudgetStore => ({
  loadConfig: async () => wrapLegacy(() => loadBudgetConfig(fileStore)),
  // ...only the methods a migrated module needs today; the rest return err('Internal', 'not migrated')
})
```

Rules for bridges: the interface is the final one; a bridge lives only in `src/data/legacy/`; every bridge file starts with `TODO(M<n>): delete` naming the milestone that replaces it; M9 fails if `src/data/legacy/` is not empty.

## 3. Progress counters

Run these before and after every PR and paste the numbers in the description. The M1 task `1.6` turns them into `scripts/arch-progress.sh`.

| Counter                                                    | Command                                                                                                                                                                                                                                                                                                                                                                                                                  | Baseline (2026-11-29) | Goal                                 |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------- | ------------------------------------ |
| Files that call `useFileStore()` (non-test)                | `grep -rl "useFileStore()" src --include=*.ts --include=*.tsx \| grep -v "\.test\." \| wc -l`                                                                                                                                                                                                                                                                                                                            | 29                    | 0                                    |
| Files that call a `fileStore.<method>` directly (non-test) | `grep -rEl "fileStore\.(readJSON\|writeJSON\|readCSV\|writeCSV\|readBinary\|writeBinary\|exists\|listFiles\|delete\|subscribe)" src --include=*.ts --include=*.tsx \| grep -v "\.test\." \| wc -l`                                                                                                                                                                                                                       | 25                    | 0 (outside `src/data`)               |
| Direct `fileStore.<method>` calls                          | same pattern with `grep -rEn ... \| wc -l`                                                                                                                                                                                                                                                                                                                                                                               | 67                    | 0 (outside `src/data`)               |
| Data-event dispatch or listener lines                      | `grep -rEn "(dispatchEvent\|addEventListener\|removeEventListener)\(.*(data-changed\|budget-changed\|tax-store-changed\|allocation-changed\|tools-changed\|growth-settings-changed\|labs-changed)\|new (Custom)?Event\('(data-changed\|budget-changed\|tax-store-changed\|allocation-changed\|tools-changed\|growth-settings-changed\|labs-changed)'" src --include=*.ts --include=*.tsx \| grep -v "\.test\." \| wc -l` | 24                    | 0                                    |
| Data path literal lines outside layer 1 (non-test)         | `grep -rEn "'(profile\|accounts\|goals\|allocation\|leverage\|fi-simulations\|savings-tracker-overrides\|paydown-loans)\.json'\|['\`\"](balances\|transactions\|budget\|taxes)/" src --include=_.ts --include=_.tsx \| grep -v "\.test\." \| wc -l`                                                                                                                                                                      | 57 (24 files)         | 0 outside `src/data/format/paths.ts` |
| `src/data/legacy/` files (bridges)                         | `ls src/data/legacy 2>/dev/null \| wc -l`                                                                                                                                                                                                                                                                                                                                                                                | 0                     | 0 (peaks in M3 to M6)                |

The path-literal and event patterns are approximate (they can miss string concatenation). The M2 enforcement tests are the exact version; these greps are for quick progress tracking.

## 4. Migration checklist: every file that calls `useFileStore()`

Each file is migrated in the milestone shown. When a file is done, its box is ticked in the PR that migrates it.

| File                                                           | Milestone | Replaced by                                                                                 |
| -------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------- |
| `src/App.tsx`                                                  | M2, M9    | Mount `DomainApiProvider` (M2). Drop `FileStoreProvider`/`FileStoreGate` data role (M9).    |
| `src/hooks/useProfile.ts`                                      | M3        | `useModuleSnapshot('profile')`                                                              |
| `src/hooks/useLeverage.ts`                                     | M3        | `api.tools.leverage` + `calculations.leverage`                                              |
| `src/pages/tools/components/FICalculator.tsx`                  | M3        | `api.tools.fiSimulations`, `calculations.fiProjection`, `lastYearExpense` (bridge until M6) |
| `src/pages/tools/components/SavingsGrowthTracker.tsx`          | M3        | `api.tools.savingsOverrides`, `calculations.savingsTracker`                                 |
| `src/pages/goal/components/PayDown.tsx`                        | M3        | `api.tools.paydownLoans`, `calculations.expectedSchedule`                                   |
| `src/pages/allocation/hooks/useCustomRatios.ts`                | M3        | `api.tools.allocationRatios`                                                                |
| `src/contexts/DataContext.tsx`                                 | M4        | wrapper over `useModuleSnapshot('accounts' \| 'balances')`                                  |
| `src/pages/goal/hooks/useFinancialGoals.ts`                    | M5        | `api.goals.replacePart('financial', ...)`                                                   |
| `src/pages/goal/hooks/useGwGoals.ts`                           | M5        | `api.goals.replacePart('gw', ...)`                                                          |
| `src/pages/goal/hooks/useGoalMetrics.ts`                       | M5        | `calculations.goalMetrics`, `tools.growthSettings`, budget summary (bridge until M6)        |
| `src/pages/goal/components/GoalDetailedCard.tsx`               | M5        | `api.goals` / `calculations`                                                                |
| `src/pages/taxes/useTaxStore.ts`                               | M5        | `api.taxes`                                                                                 |
| `src/pages/goal/hooks/useYearMonthlySaving.ts`                 | M6        | `api.budget.getSummary()` / `calculations`                                                  |
| `src/pages/home/Home.tsx`                                      | M6        | `budget.getSummary`, `calculations.*`                                                       |
| `src/pages/budget/hooks/useBudget.ts`                          | M6        | `api.budget`, `api.transactions`                                                            |
| `src/pages/budget/hooks/useBudgetTargets.ts`                   | M6        | `api.budget.getTargets/saveTargets`                                                         |
| `src/pages/budget/import/hooks/useCategoryRules.ts`            | M6        | `api.budget.rules`                                                                          |
| `src/pages/budget/import/hooks/useImportWizard.tsx`            | M6        | `api.budget.import`                                                                         |
| `src/pages/transactions/Transactions.tsx`                      | M6        | `api.transactions`                                                                          |
| `src/pages/transactions/components/TransactionImportTools.tsx` | M6        | `api.budget.import`, `api.budget.rules`, `subscribe`                                        |
| `src/pages/drive/Drive.tsx`                                    | M6        | `api.drive.tree`, `transactions.renameMonth`                                                |
| `src/pages/review/hooks/useAnnualReview.ts`                    | M6        | `api.calculations.annualReview`                                                             |
| `src/search/useSearchIndexData.ts`                             | M6        | `api.search.indexData`                                                                      |
| `src/contexts/SafetyNetContext.tsx`                            | M8        | `api.health`, `api.backups`                                                                 |
| `src/contexts/LayoutContext.tsx`                               | M9        | Demo toggle through composition root                                                        |
| `src/components/FolderPicker.tsx`                              | M9        | `VaultLocator`                                                                              |
| `src/pages/settings/components/DataFolderPane.tsx`             | M9        | `VaultLocator`, `api.backups`                                                               |
| `src/pages/settings/components/LabsPane.tsx`                   | M9        | `PreferenceStore`, demo through composition root                                            |

Also in scope but not callers of the hook: `src/pages/settings/demoMode.ts` (seeded through the API, converted module by module in M3 to M6, removed in M9), `src/utils/balanceStorage.ts` (M4), `src/pages/budget/utils/budgetStorage.ts`, `budgetTargetsStorage.ts` and `import/importStorage.ts` (M6), `src/pages/taxes/types.ts` I/O helpers (M5), `src/pages/goal/utils/localStorageService.ts` (M5), `src/pages/allocation/utils.ts` (M3).

---

## M1. Safety net for the refactor (golden vaults and the format document)

**Goal.** Before any production code moves, be able to prove that files written by the app do not change, and write down the format.

**Depends on:** nothing. **Size:** S. **Production code changed:** none.

### Tasks

1. **1.1 Generator.** Add `scripts/generate-golden-vaults.ts`. It runs the existing `seedDemoData` from `src/pages/settings/demoMode.ts` against a `MemoryFileStore` with `Math.random` replaced by a fixed-seed generator (a 10-line mulberry32 is enough) and `Date` frozen to `2026-01-15T12:00:00Z`, then writes every file in the store to `fixtures/vaults/legacy-v0/` using `node:fs`. Run it once and commit the output (`npm run golden:generate`). Do not run it in CI. As built, the same script also derives the variants of 1.2. (Since 6.D the seed is `seedDemoData(store, random)` from `src/app/seedDemo.ts`, which writes the normalized budget config itself, so the extra budget save is no longer needed.)
2. **1.2 Variants.** Copy `legacy-v0` and edit by hand:
   - `legacy-v0-unknown-fields`: add `"futureField": "x"` to one account, one goal, one paydown loan, one tax item; add an extra column to one transaction CSV.
   - `future-major`: add `worth.json` with `{"formatVersion":{"major":99,"minor":0}}`.
   - `corrupt-accounts`, `corrupt-budget`, `corrupt-csv`: one invalid file each (truncated JSON; bad `categories.json`; a balances CSV with a garbage row).
3. **1.3 Round-trip test.** Add `src/test/golden/golden.test.ts`. A helper reads a fixture folder into a `MemoryFileStore`. For `legacy-v0` the test:
   - loads each module with the **current** loader (`loadBalances`, `loadBudgetStoreStrict`, `loadGoalsFile`, `loadTaxStore`, `loadCustomRatios`, `readJSON` for the rest),
   - saves it back with the current saver and no edits,
   - asserts the bytes of each non-derived file are identical to the fixture.
     The `future-major` test is `it.skip('M7: refuse newer major')`. The unknown-fields test is **not** skipped: it passes against today's loaders (they pass whole records through), and it must keep passing through M3 to M6 so a typed codec cannot silently drop a field. Corrupt fixtures assert today's behavior (fallback value returned, safety net holds writes in the browser store; for the memory store assert only that load does not throw).
4. **1.4 Format document.** Write `docs/specs/data-format.md`: per file, a table of fields with type, required, default, and who writes it. Derive it from the fixtures and the types in section 10.1 of the design document; where the two disagree, the code wins and you note it.
5. **1.5 Fix the obvious gaps you find** in the format document as questions, not code changes.
6. **1.6 Counters script.** Add `scripts/arch-progress.sh` that prints the counters in section 3 of this document. Record today's output in the PR description.

### Tests

`npm run test:run -- src/test/golden` green on `main` with no `src/` production change.

### Exit check

- The golden test passes against `main`, unmodified production code.
- `git diff main --stat -- src ':!src/test'` shows no production change.
- `docs/specs/data-format.md` lists every file in section 10.1.

### Traps

- Fixtures must contain every file kind, including a tax PDF stand-in (any small binary), a `_backups/` entry, and an unrelated user file at the root (the format must not delete unknown files).
- Derived files (`budget/summary-cache.json`, `_backups/**`) are excluded from byte comparison.

---

## M2. Skeleton

**Goal.** All five layers exist as folders and contracts; the app runs through a composition root and a `DomainApiProvider`; no module is migrated yet.

**Depends on:** M1. **Size:** M-L. **User-visible change:** none.

### Tasks

1. **2.1 Contracts, layer 4.** Create `src/api/result.ts`, `types.ts`, `events.ts`, `index.ts` and `modules/*.ts` exactly as in sections 6 and 7 of the design document. Module files initially contain only types and interfaces (they compile, nothing implements them). Copy entity types from `src/types.ts`, `src/pages/data/types.ts`, `src/pages/budget/types.ts`, and others; **re-export from the old location** (`export type { Account } from '../../api/modules/accounts'`) so no import elsewhere changes.
2. **2.2 Contracts, layer 2.** Create `src/domain/ports/*` (`ValueStore`, the per-module stores, `ChangeFeed`, `Clock`, `IdGenerator`, `HealthStore`, `BackupStore`).
3. **2.3 Storage port and first adapter.** `src/data/storage/port.ts` (section 6.6). `src/data/storage/adapters/fileStoreAdapter.ts` implements `StoragePort` by delegating to a `FileStore` instance (`read` via `readBinary`, `write` via `writeBinary`, and so on). Add both browser and memory variants only as constructor arguments; no behavior change.
4. **2.4 Paths.** `src/data/format/paths.ts`: one exported constant or function per file in section 10.1 (`PATHS.accounts`, `balancesFile(year)`, `transactionsMonthFile(month)`, and so on). Nothing imports it yet.
5. **2.5 Change feed.** `src/data/changeFeed.ts`: a small in-memory emitter implementing `ChangeFeed`, with `emit(event)`.
6. **2.6 Platform ports.** `src/platform/clock.ts` (`systemClock`), `idGenerator.ts` (`Date.now()`-based, same as today), `preferenceStore.ts` (typed wrapper over `src/utils/storage.ts`), `lifecycle.ts` (focus, visibility, pagehide wrappers; unused for now).
7. **2.7 Composition root.** `src/app/compose.ts`: `compose({ fileStore, clock, ids, prefs }): DomainApi`. Every module field exists; unmigrated modules are implemented by `notMigrated('<module>')`, which returns `err('Internal', 'module not migrated yet')`. Nothing may call it yet.
8. **2.8 React binding.** `src/app/ApiContext.tsx` (`DomainApiProvider`, `useApi`) and `src/app/useModuleSnapshot.ts` (section 6.5). Mount the provider in `App.tsx` inside `FileStoreGate`, building from `useFileStore().fileStore`. Existing providers keep their order.
9. **2.9 Conformance runner.** `src/api/conformance/run.ts` and the scenario format (design 11.1), with one smoke scenario (`accounts.list` on `legacy-v0`) that is skipped until M4. The runner takes any `DomainApi` factory.
10. **2.10 Enforcement in report mode.** Add the lint rule from design 13.1 as `warn`. Add the dependency test and path-literal test from 13.2/13.3 in **report mode**: they print the current violations to the test output and pass; they fail only if the violation count **increases** versus a checked-in baseline file (`src/enforcement/baseline.json`). Each later milestone lowers the baseline.
11. **2.11 Performance baseline.** Add `scripts/measure-perf.ts` (Playwright): open the app in demo mode, record time from navigation to `DataContext.isLoaded`, and time of a balance edit save; print the median of 5 runs. Record `main` numbers in the PR. This is success metric 6.

### Tests

- Unit tests for `Result` helpers, the change feed, `useModuleSnapshot` (loading, ready, error, reload on event), `compose` (every module present).
- Golden test still green.

### Exit check

- App behaves identically: `npm run test:e2e` green.
- `npm run build` succeeds; the PR states the bundle size delta (should be under 1%).
- New folders exist; `compose()` returns a `DomainApi` with all modules.

### Traps

- Do not import from `src/api` into `src/utils`; the re-exports go from old to new only.
- Keep `useFileStore()` working. It is deleted in M9, not here.

---

## M3. Leaf modules: profile, tools, growth settings

**Goal.** The modules with the **direct UI writers** go through all five layers. After M3 no component in `src/pages/tools` or `PayDown` imports the store.

**Depends on:** M2. **Size:** L. **Split into PRs:** 3.A preferences and growth settings, 3.B profile, 3.C FI simulations and savings overrides, 3.D leverage and pay-down, 3.E allocation ratios.

### Tasks

**3.A Preferences and growth settings (no vault files)**

- 3.A.1 Implement the web `PreferenceStore` over the existing typed accessors in `src/utils/storage.ts`, including `subscribe(key, cb)` that listens to `storage` events and an in-process emitter.
- 3.A.2 Implement `tools.growthSettings` (`get`, `update`, `getOverride`, `setOverride`) in `src/domain/modules/tools/growthSettings.ts`, moving the sanitize/clamp logic and defaults (`8, 6, 60, 8, 3, 6000, 6000, 59.5, 59.5`) from `useGrowthSettings.ts`.
- 3.A.3 `useGrowthSettings` becomes a thin hook over the API. Replace the `growth-settings-changed` event with `PreferenceStore.subscribe`.
- 3.A.4 **Remove the direct `goal-growth-settings` read in `src/pages/goal/hooks/useGoalMetrics.ts`**; use `useGrowthSettings`.
- 3.A.5 Move `labs-changed` dispatch/listen to `PreferenceStore.subscribe` (`LabsPane.tsx`, consumers). `LabsPane`'s `useFileStore` (demo toggle) stays until M9.

**3.B Profile**

- 3.B.1 `src/data/codecs/json.ts` (shared safe JSON decode/encode returning `Corrupt` on parse failure), `src/data/repositories/profile.ts`, `src/domain/modules/profile/`, API `profile.get/update`.
- 3.B.2 Replace `useProfile.ts` internals with `useModuleSnapshot('profile')`; keep the hook's return shape (`profile`, `updateProfile`) so all consumers stay unchanged.
- 3.B.3 Convert the profile section of `demoMode.ts` to call `api.profile.update`.

**3.C FI simulations and savings overrides** (these have direct UI writers)

- 3.C.1 Repositories for `fi-simulations.json` and `savings-tracker-overrides.json`; Domain rules: simulation name trimmed, blank or duplicate rename rejected (`Validation`); override keys integer years, values finite numbers (use `loadSavingsOverrides` sanitizer).
- 3.C.2 Move `fiCalculations.ts`, `savingsCalc.ts`, `savingsOverrides.ts` pure code to `src/domain/calculations/`.
- 3.C.3 Rewrite `FICalculator.tsx` and `SavingsGrowthTracker.tsx` to use `tools.fiSimulations`, `tools.savingsOverrides`. Remove `useFileStore`, direct reads/writes, `tools-changed` dispatch. **Intentional change 12.3-a:** when the load returns an error, show the screen with an empty value and disable save (add a short inline note).
- 3.C.4 `getLastYearExpense()` becomes `calculations.lastYearExpense(year)`. It needs budget data: use a **bridge** (`src/data/legacy/budgetBridge.ts`, implements the final `TransactionsStore`/`BudgetStore` methods it needs by calling `loadBudgetStore`). Failure still yields `0`.
- 3.C.5 Savings tracker needs the budget store: same bridge.

**3.D Leverage and pay-down**

- 3.D.1 Repositories for `leverage.json` (read as `Partial<LeverageSettings>` merged over `EMPTY_LEVERAGE_SETTINGS`) and `paydown-loans.json`.
- 3.D.2 Extract `computeAcquisition`, the current-ratio math and `buildExpectedSchedule` into `src/domain/calculations/` as pure functions with tests (they are already tested only through UI; add direct tests: zero-rate loan divides principal by term; credit card uses entered payment, max term or 600 months; target ratio rules).
- 3.D.3 `useLeverage` keeps its return shape but reads/writes through `tools.leverage`. `PayDown.tsx`: remove the direct `readJSON`/`writeJSON`/`subscribe`, use `tools.paydownLoans`. New id remains `Date.now()` via `IdGenerator`. **Resolve the unverified items** (14.3 in the design): read the loan form and write down the numeric/date validation that exists today; keep it, add no new validation.

**3.E Allocation ratios**

- 3.E.1 Repository for `allocation.json`; `useCustomRatios` uses `tools.allocationRatios`; remove the `allocation-changed` dispatch in `allocation/utils.ts` and delete `loadCustomRatios`/`saveCustomRatios` from the page.
- 3.E.2 Move the in-hook math of `useAllocationData` that is pure into exported functions in `src/domain/calculations/allocation.ts` (leave data fetching in the hook for now; it still reads accounts via `DataContext`).
- 3.E.3 Move `useGoals.ts` (allocation) interpolation of constant and gradual percentages into the same module.

**All sub-milestones**

- Replace every `tools-changed` dispatch and listener with `api.subscribe({ modules: ['tools'] })`. Pay-down and profile now notify too (12.3-b).
- Remove the converted sections of `demoMode.ts` direct writes in favor of API calls.
- Lower the baselines in `src/enforcement/baseline.json`.

### Tests

- Codec tests for each file with `legacy-v0` data: decode, encode, byte-identical.
- Conformance scenarios: `tools.fiSimulations` get/replace; "failed load makes replace return `Stale`/`Unavailable` without writing"; profile merge.
- Unit tests for the extracted pure functions.
- Existing component tests for `FICalculator`, `SavingsGrowthTracker`, `PayDown`, `LeverageGoal`, `Allocation` pass; Playwright `cross-page-profile-tools.spec.ts` unmodified.

### Exit check

- `grep -rl "useFileStore" src/pages/tools src/hooks/useProfile.ts src/hooks/useLeverage.ts src/pages/goal/components/PayDown.tsx src/pages/allocation/hooks/useCustomRatios.ts` returns nothing.
- `tools-changed`, `growth-settings-changed`, `allocation-changed` do not appear in `src` outside tests (and `labs-changed` is gone).
- Conformance scenarios for `profile` and `tools` pass; golden test passes.
- `src/data/legacy/` contains only `budgetBridge.ts` (listed for deletion in M6).

### Traps

- `fi-simulations.json` identity is the **name**; do not invent ids.
- `leverage.json` must keep merging defaults on read so older files with missing fields still load.
- `savings-tracker-overrides.json` keys are numbers in memory and strings in JSON; the codec owns that conversion.
- Growth settings are localStorage, not vault files. Do not add them to the vault.

---

## M4. Accounts, balances, calculations

**Goal.** `DataContext` runs on the Domain API; net-worth and check-in logic becomes the `calculations` module.

**Depends on:** M3. **Size:** M-L. **PRs:** 4.A accounts, 4.B balances, 4.C calculations, 4.D DataContext wiring.

### Tasks

**4.A Accounts**

- 4.A.1 `src/data/repositories/accounts.ts` with the `Account[]` codec: numeric ids on disk, `EntityId` strings in the API (`String`/`Number` in the codec). Missing file reads as `[]`. **Do not add duplicate-name validation** (none exists today).
- 4.A.2 Domain `accounts.replace`: validates enums and non-empty name; `nextId` rule = max existing + 1 (or 1) as in `parseCsvImport`.
- 4.A.3 The direct write in `settings/demoMode.ts` becomes `api.accounts.replace`.

**4.B Balances**

- 4.B.1 `src/data/repositories/balances.ts` from `src/utils/balanceStorage.ts`: list `balances/`, accept only `YYYY.csv`, sort ascending, skip header/short rows/non-finite values, **no ids on disk**. Keep the two critical behaviors: all writes queued before the first await; obsolete year files deleted only after all writes succeed. Move its tests with it, plus a fault-injection test (a failing write for one year leaves old files intact).
- 4.B.2 API balance type has no id; sorting is `(month, accountId)`. Find every use of `BalanceEntry.id` in `src` (`grep -rn "\.id" src/pages/data src/pages/home src/pages/review` and read results); if any caller depends on the regenerated id, replace it with `(accountId, month)` and note it in the PR. **Resolve the unverified item:** how spreadsheet edits create new balance rows (read `BalanceSpreadsheet.tsx`); the API still takes the final array.

**4.C Calculations**

- 4.C.1 Move pure code into `src/domain/calculations/`: `getLatestGoalTotals` -> `goalTotals`, `getMonthStatus`/`getPartialMonth`/`getCheckInState`/`getCheckInRequestMonth` (replace `new Date()` parameters with `Clock`-supplied `now`), `parseCsvImport` -> `parseBalanceCsv`, `exportCsv` -> `formatBalanceCsv`, and `review/utils/netWorth.ts` (`buildMonthTotals`, `resolveAnchors`, `buildSeries`, `buildNetWorthReview`). Leave re-exports at the old paths for one release; remove in M9.
- 4.C.2 Move their tests alongside; no assertion changes.

**4.D Wiring**

- 4.D.1 `DataContext.tsx` keeps its public value (`accounts`, `balances`, `allMonths`, `isLoaded`, `loadFailed`, `setAccounts`, `setBalances`) but is implemented with `useModuleSnapshot('accounts')` and `('balances')`. Because the balance API has no `id`, adapt at this boundary: if existing consumers still read `BalanceEntry.id`, the context adds a synthetic index (documented, removed in M9).
- 4.D.2 Remove its `subscribe('accounts.json')` and `data-changed` listener. `SafetyNetContext` still dispatches `data-changed` until M8: **bridge it** by having the compose root subscribe to the legacy event and `emit` a `ChangeEvent` (a 10-line shim in `src/app/legacyEvents.ts`, `TODO(M8): delete`).
- 4.D.3 `useAnnualReview`'s retry dispatch of `data-changed` is replaced by `reload()` from the hook (the annual review migration itself is M6).

### Tests

- Codec and repository tests for accounts and balances, golden round trip for both.
- Conformance: "list accounts on legacy-v0", "replace balances removes an emptied year only after writes succeed", "failed load disables save".
- Existing `Data`, `Home`, `CheckIn` tests and `e2e/accounts-modal.spec.ts`, `cross-page-import-export.spec.ts`, `cross-page-home.spec.ts` unmodified.

### Exit check

- `DataContext.tsx` no longer imports `useFileStore`, `balanceStorage`, or listens to `data-changed`.
- `src/utils/balanceStorage.ts` deleted (moved).
- Same screens, same e2e; the progress counters drop by the files listed for M4.

### Traps

- Account `linkedAccountId` is a number on disk and a string in the API; the codec converts both ways. Test it.
- Do not "tidy" the CSV import parsing rules (ISO-like then slash then `Date`); they are behavior.
- Month strings are `YYYY-MM` everywhere; do not introduce `Date` objects at the API boundary.

---

## M5. Goals and taxes

**Goal.** Goals (financial and GW) and taxes (checklists, templates, documents) behind the API.

**Depends on:** M4. **Size:** L. **PRs:** 5.A goals data and API, 5.B goals calculations, 5.C taxes.

### Tasks

**5.A Goals**

- 5.A.1 **Resolve unverified items first.** Find where financial-goal ids are created (`grep -rn "id:" src/pages/goal/utils src/pages/goal/hooks src/pages/goal/*.tsx` and read the form submit path) and whether `importGwGoals` should migrate. Write the answers in the PR; keep today's behavior.
- 5.A.2 `src/data/repositories/goals.ts` with a codec for `{ financialGoals, gwGoals }`, **including the legacy migrations** (`planName`->`goalName`, `fiPlanId`->`fiGoalId`, `fiGoal` recalculation) from `localStorageService.ts` (`migrateGoals`, `migrateGwFields`). The repository owns a **serialized read-modify-write queue** for `savePart` (moved from `saveGoalsPart`); do not remove it.
- 5.A.3 Domain rules: create prepends, update replaces by id, reorder follows supplied ids and drops unknown, GW create appends, update merges permitted fields, `deleteGwGoalsForFiGoal`, copy resets GW `currentSavings` to 0, rename trims and rejects empty.
- 5.A.4 `useFinancialGoals`/`useGwGoals` I/O moves behind `api.goals`; hooks keep their return shapes. `GoalsContext` keeps UI-only state (the 10-second undo, drawer).
- 5.A.5 Remove `localStorageService.ts` (moved), `GoalDetailedCard.tsx` store calls, and the goals section of `demoMode.ts`.

**5.B Goals calculations**

- 5.B.1 Move `goalMath.ts`, `goalCalculations.ts`, `lifecycleProjection.ts` to `src/domain/calculations/` with their tests. Where they take `Date.now()` or `new Date()`, inject `now`.
- 5.B.2 `useGoalMetrics.ts` reads budget annual savings via `getBudgetSaveRate(fileStore)`; route it through `budget.getSummary()` using the **bridge** (final `BudgetStore.loadSummary`, backed by the old function) until M6.
- 5.B.3 `calculations.goalMetrics`, `lifecycle`, `requiredMonthlySaving` exposed in the API.

**5.C Taxes**

- 5.C.1 `src/data/repositories/taxes.ts`: `taxes/{year}.json`, `taxes/templates.json`, `taxes/{year}/files/{name}` binary; port the helpers in `src/pages/taxes/types.ts` (`loadTaxYears`, `loadTaxYear`, `saveTaxYear`, `deleteTaxYear`, `loadTemplates`, `saveTemplates`) and `uniqueTaxFileName`. The stored metadata always has `content` cleared.
- 5.C.2 Domain: new-year defaults (primary paystubs, partner paystubs if a partner exists), backfill of missing paystub items on existing years, 10 MB upload limit, display name `Owner_Label.ext`, template import creating fresh ids with empty `accountIds` and `files`, account suggestions (not already linked in that year, owner match). Move `buildTaxTree` into the `drive.tree()` use case input (completed in M6).
- 5.C.3 **Intentional change 12.3-c:** `putDocument` writes bytes first and awaits, then metadata and awaits; either failure returns an error. Add a fault-injection test: fail the metadata write, assert the bytes are deleted or reported (decide with the reviewer; default is delete the orphan best effort and return the error).
- 5.C.4 Resolve unverified items: template id generation; whether anything listens to `tax-store-changed` (if not, delete the dispatch).
- 5.C.5 `useTaxStore.ts` becomes `useModuleSnapshot`-based; `Taxes.tsx` unchanged in appearance. Remove `tax-store-changed`.

### Tests

- Goals: legacy field migration test against `legacy-v0`, "two parts saved concurrently both survive", reorder and copy rules (port existing tests).
- Taxes: upload limit, unique names, new-year defaults, `deleteYear` removes known files then the year file, fault-injection as above. Playwright for Goals and Taxes unmodified.

### Exit check

- `useFinancialGoals`, `useGwGoals`, `useGoalMetrics`, `GoalDetailedCard`, `useTaxStore` no longer import `useFileStore` or storage helpers.
- `tax-store-changed` is gone from `src`.
- Golden test passes with goals and taxes round-tripping byte-identically.
- `src/data/legacy/` still only holds the budget bridge.

### Traps

- Two hooks write one file. A naive `replace` of the entire file from each hook will lose the other's changes; always go through `replacePart`.
- Tax file names are user-visible; the `(2)` suffix rule is behavior.
- Do not change the stored shape of `TaxDocFile` (including `storedName`).

---

## M6. Budget and transactions (the big one)

**Goal.** Budget, transactions, import wizard, rules, targets, drive, search and annual review behind the API. `budgetStorage.ts` is split into Domain and Data.

**Depends on:** M5. **Size:** L (split into three PRs; do not do it in one). **PRs:** 6.A transactions and drive, 6.B budget config, targets, summary, 6.C import and rules, 6.D read use cases (annual review, search, home).

### Tasks

**6.A Transactions and Drive**

- 6.A.1 `src/data/repositories/transactions.ts` (`transactions/{yyyy}/{yyyy-mm}.csv`): `listMonths`, `loadMonth`, `loadAll`, `saveMonths` (queue all writes before awaiting), `deleteMonth`. CSV codec keeps column order and extra columns; canonical header `Date,Category,Amount,Description`.
- 6.A.2 **Resolve unverified item:** read the Transactions page CSV builder; confirm extra columns are preserved on edit. If not, record it as an issue; the codec preserves them regardless (fix scope: Transactions page only if it is a one-line change; otherwise file an issue).
- 6.A.3 Domain: `addTransaction`, `renameMonth` (from `renameBudgetMonth`; warn-and-replace semantics stay in the UI via `{ replace }`).
- 6.A.4 `Transactions.tsx` uses `api.transactions`; remove `budget-changed` and `storage` listeners in favor of `subscribe`.
- 6.A.5 `drive.tree()`: Domain use case built from `TransactionsStore` and `TaxStore` plus accounts and profile (replacing `buildDriveTree(fileStore, ...)`). **Resolve unverified item:** confirm Drive lists nothing outside budget and tax files (`grep -n "listFiles" src/pages/drive`, run `e2e/drive.spec.ts`). `Drive.tsx` rename uses `transactions.renameMonth`.
- 6.A.6 Delete the `src/data/legacy/budgetBridge.ts` methods that this PR replaces; keep what 6.B still needs.

**6.B Budget config, targets, summary**

- 6.B.1 Split `budgetStorage.ts`: I/O to `src/data/repositories/budget.ts` (`budget/categories.json`, `targets.json`, `summary-cache.json`); `DEFAULT_GROUPS`, `EMPTY_STORE`, `cloneGroup`, `getExpenseGroups`, `getIncomeGroups`, `getGlobalCategoryGroups`, `updateGlobalCategoryGroups`, `createYear`, normalization (dedupe, ensure fallback groups, separate income/expense fallbacks) to `src/domain/modules/budget/`. **Delete** the two other empty-store copies in `useBudget.ts` and `TransactionImportTools.tsx`.
- 6.B.2 Targets: move validation (`budgetTargets.ts`: finite non-negative, max 9,999,999.99, history sorted, last duplicate `from` wins, version 1 only, drop malformed entries) into the Domain; `budgetTargetsStorage` I/O into the repo. Unreadable targets => `Corrupt`, and the UI is read-only as today.
- 6.B.3 Summary cache: `budget.getSummary/saveSummary`. Resolve the unverified staleness question by documenting what `useBudget` does and writing a test that pins it; do not change it.
- 6.B.4 `useBudget.ts` and `useBudgetTargets.ts` use the API. `loadBudgetStore` (lenient) is deleted; every caller uses strict `Result` handling.
- 6.B.5 Remove `budget-changed` dispatches in `saveBudgetConfig`, `saveBudgetStore`, `saveMonths`.

**6.C Import wizard and rules**

- 6.C.1 `import-formats.json` and `category-rules.json` repositories: `schemaVersion` 1; higher is `UnsupportedVersion`; malformed is `Corrupt`; **saves refuse to overwrite** unreadable or newer files (port from `importStorage.ts`).
- 6.C.2 Domain use cases `commit`, `undo`, `recategorize`, `mergeCategories` from `commitImport.ts`, `recategorize.ts`, `retargetStoredRules`: keep snapshots, rollback after write failure, undo only if the touched CSV still matches. Pure planning (`normalizeRows`, `buildImportPlan`, rules) moves to the Domain unchanged.
- 6.C.3 `useImportWizard.tsx`, `useCategoryRules.ts`, `TransactionImportTools.tsx`, `useDriveUpload.ts` use the API. `TransactionImportTools.adopt`'s explicit `budget-changed` dispatch is deleted (the Domain emits).
- 6.C.4 The wizard reducer and phases stay in the UI.

**6.D Read use cases**

- 6.D.1 `calculations.annualReview(year)` from `useAnnualReview` and `review/utils/*` (strict loads, `buildNetWorthReview`, `summarizeBudgetYear`, `chooseCashflow`, `snapshotGoals`, `rankGroups`; birthday default `1990-01`). `useAnnualReview` becomes a thin hook; remove its three event listeners and the `data-changed` dispatch.
- 6.D.2 `search.indexData()`; `searchIndex.ts` stays pure; `useSearchIndexData` uses the API.
- 6.D.3 `Home.tsx`: replace `loadBudgetStore(fileStore)` with `api.budget.getSummary` / `api.transactions` and `calculations.spendingTargetsLine`; `useYearMonthlySaving.ts` too.
- 6.D.4 Delete the remaining bridge (`src/data/legacy/budgetBridge.ts`) and the FI calculator's temporary use of it (it now calls the real `lastYearExpense`).
- 6.D.5 Convert the remaining sections of `demoMode.ts` (transactions, budget, targets, taxes, allocation, tools) to API calls; the file becomes `src/app/seedDemo.ts` and takes `random`.

**As built (6.D).** `calculations.annualReview(year)` and `annualReviewYears()` are Domain use cases (the year list does not need the manual savings log). `search.indexData()` is on the API. `spendingTargetsLine` moved to the Domain. `useBudget.uploadCSV` and the income-seeding write are gone (income categories are derived on read); the UI `addDiscoveredCategories` copy and `renameBudgetMonth` are deleted. `src/app/seedDemo.ts` seeds through the API; `scripts/generate-golden-vaults.ts` passes it a seeded `random` and the committed fixtures are byte-identical. The API-to-window `budget-changed` bridge is removed. Kept on purpose: the window-to-feed `budget-changed` listener and the `categories.json` external-change watcher (`e2e/annual-review.spec.ts` and `e2e/import-wizard.spec.ts` depend on them; M9), `data-changed` (`SafetyNetContext`, M8), and the `app/budgetRules`, `app/importRules` and `app/calculations` facades (the UI still holds whole-store state in `useBudget` and the wizard plans on screen; M9).

### Tests

- Port all existing budget, transactions and import tests; **`e2e/import-wizard.spec.ts`, `e2e/budget.spec.ts`, `e2e/budget-targets.spec.ts`, `e2e/annual-review.spec.ts`, `e2e/drive.spec.ts` pass unmodified.**
- New conformance scenarios: unreadable targets file blocks save; newer import-formats schema refuses overwrite; commit rolls back touched months on write failure; strict load failure disables import; legacy `incomeCategoryGroups` is accepted on read and normalized on write.
- Golden test round-trips every budget file byte-identically except `summary-cache.json`.

### Exit check

- No `fileStore`, no data path literal and no `budget-changed` outside `src/data` for these modules; `src/data/legacy/` empty.
- All files marked M6 in section 4 are migrated and unchecked ones are zero.
- Counters: events 24 -> about 3 (only `data-changed` shim and safety-related ones remain; all removed in M8/M9), path literals near 0 outside `paths.ts`.

### Traps

- Preserve `saveMonths` semantics (report failed months, event only on success) versus `saveBudgetStore` (rewrite all). Do not collapse them into one.
- Reserved group ids `others`, `removed`, `income-others` are behavior.
- Dedupe key excludes category; multiset counting must stay.
- The summary cache is **derived**: never back it up and never treat it as source of truth.

---

## M7. Manifest and compatibility rules

**Goal.** The folder gets a version; other clients can safely coexist.

**Depends on:** M6. **Size:** M. **First milestone that changes bytes on disk** (adds one file).

### Tasks

1. **7.1 Manifest.** `src/data/format/manifest.ts`: read/write `worth.json` as in design 10.3; absent means format 0. Created on the first write after this change; contents as specified. The write goes through the same safety path as any file.
2. **7.2 Compatibility check at open.** Layer 1 reads the manifest at connect. Major greater than supported => every module `UnsupportedVersion` for writes, reads still work. A module version greater than supported marks only that module read-only. Wire `capabilities: 'read'` through `compose`.
3. **7.3 Unknown-field preservation.** Every codec decodes into `{ known fields, extra }` and encodes both. Start with accounts, goals, loans, tax items, profile, then budget files. Un-skip the `legacy-v0-unknown-fields` test.
4. **7.4 Unparseable CSV rows retained.** `balances` and `transactions` codecs keep rows they cannot parse in an `unparsed` list and write them back in original relative position. Add tests.
5. **7.5 Migration framework.** `src/data/format/migrate.ts`: ordered migrations from format `n` to `n+1`; a backup of every file touched is taken first. Ships with no migrations (format stays 1.0); the framework is tested with a synthetic migration in the test only.
6. **7.6 Old app interop.** Add a test that the **pre-M7 loaders** (still reachable in the golden test via the old functions or a tag) load a folder written after M7 and ignore `worth.json`. Run `fixtures/vaults/legacy-v0` through both directions.
7. **7.7 UI.** A read-only banner for `UnsupportedVersion` using the existing banner pattern in `SafetyNetContext`; text from the copy in design 12.1 (final wording agreed with the product owner).

### Tests

`legacy-v0-unknown-fields`, `future-major` and the new unparsed-row tests pass; all prior tests pass; golden byte-stability holds for data files.

### Exit check

Success metric 5 holds both ways: a folder written before this work loads unchanged; a folder written after loads in the app before this work.

### Traps

- `worth.json` must not be written by read-only or demo (memory) sessions to a real folder.
- Do not rewrite data files just to add the manifest.

---

## M8. Port purification and safety middleware

**Goal.** `FileSystemDirectoryHandle` leaves shared code. The safety net becomes middleware around the storage port, with the memory adapter showing no safety API. **This is the riskiest milestone.**

**Depends on:** M7. **Size:** L. **PRs:** 8.A port capabilities and adapters, 8.B middleware, 8.C health/backups API, 8.D cleanup. Run the manual protocol before merging 8.B.

### Tasks

1. **8.1 Real adapters.** `src/data/storage/adapters/browserFolder.ts`: takes `FileSystemDirectoryHandle` in its constructor; contains the logic of `fileStore.ts` that talks to handles (read/write/list/stat, per-path debounce 300 ms, Web Locks, `BroadcastChannel('filestore-sync')`, read cache). `handlePersistence.ts` moves to `src/platform/vaultLocator.ts` (IndexedDB `filestore-handle`/`handles`/`root`). `memory.ts` replaces `memoryFileStore.ts`. Declare capabilities per adapter.
2. **8.2 Middleware.** `src/data/middleware/safety/`: wraps any `StoragePort` that has `conditionalWrite` or `modifiedTime`. Move, do not rewrite: `safetyNet.ts`, `backupManager.ts`, `corruptCopy.ts`. The wrapper provides: write coalescing at 120 ms with safety on, fingerprint staleness checks, backup snapshots (newest 10, six-hour refresh, eligibility rules), corrupt copy with read-back verification, held-write errors mapped as in design 7.8, permission recovery, flush on `Lifecycle` events (`pagehide`, hidden, `beforeunload` with `hasUnsavedWork`).
3. **8.3 Health and backups API.** `api.health` and `api.backups` implemented by the middleware; `SafetyNetContext` becomes a thin wrapper. Replace the `data-changed` dispatches on restore/resolve with `ChangeEvent`s (causes `restore` and `external`) and delete the `src/app/legacyEvents.ts` shim from M4.
4. **8.4 Display refs.** `resolveCorrupt` and `resolveExternal` take an opaque `FileRef` (label for display, key for the call) instead of a path string.
5. **8.5 Capability-driven composition.** `compose` wraps the safety middleware only when the adapter declares the needed capabilities; the memory adapter gets none, so `health.snapshot()` returns the empty snapshot and `backups.list()` returns `[]`.
6. **8.6 Cleanup.** `src/utils/fileStore.ts`, `fileStoreTypes.ts`, `fileStoreAdapter.ts` removed or reduced to re-exports; nothing under `src/data` outside `adapters/browserFolder.ts` and `src/platform/vaultLocator.ts` mentions a handle type (grep `FileSystemDirectoryHandle` to prove it).

### Tests

- **All existing safety-net tests pass unmodified**: unit tests for `safetyNet`, `backupManager`, `corruptCopy`, `fileStore` behavior, and `e2e/data-safety-net.spec.ts`. If one must change, stop and ask in the PR why.
- Fault injection suite (`src/data/faults.test.ts`): permission loss mid-flush, quota error, held corrupt file, stale file, two tabs writing, flush on page hide with 10 queued writes.
- Conformance suite runs against both adapters (browser via a fake directory handle, memory).

### Manual protocol (required before merging 8.B)

Follow `docs/specs/data-safety-net.md` section 7.5 on a **real folder** with two browser tabs (the item tracked in issue #298): kill the tab mid-save, revoke permission, edit a file externally, corrupt a file, restore from backup. Record the result in the PR.

### Exit check

- Existing safety-net suites green and unmodified.
- `grep -rn "FileSystemDirectoryHandle" src` matches only `browserFolder.ts`, `vaultLocator.ts` and tests.
- Memory adapter exposes no safety API.
- Performance within 10% of the M2 baseline.

### Traps

- Writes must still be queued **before** awaiting (page-hide flush depends on it).
- Cache invalidation across tabs is `BroadcastChannel` message based; keep the channel name `filestore-sync`.
- A safety held-write must reject to the caller as `Corrupt`/`Stale`; do not swallow it.

**As built (8.A).** `FileSystemFileStore` moved unchanged to `src/data/storage/adapters/browserFolder.ts` as `BrowserFolderAdapter` (the constructor takes the handle, `init(handle)` still works; the debounce, Web Locks, `filestore-sync` channel, read cache and the safety logic are as they were), `MemoryFileStore` to `adapters/memory.ts` as `MemoryAdapter`, and `handlePersistence.ts` to `src/platform/vaultLocator.ts`. The old paths re-export (removed in 8.D). Each adapter declares `capabilities` (`BROWSER_FOLDER_CAPABILITIES`: `modifiedTime`, `locking`, `watch`, `atomicReplace`, `holdsFailedWrites`; `MEMORY_CAPABILITIES`: `watch` only); `FileStoreAdapter` and `compose` read them, and `compose` creates `worth.json` by default only when `supportsSafetyMiddleware(capabilities)`. The conformance scenarios run against both adapters (`src/test/fakeDirectoryHandle.ts`); the one allowed difference is a held write, which the browser adapter rejects as `Corrupt` where the memory adapter leaves `Unavailable` to the repository. Still open for 8.B and 8.D: `createHandleIO` in `backupManager.ts` (8.B), `FileStore.init/getHandle` in `fileStoreTypes.ts` and `FileStoreContext.connect` (8.D).

**As built (8.B).** The safety net is middleware: `safetyNet.ts`, `backupManager.ts` and `corruptCopy.ts` moved (`git mv`) to `src/data/middleware/safety/` with re-exports at `src/utils/*`; `SafetyMiddleware` owns coalescing (120 ms), fingerprint checks, backups, corrupt quarantine, held writes, permission recovery and the flush on `Lifecycle` hide. `GuardedFileStore` and `withSafetyMiddleware` put it in front of an adapter and keep the legacy `SafetyNetStore` surface, so `SafetyNetContext` and `FileStoreContext` are unchanged. `BrowserFolderAdapter` is now a plain adapter over a `FolderPort` (`src/data/storage/folderPort.ts`, `adapters/handleIO.ts` holds `createHandleIO`). `compose` wraps the middleware only when the adapter declares `modifiedTime` or `atomicReplace`; the memory adapter has no safety API. `holdsFailedWrites` is declared by the middleware and is true only while safety is enabled. Held writes now reject as `Corrupt` or `Stale` with fixed, path-free messages (delete previously leaked the raw error). New: `src/data/faults.test.ts` (permission loss mid-flush, quota, corrupt, stale, two tabs, page-hide flush of 10 queued writes) and `e2e/data-safety-real-handle.spec.ts` (real OPFS handle, see `data-safety-net.md` 7.5). Test changes: `fileStore.test.ts` reaches internals through `store.host` and `store.middleware` (access paths only, no assertion changed), `capabilities.test.ts` asserts the truthful `holdsFailedWrites`. Design 7.8 maps `unseen-file` to Conflict; it stays `Stale` for now. Writes queued in the adapter's 300 ms queue before safety is enabled mid-session flush without guards (safety is enabled once at connect). The manual protocol on a real iCloud folder is still required before rollout.

**As built (8.C).** `SafetyMiddleware` implements `api.health` (`snapshot`, `subscribe`, `retryFailed`, `reconnect`, `checkExternal`, `resolveExternal`, `resolveCorrupt`, `flush`, `hasUnsavedWork`) and `api.backups` (`list`, `restore`) through `src/data/middleware/safety/safetyApis.ts`; `compose` registers them only when the store carries the middleware, so the memory adapter still reports the empty snapshot and `backups.list()` returns `[]`. `SafetyNetContext` is a thin wrapper over them. Restore and external changes publish `ChangeEvent`s (causes `restore` and `external`) on the change feed; `src/app/legacyEvents.ts` and its test are deleted and nothing dispatches `data-changed` any more. The `categories.json` watcher is now the middleware's external-change detection (feed cause `external`). One window listener remains: `compose.ts` still listens for a window `budget-changed` event because `e2e/annual-review.spec.ts` dispatches it and expects the error alert (`TODO(M9)`; the progress script's single-line regex does not see it, so the events counter reads 0). 8.4: `resolveCorrupt` and `resolveExternal` take an opaque `FileRef` (`{ label, key }`), results and errors carry no paths, and `data-backup-path` became `data-backup-key`. `resolveCorrupt` returns `{ restoredStamp }` rather than `Result<void>`, and a failed reload after a resolve still announces `external`, as `data-changed` did. Tests: `safetyApis.test.ts` (conformance and fault cases for health, backups and `FileRef`).

**As built (8.D).** The `src/utils` safety and store shims are gone: `fileStoreTypes.ts` is `src/data/storage/fileStore.ts`, `safetyNet`, `backupManager` and `corruptCopy` tests live beside the middleware, and `memoryFileStore` is `adapters/memory.ts` (it still exports a `MemoryFileStore` alias, `TODO(M9)`). `Lifecycle.onBeforeUnload` joins `onHide`, so the middleware owns the flush and the leave prompt and `usePageHideFlush` is removed (it now runs only while the safety net is on; memory and demo stores have no debounce to flush). UI contexts build stores through `src/app/fileStores.ts` (`TODO(M9)`: goes with `FileStoreContext`'s data role). `FileSystemDirectoryHandle` appears only in `browserFolder.ts`, `handleIO.ts`, `vaultLocator.ts` (`VaultRoot` alias), `vite-env.d.ts`, `fakeDirectoryHandle` and tests. The old `fileStore.test.ts` moved to `src/data/middleware/safety/guardedFileStore.test.ts` with its duplicate fake handle replaced by `src/test/fakeDirectoryHandle.ts`. Still for M9: `useFileStore` callers (6), `FileStoreContext`'s legacy path literals, the `budget-changed` listener.

---

## M9. Enforcement and cleanup

**Goal.** The boundaries are enforced by tools, and the migration scaffolding is deleted.

**Depends on:** M8. **Size:** S-M.

### Tasks

1. **9.1 Turn warnings into errors.** Lint rule from design 13.1 at `error`; dependency test and path-literal test (13.2, 13.3) fail on any violation; event test (13.4) added. Delete `src/enforcement/baseline.json`.
2. **9.2 Delete scaffolding.** `src/data/legacy/` (must be empty), `src/app/legacyEvents.ts`, old re-exports left in M2 and M4, `useFileStore` and `FileStoreContext`'s data role (keep only `VaultLocator`-related pieces), E2E legacy localStorage mirroring in `FileStoreContext.tsx`, `src/utils/*Storage.ts` leftovers.
3. **9.3 Remaining callers.** `LayoutContext` demo toggle, `FolderPicker`, `DataFolderPane`, `LabsPane` and `App.tsx` use the composition root and `VaultLocator`; `e2e` seeding goes through `seedDemo`.
4. **9.4 Docs.** Update `CONTRIBUTING.md` ("File layout", "Events", "UI preferences" sections), `docs/filesystem-storage-architecture.html`, the wiki Architecture page, and `docs/README.md` (add the three specs); mark `data-api-layers.md` section 15 as delivered. Add "how to add a module" (design appendix B) to `CONTRIBUTING.md`.
5. **9.5 Verify success metrics 1 to 6** (parent section 1) and put the evidence in the PR: lint run, dependency test output, zero event grep, conformance results for both adapters, golden both directions, perf numbers vs M2.

### Exit check

- All six success metrics demonstrated in the PR description.
- Progress counters all at their goals.
- `npm run typecheck`, `npm run lint`, `npm run test:run`, `npm run test:e2e`, `npm run build` all green.

**As built (M9).** Delivered in two PRs.

- **9.A.** `FileStoreContext`, `useFileStore`, `src/app/fileStores.ts` and the E2E legacy mirroring are replaced by `src/app/VaultContext.tsx` (`useVault`, `VaultProvider`: folder pick, restore, disconnect, demo and e2e mode selection, and switching the safety net on for a real folder) and `src/app/e2eVault.ts`. `VaultLocator` gained `pickVaultRoot` and `restoreVaultRoot`. `SafetyNetContext` reads the vault context and the API. The `pages` shims (`budgetTargets`, `monthStatus`, `checkInRequest`, `goalCalculations`, `goalMath`, `lifecycleProjection`, `budgetStorage`) are gone; their callers import from `src/app/calculations` and `src/app/budgetRules`. `src/data/legacy/` no longer exists.
- **9.B.** The lint rule runs at `error` (it uses `regex` patterns: the glob form never matched `../` specifiers, so it was silent while in report mode). The dependency and path-literal tests have no baseline, `src/enforcement/events.test.ts` is new, and `baseline.json` and `UPDATE_ENFORCEMENT_BASELINE` are removed. `scripts/arch-progress.sh` counts listeners across line breaks.
- **Kept on purpose.** `e2e/annual-review.spec.ts` dispatches a window `budget-changed` event after rewriting the budget config behind the app's back and expects the error alert, and specs may not change. `src/app/e2eVault.ts` listens for that one event in e2e mode only and turns it into a store announcement. The event test allows exactly that listener and `arch:progress` reports it on a separate line.
- **Follow-ups.** The five `src/app/*` facades (`budgetRules`, `calculations`, `importRules`, `goalRules`, `taxRules`) and `utils/csvUtils.ts` stay until screen state moves behind the API. `BalanceEntry` keeps its synthetic numeric ids (`contexts/DataContext.tsx`). `MemoryFileStore` stays as an alias of `MemoryAdapter` for the fixtures and the demo seed.

---

## 5. Cross-milestone tracking

Update this table in each PR (or in the tracking issue).

| Milestone | PRs                                 | Status    | Counters after (use / calls / events / literals) | Notes                                                                                                                                                                                                                                      |
| --------- | ----------------------------------- | --------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| M1        | #319                                | merged    | 29 / 67 / 24 / 57                                |                                                                                                                                                                                                                                            |
| M2        | #320                                | merged    |                                                  |                                                                                                                                                                                                                                            |
| M3        | #322                                | merged    |                                                  |                                                                                                                                                                                                                                            |
| M4        | #323                                | merged    | 22 / 48 / 13 / 42                                |                                                                                                                                                                                                                                            |
| M5        | #324                                | merged    |                                                  |                                                                                                                                                                                                                                            |
| M6        | #325, #326, #327, #328 (6.A to 6.D) | merged    |                                                  |                                                                                                                                                                                                                                            |
| M7        | #329                                | merged    | 6 / 0 / 3 / 16 (unchanged)                       | Adds `worth.json` only; no data file changes.                                                                                                                                                                                              |
| M8        | 8.A, #330                           | merged    | 6 / 0 / 3 / 16 (unchanged)                       | 8.A: adapters and capabilities only (`browserFolder`, `memory`, `vaultLocator`); safety logic still inside the browser adapter until 8.B.                                                                                                  |
| M8        | 8.B, #331                           | merged    | 6 / 0 / 0 / 3 / 12 / 0 (unchanged)               | 8.B: safety net as middleware (`src/data/middleware/safety/`), plain browser adapter, capability-driven compose, fault suite, OPFS e2e. Manual iCloud protocol still to run.                                                               |
| M8        | 8.C, #332                           | merged    | 6 / 0 / 0 / 0 / 12 / 0                           | 8.C: `api.health` and `api.backups` implemented by the middleware, restore and external changes on the change feed, `legacyEvents.ts` deleted, opaque `FileRef`.                                                                           |
| M8        | 8.D, #333                           | merged    | 6 / 0 / 0 / 0 / 11 / 0                           | 8.D: `utils/{fileStore,fileStoreTypes,memoryFileStore,handlePersistence,safetyNet,backupManager,corruptCopy}` and `usePageHideFlush` removed; `utils-data` allowance gone; dependency baseline 11 to 0.                                    |
| M9        | 9.A                                 | in review | 0 / 0 / 0 / 0 / 0 / 0                            | 9.A: `FileStoreContext`, `useFileStore`, `fileStores.ts` and the `pages` shims deleted; `VaultContext` and `e2eVault` added. The event counter reads 0 because the one e2e-only listener in `app/e2eVault.ts` is reported on its own line. |
| M9        | 9.B                                 | in review | 0 / 0 / 0 / 0 / 0 / 0                            | 9.B: lint at `error`, strict dependency, path-literal and event tests, `baseline.json` deleted, docs and evidence.                                                                                                                         |

## 6. Risks specific to delivery

| Risk                                                           | Milestone | Mitigation                                                                                                           |
| -------------------------------------------------------------- | --------- | -------------------------------------------------------------------------------------------------------------------- |
| A migrated module silently changes file bytes                  | all       | Golden round trip runs in every PR; codecs are tested against `legacy-v0`.                                           |
| Two hooks race on one file (goals) or one file family (budget) | M5, M6    | Serialized read-modify-write queue stays in the repository; conformance scenario for concurrent parts.               |
| A failed read becomes a write and destroys data                | all       | Revisions: no successful load means no revision means `save` refuses. Tested per module.                             |
| Bridges linger                                                 | M3 to M6  | Each bridge file names its deleting milestone; M9 fails on a non-empty `src/data/legacy/`.                           |
| Safety net regresses                                           | M8        | Move not rewrite; existing suites unmodified; manual protocol on a real folder; merged last of the data-moving work. |
| PR too large to review                                         | M6        | The sub-PR plan (6.A to 6.D) is mandatory; reviewers may reject a bigger PR.                                         |
| Performance regression                                         | M2, M8    | Baseline in M2; measured again in M8 and M9; 10% budget.                                                             |
| Scope creep (households, holdings, mobile)                     | all       | Non-goals in the parent spec section 1; Phase B and growth-settings-in-vault explicitly deferred.                    |

## 7. Out of scope for these milestones

Entity-level commands (Phase B), shared household folders, holdings, the desktop and mobile apps, moving growth settings into the vault, changing ids to ULIDs, changing `Money` representation, any new feature or UI redesign. Each has a hook left in the design (parent section 12) but no code here.
