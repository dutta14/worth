import type { ChangeEvent, ChangeFilter } from '../../api/events'

export interface ChangeFeed {
  subscribe(handler: (e: ChangeEvent) => void, filter?: ChangeFilter): () => void
}
