import type { Clock } from '../domain/ports/clock'
import type { IdGenerator } from '../domain/ports/idGenerator'

/** Same shapes the app generates today: a millisecond timestamp, or `<prefix><timestamp>-<random>`. */
export const createIdGenerator = (clock: Clock): IdGenerator => ({
  numeric: () => clock.now().getTime(),
  unique: (prefix = '') => `${prefix}${clock.now().getTime()}-${Math.random().toString(36).slice(2, 8)}`,
})
