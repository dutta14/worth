import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'
import eslintConfigPrettier from 'eslint-config-prettier'
import noDirectStorageAccess from './eslint-rules/no-direct-storage-access.js'

export default tseslint.config(
  { ignores: ['dist/', 'node_modules/', 'coverage/', 'playwright-report/', 'e2e-results/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    plugins: {
      'react-hooks': reactHooks,
      'custom-rules': { rules: { 'no-direct-storage-access': noDirectStorageAccess } },
    },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-expressions': ['error', { allowShortCircuit: true, allowTernary: true }],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      'custom-rules/no-direct-storage-access': 'error',
    },
  },
  eslintConfigPrettier,
  // Layering rule from the data/API layers design (13.1). Report mode: off by default so CI stays at zero warnings;
  // `npm run lint:arch` turns it on to list today's violations. M9 makes it an error.
  {
    files: ['src/pages/**', 'src/components/**', 'src/hooks/**', 'src/contexts/**', 'src/search/**'],
    ignores: ['**/*.test.ts', '**/*.test.tsx'],
    rules: {
      'no-restricted-imports': [
        process.env.ARCH_LINT === 'warn' ? 'warn' : 'off',
        {
          patterns: [
            {
              // Layer 1 and 2 folders listed explicitly: a bare **/data/** would also match src/pages/data.
              group: [
                '**/data/{storage,format,codecs,repositories,middleware,legacy}/**',
                '**/data/changeFeed',
                '**/domain/**',
                '**/utils/fileStore*',
                '**/utils/safetyNet*',
                '**/utils/backupManager*',
                '**/utils/memoryFileStore*',
              ],
              message: 'UI talks to the Domain API (src/api) only.',
            },
          ],
        },
      ],
    },
  },
)
