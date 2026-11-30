import type { Result } from '../result'
import type { ModuleName } from '../types'

export type Capability = 'read' | 'read-write'

export type Capabilities = Record<ModuleName, Capability>

export interface CompatStatus {
  /**
   * `vault`: the folder was saved by a newer major version, every module is read-only.
   * `modules`: only the modules whose capability is `read` were saved by a newer version.
   */
  readOnly: 'none' | 'vault' | 'modules'
  /** A module that is `read` answers UnsupportedVersion to every write; reads still work. */
  capabilities: Capabilities
}

export interface CompatApi {
  /** Reads the folder's manifest the first time; no paths in the answer. */
  status(): Promise<Result<CompatStatus>>
}
