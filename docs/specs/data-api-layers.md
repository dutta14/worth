# Data and API Layers

- **Status:** Delivered (M1 to M9 merged; the wiki Architecture page is M10)
- **Owner:** Anindya
- **Last updated:** 2026-11-28
- **Priority:** Prerequisite for the desktop app, the mobile app, shared households and investment holdings
- **Effort:** L (9 PR-sized slices, behavior-preserving; no user-visible change)
- **Visual:** `docs/data-api-layers.html` (open in a browser)
- **Detailed design:** [data-api-layers-technical-design.md](data-api-layers-technical-design.md) (diagrams, APIs per feature and layer, contracts)
- **Milestones:** [data-api-layers-milestones.md](data-api-layers-milestones.md) (task-level plan for the slices below)

## 1. Summary and goal

**Problem.** worth is moving off the browser: a desktop app, a mobile app, a household sharing one folder, and holdings data on top of balances. Each of those needs the same data read and written by more than one client, possibly built on a different tech stack. Today the data layer cannot be shared because it is not a layer. Components, hooks and utilities call a file-level store directly, know file names, know file formats, and tell each other about changes through browser globals. A second client would have to re-derive all of that by reading the UI code.

**Goal.** Organize the app into five layers with two explicit API boundaries, each independent of tech stack:

```
UI layer
   │  uses
Domain API          ← the contract UI clients bind to
   │  implemented by
Domain layer        ← business rules; knows nothing about storage or UI
   │  uses
Data Access API     ← the contract the domain uses to reach data
   │  implemented by
Data layer          ← files, formats, storage adapters, safety
```

1. Any UI (web, desktop shell, Android, anything later) talks to the same Domain API and gets the same behavior.
2. Any storage (browser folder, native folder, Android document tree, memory) plugs in under the Data layer without the layers above noticing.
3. The files on disk are a documented, versioned format that any conforming client can read and write without corrupting each other's data.
4. Both APIs are specified here in language-neutral terms. TypeScript is the first implementation, not the definition.

**Non-goals.** No server, accounts or network service. No change to what the user sees. No implementation of the desktop app, the mobile app, households or holdings (section 12). No change to the on-disk format in this spec (section 5.4 says how format changes are made safely later).

**Success metrics (all verifiable by lint, test or grep, no telemetry):**

1. Zero imports of the Data layer or the Data Access API from UI code (lint, section 10).
2. Zero data file path literals outside the Data layer.
3. Zero `window` CustomEvents carrying data changes.
4. One conformance suite per boundary passes against every implementation behind it (section 11).
5. A folder written by the app before this work loads unchanged, and a folder written after loads in the app before this work (golden fixtures, section 11.3).
6. Cold load and save latency within 10% of today on the existing demo dataset.

## 2. Current behavior (verified)

Each row was checked in the code on 2026-11-28, against `main` at `2a7fc41`.

| #   | Claim                                                                                                                                                                                                                                                                                                                                                     | Evidence                                                          |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| 1   | The only seam is `FileStore`, a file-level interface: `readJSON`, `writeJSON`, `readCSV`, `writeCSV`, `readBinary`, `writeBinary`, `exists`, `listFiles`, `delete`, `subscribe(path)`. It knows about paths and file kinds, not about accounts or balances.                                                                                               | `src/utils/fileStoreTypes.ts`                                     |
| 2   | A browser type is part of the interface: `init(handle: FileSystemDirectoryHandle)` and `getHandle()`. A native or Android store has no such handle.                                                                                                                                                                                                       | `fileStoreTypes.ts` L14, L25                                      |
| 3   | UI code talks to the store. 12 `.tsx` files call `useFileStore()` (`App`, `FolderPicker`, `DataFolderPane`, `LabsPane`, `Home`, `FICalculator`, `SavingsGrowthTracker`, `Transactions`, `TransactionImportTools`, `Drive`, `GoalDetailedCard`, `PayDown`).                                                                                                | grep `useFileStore` in `src/**/*.tsx` excluding tests             |
| 4   | Direct store calls (`fileStore.readJSON(...)` and the like) number 67 in 25 non-test files outside the store implementations. Largest: `budgetStorage.ts` 13, `taxes/types.ts` 8, `importStorage.ts` 6, `balanceStorage.ts` 5. Calls made indirectly by passing `fileStore` to a helper are not in that count.                                            | grep, see row 3                                                   |
| 5   | UI components write persistence themselves: `FICalculator.tsx` (fi-simulations), `SavingsGrowthTracker.tsx` (overrides), `PayDown.tsx` (loans, plus `subscribe`).                                                                                                                                                                                         | files cited                                                       |
| 6   | File names are string literals owned by whichever module wrote them first: about 21 distinct `*.json` / `*.csv` literals across `src/`. The only complete description of the layout is a table in `CONTRIBUTING.md`.                                                                                                                                      | grep; `CONTRIBUTING.md` "File layout"                             |
| 7   | Domain defaults and logic are fused with storage. `budgetStorage.ts` holds default groups, `EMPTY_STORE`, `cloneGroup`, path constants and I/O in one module.                                                                                                                                                                                             | `src/pages/budget/utils/budgetStorage.ts`                         |
| 8   | Change notification is a browser global: 20 `window.dispatchEvent` / `addEventListener` sites over seven event names (`data-changed`, `budget-changed`, `tax-store-changed`, `allocation-changed`, `tools-changed`, `growth-settings-changed`, `labs-changed`). `DataContext` subscribes to `accounts.json` only, and reloads balances on `data-changed`. | `CONTRIBUTING.md` "Events"; `DataContext.tsx` L60-80              |
| 9   | There is no folder-level format version. Three modules carry their own `schemaVersion` (`rules.ts`, `savedFormats.ts`, `importStorage.ts`). Most files are bare arrays or objects; `accounts.json` is `Account[]`.                                                                                                                                        | grep `schemaVersion`; `DataContext.tsx` L5                        |
| 10  | Entity ids are small integers created by the writer: `Account.id: number`, and balance ids are assigned at read time (`nextId++`). Two clients that each add an account will both choose the next integer.                                                                                                                                                | `src/pages/data/types.ts` L10-26; `balanceStorage.ts` L33-47      |
| 11  | Unknown fields are not preserved. A reader that maps a file into its own type and writes it back drops anything it does not know about. Malformed balance rows are skipped on read and so vanish on the next write.                                                                                                                                       | `balanceStorage.ts` L38-45                                        |
| 12  | Cross-cutting protection already exists and works at file level: debounced writes, locks, backups, corrupt quarantine, stale detection, permission recovery (`data-safety-net.md`). It is implemented inside the browser store, with a hard dependency on file handles.                                                                                   | `src/utils/fileStore.ts`, `SafetyNetStore`                        |
| 13  | `MemoryFileStore` is used by tests and Demo Mode; the browser store is the only production implementation.                                                                                                                                                                                                                                                | `src/utils/memoryFileStore.ts`                                    |
| 14  | Device-local UI preferences live in `localStorage` (9 non-test files), outside the data folder, and are correctly not synced.                                                                                                                                                                                                                             | `CONTRIBUTING.md` "UI preferences"                                |
| 15  | Pure calculation (FI projection, allocation math, savings rate) is mostly in plain modules and hooks, but some is interleaved with load and save inside hooks such as `useLeverage` and `useBudget`.                                                                                                                                                      | `src/hooks/useLeverage.ts`, `src/pages/budget/hooks/useBudget.ts` |

**Verdict.** The five-layer shape exists only in embryo: `FileStore` is a partial Data layer, and the Data Access API, Domain layer and Domain API do not exist as boundaries. Persistence, file layout, schema and domain defaults are spread across UI, hooks and utilities. Rows 2, 8 and 10 block a second client outright.

## 3. Design principles

1. **The folder is the database; the contract is the format.** The on-disk files are what users own and what other clients read. They are specified, versioned and tested like an API.
2. **Dependencies point inward.** UI depends on the Domain API; the Domain API on the Domain; the Domain on the Data Access API. The Data layer depends on the Data Access API (it implements it), never the reverse. Nothing depends on UI.
3. **Each API speaks the language of the layer it serves.** The Data Access API speaks persistence in domain terms (`accounts` as a collection), not files. The Domain API speaks use cases (`record a balance`), not storage. Neither exposes a path, a byte or a handle.
4. **Ports are small, adapters are dumb.** A storage adapter implements byte-level operations and declares what it cannot do. Policy (backups, conflict handling, retries, debouncing) is written once in the Data layer and works on every adapter.
5. **Capabilities, not assumptions.** If a backend lacks atomic rename, modified times, change notification or locks, it says so, and the Data layer degrades.
6. **Be conservative with other clients' data.** Preserve fields you do not understand. Refuse to write a format you are older than. Never repair silently.
7. **Same inputs, same outputs.** Time, randomness and platform lifecycle enter through ports, so a conformance fixture produces the same result in any implementation.
8. **No cleverness the UI can see.** Errors are a closed set with stable codes. Changes arrive as typed events. Reads return immutable snapshots.

## 4. Architecture

### 4.1 The five layers

```
┌───────────────────────────────────────────────────────────────┐
│ 5. UI layer              screens, components, view-models     │
│                          device preferences, platform shell   │
└──────────────────────────────┬────────────────────────────────┘
                               │ calls
┌──────────────────────────────▼────────────────────────────────┐
│ 4. Domain API            queries · commands · events · errors │  ← contract
│    (UI-facing)           plain data, no exceptions, no paths  │
└──────────────────────────────┬────────────────────────────────┘
                               │ implemented by
┌──────────────────────────────▼────────────────────────────────┐
│ 3. Domain layer          entities, rules, calculations,       │
│                          use cases. No I/O of its own.        │
└──────────────────────────────┬────────────────────────────────┘
                               │ calls (interfaces it owns)
┌──────────────────────────────▼────────────────────────────────┐
│ 2. Data Access API       load/save collections, revisions,    │  ← contract
│    (domain-facing)       external-change feed, health         │
└──────────────────────────────▲────────────────────────────────┘
                               │ implemented by
┌──────────────────────────────┴────────────────────────────────┐
│ 1. Data layer            layout · codecs · migration ·        │
│                          safety middleware · storage port     │
│                          adapters (browser, native, Android,  │
│                          memory)                              │
└───────────────────────────────────────────────────────────────┘

Platform ports (Lifecycle, VaultLocator, PreferenceStore, Clock, IdGenerator)
are injected at the composition root and used by layers 1 and 5 (section 9).
```

| #   | Layer               | Owns                                                                                                                                                                                            | May depend on                                      | Must not                                                                                 |
| --- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 1   | **Data**            | The on-disk format: layout (which file holds what), codecs (JSON and CSV), format versions and migration, safety middleware, the storage port and its adapters. Implements the Data Access API. | Data Access API (to implement it), platform ports. | Know what a balance means beyond how to encode it. Import Domain or UI.                  |
| 2   | **Data Access API** | The persistence contract the Domain uses (section 6). Interface only.                                                                                                                           | Domain types (shared vocabulary).                  | Expose a path, file, byte or handle.                                                     |
| 3   | **Domain**          | Entities, value types, defaults, validation, invariants, calculations (FI projection, allocation, savings rate, import categorization), use cases. Implements the Domain API.                   | Data Access API, Clock, IdGenerator.               | Do I/O except through the Data Access API. Import UI, a framework, or a storage adapter. |
| 4   | **Domain API**      | The UI-facing contract (section 8): queries, commands, events, errors, capability negotiation. Interface plus serializable data types.                                                          | Domain types.                                      | Expose storage concepts.                                                                 |
| 5   | **UI**              | Screens, components, view-models, local UI state, device preferences.                                                                                                                           | Domain API, platform ports.                        | Import layers 1 to 3, know a file name or format, dispatch a data event.                 |

**Where the tech stack stops mattering.** The Domain API and the Data Access API are the only two boundaries every client implementation must agree on. Layers 1 and 5 are where platforms differ (a native folder adapter, a native UI); layer 3 can be shared code or reimplemented (section 4.3).

### 4.2 Why this shape (and what was rejected)

- **Rejected: one "service layer" between UI and files.** It is what the app roughly has, and it is how paths and formats leak upward. Two APIs mean two enforceable boundaries: UI cannot reach storage, and the Domain cannot depend on any storage technology.
- **Rejected: repository-per-file.** One loader and saver per file ties the API to today's layout. The Data Access API is collection-level, so the layout can change (for example per-account balance files) without touching the Domain.
- **Rejected: a local server (HTTP or IPC sidecar) so every client is "just a web client".** It would give a literal API, but adds a process, a port and a failure mode for no user benefit in a no-server product. The contracts are defined as operations; whether a call crosses a process boundary is a per-client binding (section 8.5).
- **Chosen: layers with two contracts, owned by a spec.** The smallest structure that satisfies "stack-independent" and "no server".

### 4.3 One contract, how many implementations

The contracts are the spec in sections 5 to 9 plus the conformance suites (section 11). Whether two clients share code or only share contracts is a delivery decision:

| Option                                                                                                     | What is shared                            | Fit                                                            |
| ---------------------------------------------------------------------------------------------------------- | ----------------------------------------- | -------------------------------------------------------------- |
| A. One Domain + Data layer compiled for each platform (for example a Rust or Kotlin-multiplatform library) | Code and contracts                        | Strongest guarantee; costs a build and FFI story per platform. |
| B. Independent implementations of layers 1 to 4 (TypeScript for web and desktop shell, Kotlin for Android) | The spec, fixtures and conformance suites | No cross-language build; relies on the suites to catch drift.  |
| C. One TypeScript implementation reused in every web-view shell                                            | Code                                      | Cheapest; viable where the client is a web view.               |

This spec makes all three possible and does not pick. It forces what each needs: written contracts, language-neutral fixtures, and layers with no hidden browser dependencies. The decision is open question 1.

## 5. Layer 1: Data

The Data layer turns the Data Access API into files. Internally it has three parts, stacked:

```
Data Access API (implemented here)
  │
  ├─ Repositories      layout + codecs + migration + compatibility rules
  │
  ├─ Safety middleware debounce, baselines, quarantine, backups, retry
  │
  └─ Storage port      bytes in a folder, plus capability flags
        │
        adapters: browser folder · native folder · Android document tree · memory
```

### 5.1 Storage port

The port deals in bytes and paths relative to a vault root. It knows nothing about JSON, CSV or worth. It is internal to the Data layer; no other layer sees it.

```
StoragePort {
  capabilities: Capabilities

  read(path)                         -> Result<{ bytes, version? }, StorageError>   // NotFound is an error code
  write(path, bytes, opts?)          -> Result<{ version? }, StorageError>
       opts: { ifMatch?: Version, createParents?: true }
  delete(path)                       -> Result<void, StorageError>
  list(dir)                          -> Result<Entry[], StorageError>               // name, kind, size?, modified?
  stat(path)                         -> Result<{ size, modified?, version? } | null, StorageError>
  watch?(handler)                    -> Unsubscribe                                 // only if capabilities.watch
}

Capabilities {
  atomicReplace:    boolean    // write is all-or-nothing from a reader's view
  modifiedTime:     boolean    // stat/list return a trustworthy modified time
  contentVersion:   boolean    // read/stat return an etag-like Version
  conditionalWrite: boolean    // honours ifMatch
  watch:            boolean    // can push external changes
  locking:          "none" | "advisory"
  caseSensitive:    boolean
  maxPathLength?:   number
}
```

Behavior by missing capability, so no adapter has to be clever:

| Capability missing                   | Data layer behavior                                                                                            |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `atomicReplace`                      | Write to a temp name and rename if the adapter offers it; otherwise rely on backup-before-write (section 5.5). |
| `modifiedTime`                       | Stale detection falls back to content hash.                                                                    |
| `contentVersion`, `conditionalWrite` | Read-compare-write inside the per-path queue. Documented as best effort.                                       |
| `watch`                              | Check on foreground and at a throttled interval (today: focus, every 5 s).                                     |
| `locking: none`                      | Single in-process write queue per path. Cross-process protection comes from stale detection.                   |

The existing `FileStore` becomes the **browser folder adapter**, with no behavior change: `FileSystemDirectoryHandle` moves from the shared interface into the adapter's constructor. A native adapter (desktop) and a document-tree adapter (Android) implement the same port.

### 5.2 Repositories (layout, codecs, migration)

One repository per Domain module. Each owns, privately:

- the file names and directory shapes it uses (Appendix B lists today's);
- the codec between bytes and the Data Access API's types;
- reading legacy shapes and writing the current one;
- the compatibility rules of section 5.3.

No other layer, and no other repository, knows these. Changing the layout (section 12, households) is a change inside one repository.

### 5.3 Compatibility rules for clients of the format

These bind every client, so they are part of the spec, and the conformance suite tests them.

1. **Preserve unknown data.** When a client rewrites a file it does not fully model, every field it does not understand is written back unchanged, at the same level. Unknown top-level files and directories are never touched, listed to the user, or deleted.
2. **Do not drop what you cannot parse.** A row that fails to parse (today: balance rows with a non-numeric account id) is kept verbatim and reported by `health` as a warning, not discarded on the next save.
3. **Refuse newer majors.** If `formatVersion.major` in the manifest (5.4) is greater than the client supports, the client opens the vault read-only (`UnsupportedVersion`).
4. **Accept older and newer minors.** A client reads any minor within its major. Minors only add optional fields and files.
5. **Migrate forward, once, deliberately.** An older format is upgraded in place only after a backup of every file that will change (`_backups/`) and a user-visible notice. A client never writes an older format back over a newer one.
6. **Layout is not API.** Which file holds what is private to layer 1. Other clients follow the format document, not the UI code.

### 5.4 Format versioning and the manifest

Today there is no folder-level version (row 9). This spec adds one without rewriting any data file:

```
<vault>/worth.json
{
  "formatVersion": { "major": 1, "minor": 0 },
  "createdBy": "worth 2.x",
  "modules": { "accounts": 1, "balances": 1, "transactions": 1, "budget": 1, "goals": 1, "taxes": 1, "tools": 1, "profile": 1 }
}
```

- `formatVersion` describes the folder as a whole. `modules` records each module's schema version so a client too old for one module can mark only that module read-only.
- A folder **without** `worth.json` is format `0`: exactly what the app writes today. The first write through layer 1 creates the manifest at `1.0` with identical data files. Older app versions ignore unknown root files (the property the safety net already relies on for `_backups/`), so introducing the manifest is invisible to them.
- The manifest is written rarely (creation, migration), so it is not a conflict hotspot in a shared folder.
- Breaking changes (a new id scheme, per-account balance files) bump `major`, ship behind a migration with backup, and older clients see `UnsupportedVersion` instead of corrupting data. Section 12 lists the first expected ones.

### 5.5 Safety middleware

The shipped safety net (`data-safety-net.md`) stays functionally identical. What changes is where it lives: from inside the browser store to a **decorator around the storage port**, so every adapter gets it and none reimplements it.

```
Repositories ──▶ Safety middleware ──▶ StoragePort adapter
                 · debounce and coalesce writes
                 · baselines and stale detection (modifiedTime, else hash)
                 · JSON parse guard, quarantine to `.corrupt-`
                 · backup-before-overwrite/delete into `_backups/`
                 · failure tracking, retry, flush, hasUnsavedWork
                 · permission-loss detection via VaultLocator
```

- It is configured from capabilities and uses only port operations, so its logic is the same on every platform.
- It is enabled only for a real vault, never for the memory adapter used in demo, e2e or tests, as today.
- Its outward behavior is the `health` module of the Data Access API and the `Stale`, `Corrupt`, `PermissionLost`, `StorageFull` errors.
- It keeps its guarantees: a held write is never lost silently; nothing is overwritten without a copy; `flush()` is best effort on close.

Risk: this is the highest-risk slice because it moves a working feature (section 13). It is therefore late in the order of slices and gated by the existing safety-net suites, which are not rewritten.

### 5.6 Derived and local data

| Kind          | Examples                                              | Rule                                                                                                                            |
| ------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Authoritative | accounts, balances, transactions, goals, taxes, tools | Defined by the format, backed up, synced.                                                                                       |
| Derived       | `budget/summary-cache.json`                           | Owned by layer 1, regenerable, excluded from backups, never needed to read the vault. A missing or stale cache is not an error. |
| Safety        | `_backups/`, `*.corrupt-*`                            | Created by layer 1, ignored by readers (already true).                                                                          |
| Device-local  | theme, card order, snooze, onboarding flags           | `PreferenceStore` (section 9), never written to the vault.                                                                      |

## 6. Layer 2: Data Access API

The contract the Domain uses to reach data. It is expressed in domain terms: collections and documents of entities, never paths. It is defined next to the Domain (the Domain owns the interface, the Data layer implements it), which is what keeps the Domain free of storage technology.

Illustrative pseudo-schema; the reference binding is Appendix A.

### 6.1 Shape

Per module, a small, uniform set of operations:

```
<Module>Store {
  load(scope?)      -> Result<Snapshot<T>, DataError>       // T = the module's data; scope e.g. { year } or { month }
  save(value, opts?) -> Result<Snapshot<T>, DataError>      // opts: { expectedRevision? }
}

Snapshot<T> { value: T, revision: Revision }

ChangeFeed {
  subscribe(filter?, handler) -> Unsubscribe                // external changes and restores observed by layer 1
}

HealthStore {
  status()          -> HealthStatus                         // held writes, corrupt files, stale files, backups healthy, warnings
  retryFailed()  reloadFromDisk()  keepLocal()  restoreBackup(ref)  resolveCorrupt(ref, action)
  listBackups()  reconnect()
}
```

Modules and their data types are those of Appendix B (profile, accounts, balances, transactions, budget, goals, taxes, tools). `scope` exists because some modules are naturally partitioned (balances by year, transactions by month), which lets layer 1 read and write only what is needed.

### 6.2 Rules

- **Whole-value saves in Phase A.** `save` replaces the module's value (or scope's value). This mirrors today's `setAccounts`, `saveBalances`, so migration is mechanical. Phase B (section 7.3) adds a command-level operation so layer 1 can merge.
- **`revision` is opaque.** It changes when content changes. If `expectedRevision` is given and does not match, the result is `Conflict`.
- **`save` resolves when the value is accepted by layer 1** (durable in memory, queued for disk) or fails; `health.status()` tells whether anything is still unsaved. This preserves today's debounced write behavior.
- **References are logical.** `health` and `backups` identify files by a `FileRef` (module, scope, display name) produced by layer 1, never by a path built by a client.
- **Change feed carries causes.** `external` (another machine or tool changed it), `restore` (a backup was restored), `migration`. Local saves are not echoed back as external.
- **Errors are the data-side subset** of the closed set in section 8.6: `Conflict`, `Stale`, `Corrupt`, `UnsupportedVersion`, `PermissionLost`, `StorageFull`, `Unavailable`, `Internal`.

### 6.3 Implementations

| Implementation                               | Where                      | Used for                                    |
| -------------------------------------------- | -------------------------- | ------------------------------------------- |
| File-backed (layer 1 over a storage adapter) | Production, every platform | Real vaults                                 |
| Memory                                       | Tests, Demo Mode, e2e      | The Domain and UI tests need no filesystem  |
| Fault-injecting wrapper                      | Tests                      | Failures, delays, reordering (section 11.4) |

## 7. Layer 3: Domain

All business meaning lives here, and only here. It implements the Domain API and consumes the Data Access API.

### 7.1 Contents

| Part                     | Contents                                                                                                          | Notes                                                                                                 |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Entities and value types | `Account`, `BalanceEntry`, `Goal`, `Transaction`, `Category`, `Profile`, `Money`, `Month`, `EntityId`             | Shared vocabulary for layers 2 to 4.                                                                  |
| Rules and invariants     | A balance must reference an existing account; a transaction month matches its file scope; a goal's accounts exist | Raise `Validation`.                                                                                   |
| Defaults                 | Default budget groups, empty stores, template checklists                                                          | Moved out of `budgetStorage.ts` and similar (row 7).                                                  |
| Calculations             | FI projection, allocation drift, savings rate, net worth series, import categorization                            | Pure functions. Today's calculations are mostly here already (row 15).                                |
| Use cases                | `recordBalance`, `archiveAccount`, `importTransactions`, `projectFI`, `categorize`                                | Orchestrate calculations and Data Access API calls. One use case, one Domain API operation (usually). |

### 7.2 Rules

- **Pure core.** Entities, rules and calculations are pure functions: same inputs, same outputs, no hidden state, no I/O.
- **Time and ids through ports.** `Clock` and `IdGenerator` are injected, so tests and fixtures are deterministic.
- **No storage vocabulary.** The words path, file, folder, handle, CSV and JSON appear nowhere in this layer.
- **Own the Data Access API interface** (6.1), so it can say what it needs without knowing how it is provided.
- **Caching.** The Domain may cache loaded snapshots keyed by `revision` and invalidate on the change feed. The UI never caches storage state.

### 7.3 Phase B: command-level writes

Whole-value `save` forces the "Reload or Keep my version" choice when two writers touch the same file, because the Data layer can only see bytes, not intent. In Phase B the Domain issues **commands** ("set Vanguard IRA, 2026-10, 41,200") through an additional Data Access API operation:

```
<Module>Store.apply(command, opts?) -> Result<Snapshot<T>, DataError>
```

On an external change, layer 1 re-reads the newer file, **re-applies the pending commands on top**, and writes, asking the user only when two commands touch the same entity. This is the biggest single improvement for shared folders, and it is possible only because the Domain API and Data Access API hide the layout. Phase B is designed now and delivered with the household work (section 12).

## 8. Layer 4: Domain API

The UI-facing contract. It exposes use cases in a transport-ready form: plain data in, plain data out, no exceptions, no paths. It is the one boundary every UI, in any stack, binds to.

Why a separate layer from the Domain itself: the Domain may be shared code or reimplemented (4.3), and a UI in another language or process cannot import it. The Domain API is the stable, serializable surface that survives either choice.

### 8.1 Conventions

- **Modules.** The API is a set of modules. A client declares which it supports (8.7).
- **Queries** read and return immutable snapshots. **Commands** change data and return a result. Neither returns file contents or paths.
- **Every operation returns `Result<T, DataError>`.** No exceptions cross the contract. This matters for bridges where an exception cannot be thrown (native callbacks, IPC).
- **Ids are opaque strings** (`EntityId`). Legacy integer ids are exposed as their decimal string (`"7"`). Clients must not parse, order or generate ids.
- **Money** is a decimal number of the account currency's major unit as stored today. A later spec may move to integer minor units; the type is `Money` so that change is local to layers 1 and 3.
- **Dates** are `YYYY-MM` (`Month`) or `YYYY-MM-DD` (`Day`) strings.
- **Snapshots carry a `revision`.** Commands may pass `expectedRevision` for optimistic concurrency; if omitted the Domain applies last-writer-wins within the Data layer's safety rules.
- **Collections are returned complete** unless the operation takes a range. Pagination is not needed at personal-finance scale.
- **Payloads are plain data** (JSON-serializable), so a bridge needs no per-type glue.

### 8.2 Modules and operations

Phase A keeps today's granularity so the migration is mechanical. Phase B narrows to entity commands (7.3).

| Module         | Queries                                                                                   | Commands (Phase A)                                                                       | Commands (Phase B)                                         |
| -------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `profile`      | `get()`                                                                                   | `set(profile)`                                                                           | `update(patch)`                                            |
| `accounts`     | `list()`                                                                                  | `replace(accounts)`                                                                      | `upsert(account)`, `archive(id)`, `remove(id)`             |
| `balances`     | `all()`, `forYear(year)`, `months()`                                                      | `replace(entries)`                                                                       | `set(accountId, month, amount)`, `clear(accountId, month)` |
| `transactions` | `forMonth(month)`, `months()`                                                             | `replaceMonth(month, rows)`                                                              | `add`, `update`, `remove`, `import(batch)`                 |
| `budget`       | `categories()`, `targets()`, `rules()`, `importFormats()`, `summary()`                    | `set*(...)`                                                                              | granular commands per collection                           |
| `goals`        | `financial()`, `gw()`                                                                     | `setFinancial(list)`, `setGw(list)`                                                      | `upsert`, `remove`                                         |
| `taxes`        | `year(y)`, `templates()`, `documents(y)`                                                  | `setYear(y, v)`, `setTemplates(v)`, `addDocument(y, name, bytes)`, `removeDocument(...)` | granular                                                   |
| `tools`        | `allocation()`, `fiSimulations()`, `leverage()`, `savingsOverrides()`, `paydown()`        | `set*(...)` per tool                                                                     | granular                                                   |
| `calculations` | `netWorthSeries(range)`, `fiProjection(input)`, `savingsRate(range)`, `allocationDrift()` | (none)                                                                                   | (none)                                                     |
| `backups`      | `list()`                                                                                  | `restore(ref)`, `resolveCorrupt(ref, action)`                                            | unchanged                                                  |
| `health`       | `status()`                                                                                | `retryFailed()`, `reloadFromDisk()`, `keepLocal()`, `reconnect()`                        | unchanged                                                  |
| `search`       | `index()`                                                                                 | (none)                                                                                   | (none)                                                     |

`summary()` and the `calculations` queries are derived values: computed in layer 3, optionally cached on disk by layer 1, never authoritative.

### 8.3 Events

One typed change feed replaces the `window` events and per-path `subscribe`.

```
ChangeEvent {
  module:   ModuleName
  scope?:   { year?: Year, month?: Month, id?: EntityId }   // narrows what to re-read
  cause:    "local" | "external" | "restore" | "migration"
  revision: Revision
}

subscribe(filter?: { modules?: ModuleName[] }, handler: (ChangeEvent) => void) -> Unsubscribe
```

- A command emits exactly one event per module touched, after the change is durable in memory (not necessarily on disk).
- `external` is raised when layer 1 observes a change made outside this client (another machine, a sync tool). Clients re-query; they must not assume what changed.
- Events are coalesced within a tick. Handlers are idempotent re-reads.
- Delivery is in-process. A bridged client forwards the same payloads.

### 8.4 Request lifecycle

How one action crosses the layers (user edits a balance):

1. **UI** calls `balances.replace(entries)` on the Domain API.
2. **Domain API** forwards the call to the matching use case in the Domain.
3. **Domain** validates (account exists, month format), then calls `BalancesStore.save(entries)` on the Data Access API.
4. **Data layer** (balances repository) encodes per-year CSV, hands the bytes to the safety middleware, which debounces, takes a backup if needed, and writes through the storage adapter.
5. The Data layer returns a `Snapshot`; the Domain emits a `ChangeEvent { module: balances, cause: local }`; the Domain API returns `ok`.
6. **UI** re-renders from the subscription. Meanwhile `health.status()` reports whether the disk write is still pending or failed.

An external change reverses the path: adapter or focus check → safety middleware sees a different version → Data Access API `ChangeFeed` → Domain invalidates its cache → Domain API `ChangeEvent { cause: external }` → UI re-queries.

### 8.5 Bindings

The contract is the same everywhere; how a call is carried is not.

| Client                      | Binding                                                                                                           |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Web app, same process       | Direct function calls.                                                                                            |
| Desktop shell with web view | Same as web when layers 1 to 4 are TypeScript; or IPC calls to a native implementation, same payloads (option A). |
| Android native UI           | In-process calls to a Kotlin implementation (option B) or a shared library (option A).                            |
| Test                        | Direct calls over the memory Data Access API.                                                                     |

### 8.6 Errors

A closed set. Codes are stable; messages are for humans and are not parsed.

| Code                 | Meaning                                                                                   | Client expectation                           |
| -------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------- |
| `Validation`         | Input broke an invariant (for example a balance for an unknown account).                  | Show a field-level message. No state change. |
| `NotFound`           | Referenced entity does not exist.                                                         | Refresh.                                     |
| `Conflict`           | `expectedRevision` did not match.                                                         | Re-query and retry, or ask the user.         |
| `Stale`              | The underlying file changed outside this client and the write was held.                   | Offer reload or keep.                        |
| `Corrupt`            | A file could not be parsed; the original is quarantined and writes to it are held.        | Offer restore or start fresh.                |
| `UnsupportedVersion` | The folder's format is newer than this client. Read-only for it.                          | Prompt to update; never write.               |
| `PermissionLost`     | The platform revoked access to the folder.                                                | Prompt reconnect.                            |
| `StorageFull`        | The backend reported no space.                                                            | Keep the edit in memory; offer retry.        |
| `Unavailable`        | The backend is temporarily unreachable (sync placeholder not downloaded, volume missing). | Retry with backoff; keep the edit.           |
| `Internal`           | Anything else, with the original cause for logs.                                          | Show a generic failure; keep the edit.       |

These map one-to-one from the safety net's current `FileStoreError` codes (`corrupt-blocked`, `stale-blocked`, `unseen-file`, `write-failed`); `unseen-file` is reported as `Stale`. `Validation` and `NotFound` originate in layer 3; the rest originate in layer 1 and pass through unchanged.

### 8.7 Capability negotiation

Clients need not implement everything. A client declares `supportedModules` and, per module, `read` or `read-write`. A mobile companion may be `read-write` for balances and `read` for everything else.

Writing a module marked `read` is a contract violation. A module a client does not support is left untouched, byte for byte (rule 1 of 5.3).

## 9. Layer 5, platform ports and the composition root

### 9.1 UI layer

- Screens and components call the Domain API through thin per-module hooks (or the platform's equivalent). A hook exposes loading, data and error state; components never see the API object or storage.
- Local UI state (open drawers, sort, filters) and device-local preferences stay in the UI layer.
- Views consume `ChangeEvent`s; no `window` data events.

### 9.2 Platform ports

Small, separate, and not part of storage:

```
VaultLocator {
  restore()   -> Result<Vault | null>        // reopen last-used folder if still permitted
  pick()      -> Result<Vault | null>        // user gesture; shows the platform picker
  forget()    -> void
  checkAccess(vault) -> "granted" | "needs-reconnect" | "revoked"
}

Lifecycle {
  onForeground(cb), onBackground(cb), onClosing(cb)    // browser: visibilitychange/pagehide; desktop: window events; Android: onResume/onPause/onStop
}

PreferenceStore { get(key), set(key, value), remove(key) }   // device-local, never synced, never financial
Clock { now() }          IdGenerator { next() }
```

Layer 1 registers `Lifecycle.onBackground` and `onClosing` to flush pending writes. The platform decides what "closing" means and whether it can block; layer 1 promises best effort (see `data-safety-net.md` 3.5).

### 9.3 Composition root

Exactly one place per client builds the stack and knows concrete types:

```
adapter  = <browser | native | android | memory>Adapter(...)
data     = DataLayer(adapter, lifecycle, locator, clock)      // implements Data Access API
domain   = Domain(data, clock, ids)                           // implements Domain API
ui       = App(domain, preferences, locator)
```

Demo Mode and e2e swap the adapter for the memory one here, and nothing else changes. Tests build any sub-stack the same way.

## 10. Enforcement

A boundary that is not enforced erodes. Checks, in order of strength:

1. **Lint:** `no-restricted-imports` (or the equivalent in the stack) forbids layers 1 to 3 and storage adapters from UI paths, and forbids layer 1 from layer 3. Starts as warn in slice 2, becomes error in slice 9.
2. **Dependency test:** one test walks the import graph and asserts the table in 4.1. Runs in CI with the unit tests.
3. **Path-literal test:** fails if a data file name literal appears outside layer 1 and its fixtures.
4. **Event test:** fails if a data-change `CustomEvent` name from row 8 reappears.
5. **Review rule:** a new module comes with its Domain API section, its Data Access API shape, a repository, a fixture and a conformance case.

Stack-neutral: whatever language a client uses, equivalent checks are required before it ships.

## 11. Testing

### 11.1 Layers of test

| Level                       | Subject                                                      | Runs against                                |
| --------------------------- | ------------------------------------------------------------ | ------------------------------------------- |
| Domain                      | Pure rules and calculations                                  | Direct                                      |
| Domain use cases            | Use cases over the memory Data Access API                    | Memory                                      |
| Data layer                  | Repositories, codecs, migration, safety middleware           | Memory adapter plus fault-injecting wrapper |
| Storage port conformance    | Atomic replace, list, delete, missing file, capability flags | Every adapter                               |
| Data Access API conformance | Save, load, revision, change feed, health, errors            | File-backed on every adapter, and memory    |
| Domain API conformance      | The whole contract, by scenario                              | Every implementation                        |
| Format                      | Golden vaults in and out                                     | Every implementation                        |
| UI                          | Screens through the Domain API; e2e as today                 | Memory                                      |

### 11.2 Domain API conformance

Scenarios are data files, not code, so a Kotlin or Rust implementation can run them:

```
scenario: add-account-and-balance
  given vault: fixtures/vaults/empty-v0
  steps:
    - command: accounts.replace          args: [...]
    - command: balances.replace          args: [...]
  expect:
    - query: accounts.list               equals: [...]
    - query: balances.forYear(2026)      equals: [...]
    - files: tree-equals                 fixtures/expected/add-account-and-balance/
    - events: [accounts/local, balances/local]
```

Every module has at least one happy-path scenario and one invalid-input scenario (`Validation`); modules with multi-file writes also have a fault scenario (second write fails; the vault stays readable and no data is lost).

### 11.3 Golden vaults

Checked-in folders under `fixtures/vaults/`:

| Fixture                    | Purpose                                                                                                                                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `legacy-v0`                | Generated by the current app from the demo dataset. Must load and round-trip byte-stable apart from the manifest. The regression net for the whole refactor, created in slice 1 before any code moves. |
| `legacy-v0-unknown-fields` | Extra fields, extra files, unparseable rows. Proves rules 1 and 2 of 5.3.                                                                                                                              |
| `future-major`             | `worth.json` with a higher major. Must open read-only.                                                                                                                                                 |
| `corrupt-*`                | Truncated JSON, BOM, HTML in a `.json`. Must quarantine and block, as today.                                                                                                                           |

### 11.4 Fault injection

A wrapper adapter that fails, delays or reorders operations on command (disk full, permission revoked mid-write, a read returning a changed file). It reuses the safety-net scenarios, now independent of file handles.

## 12. What this unlocks, and how the design handles it

Not in scope here, but the design is checked against each so it is not a dead end.

| Future work                      | Why the layers make it tractable                                                                                                                                                                                     | Likely change                                                                       |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **Desktop app** (native shell)   | UI unchanged; a native adapter implements the storage port; `VaultLocator` and `Lifecycle` get native implementations.                                                                                               | None to the contracts.                                                              |
| **Android app**                  | Same, using a document-tree adapter with capability flags (no atomic rename, unreliable modified time). A companion scope is expressible through 8.7.                                                                | None to the format.                                                                 |
| **Shared household**             | Two writers on one folder. Phase B commands enable rebase-merge instead of "reload or keep". Collision-free ids and finer-grained files reduce conflicts, and are repository changes under a stable Data Access API. | Major bump: ULID ids, per-account or per-writer balance files, migrated by layer 1. |
| **Investment holdings**          | A new `holdings` module: its Domain API section, Data Access API shape, repository, schema version and fixtures. No other module's UI changes.                                                                       | New module in the manifest; minor bump.                                             |
| **Different stack for a client** | Two spec'd contracts plus fixtures and suites define "correct".                                                                                                                                                      | None.                                                                               |

## 13. Open questions and decisions

| #   | Question                                                                                                                                                        | Default if undecided                                            | Needed by         |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ----------------- |
| 1   | One shared implementation of layers 1 to 4 (option A or C) or independent implementations (B)? Depends on whether the mobile app is a web-view shell or native. | C for the desktop shell; revisit before the mobile work starts. | Mobile kickoff    |
| 2   | Phase B command-level writes: with these slices or with the household work?                                                                                     | With the household work.                                        | Household kickoff |
| 3   | Manifest as `worth.json` at the root, or a hidden `.worth/` folder?                                                                                             | `worth.json` (visible, human-readable, editable).               | Slice 7           |
| 4   | `Money` as a decimal or integer minor units?                                                                                                                    | Keep the decimal as stored. Revisit with holdings.              | Holdings          |
| 5   | Is a `calculations` module in the Domain API or does each client compute from queries?                                                                          | In the API, so every client agrees on the numbers.              | Slice 4           |
| 6   | Does the phone app have most desktop features or a few focused screens? Decides how much of layers 3 and 4 a native client needs.                               | Companion (few modules `read-write`).                           | Mobile kickoff    |

## 14. Risks

| Risk                                               | Impact                                                    | Mitigation                                                                                                                                                                                                                |
| -------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Moving the safety net regresses a shipped feature. | High: silent data loss is the worst failure for this app. | Late slice; existing safety-net unit and e2e suites kept as is; the middleware reuses the existing logic; the manual real-folder protocol (`data-safety-net.md` 7.5, tracked in issue #298) runs before the slice merges. |
| Refactor changes behavior subtly.                  | Medium.                                                   | Golden vault `legacy-v0` exists before code moves; each slice keeps it byte-stable; no feature work in slice PRs.                                                                                                         |
| Over-abstraction: five layers for one app.         | Medium.                                                   | The two APIs are the only mandatory abstractions; layer 3 starts thin (mostly existing calculations plus validation). Phase B and the manifest are deferred until needed.                                                 |
| Performance regression from extra layers.          | Low.                                                      | Layer 3 caches snapshots by revision; layer 1 keeps coalescing and read caches; metric 6 is measured per slice.                                                                                                           |
| Contract drift between implementations.            | Medium once a second implementation exists.               | Conformance suites in CI for each; fixtures are the single source of truth.                                                                                                                                               |
| Scope creep into household or holdings.            | Medium.                                                   | Non-goals in section 1; section 12 is explicitly "not in scope".                                                                                                                                                          |

## 15. Delivery plan

**Delivered.** All nine slices shipped as M1 to M9 (PRs #319 to #333, then M9 in two parts). The task-level breakdown, migration checklist, as-built notes and tracking table are in [data-api-layers-milestones.md](data-api-layers-milestones.md). The table below is the plan as written; the enforcement in slice 9 is `eslint.config.js` (rule `no-restricted-imports`) and the tests in `src/enforcement/`.
The task-level breakdown, migration checklist and tracking table are in [data-api-layers-milestones.md](data-api-layers-milestones.md).

Nine PR-sized slices. Each is behavior-preserving, keeps CI green, and has a clear exit check. From slice 3 on, a slice moves a module vertically through all five layers, so the app works after every PR.

| #   | Slice                                       | Contents                                                                                                                                                                                                                                              | Exit check                                                                             |
| --- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 1   | **Safety net for the refactor**             | Generate `legacy-v0` and the unknown-field and corrupt fixtures. Add the golden round-trip test against the current app. Extract the field-level format document from the code and fixtures.                                                          | Test passes against `main`. No production code changed.                                |
| 2   | **Skeleton**                                | Layer folders, `Result` and `DataError`, Data Access API and Domain API base types, change feed, a Data layer that wraps the existing `FileStore` as a storage adapter, composition root, a provider that gives UI the Domain API. Lint rule as warn. | Golden test passes; app unchanged.                                                     |
| 3   | **Leaf modules**                            | `tools` (paydown, leverage, FI simulations, overrides, allocation) and `profile`, through all five layers. These have the direct UI writers.                                                                                                          | No component imports the store for these; their conformance scenarios pass.            |
| 4   | **Accounts, balances, calculations**        | Replace `DataContext` internals with the Domain API; fix balance ordering and listing behind the repository. Move net-worth calculations into the `calculations` module.                                                                              | Same screens, same e2e; `data-changed` gone for these modules.                         |
| 5   | **Goals and taxes**                         | `goals`, `taxes` including documents.                                                                                                                                                                                                                 | As above.                                                                              |
| 6   | **Budget and transactions**                 | `budget`, `transactions`, import. Largest: `budgetStorage` splits into Domain (defaults, clone, categorization) and Data (paths, codecs).                                                                                                             | As above; no data file literals left outside layer 1.                                  |
| 7   | **Manifest and compatibility rules**        | `worth.json`, unknown-field preservation, unparseable-row retention, `UnsupportedVersion`.                                                                                                                                                            | `legacy-v0-unknown-fields` and `future-major` fixtures pass.                           |
| 8   | **Port purification and safety middleware** | Remove `FileSystemDirectoryHandle` from shared code, move the safety net onto the storage port as middleware, adopt capability flags.                                                                                                                 | All existing safety-net tests pass unmodified; the memory adapter shows no safety API. |
| 9   | **Enforcement**                             | Lint and dependency tests become errors; remove legacy `useFileStore` exports, `window` data events and migration shims; update `CONTRIBUTING.md`, the wiki Architecture page and `docs/filesystem-storage-architecture.html`.                        | Success metrics 1 to 6 verified.                                                       |

Rules for every slice: no user-visible change, no feature work, tests migrated with the code, and the PR states which success metrics it moves.

## Appendix A: Reference binding (TypeScript, illustrative)

Only to show the shape; the contracts are sections 6 and 8.

```ts
type Result<T> = { ok: true; value: T } | { ok: false; error: DataError }
type DataError = {
  code:
    | 'Validation'
    | 'NotFound'
    | 'Conflict'
    | 'Stale'
    | 'Corrupt'
    | 'UnsupportedVersion'
    | 'PermissionLost'
    | 'StorageFull'
    | 'Unavailable'
    | 'Internal'
  message: string
}
interface Snapshot<T> {
  readonly value: T
  readonly revision: string
}

// Layer 2, owned by the Domain, implemented by the Data layer
interface AccountsStore {
  load(): Promise<Result<Snapshot<readonly Account[]>>>
  save(
    accounts: readonly Account[],
    opts?: { expectedRevision?: string },
  ): Promise<Result<Snapshot<readonly Account[]>>>
}

// Layer 4, implemented by the Domain, consumed by UI
interface AccountsApi {
  list(): Promise<Result<Snapshot<readonly Account[]>>>
  replace(accounts: readonly Account[], opts?: { expectedRevision?: string }): Promise<Result<void>>
}

interface DomainApi {
  accounts: AccountsApi
  balances: BalancesApi
  // ...one property per module
  health: HealthApi
  subscribe(handler: (e: ChangeEvent) => void, filter?: { modules?: ModuleName[] }): () => void
}
```

Suggested folders: `src/data/` (layer 1), `src/domain/` (layer 3 and the layer 2 interfaces under `src/domain/ports/`), `src/api/` (layer 4), and the existing `src/pages`, `src/components`, `src/hooks`, `src/contexts` for layer 5.

## Appendix B: Today's files, as the format document will list them

| Module       | Current path                                                                                                                             | Notes                         |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| profile      | `profile.json`                                                                                                                           |                               |
| accounts     | `accounts.json`                                                                                                                          | bare array                    |
| balances     | `balances/{year}.csv`                                                                                                                    | `month,accountId,balance`     |
| transactions | `transactions/{year}/{yyyy-mm}.csv`                                                                                                      |                               |
| budget       | `budget/categories.json`, `budget/import-formats.json`, `budget/category-rules.json`, `budget/targets.json`, `budget/summary-cache.json` | last is derived               |
| goals        | `goals.json`                                                                                                                             | `{ financialGoals, gwGoals }` |
| taxes        | `taxes/{year}.json`, `taxes/templates.json`, `taxes/{year}/files/{filename}`                                                             | files are binary              |
| tools        | `allocation.json`, `fi-simulations.json`, `leverage.json`, `savings-tracker-overrides.json`, `paydown-loans.json`                        |                               |
| safety       | `_backups/**`, `{path}.corrupt-{stamp}`                                                                                                  | created by layer 1            |
| manifest     | `worth.json`                                                                                                                             | new in slice 7                |

The authoritative field-level format document is produced in slice 1 from the code and the golden vault.
