import type { Clock } from '../domain/ports/clock'

export const systemClock: Clock = {
  // Date.now() is read so that code which stamps ids and times from it keeps one source of time.
  now: () => new Date(Date.now()),
}
