import { describe, expect, it } from 'vitest'
import {
  importSpecifiers,
  listSourceFiles,
  readSource,
  reportAgainstBaseline,
  resolveRelative,
  type Violation,
} from '../test/enforcement/scan'

type Layer = 'ui' | 'api' | 'domain' | 'data' | 'app' | 'platform' | 'utils-data' | 'utils' | 'other'

const UI_FOLDERS = new Set(['pages', 'components', 'hooks', 'contexts', 'search', 'flags'])
const LAYER_1_UTILS = /^utils\/(fileStore|safetyNet|backupManager|corruptCopy|memoryFileStore)/

/** Which layer a src-relative path belongs to (design 13.3). */
export const layerOf = (rel: string): Layer => {
  const [first] = rel.split('/')
  if (UI_FOLDERS.has(first)) return 'ui'
  if (first === 'api' || first === 'domain' || first === 'data' || first === 'app' || first === 'platform') return first
  if (LAYER_1_UTILS.test(rel)) return 'utils-data'
  if (first === 'utils') return 'utils'
  return 'other'
}

/** Returns why the import is not allowed, or null. */
export const forbiddenImport = (from: string, to: string): string | null => {
  const source = layerOf(from)
  const target = layerOf(to)
  switch (source) {
    case 'ui':
      return target === 'data' || target === 'domain' || target === 'utils-data'
        ? 'UI talks to the Domain API (src/api) only'
        : null
    case 'domain':
      return target === 'api' || target === 'domain' ? null : 'domain imports only src/api and src/domain'
    case 'data':
      // TODO(M8.D): data still imports the legacy FileStore types from utils/fileStoreTypes (type-only); the safety code moved here in 8.B.
      if (target === 'api' || target === 'platform' || target === 'data' || target === 'utils-data') return null
      if (target === 'domain') return to.startsWith('domain/ports/') ? null : 'data imports only domain/ports'
      return 'data imports only domain/ports, src/api, src/platform and itself'
    case 'api':
      return target === 'api' ? null : 'src/api imports nothing but itself'
    case 'utils':
    case 'utils-data':
      return target === 'api' ? 'src/utils must not import src/api (re-exports go old to new)' : null
    default:
      return null
  }
}

const collect = (): Violation[] =>
  listSourceFiles().flatMap(file =>
    importSpecifiers(readSource(file)).flatMap(specifier => {
      const target = resolveRelative(file, specifier)
      const reason = target && forbiddenImport(file, target)
      return reason ? [{ file, detail: `${specifier} (${reason})` }] : []
    }),
  )

describe('layer dependencies (report mode)', () => {
  it('has no more violations than the checked-in baseline', () => {
    const { count, baseline, shouldUpdate } = reportAgainstBaseline(
      'dependency violations',
      'dependencyViolations',
      collect(),
    )
    if (!shouldUpdate) expect(count).toBeLessThanOrEqual(baseline)
  })

  it('never lets src/api reach outside itself', () => {
    expect(collect().filter(v => v.file.startsWith('api/'))).toEqual([])
  })

  it('never lets src/utils import src/api', () => {
    expect(collect().filter(v => v.file.startsWith('utils/') && v.detail.includes('src/api'))).toEqual([])
  })
})

describe('forbiddenImport', () => {
  it('lets UI import the API, platform and shared utils but not data, domain or the file store', () => {
    expect(forbiddenImport('pages/a/A.tsx', 'api/index')).toBeNull()
    expect(forbiddenImport('pages/a/A.tsx', 'utils/format')).toBeNull()
    expect(forbiddenImport('pages/a/A.tsx', 'data/storage/port')).not.toBeNull()
    expect(forbiddenImport('hooks/useX.ts', 'domain/ports/store')).not.toBeNull()
    expect(forbiddenImport('components/X.tsx', 'utils/fileStore')).not.toBeNull()
  })

  it('does not mistake src/pages/data for layer 1', () => {
    expect(layerOf('pages/data/types')).toBe('ui')
    expect(forbiddenImport('pages/home/Home.tsx', 'pages/data/types')).toBeNull()
  })

  it('limits domain, data and api imports', () => {
    expect(forbiddenImport('domain/x.ts', 'data/y')).not.toBeNull()
    expect(forbiddenImport('domain/x.ts', 'api/types')).toBeNull()
    expect(forbiddenImport('data/x.ts', 'domain/ports/store')).toBeNull()
    expect(forbiddenImport('data/x.ts', 'domain/rules')).not.toBeNull()
    expect(forbiddenImport('data/x.ts', 'utils/csvUtils')).not.toBeNull()
    expect(forbiddenImport('data/storage/adapters/browserFolder.ts', 'utils/safetyNet')).toBeNull()
    expect(forbiddenImport('api/x.ts', 'utils/storage')).not.toBeNull()
  })

  it('stops src/utils importing src/api in either direction of the trap', () => {
    expect(forbiddenImport('utils/safetyNet.ts', 'api/modules/health')).not.toBeNull()
    expect(forbiddenImport('api/modules/health.ts', 'api/result')).toBeNull()
  })

  it('leaves the composition root and platform unrestricted', () => {
    expect(forbiddenImport('app/compose.ts', 'data/changeFeed')).toBeNull()
    expect(forbiddenImport('platform/x.ts', 'utils/storage')).toBeNull()
  })
})
