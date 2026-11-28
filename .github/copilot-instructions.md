# worth

A local-first personal finance app (React 19, TypeScript, Vite, Vitest, Playwright). It has no backend and no accounts. All financial data lives as plain JSON and CSV files in a folder the user picks, read and written through the File System Access API. [CONTRIBUTING.md](../CONTRIBUTING.md) is the source of truth for structure and conventions; the wiki covers the user-facing and architecture detail.

## Commands

- `npm run dev` starts the dev server on port 5173.
- `npm run typecheck`, `npm run lint` and `npm run test:run` are the checks the pre-commit hook enforces. `npm run format` runs Prettier.
- `npm run test:e2e` runs Playwright. CI runs it against `vite preview` at `/worth`.
- `npm run screenshots` regenerates the doc screenshots.

## Data and storage

- Go through the `FileStore` interface (`src/utils/fileStoreTypes.ts`) via `useFileStore()`. Never read or write financial data in `localStorage`; it holds only UI preferences.
- Keep `.catch(console.error)` on store writes. Held writes reject with `FileStoreError`.
- Tests and Demo Mode use `MemoryFileStore`. Seed test data with `FileStoreTestProvider` and `makeFileStoreValue`, not `localStorage`.
- Nothing leaves the browser except the feature-flag fetch and the Inter font. Do not add network calls, analytics or third-party scripts.

## Code conventions

- Contexts expose a provider and a `useXxx()` hook. Always consume them through the hook.
- One CSS file per component or page in `src/styles/`. Use the design tokens, not hard-coded colors, and support dark mode through the `body.dark` class.
- Rules in `src/styles/modern-design.css` start with `:root body`. Do not shorten the prefix to `body`, because it keeps the specificity needed to override page styles.
- The feature-flag registry (`src/flags/flagDefinitions.ts`) is empty. When you add a flag, list it in `feature-flags.json` too, since a test enforces that they match.
- Co-locate tests as `*.test.ts` or `*.test.tsx`. Query by role, text or label, and test behavior.
- Use Conventional Commits. Put `Fixes #N` in the commit body to close an issue.
