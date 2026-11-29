import type { HealthApi } from '../../api/modules/health'

/** Health is a thin pass-through in the Domain, so its store has the same shape as the API. */
export type HealthStore = HealthApi
