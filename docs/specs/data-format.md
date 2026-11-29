# Data format (as written by the app today)

- **Status:** Reference. Describes the format the app writes on `main`, before the layered refactor. It is the contract the refactor must not change.
- **Source of truth:** the golden vaults in `fixtures/vaults/` (`legacy-v0` is what the app writes for the demo dataset) and the types and loaders in `src/`. Where a type and a fixture disagree, the code wins and the difference is listed under [Open questions](#open-questions).
- **Related:** [data-api-layers.md](./data-api-layers.md), [data-api-layers-technical-design.md](./data-api-layers-technical-design.md) (section 10), [data-api-layers-milestones.md](./data-api-layers-milestones.md) (M1).
- **Regenerating fixtures:** `npm run golden:generate`. Run it by hand and commit the result; never in CI.

A vault is the folder the user picks. All paths are POSIX style and relative to it. JSON files are written by `JSON.stringify(value, null, 2)` (two-space indent, no trailing newline). CSV files are written by `serializeCSV` in `src/utils/csvUtils.ts`.

## Layout

```
accounts.json
profile.json
goals.json
allocation.json
fi-simulations.json
savings-tracker-overrides.json
paydown-loans.json
leverage.json
balances/{year}.csv
budget/categories.json
budget/targets.json
budget/import-formats.json
budget/category-rules.json
budget/summary-cache.json          (derived)
transactions/{year}/{yyyy-mm}.csv
taxes/{year}.json
taxes/templates.json
taxes/{year}/files/{storedName}    (binary documents)
_backups/**                        (written by the safety net, derived)
*.corrupt-<stamp>                  (written by the safety net next to an unreadable JSON file)
```

Any other file in the vault belongs to the user. The app must never delete or rewrite it. The golden `legacy-v0` vault contains `notes-from-me.txt` to test exactly that.

## JSON files

Types are in TypeScript notation. `?` means the field may be absent. "Written by" is today's code.

### `profile.json`

One object. Written by `useProfile` (`src/hooks/useProfile.ts`) on every edit.

| Field           | Type             | Required | Notes                                    |
| --------------- | ---------------- | -------- | ---------------------------------------- |
| `name`          | string           | yes      | Empty string when unset.                 |
| `avatarDataUrl` | string           | yes      | Base64 data URL, or empty string.        |
| `birthday`      | string           | yes      | `yyyy-mm-dd`, or empty string.           |
| `partner`       | object or `null` | no       | Same three fields as above, all strings. |

Missing file reads as `{ name: '', avatarDataUrl: '', birthday: '' }`.

### `accounts.json`

A bare array of accounts. Written by `DataContext` (`setAccounts`), and by demo seeding.

| Field             | Type                                                                                   | Required | Notes                                             |
| ----------------- | -------------------------------------------------------------------------------------- | -------- | ------------------------------------------------- |
| `id`              | integer                                                                                | yes      | Unique. Referenced by balances, tax items, loans. |
| `name`            | string                                                                                 | yes      |                                                   |
| `type`            | `retirement` \| `non-retirement` \| `liquid` \| `illiquid`                             | yes      |                                                   |
| `owner`           | `primary` \| `partner` \| `joint`                                                      | yes      |                                                   |
| `status`          | `active` \| `inactive`                                                                 | yes      |                                                   |
| `goalType`        | `fi` \| `gw`                                                                           | yes      | Which goal the account counts toward.             |
| `nature`          | `asset` \| `liability`                                                                 | yes      |                                                   |
| `allocation`      | `cash` \| `us-stock` \| `intl-stock` \| `bonds` \| `real-estate` \| `others` \| `debt` | yes      |                                                   |
| `institution`     | string                                                                                 | no       |                                                   |
| `group`           | string                                                                                 | no       |                                                   |
| `linkedAccountId` | integer                                                                                | no       | Points at another account's `id`.                 |

### `goals.json`

One object with two arrays. Both halves are written by two separate hooks into the same file, through a serialized read-modify-write queue in the goals repository (formerly `saveGoalsPart`).

`financialGoals[]`: `id` (int), `goalName`, `createdAt`, `birthday`, `goalCreatedIn`, `goalEndYear` (strings), `resetExpenseMonth` (boolean), `retirementAge`, `expenseMonth`, `expenseValue`, `monthlyExpenseValue`, `expenseValueMar2026`, `expenseValue2047`, `monthlyExpenseRetirement` (numbers), `safeWithdrawalRate`, `growth` (numbers), `retirement` (string), `fiGoal`, `progress` (numbers). Full list and comments: `FinancialGoal` in `src/types.ts`.

`gwGoals[]`:

| Field            | Type    | Required | Notes                                                                                                                      |
| ---------------- | ------- | -------- | -------------------------------------------------------------------------------------------------------------------------- |
| `id`             | integer | yes      |                                                                                                                            |
| `fiGoalId`       | integer | yes      | The `financialGoals[].id` it belongs to. Old files used `fiPlanId`; `useGwGoals` renames it in memory (`migrateGwFields`). |
| `label`          | string  | yes      |                                                                                                                            |
| `createdAt`      | string  | yes      |                                                                                                                            |
| `disburseAge`    | number  | yes      |                                                                                                                            |
| `disburseAmount` | number  | yes      | In the goal-creation year's dollars.                                                                                       |
| `growthRate`     | number  | yes      | Percent per year.                                                                                                          |
| `currentSavings` | number  | yes      |                                                                                                                            |

A missing or non-array half reads as `[]`.

Resolved in M5:

- The renamed shape (`goalName`, `fiGoalId`, `goalCreatedIn`, `goalEndYear`, `expenseValue2047`) is written back the next time a half is saved; the codec reads both the old and the new names.
- Financial-goal ids are created in the UI (`GoalForm.tsx` and `GoalMixer.tsx`: `editingGoalId || Date.now()`); GW goal ids and `createdAt` are created in `useGwGoals.createGwGoal`. Both now come from `api.goals.nextFinancialId()` and `api.goals.newGwGoal()`; rewiring the two forms is left to M9.
- `importGoals` and `importGwGoals` had no callers outside tests. `importGwGoals` did not migrate, but loading migrates both halves, so the difference is not observable. `importAll` replaces both halves.
- Saving one half re-reads the file and keeps the other half exactly as it was on disk. Unknown top-level keys of the file are dropped on write, as before.

### `allocation.json`

Array of custom ratios, written by the allocation page (`saveCustomRatios`).

| Field    | Type                                              | Required | Notes                                           |
| -------- | ------------------------------------------------- | -------- | ----------------------------------------------- |
| `id`     | string                                            | yes      |                                                 |
| `name`   | string                                            | yes      |                                                 |
| `scope`  | string (`fi`, `total`, ...)                       | yes      | See `Scope` in `src/pages/allocation/types.ts`. |
| `groups` | `{ label: string; classes: AssetAllocation[] }[]` | yes      |                                                 |
| `goals`  | object keyed by scope                             | no       | Per-scope target (`RatioGoal`).                 |

### `fi-simulations.json`

Array of FI calculator scenarios, written by `FICalculator` on every change.

Fields in the demo fixture: `name`, `annualExpense`, `growthRate`, `lastYear`, `retireYear`, `primary401kYear`, `partner401kYear` (numbers) and `includeGwLiquid` (boolean). The in-code type `FISim` also has `inflationRate`, `postBoundaryGrowth`, `boundaryYear`, and optional `corpusNeeded`; see Open questions.

### `savings-tracker-overrides.json`

Object keyed by year (`"2024"`). Each value is `{ grossIncome?, taxes?, netIncome?, savings? }`, all finite numbers. Written by `SavingsGrowthTracker`. Entries that are not numeric years, or whose fields are not finite numbers, are dropped when read.

### `paydown-loans.json`

Array of loans and credit cards, written by `PayDown`.

| Field             | Type                    | Required | Notes                                                    |
| ----------------- | ----------------------- | -------- | -------------------------------------------------------- |
| `id`              | integer                 | yes      |                                                          |
| `type`            | `loan` \| `credit-card` | yes      |                                                          |
| `name`            | string                  | yes      |                                                          |
| `principal`       | number                  | yes      |                                                          |
| `annualRate`      | number                  | yes      | Percent.                                                 |
| `termMonths`      | number                  | yes      | `0` for a credit card, which has no term.                |
| `startDate`       | string                  | yes      | `yyyy-mm` (the form); older files may hold `yyyy-mm-dd`. |
| `linkedAccountId` | integer                 | yes      | The account the loan reduces.                            |
| `monthlyPayment`  | number                  | no       | Present on credit cards only: the payment entered.       |

Validation applied by the loan form today (the data layer adds none; unknown fields in the file are kept as they are):

- The name must not be blank once trimmed.
- `principal` must be a finite number greater than 0.
- `annualRate` must be a finite number of 0 or more.
- A credit card needs a `monthlyPayment` that is finite, greater than 0, and greater than one month of interest on the principal (`principal * annualRate / 100 / 12`).
- A loan needs `termMonths` that parses to a whole number greater than 0 (a decimal such as `12.5` is read as `12`).
- `startDate` must be a month `yyyy-mm` with a month from 01 to 12. The picker offers 2010-01 to 2050-12.
- `linkedAccountId` must be one of the liability accounts.
- Nothing is checked beyond that: there is no upper bound on any number and no check for a repeated name.

A new loan's `id` is the current time in milliseconds.

### `leverage.json`

One object, written whole by `useLeverageSettings`: `target` (string), `scenarios` (array), `mainAllocations` (array), `currentScenarioName` (string), `chartStart` (string). Missing keys are filled from `EMPTY_LEVERAGE_SETTINGS`.

### `budget/categories.json`

`{ version: 1, years: number[], categoryGroups: CategoryGroup[] }`. Written by `saveBudgetConfig`, `saveBudgetStore` and `saveMonths`. `CategoryGroup` is `{ id, name, categories: string[], type?: 'expense' | 'income' }`.

The loader **normalizes** group order and adds the default groups (`Others`, `Remove from Budget`, and an income `Others`). A vault written by the demo seed therefore changes on the first budget save. The golden vault is stored already normalized.

### `budget/targets.json`

`{ version: 1, groups: Record<groupId, { label?: string, history: TargetEntry[] }> }`. Written by `saveBudgetTargets`. A file that is corrupt, has the wrong shape or has a newer version is never overwritten (`state: 'unreadable'`).

### `budget/import-formats.json`

`{ schemaVersion: 1, mappings: SavedFormat[] }`. Written by `saveFormatUpdates`. Corrupt or newer files are never overwritten.

### `budget/category-rules.json`

`{ schemaVersion: 1, rules: CategoryRule[] }`. Written by `saveRules`. Same protection as the formats file.

### `budget/summary-cache.json` (derived)

`{ annualSavings, saveRate, monthsOfData, totalIncome?, totalExpense? }`, numbers. Written by `saveBudgetSummary`. Safe to delete; excluded from backups and from the golden byte comparison.

### `taxes/{year}.json`

`{ items: TaxChecklistItem[] }`, one file per tax year. Written by the tax store.

| Item field   | Type           | Notes                                                   |
| ------------ | -------------- | ------------------------------------------------------- |
| `id`         | string         |                                                         |
| `label`      | string         |                                                         |
| `owner`      | string         | `primary`, `partner` or `joint`.                        |
| `category`   | string         | `paystub`, `account`, `tax-return`, ...                 |
| `accountIds` | integer[]      | Links to `accounts.json` ids.                           |
| `files`      | `TaxDocFile[]` | `{ id, name, content?, storedName?, ext, uploadedAt }`. |

`content` is a legacy base64 data URL; once the bytes live in `taxes/{year}/files/`, it is absent and `storedName` names the file.

### `taxes/templates.json`

Array of `{ id, name, items: { label, owner, category }[] }`.

Resolved in M5: item ids and template ids were `String(++counter)` from a module counter that started at `Date.now()`; document ids were `f{Date.now()}-{5 random characters}`. They now come from `api.taxes.nextId()` (a counter seeded from the clock) and `putDocument`. Nothing listened to the `tax-store-changed` window event inside the app, so it was removed. Legacy inline `content` is read and written back unchanged, never stripped. A document is stored by writing its bytes first and its metadata second; if the metadata write fails, the bytes are deleted again.

## CSV files

### `balances/{year}.csv`

Header `month,accountId,balance`, then one row per account per month: `2025-01,1,326344`. One file per year. Rows with fewer than three columns, or a non-finite account id or balance, are skipped when read. Written by `saveBalances`, which writes every year file first and only then deletes year files that have no rows left.

Ids of balance entries are not stored; they are assigned in memory when loading.

### `transactions/{year}/{yyyy-mm}.csv`

Header `Date,Category,Amount`, then one row per transaction: `2025-01-01,Salary,8889`. Written by the budget store and the import wizard. Extra columns are preserved by the current loader (see the `legacy-v0-unknown-fields` golden vault).

## Binary files

`taxes/{year}/files/{storedName}`: an uploaded document (PDF, image). Never copied into `_backups/`.

## Safety-net files

- `_backups/{path-without-extension}/{stamp}[-unsaved].{ext}`: copies of JSON and CSV files, newest 10 per file. `stamp` is `yyyymmddThhmmssmmmZ` (UTC). Example: `_backups/accounts/20260114T090000000Z.json`. Derived files, tax documents and `_backups/**` itself are never copied.
- `{path}.corrupt-{stamp}`: the unreadable bytes of a JSON file, kept before the file is replaced.

## Open questions

These are things found while writing this document. They are questions, not code changes (M1 task 1.5).

1. `fi-simulations.json`: the demo writes eight fields, but `FISim` in `FICalculator.tsx` has more (`inflationRate`, `postBoundaryGrowth`, `boundaryYear`). Which are required on disk, and what default does the calculator apply to an older file?
2. `budget/categories.json`: the loader normalizes (group order, default groups). Does any code depend on a stored file being un-normalized? The refactor must reproduce the normalization exactly, because the golden test compares bytes.
3. `goals.json`: the hooks rename legacy field names in memory only (`migrateGwFields`: `fiPlanId`; `migrateGoals`: `planCreatedIn`, `planEndYear`, `monthlyExpense2047`). Is the renamed shape ever written back, and do files with the old names still exist? The new codecs must read both.
4. `taxes/{year}.json`: `content` (base64) is legacy. Is it still written anywhere, or only read?
5. Unknown fields: whole-file loaders pass them through (the golden test shows it). Does any UI edit path rebuild a record field by field and drop them?
6. Is `budget/summary-cache.json` recomputed whenever the budget changes, or only when a page opens? A stale cache is not a data-loss risk but can show old numbers.
