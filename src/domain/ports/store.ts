import type { Result } from '../../api/result'
import type { SaveOptions, Snapshot } from '../../api/types'

export type { SaveOptions }

/** Shape 1: one value per module (a file, or a small fixed family of files). */
export interface ValueStore<T> {
  load(): Promise<Result<Snapshot<T>>>
  save(value: T, opts?: SaveOptions): Promise<Result<Snapshot<T>>>
}
