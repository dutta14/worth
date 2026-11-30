# Data and API Layers: Technical Design

- **Status:** Delivered (M1 to M9). Detailed design for the architecture in [`data-api-layers.md`](./data-api-layers.md) (the parent spec). "Today" columns and paths describe the code before the refactor; the milestones document has the as-built notes.
- **Audience:** the engineer who will build it, including a Software Engineer 1 working without the author in the room.
- **Companion:** [`data-api-layers-milestones.md`](./data-api-layers-milestones.md) holds the nine milestones, with tasks, files, tests and exit checks.
- **Evidence date:** 2026-11-29, against `main` at `2a7fc41`. Every "today" claim was read from the code; where something could not be established it is marked **Unverified** and the milestone that resolves it is named.

## How to read this document

| If you want to...                          | Read                                                         |
| ------------------------------------------ | ------------------------------------------------------------ |
| Understand the idea in five minutes        | 1 and 2                                                      |
| Know which API a screen must call          | 5 (the feature matrix), then the module in 7                 |
| Build a module                             | 6 (shared contracts), the module in 7, 8 (flows), 11 (tests) |
| Know where code and files go               | 9 (folders), 10 (file format)                                |
| Know what to do next and when you are done | The milestones document, and 12 (definition of done)         |

The parent spec says **what** the five layers are and **why**. This document says **how**: concrete types, exact calls per feature, exact files, exact order of work. If the two disagree, the parent spec wins and this document has a bug; open an issue.

---

## 1. The problem in one page

Today a component such as `FICalculator.tsx` does this:

```ts
const { fileStore } = useFileStore()
const sims = await fileStore.readJSON<FISim[]>('fi-simulations.json', [])
// ...
await fileStore.writeJSON('fi-simulations.json', next)
window.dispatchEvent(new Event('tools-changed'))
```

The screen knows the file name, the file format, the default when the file is missing, how to tell other screens, and what to do when the read fails. Another client (desktop shell, phone, a second person in a shared folder) would have to copy all of it. Measured on `main`:

| Fact                                                     | Number                                                                                                                                            |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Non-test files that call `useFileStore()`                | 29 (16 `.tsx`: 12 components plus `DataContext`, `SafetyNetContext`, `LayoutContext`, `useImportWizard.tsx`)                                      |
| Non-test files that call a `FileStore` method directly   | 25                                                                                                                                                |
| Direct `FileStore` method calls in those files           | 67                                                                                                                                                |
| UI `.tsx` files that read or write data files themselves | `FICalculator`, `SavingsGrowthTracker`, `PayDown` (and `DataContext`)                                                                             |
| `window` events used as a data bus                       | 7 names (`data-changed`, `budget-changed`, `tax-store-changed`, `allocation-changed`, `tools-changed`, `growth-settings-changed`, `labs-changed`) |
| localStorage keys that hold settings                     | about 20 (see 10.4)                                                                                                                               |

The parent spec states "12 `.tsx` files call `useFileStore()`". That number counts components only. This document uses 29 (all files) and 16 (`.tsx`) so that the migration checklist in the milestones is complete. Section 15 lists this and other corrections.

**The goal of the design:** after the work, a screen says `api.tools.fiSimulations.get()` and gets a typed `Result`. It never sees a path, a file, an event name or a store. Everything below that line can change (new storage, new file layout, new client) without touching a screen.

---

## 2. Ground rules (read before touching code)

1. **A layer may call only the layer directly below it, through that layer's API.** UI calls the Domain API. The Domain calls the Data Access API. The Data layer calls the storage port. Nothing skips a layer.
2. **Only layer 1 knows file names.** `'accounts.json'` appears in exactly one file (`src/data/format/paths.ts`).
3. **Only layer 1 knows formats.** CSV columns, JSON shapes, legacy field migrations all live in codecs.
4. **Only layer 3 knows business rules.** Default category groups, the 10 MB tax upload limit, the 35-day stale check-in rule, duplicate-detection keys: Domain.
5. **No exceptions cross a boundary.** Layer 2 and layer 4 functions return `Result<T>`; they never throw for expected failures.
6. **A failed read must never become a write.** If `load()` fails, the module cannot `save()` until a load succeeds (enforced by revisions, 6.4).
7. **No `window` events carry data changes.** Use `api.subscribe(...)` (6.5).
8. **Behavior-preserving.** Each milestone changes where code lives, not what the user sees. The one-off exceptions are listed in 12.3.
9. **The files on disk do not change** until milestone 7, and then only by adding `worth.json`. A folder written before this work must load, and a folder written after it must load in the old app (golden fixtures, 11.3).

### Glossary

| Term              | Meaning                                                                                               |
| ----------------- | ----------------------------------------------------------------------------------------------------- |
| Vault             | The user's data folder (what the code calls the data folder or `FileStore` root).                     |
| Module            | A named slice of data and behavior: `accounts`, `balances`, `budget`, and so on (7).                  |
| Domain API        | Layer 4. The only thing UI imports for data and rules. Lives in `src/api/`.                           |
| Domain            | Layer 3. Rules, calculations, use cases. Lives in `src/domain/`.                                      |
| Data Access API   | Layer 2. `<Module>Store` interfaces owned by the Domain, implemented by layer 1. `src/domain/ports/`. |
| Data layer        | Layer 1. Repositories (paths and codecs), middleware (safety), storage adapters. `src/data/`.         |
| Storage port      | The byte-level interface to a folder: `read`, `write`, `delete`, `list`, `stat`. `src/data/storage/`. |
| Codec             | A pair `decode(bytes) -> value` and `encode(value) -> bytes` for one file.                            |
| Revision          | An opaque string that changes whenever a module's stored data changes. Used to detect stale writes.   |
| Phase A / Phase B | Phase A: modules save whole values. Phase B: entity-level commands (deferred, with household work).   |

---

## 3. Architecture

### 3.1 The five layers, with the real pieces in them

```mermaid
flowchart TB
  subgraph L5["Layer 5: UI (src/pages, src/components, src/hooks, src/contexts)"]
    direction LR
    P1["Home / Data / Budget / Transactions / Goal / Taxes / Allocation / Tools / Drive / Review / Settings"]
    P2["Search, Sidebar, Safety banners"]
  end
  subgraph L4["Layer 4: Domain API (src/api): the contract UI binds to"]
    direction LR
    A1["profile / accounts / balances"]
    A2["transactions / budget / goals / taxes / tools"]
    A3["calculations / search / drive / backups / health"]
    A4["subscribe(ChangeEvent)"]
  end
  subgraph L3["Layer 3: Domain (src/domain)"]
    direction LR
    D1["Rules + validation"]
    D2["Pure calculations"]
    D3["Use cases (import, annual review, ...)"]
    D4["Clock + IdGenerator injected"]
  end
  subgraph L2["Layer 2: Data Access API (src/domain/ports): owned by the Domain"]
    direction LR
    S1["ProfileStore / AccountsStore / BalancesStore"]
    S2["TransactionsStore / BudgetStore / GoalsStore / TaxStore / ToolsStore"]
    S3["ChangeFeed / HealthStore / BackupStore"]
  end
  subgraph L1["Layer 1: Data (src/data)"]
    direction LR
    R1["Repositories: paths + codecs"]
    R2["Safety middleware: backups, corrupt copy, stale check, flush"]
    R3["Storage port + adapters: browser folder, memory"]
  end
  L5 -->|"uses"| L4
  L4 -->|"implemented by"| L3
  L3 -->|"uses"| L2
  L2 -->|"implemented by"| L1
```

Five platform ports sit beside the stack and are supplied by the platform, not by any layer: `VaultLocator` (pick, restore, forget a folder), `Lifecycle` (page hide, focus, visibility), `PreferenceStore` (device-local settings, today `localStorage`), `Clock` and `IdGenerator`. The composition root (`src/app/compose.ts`) is the only file that knows every implementation.

### 3.2 Who may depend on whom

```mermaid
flowchart LR
  UI["UI (layer 5)"] --> API["src/api (layer 4 contracts)"]
  API -. "implemented in" .-> DOM["src/domain (layer 3)"]
  DOM --> PORTS["src/domain/ports (layer 2 contracts)"]
  PORTS -. "implemented in" .-> DATA["src/data (layer 1)"]
  DATA --> STORAGE["src/data/storage (port + adapters)"]
  COMPOSE["src/app/compose.ts"] --> UI
  COMPOSE --> DOM
  COMPOSE --> DATA
  UI -.-x|"forbidden"| DATA
  UI -.-x|"forbidden"| DOM
  DATA -.-x|"forbidden"| DOM
```

Machine-checked in milestone 9 (13.3 lists the exact rules). Dotted arrows labelled "implemented in" mean implements. Dotted arrows ending in a cross and labelled "forbidden" are what the dependency test rejects.

### 3.3 Runtime composition (what exists after boot)

```mermaid
flowchart TB
  Boot["App.tsx boots"] --> Locator["VaultLocator.restore() or pick()"]
  Locator --> Adapter["BrowserFolderAdapter(handle)  /  MemoryAdapter (demo, tests)"]
  Adapter --> MW["Safety middleware (browser adapter only)"]
  MW --> Repos["Repositories (one per file family)"]
  Repos --> Stores["Layer 2 stores (AccountsStore, ...)"]
  Stores --> Domain["Domain modules (rules + use cases)"]
  Domain --> Api["DomainApi object"]
  Api --> Provider["DomainApiProvider (React context)"]
  Provider --> Screens["Screens call useApi()"]
  Domain --> Feed["ChangeFeed"]
  Feed --> Provider
```

`useApi()` replaces `useFileStore()` for data. `useFileStore()` is deleted in milestone 9.

---

## 4. Scope: what is a "feature" in this document

Every user-visible feature found in the code is listed in section 5 with the exact calls it makes. The inventory comes from reading `src/pages/*`, `src/contexts/*`, `src/hooks/*` and `src/search/*`. A feature that is purely presentational (theme, sidebar layout) is included only where it touches storage.

---

## 5. Feature matrix: what each feature calls at each layer

How to read a row: the **UI** column is the component that exists today. The **Domain API** column is what that component will call. The **Data Access API** column is what the Domain calls in turn. The **Repository / file** column is what layer 1 touches. Names in the API columns are the contracts defined in 6 and 7.

### 5.1 Data page: accounts, balances

| #   | Feature                          | UI today                                                                | Domain API calls                                                                                              | Data Access API calls                                         | Repository / file             |
| --- | -------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------- |
| 1   | Create, edit, archive an account | `Data.tsx`, `AccountForm`, `AccountsModal`, `AccountList`, `AccountRow` | `accounts.list()`, `accounts.replace(accounts)`                                                               | `AccountsStore.load()`, `.save(accounts, {expectedRevision})` | `accounts.json` (`Account[]`) |
| 2   | Account groups                   | `GroupManager`                                                          | `accounts.replace(accounts)` (group is the `group` field of each account)                                     | as above                                                      | as above                      |
| 3   | Edit balances by month           | `BalanceSpreadsheet`, `BalanceDetails`                                  | `balances.list()`, `balances.replace(entries)`                                                                | `BalancesStore.load()`, `.save(entries, opts)`                | `balances/{year}.csv`         |
| 4   | Balance charts, net worth        | `BalanceCharts`, `NetWorthSummary`, `MiniCharts`                        | `accounts.list()`, `balances.list()`, `calculations.netWorth(...)`                                            | the two loads above                                           | as above                      |
| 5   | Import balances from CSV         | `Data.tsx` with `csvImport.parseCsvImport`                              | `calculations.parseBalanceCsv(text, accounts, balances)` (pure), then `accounts.replace` + `balances.replace` | as above                                                      | as above                      |
| 6   | Export balances to CSV           | `csvExport.exportCsv`                                                   | `calculations.formatBalanceCsv(accounts, balances)` (pure); download is UI                                    | none                                                          | none                          |

### 5.2 Home, check-in, review, drive, search

| #   | Feature                                             | UI today                                                                        | Domain API calls                                                                                                                                                              | Data Access API calls                                                                                                             | Repository / file                                                       |
| --- | --------------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| 7   | Monthly check-in strip and card                     | `CheckInStrip`, `CheckInCard`, `checkInRequest.ts`                              | `calculations.checkInState(accounts, balances, now)`, `balances.replace(...)`                                                                                                 | `BalancesStore.save`                                                                                                              | `balances/{year}.csv`                                                   |
| 8   | Check-in snooze                                     | `checkInSnooze.ts`                                                              | `PreferenceStore` (device-local): key `checkin-snooze`                                                                                                                        | none                                                                                                                              | `localStorage` (not in the vault)                                       |
| 9   | Home cards (net worth, goals, allocation, spending) | `Home.tsx`, `GoalsPeek`, `AllocationBreakdown`, `SpendingPeek`, `SetupProgress` | `accounts.list()`, `balances.list()`, `goals.get()`, `profile.get()`, `budget.getSummary()`, `calculations.spendingTargetsLine(...)`, `calculations.allocationBreakdown(...)` | the loads for each module                                                                                                         | `accounts.json`, `balances/*`, `goals.json`, `profile.json`, `budget/*` |
| 10  | Home card order, onboarding dismissed               | `Home.tsx`                                                                      | `PreferenceStore`: `home-card-order`, `onboarding-dismissed`                                                                                                                  | none                                                                                                                              | `localStorage`                                                          |
| 11  | Annual Review                                       | `AnnualReview`, `useAnnualReview`                                               | `calculations.annualReview(year)` (a use case that loads what it needs), `subscribe({modules: ['budget','tools','accounts','balances']})`                                     | `AccountsStore`, `BalancesStore`, `GoalsStore`, `ProfileStore`, `TransactionsStore`, `BudgetStore`, `ToolsStore.savingsOverrides` | as the stores above                                                     |
| 12  | Drive tree and file browser                         | `Drive.tsx`, `buildBudgetTree.ts`                                               | `drive.tree()`, `transactions.getMonth(month)`, `taxes.readDocument(...)`                                                                                                     | `TransactionsStore`, `TaxStore`                                                                                                   | `transactions/**`, `taxes/**`                                           |
| 13  | Drive: rename a budget month                        | `Drive.tsx` (L101-107)                                                          | `transactions.renameMonth(from, to, {replace})`                                                                                                                               | `TransactionsStore.saveMonths`, `.deleteMonth`, `BudgetStore.saveConfig`                                                          | `transactions/{yyyy}/{yyyy-mm}.csv`, `budget/categories.json`           |
| 14  | Drive: upload CSV (import wizard)                   | `useDriveUpload.ts`                                                             | the import use cases in 5.3 (row 20)                                                                                                                                          | see row 20                                                                                                                        | see row 20                                                              |
| 15  | Global search                                       | `useSearchIndexData`, `searchIndex.ts`                                          | `search.indexData()` returns goals, accounts, categories, tax items, ratios; `buildIndex`/`search` stay pure and are re-exported as `calculations.search*`                    | `GoalsStore`, `AccountsStore`, `BudgetStore.config`, `TaxStore`, `ToolsStore.allocationRatios`                                    | the files behind those stores                                           |

### 5.3 Budget, transactions, import

| #   | Feature                                  | UI today                                                                  | Domain API calls                                                                                                                  | Data Access API calls                                                                                     | Repository / file                                                         |
| --- | ---------------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 16  | Budget spreadsheet (monthly, aggregated) | `Budget.tsx`, `BudgetTable`, `BudgetAggregatedView`, `useBudget`          | `budget.getStore()`, `budget.saveStore(store)`, `transactions.listMonths()`                                                       | `BudgetStore.loadConfig()`, `TransactionsStore.loadAll()`                                                 | `budget/categories.json`, `transactions/**`                               |
| 17  | Category groups and merge                | `CategoryGroupManager`, `useBudget`                                       | `budget.saveConfig(config)`, `budget.mergeCategories(sources, target)` (rewrites months, retargets rules)                         | `BudgetStore.saveConfig`, `TransactionsStore.saveMonths`, `BudgetStore.saveRules`                         | `budget/categories.json`, `transactions/**`, `budget/category-rules.json` |
| 18  | Manual transaction entry                 | `ManualTransactionEntry` -> `useBudget.addTransaction`                    | `transactions.addTransaction(tx)`                                                                                                 | `TransactionsStore.loadMonth`, `.saveMonths`                                                              | `transactions/{yyyy}/{yyyy-mm}.csv`                                       |
| 19  | Budget targets                           | `BudgetTargetCell`, `useBudgetTargets`                                    | `budget.getTargets()`, `budget.saveTargets(targets)`                                                                              | `BudgetStore.loadTargets`, `.saveTargets`                                                                 | `budget/targets.json`                                                     |
| 20  | Import wizard (CSV in)                   | `useImportWizard`, `wizardState`, `readFile`, `parseFile`, `commitImport` | `budget.import.loadFormats()`, `.saveFormats(updates)`, `.plan(files, mapping, options)` (pure), `.commit(plan)`, `.undo(record)` | `BudgetStore.loadFormats/saveFormats/loadRules`, `TransactionsStore.saveMonths`, `BudgetStore.saveConfig` | `budget/import-formats.json`, `transactions/**`, `budget/categories.json` |
| 21  | Category rules (manage, apply)           | `useCategoryRules`, `TransactionImportTools`                              | `budget.rules.load()`, `.save(rules)`, `.recategorize(plan)`                                                                      | `BudgetStore.loadRules/saveRules`, `TransactionsStore.saveMonths`                                         | `budget/category-rules.json`, `transactions/**`                           |
| 22  | Transactions page edit/delete            | `Transactions.tsx`                                                        | `transactions.saveMonth(month, rows)`, `transactions.deleteMonth(month)`                                                          | `TransactionsStore.saveMonths`, `.deleteMonth`                                                            | `transactions/**`                                                         |
| 23  | Cashflow, Sankey, summary                | `BudgetSummary`, `CashflowBarChart`, `CashflowSankey`                     | `calculations.cashflow(store, period)`, `budget.saveSummary(summary)`                                                             | `BudgetStore.saveSummary` (derived cache)                                                                 | `budget/summary-cache.json`                                               |
| 24  | PDF to CSV                               | `PdfToCsv`, `pdfCsvUtils`                                                 | none (in-memory PDF parse); hands the CSV text to the wizard (row 20). Gated by preference `lab-pdf-to-csv`                       | none                                                                                                      | none                                                                      |

### 5.4 Goals, taxes, allocation

| #   | Feature                                                           | UI today                                                                                                          | Domain API calls                                                                                                                                                                                                     | Data Access API calls                               | Repository / file                         |
| --- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ----------------------------------------- |
| 25  | Financial goals: create, edit, delete, copy, reorder, undo delete | `Goal.tsx`, `GoalFormModal`, `GoalsSection`, `GoalActionsMenu`, `GoalsContext`                                    | `goals.get()`, `goals.replacePart('financial', goals)`                                                                                                                                                               | `GoalsStore.load()`, `.savePart(part, value, opts)` | `goals.json` (`financialGoals`)           |
| 26  | GW goals                                                          | `GwSection`, savings plan cards, `useGwGoals`                                                                     | `goals.get()`, `goals.replacePart('gw', gwGoals)`                                                                                                                                                                    | as above                                            | `goals.json` (`gwGoals`)                  |
| 27  | Goal templates, compare, mixer                                    | `TemplatePicker`, `GoalCompareView`, `GoalMixer`                                                                  | templates: none (static). Compare: none. Mixer: `goals.replacePart(...)`                                                                                                                                             | as above                                            | `goals.json`                              |
| 28  | Goal detail, lifecycle projection                                 | `GoalDetail`, `GoalDetailedCard`, `LifecycleChart/Table`, `SavingsPlan`, `useGoalMetrics`, `useYearMonthlySaving` | `calculations.goalMetrics(goal, ctx)`, `calculations.lifecycle(goal, ctx)`, `calculations.requiredMonthlySaving(...)`, `budget.getSummary()` for annual savings, `goals.replacePart` to persist `projectedFIDateISO` | `GoalsStore`, `BudgetStore.loadSummary`             | `goals.json`, `budget/summary-cache.json` |
| 29  | Tax year checklist                                                | `Taxes.tsx`, `OwnerSection`, `TaxReturnSection`, `useTaxStore`                                                    | `taxes.listYears()`, `taxes.getYear(y)`, `taxes.saveYear(y, year)`, `taxes.deleteYear(y)`                                                                                                                            | `TaxStore.listYears/loadYear/saveYear/deleteYear`   | `taxes/{year}.json`                       |
| 30  | Tax documents upload/download/remove                              | `Taxes.tsx`                                                                                                       | `taxes.putDocument(...)`, `taxes.readDocument(...)`, `taxes.removeDocument(...)`                                                                                                                                     | `TaxStore.writeFile/readFile/deleteFile`            | `taxes/{year}/files/{name}`               |
| 31  | Tax templates                                                     | `Taxes.tsx`                                                                                                       | `taxes.getTemplates()`, `taxes.saveTemplates(t)`                                                                                                                                                                     | `TaxStore.loadTemplates/saveTemplates`              | `taxes/templates.json`                    |
| 32  | Allocation (breakdown, ratios, goals)                             | `Allocation.tsx`, `BreakdownSection`, `RatioBuilder`, `GoalSection`, `useAllocationData`, `useCustomRatios`       | `tools.allocationRatios.get()`, `.replace(ratios)`, `calculations.allocationBreakdown(...)`, `calculations.ratioGoalPcts(...)`                                                                                       | `ToolsStore.allocationRatios.load/save`             | `allocation.json`                         |

### 5.5 Tools, profile, settings

| #   | Feature                                                            | UI today                                                     | Domain API calls                                                                                                                                                           | Data Access API calls                                                     | Repository / file                                                                              |
| --- | ------------------------------------------------------------------ | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 33  | FI calculator and saved simulations                                | `FICalculator.tsx`                                           | `tools.fiSimulations.get()`, `.replace(sims)`, `calculations.fiProjection(input)`, `calculations.lastYearExpense(year)`                                                    | `ToolsStore.fiSimulations`, `BudgetStore`/`TransactionsStore` for expense | `fi-simulations.json`, `transactions/**`                                                       |
| 34  | Savings growth tracker                                             | `SavingsGrowthTracker.tsx`                                   | `tools.savingsOverrides.get()`, `.replace(map)`, `calculations.savingsTracker(...)`                                                                                        | `ToolsStore.savingsOverrides`                                             | `savings-tracker-overrides.json`                                                               |
| 35  | Leverage planner                                                   | `LeverageGoal`, `useLeverage`                                | `tools.leverage.get()`, `.replace(settings)`, `calculations.leverage(...)`                                                                                                 | `ToolsStore.leverage`                                                     | `leverage.json`                                                                                |
| 36  | Pay-down loans                                                     | `PayDown.tsx`                                                | `tools.paydownLoans.get()`, `.replace(loans)`, `calculations.expectedSchedule(loan)`                                                                                       | `ToolsStore.paydownLoans`                                                 | `paydown-loans.json`                                                                           |
| 37  | Growth settings                                                    | `GrowthSettingsPanel`, `useGrowthSettings`, `useGoalMetrics` | `tools.growthSettings.get()`, `.update(patch)`, `.getOverride(kind, id)`, `.setOverride(kind, id, v)`                                                                      | `PreferenceStore` (not a vault file)                                      | `localStorage`: `goal-growth-settings`, `goal-growth-override-<id>`, `gw-growth-override-<id>` |
| 38  | Profile (name, avatar, birthday, partner)                          | `useProfile`, Settings, sidebar                              | `profile.get()`, `profile.update(patch)`                                                                                                                                   | `ProfileStore`                                                            | `profile.json`                                                                                 |
| 39  | Backups: list, restore                                             | `BackupsSection`, `SafetyNetContext`                         | `backups.list()`, `backups.restore(entry)`                                                                                                                                 | `BackupStore.list/restore`                                                | `_backups/**`                                                                                  |
| 40  | Safety banners: failed write, corrupt, external change, permission | `SafetyNetContext`, banner components                        | `health.snapshot()`, `health.retryFailed()`, `health.resolveCorrupt(...)`, `health.resolveExternal(...)`, `health.reconnect()`, `health.checkExternal()`, `health.flush()` | `HealthStore.*`                                                           | middleware state, `*.corrupt-*`, `_backups/**`                                                 |
| 41  | Data folder (connect, disconnect)                                  | `FolderPicker`, `DataFolderPane`                             | `VaultLocator.pick()/restore()/forget()` (platform port), then composition re-runs                                                                                         | none                                                                      | IndexedDB handle record (platform)                                                             |
| 42  | Demo Mode                                                          | `demoMode.ts`, `FileStoreContext.enterDemo/exitDemo`         | `seedDemo(api, {clock, random})`: calls the same Domain API as the app                                                                                                     | memory adapter below layer 1                                              | in-memory only                                                                                 |
| 43  | Labs, advanced, feature flags, theme                               | `LabsPane`, `AdvancedPane`, `FlagContext`, `SettingsContext` | `PreferenceStore` (labs flags, `allowCsvImport`, theme). Flags stay a separate subsystem (10.4)                                                                            | none                                                                      | `localStorage` + GitHub Contents API for `feature-flags.json`                                  |

Features 8, 10, 37, 41, 43 never touch the vault; they are listed so no reader wonders where they went.

### 5.6 How the matrix is used

- A **UI engineer** migrating a screen finds its row, replaces each store call with the API call in the Domain API column, deletes the event listeners, and stops.
- A **domain engineer** building a module finds every row that mentions the module and implements exactly those calls, no more.
- A **reviewer** checks that every row touched by a PR ends with no `fileStore`, no path literal, no `window` event.

---

## 6. Shared contracts (written once, used by every module)

All types live in `src/api/` (layer 4) or `src/domain/ports/` (layer 2). The code below is the contract, not pseudocode: it compiles under the repo's `strict` TypeScript settings.

### 6.1 Result, errors, ids, months

```ts
// src/api/result.ts
export type Result<T> = { ok: true; value: T } | { ok: false; error: DataError }

export type DataErrorCode =
  | 'Validation' // input rejected by a rule. Show field-level message.
  | 'NotFound' // entity or file does not exist where it must.
  | 'Conflict' // two edits collide on the same entity.
  | 'Stale' // you wrote against an old revision, or the file changed on disk.
  | 'Corrupt' // stored bytes cannot be parsed; they are preserved, not overwritten.
  | 'UnsupportedVersion' // the vault is a newer format than this client. Read-only.
  | 'PermissionLost' // the platform revoked access to the folder.
  | 'StorageFull' // quota or disk full.
  | 'Unavailable' // no vault connected, or a transient I/O failure.
  | 'Internal' // a bug. Includes the original message for logs.

export interface DataError {
  code: DataErrorCode
  message: string // for logs and developers; never contains a file path (rule 2)
  module?: ModuleName
}

export const ok = <T>(value: T): Result<T> => ({ ok: true, value })
export const err = (code: DataErrorCode, message: string, module?: ModuleName): Result<never> => ({
  ok: false,
  error: { code, message, module },
})
/** For screens that today fall back to an empty value on a read error. Logs the error. */
export const valueOr = <T>(r: Result<T>, fallback: T): T => (r.ok ? r.value : fallback)
```

```ts
// src/api/types.ts
export type EntityId = string // opaque above layer 2
export type Month = string // 'YYYY-MM'
export type Revision = string // opaque; compare for equality only

export interface Snapshot<T> {
  readonly value: T
  readonly revision: Revision
}

export type ModuleName = 'profile' | 'accounts' | 'balances' | 'transactions' | 'budget' | 'goals' | 'taxes' | 'tools'
```

**Ids.** Today `Account.id`, `PaydownLoan.id`, `FinancialGoal.id`, `GwGoal.fiGoalId` are integers; the files keep integers (rule 9). The Domain API shows `EntityId` (string) for new code. The repository codec converts (`String(id)` out, `Number(id)` in) so the bytes on disk do not change. Balances have **no id on disk**: the CSV is `month,accountId,balance` and the in-memory id is regenerated on every load, so the Domain API identifies a balance by `(accountId, month)` and exposes no id.

### 6.2 Layer 2: the Data Access API shape

Every store follows one of two shapes. Pick the shape; do not invent a third.

```ts
// src/domain/ports/store.ts

/** Shape 1: one value per module (a file, or a small fixed family of files). */
export interface ValueStore<T> {
  load(): Promise<Result<Snapshot<T>>>
  save(value: T, opts?: SaveOptions): Promise<Result<Snapshot<T>>>
}

export interface SaveOptions {
  /** Revision from the snapshot the caller edited. A mismatch returns Stale. */
  expectedRevision?: Revision
}

/** Shape 2: a keyed family (transactions by month, tax years, tax files). Each module defines its own methods. */
```

Stores are listed in 7, one per module. All of them are implemented in `src/data/repositories/` and wired in `src/app/compose.ts`.

### 6.3 Change feed

```ts
// src/domain/ports/changeFeed.ts and src/api/events.ts
export type ChangeCause = 'local' | 'external' | 'restore' | 'migration'

export interface ChangeEvent {
  module: ModuleName | 'preferences'
  /** Narrower than the module when useful, e.g. tools: 'leverage' | 'paydownLoans' | 'fiSimulations' | 'savingsOverrides' | 'allocationRatios'; transactions: a Month. */
  scope?: string
  cause: ChangeCause
  revision: Revision
}

export interface ChangeFeed {
  subscribe(handler: (e: ChangeEvent) => void, filter?: { modules?: ModuleName[] }): () => void
}
```

Rules: a **local** save emits exactly one event per module touched, after the write is accepted by the storage port (queued, coalesced writes still emit once the in-memory value is committed, see 8.1). An **external** event comes from the safety middleware when a re-read finds a newer file. A **restore** event is emitted by backup restore and by corrupt/external resolution. Events replace the seven `window` events one for one (table in 10.5).

### 6.4 Revisions and write safety

- A revision is produced by layer 1: for a file, `hash(bytes) + size + modifiedTime` (reusing `fingerprintBytes` from `safetyNet.ts`); for a family, a hash of member revisions; for the memory adapter, a counter.
- `load()` returns it. The Domain API hands it to the UI inside `Snapshot`. The UI passes it back as `expectedRevision` on `replace`.
- `save()` with a mismatching revision returns `Stale` and does not write.
- **A module with no successful load has no revision, so it cannot be saved.** This is how rule 6 ("a failed read never becomes a write") is enforced for every module without per-screen code. It replaces today's `loadBudgetStore` (lenient, returns an empty store on any failure) versus `loadBudgetStoreStrict`: only the strict behavior exists in the new API.
- Screens that previously fell back to `[]` on a read error keep doing so for **display** with `valueOr(result, [])`, but their save buttons are disabled when the load failed. Today `FICalculator` and `SavingsGrowthTracker` do not do this; fixing it is the one intentional behavior change in M3 (12.3).

### 6.5 The Domain API root object

```ts
// src/api/index.ts
export interface DomainApi {
  profile: ProfileApi
  accounts: AccountsApi
  balances: BalancesApi
  transactions: TransactionsApi
  budget: BudgetApi
  goals: GoalsApi
  taxes: TaxesApi
  tools: ToolsApi
  calculations: CalculationsApi // pure functions plus multi-module read use cases
  search: SearchApi
  drive: DriveApi
  backups: BackupsApi
  health: HealthApi
  subscribe(handler: (e: ChangeEvent) => void, filter?: { modules?: ModuleName[] }): () => void
}
```

React binding (layer 5, not part of the contract): `DomainApiProvider` and `useApi(): DomainApi` in `src/app/ApiContext.tsx`. A hook such as `useModuleSnapshot(selector)` loads on mount, re-loads on matching `subscribe` events, and exposes `{ value, revision, status: 'loading' | 'ready' | 'error', error }`. Screens use it instead of writing their own load/subscribe code (this removes ~25 hand-written subscribe effects).

### 6.5.1 Capability negotiation

`DomainApi` is constructed with `capabilities: Record<ModuleName, 'read' | 'read-write'>`. The web client passes `read-write` for every module until M7. From M7, a module the vault marks as too new (or the whole vault, for a newer major) is `read`, and every write to it returns `UnsupportedVersion` without touching storage.

### 6.6 Storage port (layer 1)

```ts
// src/data/storage/port.ts
export interface StoragePort {
  read(path: string): Promise<Uint8Array | null>
  write(path: string, bytes: Uint8Array, opts?: { ifMatch?: Revision }): Promise<void>
  delete(path: string): Promise<void>
  list(dir: string): Promise<string[]> // direct children, sorted
  stat(path: string): Promise<{ size: number; modifiedTime?: number } | null>
  watch?(path: string, cb: () => void): () => void // only if capabilities.watch
  readonly capabilities: StorageCapabilities
}

export interface StorageCapabilities {
  atomicReplace: boolean
  modifiedTime: boolean
  contentVersion: boolean
  conditionalWrite: boolean
  watch: boolean
  locking: boolean
  caseSensitive: boolean
}
```

Adapters in M2: `BrowserFolderAdapter` (wraps today's `FileSystemFileStore`, unchanged internals) and `MemoryAdapter` (wraps `MemoryFileStore`). Both are first adapted through a thin `FileStoreAdapter` in M2 that implements `StoragePort` by delegating to the existing `FileStore` methods, so M2 changes no behavior. M8 removes `FileSystemDirectoryHandle` from shared code and moves safety logic onto this port as middleware.

---

## 7. Module designs

Each module section has: a call-chain diagram, the Domain API, the Data Access API, the repository and file format, rules and invariants that must be preserved, today's code to replace, and tests. Types are real: copied from the code, not invented.

Common pattern for Phase A: **`get()` / `list()` returns a `Snapshot`; `replace(value, {expectedRevision})` saves the whole value.** The Domain validates before it calls the store.

### 7.1 profile

```mermaid
flowchart LR
  UI["Settings, sidebar, FI calculator, Allocation, Taxes"] --> API["profile.get / update"]
  API --> DOM["Domain: merge patch, trim, validate birthday"]
  DOM --> ST["ProfileStore.load / save"]
  ST --> REPO["ProfileRepo: profile.json, Profile codec"]
```

```ts
// src/api/modules/profile.ts
export interface Profile {
  name: string
  avatarDataUrl: string
  birthday: string
  partner?: { name: string; avatarDataUrl: string; birthday: string } | null
}
export interface ProfileApi {
  get(): Promise<Result<Snapshot<Profile>>> // missing file => default { name: '', avatarDataUrl: '', birthday: '' }
  update(patch: Partial<Profile>, opts?: SaveOptions): Promise<Result<Snapshot<Profile>>> // merge, then write whole object
}
// src/domain/ports/profileStore.ts
export type ProfileStore = ValueStore<Profile>
```

- **File:** `profile.json`, the `Profile` object. Unknown fields preserved (M7).
- **Today:** `src/hooks/useProfile.ts` (reads on mount, subscribes, merges partial updates, no debounce).
- **Invariants:** missing file reads as the default, not as an error. `update` is a merge, not a replace.
- **Readers:** FI calculator (names, birthdays, retirement-access years), Allocation (owner labels, ages), Taxes (names, avatar, partner), Annual Review (birthday, defaults to `1990-01` when empty).
- **Note:** profile writes do not dispatch `tools-changed` today and leverage/profile use `subscribe()` while FI/savings do not. The change feed makes this uniform.

### 7.2 accounts and balances

```mermaid
flowchart LR
  subgraph UI["UI"]
    D["Data page: AccountList, GroupManager, BalanceSpreadsheet, BalanceDetails, CSV import/export"]
    H["Home: CheckInStrip, NetWorthSummary, MiniCharts"]
    O["Goals, Allocation, Review, Drive, Search, Pay-down, Leverage, FI"]
  end
  D --> AA["accounts.list / replace"]
  D --> BA["balances.list / replace"]
  H --> CA["calculations.netWorth / checkInState / monthStatus"]
  O --> AA
  O --> BA
  AA --> DA["Domain: validate account, enforce nature/allocation rules"]
  BA --> DB["Domain: validate month + finite balance, dedupe (accountId, month)"]
  CA --> DC["Domain: pure functions"]
  DA --> SA["AccountsStore"]
  DB --> SB["BalancesStore"]
  SA --> RA["AccountsRepo: accounts.json (bare Account[])"]
  SB --> RB["BalancesRepo: balances/{year}.csv, columns month,accountId,balance"]
```

```ts
// src/api/modules/accounts.ts
export type AccountType = 'retirement' | 'non-retirement' | 'liquid' | 'illiquid'
export type AccountOwner = 'primary' | 'partner' | 'joint'
export type AccountGoalType = 'fi' | 'gw'
export type AccountStatus = 'active' | 'inactive'
export type AccountNature = 'asset' | 'liability'
export type AssetAllocation = 'cash' | 'us-stock' | 'intl-stock' | 'bonds' | 'real-estate' | 'others' | 'debt'

export interface Account {
  id: EntityId
  name: string
  type: AccountType
  owner: AccountOwner
  status: AccountStatus
  goalType: AccountGoalType
  nature: AccountNature
  allocation: AssetAllocation
  institution?: string
  group?: string
  linkedAccountId?: EntityId
}
export interface AccountsApi {
  list(): Promise<Result<Snapshot<readonly Account[]>>>
  replace(accounts: readonly Account[], opts?: SaveOptions): Promise<Result<Snapshot<readonly Account[]>>>
  nextId(accounts: readonly Account[]): EntityId // Domain rule: max existing + 1 (today's behavior)
}

// src/api/modules/balances.ts
export interface Balance {
  accountId: EntityId
  month: Month
  balance: number // decimal as stored (parent spec decision 4)
}
export interface BalancesApi {
  list(): Promise<Result<Snapshot<readonly Balance[]>>> // sorted by month then accountId
  replace(entries: readonly Balance[], opts?: SaveOptions): Promise<Result<Snapshot<readonly Balance[]>>>
}

// src/domain/ports
export type AccountsStore = ValueStore<readonly Account[]>
export type BalancesStore = ValueStore<readonly Balance[]>
```

**Files and codecs**

| File                  | Shape                                               | Codec rules                                                                                                                                                                                                                                                                                                                                   |
| --------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `accounts.json`       | bare `Account[]` (ids are numbers on disk)          | decode: array or `[]`; encode: array. Today the whole-file loaders pass unknown fields through (golden test, M1); typed codecs would drop them, so from M3 each element keeps an `extra` bag.                                                                                                                                                 |
| `balances/{year}.csv` | header `month,accountId,balance`; one file per year | decode: list `balances/`, sort filenames ascending, skip header and short rows, skip non-finite accountId or balance, **assign nothing** (no ids). encode: group by year, write every year file, then delete year files that no longer have rows, **only after all writes succeeded**. From M7, unparseable rows are retained and re-emitted. |

**Rules and invariants to preserve (all verified in code)**

- Saving balances must queue **all writes before awaiting any** (`saveBalances` documents this); otherwise the page-hide flush can miss writes. The `BalancesRepo` keeps this order.
- Obsolete year files are deleted only after every write succeeds.
- `parseCsvImport(text, accounts, balances)`: accepts ISO-like or slash months, then anything `Date` parses; skips invalid months and amounts and blank cells; creates an account per CSV column that does not match, defaulting to `active`, `primary`, `fi`, `retirement`, `asset`, allocation `cash`; ids start at max existing + 1 (or 1); an existing `(account, month)` is updated, otherwise appended. This function becomes `calculations.parseBalanceCsv`, pure, same behavior, same tests.
- `getMonthStatus`, `getPartialMonth`, `getCheckInState`, `getCheckInRequestMonth` (`monthStatus.ts`, `checkInRequest.ts`): `STALE_AFTER_DAYS = 35`; active accounts with a balance in or before the month are expected; an account with no valid balance is expected only for the reporting month; reporting month is the latest valid non-future balance month. These move unchanged to `src/domain/calculations/monthStatus.ts` and receive `now` from the injected `Clock`.
- `getLatestGoalTotals(accounts, balances)`: latest active-account FI and GW totals. Moves to `calculations.goalTotals`.
- Annual review net worth (`buildMonthTotals`, `resolveAnchors`, `buildSeries`, `buildNetWorthReview`) moves to `calculations`.

**Today's code replaced:** `DataContext.tsx` (loads `accounts.json` and balances, subscribes to `accounts.json`, listens to `data-changed`), `balanceStorage.ts`, direct write in `settings/demoMode.ts`.

**Decision recorded:** `DataContext` stays as a React convenience for `accounts`, `balances`, `allMonths`, `isLoaded`, `loadFailed` so 20+ consumers keep their code. Internally it becomes a thin wrapper over `useModuleSnapshot('accounts')` and `('balances')`. Its `setAccounts`/`setBalances` call `api.accounts.replace` and `api.balances.replace`. This keeps M4 small.

**Tests:** existing `balanceStorage`, `csvImport`, `monthStatus`, `checkInRequest` tests move with the code; add a conformance scenario "replace balances removes an emptied year file only after all writes" and "failed load disables save".

### 7.3 transactions and budget

```mermaid
flowchart LR
  subgraph UI["UI"]
    B["Budget: BudgetTable, AggregatedView, CategoryGroupManager, targets, cashflow"]
    T["Transactions page + TransactionImportTools"]
    W["Import wizard (Drive, Transactions)"]
    PDF["PdfToCsv (in-memory)"]
  end
  B --> BA["budget.getStore / saveConfig / getTargets / saveTargets / saveSummary / mergeCategories"]
  T --> TA["transactions.listMonths / getMonth / saveMonth / deleteMonth / addTransaction / renameMonth"]
  T --> RA["budget.rules.load / save / recategorize"]
  W --> IA["budget.import.loadFormats / plan / commit / undo"]
  PDF --> W
  BA --> DBU["Domain: default groups, normalize groups, merge, targets rules"]
  TA --> DTR["Domain: canonical header, month key, add row"]
  RA --> DR["Domain: rule validation, first match wins, impact"]
  IA --> DIM["Domain: normalize, dedupe, plan (pure); commit/undo use case with rollback"]
  DBU --> SB["BudgetStore"]
  DTR --> ST["TransactionsStore"]
  DR --> SB
  DR --> ST
  DIM --> SB
  DIM --> ST
  SB --> RBU["BudgetRepo: budget/categories.json, targets.json, import-formats.json, category-rules.json, summary-cache.json"]
  ST --> RTR["TransactionsRepo: transactions/{yyyy}/{yyyy-mm}.csv"]
```

```ts
// src/api/modules/transactions.ts  (types from src/pages/budget/types.ts)
export interface Transaction {
  date: string
  category: string
  amount: number
  description?: string
}
export interface MonthCsv {
  month: Month
  csv: string
  uploadedAt: string
}

export interface TransactionsApi {
  listMonths(): Promise<Result<readonly Month[]>>
  getMonth(month: Month): Promise<Result<Snapshot<MonthCsv | null>>>
  saveMonth(month: Month, csv: string, opts?: SaveOptions): Promise<Result<void>>
  deleteMonth(month: Month): Promise<Result<void>>
  addTransaction(tx: Transaction): Promise<Result<void>> // appends to the month CSV; creates canonical header if the file is new
  renameMonth(from: Month, to: Month, opts: { replace: boolean }): Promise<Result<void>> // from renameBudgetMonth
}

// src/api/modules/budget.ts
export interface CategoryGroup {
  id: string
  name: string
  categories: string[]
  type?: 'expense' | 'income'
}
export interface BudgetConfigData {
  version: number
  years: number[]
  categoryGroups: CategoryGroup[]
}
export interface BudgetSummary {
  annualSavings: number
  saveRate: number
  monthsOfData: number
  totalIncome?: number
  totalExpense?: number
}
export interface TargetEntry {
  from: string | null
  monthly: number | null
}
export interface GroupTargetRecord {
  label?: string
  history: TargetEntry[]
}
export interface BudgetTargetsFile {
  version: 1
  groups: Record<string, GroupTargetRecord>
}

export interface BudgetApi {
  /** Replaces loadBudgetStoreStrict: config plus every month CSV, or an error. Never an empty store on failure. */
  getStore(): Promise<Result<Snapshot<BudgetStore>>>
  saveStore(store: BudgetStore, opts?: SaveOptions): Promise<Result<void>> // rewrites all months + config (today's saveBudgetStore)
  saveMonths(store: BudgetStore, months: readonly Month[]): Promise<Result<void>> // today's saveMonths: failed months reported, event only on success
  getConfig(): Promise<Result<Snapshot<BudgetConfigData>>>
  saveConfig(config: BudgetConfigData, opts?: SaveOptions): Promise<Result<void>>
  mergeCategories(sources: readonly string[], target: string): Promise<Result<void>> // rewrites CSVs, updates groups, retargets stored rules
  getTargets(): Promise<Result<Snapshot<BudgetTargetsFile>>> // missing => { version: 1, groups: {} }; unreadable => Corrupt (UI becomes read-only)
  saveTargets(t: BudgetTargetsFile, opts?: SaveOptions): Promise<Result<void>>
  getSummary(): Promise<Result<BudgetSummary | null>> // derived cache
  saveSummary(s: BudgetSummary): Promise<Result<void>>
  import: BudgetImportApi
  rules: CategoryRulesApi
}

export interface BudgetImportApi {
  loadFormats(): Promise<Result<Snapshot<readonly SavedFormat[]>>> // newer or corrupt => error; saves refuse to overwrite
  saveFormats(updates: readonly SavedFormat[]): Promise<Result<void>>
  plan(input: PlanInput): ImportPlan // pure, synchronous: normalizeRows + buildImportPlan
  commit(plan: ImportPlan, ctx: { store: BudgetStore }): Promise<Result<{ undo: UndoRecord; summary: CommitSummary }>>
  undo(record: UndoRecord): Promise<Result<UndoResult>>
}
export interface CategoryRulesApi {
  load(): Promise<Result<Snapshot<readonly CategoryRule[]>>>
  save(rules: readonly CategoryRule[], opts?: SaveOptions): Promise<Result<void>>
  recategorize(plan: RecategorizePlan): Promise<Result<void>>
}
```

(`BudgetStore`, `SavedFormat`, `CategoryRule`, `ImportPlan`, `PlannedRow`, `ColumnMapping`, `NormalizedRow`, `MonthPlan`, `UndoRecord` are the existing types in `src/pages/budget/types.ts` and `src/pages/budget/import/*.ts`; they move to `src/api/modules/budget.ts` unchanged except that file-system words are removed. Do not redesign them.)

```ts
// Layer 2
export interface TransactionsStore {
  listMonths(): Promise<Result<readonly Month[]>>
  loadMonth(month: Month): Promise<Result<Snapshot<MonthCsv | null>>>
  loadAll(): Promise<Result<Snapshot<Record<Month, MonthCsv>>>> // used by getStore
  saveMonths(months: Record<Month, string>, opts?: SaveOptions): Promise<Result<void>> // queue all writes before awaiting
  deleteMonth(month: Month): Promise<Result<void>>
}
export interface BudgetStore {
  loadConfig(): Promise<Result<Snapshot<BudgetConfigData>>>
  saveConfig(c: BudgetConfigData, o?: SaveOptions): Promise<Result<void>>
  loadTargets(): Promise<Result<Snapshot<BudgetTargetsFile>>>
  saveTargets(t: BudgetTargetsFile, o?: SaveOptions): Promise<Result<void>>
  loadFormats(): Promise<Result<Snapshot<readonly SavedFormat[]>>>
  saveFormats(f: readonly SavedFormat[], o?: SaveOptions): Promise<Result<void>>
  loadRules(): Promise<Result<Snapshot<readonly CategoryRule[]>>>
  saveRules(r: readonly CategoryRule[], o?: SaveOptions): Promise<Result<void>>
  loadSummary(): Promise<Result<BudgetSummary | null>>
  saveSummary(s: BudgetSummary): Promise<Result<void>>
}
```

**Files and codecs**

| File                                | Shape                                                                             | Codec and rule notes                                                                                                                                                                                                                                                                                                             |
| ----------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `transactions/{yyyy}/{yyyy-mm}.csv` | `Date,Category,Amount,Description`; existing column order kept on append          | Legacy parser requires Date, Category, Amount; Description optional. `mergeCsv` appends in existing column order, adds Description if absent, aborts before any write if headers cannot be merged. Extra columns are preserved by import and recategorize; **Unverified** for the Transactions page CSV builder (M6 task 6.2).   |
| `budget/categories.json`            | `{ version: 1, years: number[], categoryGroups: CategoryGroup[] }`                | Accept legacy `incomeCategoryGroups` on read; always write `categoryGroups`. `version` defaults to 1 if absent. Normalization (dedupe within groups, ensure fallback groups, no category duplicated outside fallbacks, separate income and expense fallback categories) stays with the **Domain** (rule), the codec only parses. |
| `budget/targets.json`               | `{ version: 1, groups: { [groupId]: { label?, history: { from, monthly }[] } } }` | Reject a specified version other than 1; drop malformed entries; last entry wins for duplicate `from`; history sorted ascending; max 9,999,999.99; negatives rejected.                                                                                                                                                           |
| `budget/import-formats.json`        | `{ schemaVersion: 1, mappings: SavedFormat[] }`                                   | A higher `schemaVersion` is `newer`; malformed is `corrupt`; both make saves refuse to overwrite. Maps to `UnsupportedVersion` and `Corrupt`.                                                                                                                                                                                    |
| `budget/category-rules.json`        | `{ schemaVersion: 1, rules: CategoryRule[] }`                                     | All-or-nothing on malformed entries; unknown rule types are retained but not applied; same `newer`/`corrupt` handling.                                                                                                                                                                                                           |
| `budget/summary-cache.json`         | `{ annualSavings, saveRate, monthsOfData, totalIncome?, totalExpense? }`          | **Derived.** No version. Not backed up (`isBackupEligible` already excludes it). May be deleted at any time and is rebuilt by `useBudget` when the summary or months-with-data changes. Stale after a CSV edit until the next compute: today's behavior, kept (**Unverified** beyond that).                                      |

**Business rules to preserve (all in Domain, not in repositories)**

- Reserved group ids `others`, `removed`, `income-others` (`categoryDiscovery.ts`); income membership is a group type or id, not the sign of an amount. `DEFAULT_GROUPS`, `EMPTY_STORE`, `cloneGroup` move from `budgetStorage.ts` into `src/domain/budget/defaults.ts`. There are two more private empty stores (`useBudget.ts`, `TransactionImportTools.tsx`) that must be deleted in favor of the one default.
- Targets apply to expense groups except `removed`; effective from a month key; blank clears; zero is valid.
- Duplicate key on import: `date + integer cents + normalized description`, category excluded; multiset counts so repeated same-day transactions survive; earlier files in a batch add to the known count; `replaceMonths` disables the existing-row baseline; `skipDuplicates` defaults to true.
- Rules: "description contains"; normalized by case, diacritics, whitespace; 2 to 100 characters; at most 500 rules; duplicate normalized rules rejected; first match wins; rules never override a supplied category.
- `executeImport` snapshots touched months best effort, writes touched months plus categories, **restores touched months after a write failure**, and returns an in-memory `UndoRecord`; undo is offered only if the touched CSV content still matches. Rollback itself can fail; that is not a bug to "fix" here.
- `saveMonths` reports failed months and emits the change event only on success; `saveBudgetStore` rewrites everything.

**Wizard state machine (stays in the UI hook, pure reducer)**

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> loading: files chosen
  loading --> columns: mapping needs input
  loading --> review: mapping auto-resolved
  loading --> error: read or parse failed
  columns --> review: mapping confirmed
  review --> committing: Import
  review --> columns: Back
  committing --> result: commit ok
  committing --> error: write failed (rolled back)
  result --> review: Review again
  result --> idle: Undo done, or Close
  error --> idle: Close
```

**Today's code replaced:** `budgetStorage.ts` (split: I/O to `BudgetRepo` and `TransactionsRepo`, defaults and pure helpers `getExpenseGroups`, `getIncomeGroups`, `renameBudgetMonth`, `createYear` to Domain), `budgetTargetsStorage.ts`, `import/importStorage.ts` (`loadFormats`, `saveFormatUpdates`, `loadRules`, `saveRules`, `retargetStoredRules`), `import/commitImport.ts` I/O halves, `import/recategorize.ts` I/O half, direct calls in `useBudget.ts`, `useBudgetTargets.ts`, `useCategoryRules.ts`, `useImportWizard.tsx`, `Transactions.tsx`, `TransactionImportTools.tsx`, `Drive.tsx`.

**Invalidation:** `Transactions` listens to `budget-changed` and `storage`; `TransactionImportTools` listens to `budget-changed` and subscribes to `budget/categories.json`; `useAnnualReview` reloads on `budget-changed`. All become `subscribe({modules: ['budget','transactions']})`. The extra `TransactionImportTools.adopt` dispatch disappears because the Domain emits the event.

**Tests:** existing `import-wizard` Playwright and unit suites must pass unmodified. Add conformance scenarios: "unreadable targets file makes saveTargets fail", "newer import-formats schema refuses overwrite", "commit rolls back touched months on write failure", "strict load failure disables import".

### 7.4 goals

```mermaid
flowchart LR
  subgraph UI["UI"]
    G["Goal page: list, form, copy, reorder, undo delete, drawer, compare, mixer, templates"]
    DT["GoalDetail: lifecycle chart/table, savings plan"]
    HM["Home GoalsPeek, Annual Review snapshotGoals"]
  end
  G --> GA["goals.get / replacePart"]
  DT --> CA["calculations.goalMetrics / lifecycle / requiredMonthlySaving"]
  HM --> GA
  GA --> DG["Domain: migrate legacy fields, id rules, reorder, copy GW with currentSavings 0, rename trim"]
  CA --> DC["Domain: goalMath, goalCalculations, lifecycleProjection (pure)"]
  DC --> RD["reads accounts, balances, profile, growth settings, budget summary via API"]
  DG --> SG["GoalsStore load / savePart"]
  SG --> RG["GoalsRepo: goals.json { financialGoals, gwGoals }, serialized read-modify-write queue"]
```

```ts
// src/api/modules/goals.ts (types from src/types.ts L5 and L41; unchanged)
export interface GoalsData {
  financialGoals: FinancialGoal[]
  gwGoals: GwGoal[]
}
export type GoalsPart = 'financial' | 'gw'

export interface GoalsApi {
  get(): Promise<Result<Snapshot<GoalsData>>> // applies legacy migrations; missing file => empty arrays
  replacePart(
    part: 'financial',
    goals: readonly FinancialGoal[],
    opts?: SaveOptions,
  ): Promise<Result<Snapshot<GoalsData>>>
  replacePart(part: 'gw', goals: readonly GwGoal[], opts?: SaveOptions): Promise<Result<Snapshot<GoalsData>>>
  importAll(data: GoalsData): Promise<Result<Snapshot<GoalsData>>> // migrates both parts (today only financial import migrates; gw import migration is Unverified, keep behavior)
}
export interface GoalsStore {
  load(): Promise<Result<Snapshot<GoalsData>>>
  /** Read-modify-write of one part, serialized by the repository. Replaces saveGoalsPart. */
  savePart(part: GoalsPart, value: readonly unknown[], opts?: SaveOptions): Promise<Result<Snapshot<GoalsData>>>
}
```

**Why `replacePart`:** two hooks (`useFinancialGoals`, `useGwGoals`) autosave **independently into one file**. `saveGoalsPart` today serializes a read-modify-write queue so one hook cannot clobber the other. That queue moves into `GoalsRepo` and must stay.

**Rules to preserve:** `createGoal` prepends; `updateGoal` replaces by id; `reorderGoals` follows the supplied id order and drops unknown ids; GW create appends; GW update merges permitted fields; `deleteGwGoalsForFiGoal`; copy-goal optionally copies linked GW goals with `currentSavings` reset to 0; multi-delete supports a 10-second undo (`GoalsContext`, UI state, stays in UI); rename trims and rejects empty. Legacy migrations stay in the codec or Domain as listed: `planName`→`goalName`, `fiPlanId`→`fiGoalId`, legacy `fiGoal` recalculated from `expenseValue2047` and `safeWithdrawalRate`.

**Id generation:** financial-goal ids come from the form or caller (**Unverified** where; M5 task 5.1 finds it and moves it into `goals.nextFinancialId`); GW ids use `Date.now()`. Both become `IdGenerator`-based in Domain, keeping the integer-on-disk contract until the household work.

**Calculations (Domain, pure):** `goalMath.ts`: `getTotalForMonth`, `getFiBreakdown`, `getRetirementMonth`, `monthsBetween`, `calcMonthlySaving`, `getGwTarget`. `goalCalculations.ts`: `calculateFV`, `calculateGoalMetrics`, `projectFIDate`, `computeRequiredCorpus`, `getFiTarget`, `projectFIDateWithDrawdown`. `lifecycleProjection.ts`: `findEarliestFIDate`, `buildLifecycle`, `buildPlannedProjection`, `buildProjectedLifecycle`. Static `goalTemplates.ts` stays UI data.

**The leak to fix:** `useGoalMetrics.ts` reads the `goal-growth-settings` localStorage key directly, bypassing `useGrowthSettings`. M3 routes it through `tools.growthSettings` first so M5 does not have to care.

**Today's code replaced:** `localStorageService.ts` (despite the name, it reads `goals.json`), `useFinancialGoals.ts`, `useGwGoals.ts` I/O halves, `GoalsContext` I/O (UI state such as `pendingDelete` stays), `GoalDetailedCard.tsx` and `useYearMonthlySaving.ts` store calls.

**Tests:** existing goals tests; add "two parts saved concurrently both survive" and "legacy fields migrate" against the `legacy-v0` golden vault.

### 7.5 taxes

```mermaid
flowchart LR
  UI["Taxes page: OwnerSection, TaxReturnSection, templates, uploads, Drive tax tree"] --> API["taxes.* "]
  API --> DOM["Domain: new-year defaults, backfill paystubs, 10 MB limit, unique file name, suggestions, id generation"]
  DOM --> ST["TaxStore: years, templates, file bytes"]
  ST --> RY["TaxRepo: taxes/{year}.json"]
  ST --> RT["taxes/templates.json"]
  ST --> RF["taxes/{year}/files/{name} (binary)"]
```

```ts
// src/api/modules/taxes.ts (types from src/pages/taxes/types.ts)
export type TaxDocOwner = 'primary' | 'partner' | 'joint'
export type ChecklistCategory = 'paystub' | 'account' | 'tax-return' | 'custom'
export interface TaxDocFile {
  id: string
  name: string
  storedName?: string
  ext: string
  uploadedAt: string
} // 'content' is never stored
export interface TaxChecklistItem {
  id: string
  label: string
  owner: TaxDocOwner
  category: ChecklistCategory
  accountIds: EntityId[]
  files: TaxDocFile[]
}
export interface TaxYear {
  items: TaxChecklistItem[]
}
export interface TaxTemplateItem {
  label: string
  owner: TaxDocOwner
  category: ChecklistCategory
}
export interface TaxTemplate {
  id: string
  name: string
  items: TaxTemplateItem[]
}

export interface TaxesApi {
  listYears(): Promise<Result<readonly number[]>> // newest first
  getYear(year: number): Promise<Result<Snapshot<TaxYear>>> // missing/malformed => { items: [] }
  saveYear(year: number, value: TaxYear, opts?: SaveOptions): Promise<Result<void>>
  deleteYear(year: number): Promise<Result<void>> // removes known item files, then the year file
  getTemplates(): Promise<Result<Snapshot<readonly TaxTemplate[]>>>
  saveTemplates(t: readonly TaxTemplate[], opts?: SaveOptions): Promise<Result<void>>
  putDocument(input: {
    year: number
    itemId: string
    owner: TaxDocOwner
    label: string
    file: { name: string; bytes: ArrayBuffer }
  }): Promise<Result<TaxDocFile>>
  readDocument(year: number, file: TaxDocFile): Promise<Result<ArrayBuffer | null>>
  removeDocument(year: number, itemId: string, fileId: string): Promise<Result<void>>
}
export interface TaxStore {
  listYears(): Promise<Result<readonly number[]>>
  loadYear(year: number): Promise<Result<Snapshot<TaxYear>>>
  saveYear(year: number, v: TaxYear, o?: SaveOptions): Promise<Result<void>>
  deleteYear(year: number): Promise<Result<void>>
  loadTemplates(): Promise<Result<Snapshot<readonly TaxTemplate[]>>>
  saveTemplates(t: readonly TaxTemplate[], o?: SaveOptions): Promise<Result<void>>
  writeFile(year: number, storedName: string, bytes: ArrayBuffer): Promise<Result<void>>
  readFile(year: number, storedName: string): Promise<Result<ArrayBuffer | null>>
  deleteFile(year: number, storedName: string): Promise<Result<void>>
}
```

**Rules to preserve:** upload limit 10 MB; display name `Owner_Label.ext`; `uniqueTaxFileName` suffixes collisions `(2)`, `(3)`; a new year defaults to primary paystubs plus partner paystubs when a partner exists; existing years backfill missing paystub items; template import creates fresh item ids with empty `accountIds` and `files`; account suggestions exclude accounts already linked in that year and match owner; removing a document deletes metadata and attempts the binary delete, swallowing the delete error. IDs: item id from a module counter initialized to `Date.now()`; document id `f${Date.now()}-${random}`; template id (unverified, same area). All move to Domain with `IdGenerator`.

**One intentional correctness fix (M5):** `persistYear` does not await metadata persistence, and bytes and metadata are separate writes, so an interruption can leave an orphan binary or metadata without bytes. `putDocument` must write bytes first, await, then write metadata, and return an error if either fails. Removal stays "metadata first, then binary best effort". Test with fault injection.

**Today's code replaced:** `useTaxStore.ts` I/O, `types.ts` helpers `loadTaxYears`, `loadTaxYear`, `loadTaxStore`, `saveTaxYear`, `deleteTaxYear`, `loadTemplates`, `saveTemplates`, `buildTaxTree.ts` (becomes `drive.tree()` input), `tax-store-changed` dispatch.

### 7.6 tools

```mermaid
flowchart LR
  subgraph UI["UI"]
    FI["FICalculator"]
    SG["SavingsGrowthTracker"]
    LV["LeverageGoal / useLeverage"]
    PD["PayDown"]
    AL["Allocation / useCustomRatios"]
    GS["GrowthSettingsPanel / useGrowthSettings / useGoalMetrics"]
  end
  FI --> T1["tools.fiSimulations.get / replace + calculations.fiProjection"]
  SG --> T2["tools.savingsOverrides.get / replace + calculations.savingsTracker"]
  LV --> T3["tools.leverage.get / replace + calculations.leverage"]
  PD --> T4["tools.paydownLoans.get / replace + calculations.expectedSchedule"]
  AL --> T5["tools.allocationRatios.get / replace + calculations.allocationBreakdown"]
  GS --> T6["tools.growthSettings.get / update / override"]
  T1 --> DOM["Domain: sanitize, name rules, dedupe"]
  T2 --> DOM
  T3 --> DOM
  T4 --> DOM
  T5 --> DOM
  T6 --> PREF["PreferenceStore port (localStorage)"]
  DOM --> TS["ToolsStore: fiSimulations / savingsOverrides / leverage / paydownLoans / allocationRatios"]
  TS --> R1["fi-simulations.json"]
  TS --> R2["savings-tracker-overrides.json"]
  TS --> R3["leverage.json"]
  TS --> R4["paydown-loans.json"]
  TS --> R5["allocation.json"]
```

```ts
// src/api/modules/tools.ts (types from the files named in 7.6.1)
export interface ToolsApi {
  fiSimulations: ValueApi<readonly FISim[]>
  savingsOverrides: ValueApi<Record<number, ManualYearLog>>
  leverage: ValueApi<LeverageSettings>
  paydownLoans: ValueApi<readonly PaydownLoan[]>
  allocationRatios: ValueApi<readonly CustomRatio[]>
  growthSettings: GrowthSettingsApi
}
export interface ValueApi<T> {
  get(): Promise<Result<Snapshot<T>>> // missing file => the documented default
  replace(value: T, opts?: SaveOptions): Promise<Result<Snapshot<T>>>
}
export interface GrowthSettingsApi {
  get(): GrowthSettings // synchronous: device-local, no I/O failure mode other than unparseable value => defaults
  update(patch: Partial<GrowthSettings>): GrowthSettings // sanitize and clamp
  getOverride(kind: 'fi' | 'gw', goalId: EntityId): number | null
  setOverride(kind: 'fi' | 'gw', goalId: EntityId, value: number | null): void
}
export interface ToolsStore {
  fiSimulations: ValueStore<readonly FISim[]>
  savingsOverrides: ValueStore<Record<number, ManualYearLog>>
  leverage: ValueStore<LeverageSettings>
  paydownLoans: ValueStore<readonly PaydownLoan[]>
  allocationRatios: ValueStore<readonly CustomRatio[]>
}
```

#### 7.6.1 Persisted types (verbatim from the code)

| Store              | File                                | Type and defaults                                                                                                                                                                                                                                                                                                                                          | Source today                                      |
| ------------------ | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `fiSimulations`    | `fi-simulations.json`               | `FISim[]`, default `[]`. `FISim` has `name, annualExpense, inflationRate, growthRate, postBoundaryGrowth, boundaryYear, lastYear, retireYear, primary401kYear, partner401kYear, includeGwLiquid` and optional `corpusNeeded, gap`. **Identity is the trimmed name; no id.**                                                                                | `FICalculator.tsx` ~L200-228                      |
| `savingsOverrides` | `savings-tracker-overrides.json`    | `Record<number, ManualYearLog>`, default `{}`. `ManualYearLog { grossIncome?, taxes?, netIncome?, savings? }`. Keys are integer years, values finite numbers; `loadSavingsOverrides` already sanitizes but `SavingsGrowthTracker` bypasses it.                                                                                                             | `savingsOverrides.ts`, `SavingsGrowthTracker.tsx` |
| `leverage`         | `leverage.json`                     | `LeverageSettings { target: string; scenarios: LeverageScenario[]; mainAllocations: LeverageAllocation[]; currentScenarioName: string; chartStart: string }`, default `EMPTY_LEVERAGE_SETTINGS` (`target: ''`, empty arrays, `currentScenarioName: 'Current plan'`, `chartStart: ''`). Read as `Partial` and merged with defaults. String ids.             | `useLeverage.ts`                                  |
| `paydownLoans`     | `paydown-loans.json`                | `PaydownLoan[]`, default `[]`. `{ id: number; type: 'loan' \| 'credit-card'; name; principal; annualRate; termMonths; startDate: string; linkedAccountId: number; monthlyPayment? }`. New id is `Date.now()`; linked account must be a liability account.                                                                                                  | `PayDown.tsx`                                     |
| `allocationRatios` | `allocation.json`                   | `CustomRatio[]`, default `[]` (`ALLOCATION_PATH`). Group count 2 to 6; a class belongs to one group at a time; goals are `GradualGoal` or `ConstantGoal`. Id: base-36 timestamp plus random suffix.                                                                                                                                                        | `allocation/utils.ts`, `constants.ts`             |
| `growthSettings`   | localStorage `goal-growth-settings` | `GrowthSettings { preBoundaryGrowth, postBoundaryGrowth, ageBoundary, gwGrowth, inflation, retirementCap, nonRetirementBase, primaryRetirementAccessAge, partnerRetirementAccessAge }`, defaults `8, 6, 60, 8, 3, 6000, 6000, 59.5, 59.5`, clamped on load and update. Per-goal overrides: `goal-growth-override-<goalId>`, `gw-growth-override-<goalId>`. | `useGrowthSettings.ts`                            |

**Calculations (Domain, pure):** `fiCalculations.ts`: `adjustForInflation`, `monthlySavingsNeeded`, `calculateFI(FICalcInput) -> FICalcResult | null` (null when the retirement duration is 0 or less). `savingsCalc.ts`: `delta(cur, prev)` (null when `prev` is 0). `useLeverage` internals: `computeAcquisition` and the current-ratio math move out of the hook. `PayDown`: `buildExpectedSchedule` (fixed loans use the standard payment formula; zero-rate divides principal by term; credit cards use the entered payment, max term or 600 months). `useAllocationData` in-hook math becomes exported pure functions.

**Cross-module inputs (all via the API, never a store):** FI calculator needs accounts, balances, profile, growth settings, and last-calendar-year expense (today `getLastYearExpense()` calls `loadBudgetStore` and swallows failure to `0`; becomes `calculations.lastYearExpense(year)`, failure still `0`). Savings tracker needs the budget store and account balances; year-end net worth sums December if present, else the latest month of that year.

**PDF to CSV** has no persistence; nothing to build in this module. It stays UI plus pure `pdfCsvUtils`.

**Invalidation inconsistency to remove:** `tools-changed` fires for FI, savings and leverage but not for pay-down or profile; FI and savings do not `subscribe`. The feed emits `{module:'tools', scope}` for all five stores.

**Growth settings decision (open question 1, section 14):** they are device-local today and influence every projection, so two devices can show different FI dates for the same vault. M3 keeps them in `PreferenceStore` (no behavior change) and removes the direct read in `useGoalMetrics`. Moving them into the vault is a format change and is deferred.

### 7.7 calculations, search, drive

`calculations` is two things, and the split matters:

1. **Pure functions**: take values, return values, no I/O, no `Date.now()`. They live in `src/domain/calculations/` and are re-exported as `api.calculations.*`. A client may call them directly or through the API.
2. **Read use cases**: load several modules and return a view model. They are the only Domain code that calls more than one store.

```ts
// src/api/modules/calculations.ts
export interface CalculationsApi {
  // pure
  netWorth(accounts: readonly Account[], balances: readonly Balance[]): MonthTotals[]
  goalTotals(accounts: readonly Account[], balances: readonly Balance[]): { fi: number; gw: number }
  monthStatus(accounts: readonly Account[], balances: readonly Balance[], month: Month): MonthStatus
  checkInState(accounts: readonly Account[], balances: readonly Balance[], now: Date): CheckInState
  parseBalanceCsv(
    text: string,
    accounts: readonly Account[],
    balances: readonly Balance[],
  ): { accounts: Account[]; balances: Balance[] }
  formatBalanceCsv(accounts: readonly Account[], balances: readonly Balance[]): string
  goalMetrics(goal: FinancialGoal, ctx: GoalContext): GoalMetrics
  lifecycle(goal: FinancialGoal, ctx: GoalContext): Lifecycle
  fiProjection(input: FICalcInput): FICalcResult | null
  expectedSchedule(loan: PaydownLoan): ScheduleRow[]
  spendingTargetsLine(args: SpendingTargetsArgs): string
  allocationBreakdown(accounts: readonly Account[], balances: readonly Balance[]): AllocationBreakdown
  cashflow(store: BudgetStore, period: BudgetViewMode): Cashflow
  // read use cases
  annualReview(year: number): Promise<Result<AnnualReview>>
  lastYearExpense(year: number): Promise<Result<number>>
}
```

The pure-function names come from the functions already in the code (`buildMonthTotals`, `getLatestGoalTotals`, `getMonthStatus`, `getCheckInState`, `parseCsvImport`, `exportCsv`, `calculateGoalMetrics`, `buildLifecycle`, `calculateFI`, `buildExpectedSchedule`, `buildSpendingTargetsLine`, `useAllocationData` internals, `summarizeBudgetYear`/`chooseCashflow`). Do not rewrite their math; move them and add the `Clock` parameter where they call `new Date()` or `Date.now()` (find with `grep -n "new Date()\|Date.now()" src/domain/calculations`).

```ts
// src/api/modules/search.ts and drive.ts
export interface SearchApi {
  indexData(): Promise<Result<SearchIndexData>> // goals, accounts, budget categories, tax items, allocation ratios
}
export interface DriveApi {
  tree(): Promise<Result<DriveNode>> // replaces buildDriveTree(fileStore, accounts, profile); reads only the budget store and tax store
}
```

Drive evidence: `buildBudgetTree.ts` calls only `loadBudgetStore` and `loadTaxStore`, so `drive.tree()` needs `TransactionsStore` and `TaxStore`, not raw directory listing. Ranking in search stays as is: exact label 100, starts-with 80, label contains 60, hint contains 40, keyword contains 30, alphabetical tie-break, five per group. **Unverified:** whether Drive lists any path outside budget and tax files; M6 task 6.6 confirms with `grep` and `e2e/drive.spec.ts` before the module is done.

### 7.8 backups and health (safety)

```mermaid
flowchart LR
  UI["Settings > Backups, Data Folder, banners (SafetyNetContext)"] --> BA["backups.list / restore"]
  UI --> HA["health.snapshot / retryFailed / resolveCorrupt / resolveExternal / reconnect / checkExternal / flush / hasUnsavedWork"]
  BA --> DOM["Domain: thin pass-through plus ChangeEvent(cause: restore)"]
  HA --> DOM
  DOM --> HS["HealthStore + BackupStore"]
  HS --> MW["Safety middleware around StoragePort"]
  MW --> BK["backupManager: _backups/** newest 10 per file"]
  MW --> CC["corruptCopy: *.corrupt-*"]
  MW --> FP["fingerprints: stale and external-change detection"]
  MW --> PORT["StoragePort"]
```

```ts
// src/api/modules/health.ts. Types are the exports of src/data/middleware/safety/safetyNet.ts: SafetySnapshot, SafetyIssue, BackupEntry, CorruptAction, ExternalAction
export interface HealthApi {
  snapshot(): SafetySnapshot // synchronous, stable reference when unchanged (EMPTY_SAFETY_SNAPSHOT)
  subscribe(cb: () => void): () => void
  retryFailed(): Promise<Result<void>>
  reconnect(): Promise<Result<void>> // gesture-based requestPermission
  checkExternal(): Promise<Result<void>> // focus/visible, throttled 5 s
  resolveCorrupt(path: string, action: CorruptAction): Promise<Result<void>>
  resolveExternal(path: string, action: ExternalAction): Promise<Result<void>>
  flush(): Promise<void> // writes all pending before returning
  hasUnsavedWork(): boolean
}
export interface BackupsApi {
  list(): Promise<Result<readonly BackupEntry[]>>
  restore(entry: BackupEntry): Promise<Result<void>> // backs up the current version first
}
```

`path` in `resolveCorrupt` and `resolveExternal` is the **one exception** to "no paths above layer 2": the safety UI shows file names to the user ("`accounts.json` could not be read"). It is exposed as an opaque `FileRef { label: string; key: string }` in M8, the label being display-only. Before M8 the code keeps today's string.

**What must not change (the safety net is the most valuable thing the app has):** debounce 300 ms (120 ms with safety on); `navigator.locks` per path when available; `BroadcastChannel('filestore-sync')` cache invalidation; page-hide, `visibilitychange` hidden and `beforeunload` flush with an unload prompt only if `hasUnsavedWork()`; `_backups/<dirs>/<name>/<yyyymmddThhmmssmmmZ>[-unsaved].json|csv`, newest 10 per file, six-hour refresh, identical bytes not duplicated; corrupt bytes saved as `<path>.corrupt-<stamp>` and verified by read-back; eligibility excludes `_backups`, `budget/summary-cache.json` and `taxes/**/files`. The middleware in M8 **wraps the existing logic**; it does not rewrite it. All existing safety-net unit and e2e tests (`e2e/data-safety-net.spec.ts` and the unit tests) run unmodified.

**Held-write errors map to API errors:** `FileStoreError('corrupt-blocked')` to `Corrupt`; `('stale-blocked')` to `Stale`; `('unseen-file')` to `Conflict`; permission errors to `PermissionLost`; quota to `StorageFull`; other write failures to `Unavailable`. Ordinary JSON parse failure on a read currently returns the caller's fallback silently; layer 1 will instead return `Corrupt` (the safety net already detects the file as corrupt and holds writes), and the **Domain** decides the display fallback.

---

## 8. Flows (sequence diagrams)

### 8.1 Editing a balance (write path with debounce and flush)

```mermaid
sequenceDiagram
  participant UI as BalanceSpreadsheet
  participant API as api.balances
  participant DOM as Domain (balances)
  participant ST as BalancesStore
  participant REPO as BalancesRepo
  participant MW as Safety middleware
  participant PORT as StoragePort (browser folder)
  UI->>API: replace(entries, {expectedRevision})
  API->>DOM: validate (month format, finite balance, unique accountId+month)
  alt invalid
    DOM-->>UI: err Validation
  else valid
    DOM->>ST: save(entries, {expectedRevision})
    ST->>REPO: encode per year, queue ALL writes
    REPO->>MW: write balances/2026.csv, balances/2025.csv
    MW->>MW: compare fingerprint, snapshot backup if due
    MW->>PORT: write (debounced 120 ms, per-path lock)
    Note over MW,PORT: on pagehide, flush() writes everything pending first
    PORT-->>MW: ok
    REPO->>PORT: delete year files with no rows (after all writes succeeded)
    REPO-->>ST: new revision
    ST-->>DOM: ok(Snapshot)
    DOM-->>UI: ok(Snapshot)
    DOM-)UI: ChangeEvent(balances, local) via subscribe
  end
```

### 8.2 Import wizard commit with rollback

```mermaid
sequenceDiagram
  participant W as Import wizard (UI)
  participant API as api.budget.import
  participant DOM as Domain (import use case)
  participant TS as TransactionsStore
  participant BS as BudgetStore
  W->>API: loadFormats()
  API->>BS: loadFormats()
  BS-->>W: formats (or error: refuse to overwrite later)
  W->>API: plan(files, mapping, options) (pure)
  API-->>W: ImportPlan (added, duplicates, newCategories, notices)
  W->>API: commit(plan, {store})
  API->>DOM: executeImport
  DOM->>TS: loadMonth(touched) for snapshots (best effort)
  DOM->>TS: saveMonths(touched months)
  DOM->>BS: saveConfig(categories + new groups)
  alt any write fails
    DOM->>TS: restore snapshots of touched months
    DOM-->>W: err (state: error, nothing partial claimed)
  else all writes ok
    DOM-->>W: ok({ undo, summary })
    DOM-)W: ChangeEvent(transactions + budget, local)
  end
  W->>API: undo(record)
  API->>DOM: executeUndo (offered only if touched CSV still matches)
  DOM->>TS: saveMonths(restored)
```

### 8.3 Tax document upload

```mermaid
sequenceDiagram
  participant UI as Taxes page
  participant API as api.taxes
  participant DOM as Domain (taxes)
  participant ST as TaxStore
  UI->>API: putDocument({year, itemId, owner, label, file})
  API->>DOM: check size <= 10 MB
  alt too large
    DOM-->>UI: err Validation("File is larger than 10 MB")
  else ok
    DOM->>ST: loadYear(year) (names in use)
    DOM->>DOM: name = uniqueTaxFileName(Owner_Label.ext)
    DOM->>ST: writeFile(year, storedName, bytes)  (awaited)
    DOM->>ST: saveYear(year, itemWithFileMetadata)  (awaited, after bytes)
    DOM-->>UI: ok(TaxDocFile)
    DOM-)UI: ChangeEvent(taxes, local)
  end
```

### 8.4 Another tab or app changes a file (external change)

```mermaid
sequenceDiagram
  participant OS as Window focus / visibilitychange
  participant LC as Lifecycle port
  participant UI as SafetyNetContext
  participant H as api.health
  participant MW as Safety middleware
  participant FEED as ChangeFeed
  OS->>LC: focus
  LC->>UI: onFocus (throttled 5 s)
  UI->>H: checkExternal()
  H->>MW: compare stored fingerprints with files on disk
  alt unchanged
    MW-->>H: nothing
  else changed, no unsaved edits for that file
    MW->>FEED: ChangeEvent(module, external)
    FEED-->>UI: subscribers reload (useModuleSnapshot)
  else changed and unsaved edits held
    MW-->>H: SafetyIssue(stale) in snapshot
    H-->>UI: banner: "Reload" or "Keep mine"
    UI->>H: resolveExternal(file, 'reload' | 'keep')
    H->>FEED: ChangeEvent(module, restore)
  end
```

### 8.5 A file is corrupt

```mermaid
sequenceDiagram
  participant UI as Any screen
  participant API as api.<module>
  participant ST as Store
  participant MW as Safety middleware
  UI->>API: get()
  API->>ST: load()
  ST->>MW: read(path)
  MW->>MW: parse fails
  MW->>MW: saveCorruptCopy(path, bytes) and verify by read-back
  MW-->>ST: Corrupt (writes to this path are held)
  ST-->>API: err Corrupt
  API-->>UI: err Corrupt (no revision, so save is impossible)
  UI->>UI: show empty state + disabled save + banner
  UI->>API: health.resolveCorrupt(file, 'restore-backup' | 'start-fresh' | 'keep-copy')
```

### 8.6 Boot, demo mode, and exit

```mermaid
sequenceDiagram
  participant App
  participant VL as VaultLocator
  participant C as compose()
  participant API as DomainApi
  participant Seed as seedDemo
  App->>VL: restore()
  alt handle still permitted
    VL-->>App: vault
  else
    VL-->>App: null, show FolderPicker
  end
  App->>C: compose({ storage: BrowserFolderAdapter(vault) })
  C-->>App: DomainApi
  Note over App: Ctrl/Cmd-D (enter demo)
  App->>C: compose({ storage: MemoryAdapter, safety: off, clock, random: seeded })
  C-->>App: DomainApi (demo)
  App->>Seed: seedDemo(api, { clock, random })
  Seed->>API: profile.update, accounts.replace, balances.replace, goals.replacePart, budget..., taxes..., tools...
  Note over App: exit demo: drop the demo DomainApi, recompose with the real storage, reload
```

Demo seeding calls only the Domain API, which proves the API is complete: if `seedDemo` cannot express something, the API is missing an operation. It also removes the last direct `accounts.json` writer (`demoMode.ts`) and makes demo data deterministic (today it uses `Math.random()`; the seeded `random` port fixes that, which is also required for stable screenshots).

### 8.7 Annual review (a multi-module read use case)

```mermaid
sequenceDiagram
  participant UI as AnnualReview + useAnnualReview
  participant API as api.calculations
  participant DOM as Domain (annualReview use case)
  participant S as AccountsStore, BalancesStore, GoalsStore, ProfileStore, TransactionsStore, BudgetStore, ToolsStore
  UI->>API: annualReview(year)
  API->>DOM: run
  par load inputs
    DOM->>S: accounts, balances, goals, profile (strict)
    DOM->>S: budget store (strict), savings overrides
  end
  alt any strict load failed
    DOM-->>UI: err (UI shows retry, and retry just reloads)
  else ok
    DOM->>DOM: buildNetWorthReview, summarizeBudgetYear, chooseCashflow, snapshotGoals, rankGroups
    DOM-->>UI: ok(AnnualReview)
  end
  UI->>UI: subscribe(budget, tools, accounts, balances) => re-run
```

Today `useAnnualReview` calls `dispatchEvent('data-changed')` on retry to make `DataContext` reload; with `useModuleSnapshot` a retry is just `reload()` on the affected hook, and that dispatch disappears.

---

## 9. Folder structure and the move map

### 9.1 Target tree

```
src/
  api/                          layer 4: contracts only (types, no implementations)
    index.ts                    DomainApi
    result.ts  types.ts  events.ts
    modules/                    profile.ts accounts.ts balances.ts transactions.ts budget.ts
                                goals.ts taxes.ts tools.ts calculations.ts search.ts drive.ts
                                backups.ts health.ts
  domain/                       layer 3
    createDomain.ts             builds DomainApi from stores + clock + ids
    modules/                    one folder per module: rules.ts, usecases.ts
    calculations/               pure functions (moved from pages/*/utils)
    ports/                      layer 2 contracts (what the Domain needs)
      store.ts  changeFeed.ts  clock.ts  idGenerator.ts
      profileStore.ts accountsStore.ts balancesStore.ts transactionsStore.ts
      budgetStore.ts goalsStore.ts taxStore.ts toolsStore.ts healthStore.ts backupStore.ts
  data/                         layer 1
    format/                     paths.ts (the ONLY file with path literals), manifest.ts, compat.ts
    codecs/                     one codec per file family
    repositories/               one repo per module, implements the layer 2 stores
    middleware/safety/          safetyNet.ts backupManager.ts corruptCopy.ts (moved in M8)
    storage/                    port.ts, adapters/browserFolder.ts, adapters/memory.ts
  platform/                     ports + web implementations: vaultLocator, lifecycle, preferenceStore, clock, idGenerator
  app/                          compose.ts, ApiContext.tsx, useModuleSnapshot.ts, DomainApiProvider
  pages/ components/ hooks/ contexts/ search/ flags/   layer 5 (shrinking; no data code)
fixtures/vaults/                legacy-v0, legacy-v0-unknown-fields, future-major, corrupt-*
```

### 9.2 Where today's code goes

| Today                                                                                               | Becomes                                                                                   | Milestone |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------- |
| `src/utils/fileStoreTypes.ts`, `fileStore.ts`                                                       | `src/data/storage/adapters/browserFolder.ts` (wrapped first, then internals purified)     | 2, 8      |
| `src/utils/memoryFileStore.ts`                                                                      | `src/data/storage/adapters/memory.ts`                                                     | 2         |
| `src/utils/safetyNet.ts`, `backupManager.ts`, `corruptCopy.ts`, `handlePersistence.ts`              | `src/data/middleware/safety/*`; `handlePersistence` to `src/platform/vaultLocator.ts`     | 8         |
| `src/utils/balanceStorage.ts`, `csvUtils.ts`                                                        | `src/data/repositories/balances.ts` and `src/data/codecs/csv.ts`                          | 4         |
| `src/utils/storage.ts` (typed preferences)                                                          | `src/platform/preferenceStore.ts`                                                         | 3         |
| `src/contexts/FileStoreContext.tsx`                                                                 | `src/app/` provider plus `platform/vaultLocator`; demo and e2e seeding move to `seedDemo` | 2, 9      |
| `src/contexts/DataContext.tsx`                                                                      | thin wrapper over `useModuleSnapshot`                                                     | 4         |
| `src/contexts/SafetyNetContext.tsx`                                                                 | wrapper over `api.health` and `api.backups`                                               | 8         |
| `src/contexts/GoalsContext.tsx`                                                                     | UI state stays; I/O goes through `api.goals`                                              | 5         |
| `src/hooks/useProfile.ts`, `useLeverage.ts`, `useGrowthSettings.ts`                                 | `useModuleSnapshot('profile')`; calculations to `domain/calculations`                     | 3         |
| `src/pages/tools/utils/*`, `src/pages/goal/utils/*Calculations*`, `goalMath`, `lifecycleProjection` | `src/domain/calculations/*`                                                               | 3, 4, 5   |
| `src/pages/taxes/types.ts` (I/O helpers), `useTaxStore.ts`                                          | `src/data/repositories/taxes.ts`; Domain rules to `src/domain/modules/taxes`              | 5         |
| `src/pages/budget/utils/budgetStorage.ts`, `budgetTargetsStorage.ts`, `import/importStorage.ts`     | split: `src/data/repositories/budget.ts` and `src/domain/modules/budget`                  | 6         |
| `src/pages/settings/demoMode.ts`                                                                    | `src/app/seedDemo.ts` (Domain API only)                                                   | 3 to 6, 9 |

Move with `git mv` in a PR that contains **only moves and import-path fixes**, then change behavior in a second PR. Reviewers can then verify the move with `git diff -M`.

---

## 10. Data format

### 10.1 Layout (complete and verified)

| Path                                | Module        | Shape                                   | Derived? |
| ----------------------------------- | ------------- | --------------------------------------- | -------- |
| `worth.json`                        | all (new, M7) | manifest                                | no       |
| `profile.json`                      | profile       | `Profile`                               | no       |
| `accounts.json`                     | accounts      | `Account[]`                             | no       |
| `balances/{year}.csv`               | balances      | `month,accountId,balance`               | no       |
| `transactions/{year}/{yyyy-mm}.csv` | transactions  | `Date,Category,Amount,Description`      | no       |
| `budget/categories.json`            | budget        | `{ version: 1, years, categoryGroups }` | no       |
| `budget/targets.json`               | budget        | `{ version: 1, groups }`                | no       |
| `budget/import-formats.json`        | budget        | `{ schemaVersion: 1, mappings }`        | no       |
| `budget/category-rules.json`        | budget        | `{ schemaVersion: 1, rules }`           | no       |
| `budget/summary-cache.json`         | budget        | `BudgetSummary`                         | **yes**  |
| `goals.json`                        | goals         | `{ financialGoals, gwGoals }`           | no       |
| `taxes/{year}.json`                 | taxes         | `TaxYear`                               | no       |
| `taxes/templates.json`              | taxes         | `TaxTemplate[]`                         | no       |
| `taxes/{year}/files/{name}`         | taxes         | binary                                  | no       |
| `allocation.json`                   | tools         | `CustomRatio[]`                         | no       |
| `fi-simulations.json`               | tools         | `FISim[]`                               | no       |
| `savings-tracker-overrides.json`    | tools         | `Record<number, ManualYearLog>`         | no       |
| `leverage.json`                     | tools         | `LeverageSettings`                      | no       |
| `paydown-loans.json`                | tools         | `PaydownLoan[]`                         | no       |
| `_backups/**`                       | health        | copies of the above                     | yes      |
| `*.corrupt-<stamp>`                 | health        | preserved unreadable bytes              | yes      |

Source of truth for this table: the stores above plus `CONTRIBUTING.md` "File layout". M1 turns it into a field-level document generated from the golden fixtures.

### 10.2 Compatibility rules (every client, from the parent spec 5.3)

1. **Preserve unknown fields.** Decode keeps what it does not understand and encode writes it back. (Today the raw whole-file loaders pass unknown fields through, as the M1 golden test shows; a typed codec would drop them, so every codec keeps an `extra` bag from the milestone that introduces it. Whether any current UI edit path rebuilds a record field by field and drops them is unverified.)
2. **Keep unparseable rows.** A CSV row that cannot be parsed is retained and re-emitted, not dropped.
3. **Refuse newer majors.** `formatVersion.major` higher than the client supports gives `UnsupportedVersion` and the client is read-only.
4. **Accept newer minors.** Additive changes only.
5. **Migrate forward with a backup.** Layer 1 backs up the original before rewriting in a new format.
6. **Layout is private to layer 1.** Clients never rely on file names; the format document is for conformance, not for UI code.

### 10.3 Manifest (M7)

```json
{
  "formatVersion": { "major": 1, "minor": 0 },
  "modules": {
    "accounts": 1,
    "balances": 1,
    "budget": 1,
    "goals": 1,
    "taxes": 1,
    "tools": 1,
    "profile": 1,
    "transactions": 1
  },
  "createdBy": "worth-web 1.x",
  "createdAt": "2026-12-01T00:00:00.000Z"
}
```

A folder without `worth.json` is format 0, exactly what the app writes today. The first write after M7 creates the manifest; data files stay byte-identical. The three existing module schema versions (`import-formats`, `category-rules` use `schemaVersion`; `categories`, `targets` use `version`) are recorded in `modules` and keep their own in-file markers.

### 10.4 Device-local preferences (not in the vault)

| Key                                                                                                                    | Owner                  | Via                                                              |
| ---------------------------------------------------------------------------------------------------------------------- | ---------------------- | ---------------------------------------------------------------- |
| `storage-schema-version`                                                                                               | preference migration   | `PreferenceStore`                                                |
| `darkMode`, `accentTheme`, legacy `fiTheme`, `allowCsvImport`                                                          | `SettingsContext`      | `PreferenceStore`                                                |
| `goal-view-mode`, `home-card-order`, `sidebar-open-groups`, `onboarding-dismissed`, `checkin-snooze`, `lab-pdf-to-csv` | UI                     | `PreferenceStore`                                                |
| `goal-growth-settings`, `goal-growth-override-<id>`, `gw-growth-override-<id>`                                         | `tools.growthSettings` | `PreferenceStore`                                                |
| `flag-client-id`, `flag-overrides`, `flag-rollout-cache`                                                               | `FlagContext`          | stays in `src/flags` (separate subsystem, not part of this work) |
| `_demoMode`, `_e2eMode`, `__e2eSeedData`                                                                               | `VaultContext`         | composition root only                                            |

`src/utils/storage.ts` is already the typed accessor and the ESLint rule's exemption. It becomes the web `PreferenceStore`. E2E mode used to mirror data into legacy localStorage keys (`data-accounts`, `user-profile`, ...) from `FileStoreContext.tsx`; those mirrors are test-only and now live in `src/app/e2eVault.ts` (M9), together with the one window listener that `e2e/annual-review.spec.ts` needs.

### 10.5 Events replaced by the change feed

| Today (`window` event)    | Dispatched by                                                           | Listened by                                             | Becomes                                                                 |
| ------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------- |
| `data-changed`            | `SafetyNetContext`, `useAnnualReview`                                   | `DataContext`, annual review                            | `ChangeEvent{module:'accounts'\|'balances', cause}`                     |
| `budget-changed`          | `budgetStorage` (config, store, months), `TransactionImportTools.adopt` | Budget, Transactions, import tools, annual review       | `ChangeEvent{module:'budget'\|'transactions'}`                          |
| `tax-store-changed`       | `useTaxStore`                                                           | none found in scoped code (**Unverified** for the rest) | `ChangeEvent{module:'taxes'}`                                           |
| `allocation-changed`      | `allocation/utils.ts` after save                                        | allocation (which also uses `subscribe`)                | `ChangeEvent{module:'tools', scope:'allocationRatios'}`                 |
| `tools-changed`           | `FICalculator`, `SavingsGrowthTracker`, `useLeverage`                   | planning, annual review                                 | `ChangeEvent{module:'tools', scope}` for all five stores                |
| `growth-settings-changed` | `useGrowthSettings`                                                     | same-hook sync                                          | `PreferenceStore.subscribe` (preferences event, `module:'preferences'`) |
| `labs-changed`            | `LabsPane`                                                              | lab consumers                                           | `PreferenceStore.subscribe`                                             |

Browser events stay (they are not data events): `storage`, `focus`, `visibilitychange`, `pagehide`, `beforeunload`, `resize`, `keydown`. Focus, visibility and page hide move behind the `Lifecycle` port.

---

## 11. Testing strategy

| Level                      | What it proves                                                                                                             | Where                                                  |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Pure unit                  | Calculations and rules, with `Clock` and `IdGenerator` faked                                                               | next to the code in `src/domain/**`                    |
| Codec unit                 | decode/encode round-trip, unknown fields, legacy shapes, unparseable rows                                                  | `src/data/codecs/*.test.ts`                            |
| Repository + memory port   | A store does what the Layer 2 contract says, on the memory adapter                                                         | `src/data/repositories/*.test.ts`                      |
| **Domain API conformance** | The same scenarios (data files) pass against **every** implementation of the API                                           | `src/api/conformance/` + `fixtures/scenarios`          |
| **Golden vault**           | A folder written before this work loads unchanged and round-trips byte-stable; a folder written after loads in the old app | `fixtures/vaults/*`, test in `src/data/golden.test.ts` |
| Fault injection            | Failing writes, quota, permission loss, held corrupt/stale files behave as specified                                       | `src/data/faults.test.ts`                              |
| Enforcement                | Dependency graph, path literal, event name tests                                                                           | `src/enforcement/*.test.ts`                            |
| e2e (existing)             | Playwright suites keep passing unmodified (`e2e/*.spec.ts`)                                                                | `e2e/`                                                 |

### 11.1 Conformance scenario format

```json
{
  "name": "balances replace removes an emptied year only after writes succeed",
  "vault": "legacy-v0",
  "steps": [
    { "call": "balances.list" },
    { "call": "balances.replace", "args": { "removeYear": 2018 } },
    { "expect": { "ok": true } },
    { "expectFiles": { "absent": ["balances/2018.csv"] } }
  ]
}
```

(The step vocabulary is deliberately small and fixed in M2; scenario files are the contract another language can run.)

### 11.2 Golden vaults (M1, before any code moves)

| Fixture                                             | Contains                                                                            | Asserts                                                                                   |
| --------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `legacy-v0`                                         | Every file in 10.1 with realistic data, produced by `demoMode.ts` with a fixed seed | load, save with no edits, bytes identical (excluding derived files)                       |
| `legacy-v0-unknown-fields`                          | Same plus extra fields on accounts, goals, loans                                    | extras survive a round trip (**fails until M7**; marked `skip` with the milestone number) |
| `future-major`                                      | `worth.json` with major 99                                                          | every module read-only, `UnsupportedVersion` on write (M7)                                |
| `corrupt-accounts`, `corrupt-budget`, `corrupt-csv` | One unreadable file each                                                            | `Corrupt` error, `*.corrupt-*` copy written, no overwrite                                 |

---

## 12. Error handling, definition of done, intentional changes

### 12.1 What the UI does with each error code

| Code                 | Screen behavior                                                                            |
| -------------------- | ------------------------------------------------------------------------------------------ |
| `Validation`         | Show the message next to the field; nothing was saved.                                     |
| `NotFound`           | Treat as empty only where the Domain says the default applies; otherwise show "not found". |
| `Conflict`/`Stale`   | Show the existing reload-or-keep banner; never silently overwrite.                         |
| `Corrupt`            | Empty state, save disabled, banner from `health.snapshot()`.                               |
| `UnsupportedVersion` | Read-only mode with "update the app" notice.                                               |
| `PermissionLost`     | Existing reconnect banner (`health.reconnect()`).                                          |
| `StorageFull`        | Existing failed-write banner with retry.                                                   |
| `Unavailable`        | "No data folder connected" flow, or retry.                                                 |
| `Internal`           | Log with `console.error`, show a generic failure toast.                                    |

### 12.2 Definition of done for **every** PR

- [ ] No file in `src/pages`, `src/components`, `src/hooks`, `src/contexts` that this PR touches imports `fileStore`, `useFileStore`, a path literal or a `window` data event for the migrated module.
- [ ] Types: `npm run typecheck` clean. Lint: `npm run lint` clean (the `no-direct-storage-access` rule stays on). Unit: `npm run test:run` green. E2E for the touched feature: `npx playwright test e2e/<feature>.spec.ts` green.
- [ ] Golden vault round-trip test green; no fixture bytes changed.
- [ ] The migrated module has: a Domain API section matching 7, a Layer 2 store, a repository, a codec test, and at least one conformance scenario.
- [ ] Performance: cold load and a save on the demo dataset are within 10% of `main` (success metric 6; measure with the script added in M2).
- [ ] The PR description lists which of the six success metrics it moves and shows the grep counts before and after (milestones document, section 3 "Progress counters").
- [ ] No user-visible change except the items in 12.3.

### 12.3 Intentional behavior changes (the complete list)

| Change                                                                                     | Milestone | Why                                                                           |
| ------------------------------------------------------------------------------------------ | --------- | ----------------------------------------------------------------------------- |
| FI simulations and savings overrides disable save when their load failed                   | 3         | Rule 6. Today a failed read yields `[]` and a later save overwrites the file. |
| `tools-changed` semantics unified (pay-down and profile now notify)                        | 3         | One feed; fixes stale views.                                                  |
| Tax document: write bytes, then metadata, both awaited                                     | 5         | Removes orphan binaries and metadata without bytes.                           |
| Demo data deterministic                                                                    | 3 to 6    | Seeded `random` port.                                                         |
| Unparseable CSV rows are preserved; unknown fields stay preserved (guarded by the M1 test) | 3 to 7    | Compatibility rules 1 and 2.                                                  |
| `worth.json` appears in the folder                                                         | 7         | Format versioning.                                                            |

Anything not on this list that changes behavior is a bug in the PR.

---

## 13. Enforcement details

### 13.1 Lint

Add to `eslint.config.js` (warn in M2, error in M9):

```js
{
  files: ['src/pages/**', 'src/components/**', 'src/hooks/**', 'src/contexts/**', 'src/search/**'],
  rules: {
    'no-restricted-imports': ['warn', { patterns: [
      { group: ['**/data/**', '**/domain/**', '**/utils/fileStore*', '**/utils/safetyNet*', '**/utils/backupManager*', '**/utils/memoryFileStore*'], message: 'UI talks to the Domain API (src/api) only.' },
    ] }],
  },
},
```

The existing custom rule `custom-rules/no-direct-storage-access` (blocks `localStorage` data keys) stays.

**As built (M9).** The rule is at `error`. The glob `group` form above never matched a parent-relative specifier such as `../data/storage/x` (the matcher behind `group` skips specifiers that start with `../`), so the shipped rule uses `regex` patterns for `data/{storage,format,codecs,repositories,middleware}`, `data/changeFeed` and `domain`, and also covers `src/flags`. The `utils/*` globs are gone with those files.

### 13.2 Path-literal test

Walk `src/` and fail on any string literal matching a name in 10.1 outside `src/data/format/paths.ts`, `fixtures/`, `e2e/` and test files. Start with an allowlist of current offenders and shrink it every milestone.

### 13.3 Dependency test

Parse imports with the TypeScript compiler API and assert: UI imports only `src/api`, `src/app`, `src/platform` (types) and itself; `src/domain` imports only `src/api` and `src/domain`; `src/data` imports only `src/domain/ports`, `src/api` (types), `src/platform` and itself; `src/api` imports nothing else except itself.

### 13.4 Event test

Fail if the literals `'data-changed'`, `'budget-changed'`, `'tax-store-changed'`, `'allocation-changed'`, `'tools-changed'`, `'growth-settings-changed'`, `'labs-changed'` appear as `dispatchEvent`/`addEventListener` arguments.

---

## 14. Decisions, assumptions and open questions

### 14.1 Decisions made in this document

| #   | Decision                                                                                         | Why                                                                            |
| --- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| D1  | Phase A (whole-value replace) only; no entity commands                                           | Parent spec default; keeps the milestones behavior-preserving.                 |
| D2  | `DataContext`, `GoalsContext` stay as thin React wrappers                                        | 20+ consumers keep working; smaller PRs.                                       |
| D3  | `drive` and `calculations.annualReview` are read use cases in the Domain API                     | They span modules; each client must agree on the numbers (parent decision 5).  |
| D4  | Growth settings stay device-local                                                                | No format change in this work.                                                 |
| D5  | IDs: integers on disk, `EntityId` string in the API                                              | Keeps format stable (rule 9); opaque ids prepare for collision-free ids later. |
| D6  | Layout folders as in 9.1 (`src/api`, `src/domain`, `src/data`)                                   | Matches the parent spec's suggested folders.                                   |
| D7  | The one-store-two-loaders pattern (`loadBudgetStore` vs `Strict`) collapses into strict `Result` | Rule 6.                                                                        |

### 14.2 Open questions (defaults apply if nobody answers)

| #   | Question                                                                                                            | Default                                   | Needed by  |
| --- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ---------- |
| Q1  | Move growth settings into the vault so two devices agree?                                                           | No; later with a format bump.             | Household  |
| Q2  | Parent questions 1 (shared implementation), 2 (Phase B timing), 3 (manifest name), 4 (money type), 6 (mobile scope) | As in the parent spec section 13.         | M7 / later |
| Q3  | Do we keep `valueOr` fallbacks (empty display on read failure) for every screen, or show an error state?            | `valueOr` for screens that do that today. | M3         |

### 14.3 Unverified claims (each has an owner milestone)

| Claim not established by the code reading                                                    | Resolved in |
| -------------------------------------------------------------------------------------------- | ----------- |
| Where financial-goal ids are generated                                                       | M5 task 5.1 |
| Whether `useGwGoals.importGwGoals` should migrate                                            | M5 task 5.1 |
| Template id generation; listeners of `tax-store-changed`                                     | M5 task 5.4 |
| Transactions page CSV builder preserves extra columns                                        | M6 task 6.2 |
| Drive lists only budget and tax files                                                        | M6 task 6.6 |
| Summary cache staleness beyond "recomputed on change"                                        | M6 task 6.5 |
| Balance spreadsheet new-row identity (ids are regenerated on load, so none is needed in API) | M4 task 4.2 |
| Account duplicate-name validation (none found; do not add)                                   | M4 task 4.1 |
| Loan numeric/date validation, leverage id generation                                         | M3 task 3.4 |

---

## 15. Corrections to the parent spec found while writing this

1. Section 2, row 3: the "12 `.tsx` files" count excludes four `.tsx` files that also call `useFileStore()` (`DataContext`, `SafetyNetContext`, `LayoutContext`, `useImportWizard.tsx`). There are 29 files in total. The parent's goal is unaffected; the migration checklist uses the full list.
2. Section 6.2 of the parent says every store is `load/save`; transactions and taxes are keyed families and need the extra methods in 7.3 and 7.5.
3. Section 8.2 of the parent lists 12 modules; this document adds `drive` as a read-only module and treats `preferences` as a platform port.
4. Section 15 (delivery plan) is superseded in detail by the milestones document; the slice numbers are unchanged.

## 16. Appendix: recipes for a new engineer

### A. Add a field to an entity (after M9)

1. Add the field to the type in `src/api/modules/<module>.ts`.
2. Update the codec: decode with a default, encode writes it. Do not rename or remove existing fields.
3. Add the rule (validation, default) in `src/domain/modules/<module>/`.
4. If the on-disk meaning changed, bump the module version in the manifest and add a migration (backup first).
5. Add a fixture with the new field and a conformance scenario. Run the golden test.

### B. Add a module

Domain API section, Layer 2 store, repository with codec, fixture, conformance scenario, row in the 5 matrix, row in the 10.1 file table, and `ModuleName` entry. Nothing is done until all of them exist.

### C. Migrate one screen (the pattern used by M3 to M6)

1. Find its row in the matrix. 2. Replace the store call with `useModuleSnapshot('<module>')` for reads and `api.<module>.replace` for writes. 3. Delete its `subscribe` and `window` listeners. 4. Delete its direct imports of `fileStore`, storage helpers and path constants. 5. Run its unit and e2e tests. 6. Update the progress counters in the milestone.

### D. FAQ

- **Why not call the store directly for a one-liner?** Then the screen knows the file name and the next client has to copy it. Rule 2.
- **Why does `replace` take a whole list?** Phase A preserves today's semantics (every screen already rewrites whole files). Entity commands come with the household work.
- **Where does `new Date()` go?** Inject `Clock`. A calculation that calls `Date.now()` cannot be tested reproducibly.
- **My calculation needs data from two modules.** Add it as a read use case in `calculations` that loads both through stores. Never reach into another module's repository.
- **I found a bug in existing behavior while moving code.** Move it as is, write a failing test, open an issue. Behavior changes only through 12.3.
