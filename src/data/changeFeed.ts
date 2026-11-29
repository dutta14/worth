import type { ChangeEvent, ChangeFilter } from '../api/events'
import type { ChangeFeed } from '../domain/ports/changeFeed'

type Handler = (e: ChangeEvent) => void

/** In-memory change feed. Repositories call `emit` after a write is accepted; nothing emits in M2. */
export class InMemoryChangeFeed implements ChangeFeed {
  private subscribers = new Set<{ handler: Handler; filter?: ChangeFilter }>()

  subscribe(handler: Handler, filter?: ChangeFilter): () => void {
    const entry = { handler, filter }
    this.subscribers.add(entry)
    return () => {
      this.subscribers.delete(entry)
    }
  }

  emit(event: ChangeEvent): void {
    for (const entry of [...this.subscribers]) {
      if (!this.subscribers.has(entry)) continue
      const modules = entry.filter?.modules
      if (modules && (event.module === 'preferences' || !modules.includes(event.module))) continue
      entry.handler(event)
    }
  }
}
