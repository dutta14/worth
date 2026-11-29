export interface IdGenerator {
  /** Numeric ids for entities stored with a number id (goals, accounts). */
  numeric(): number
  /** String ids such as `f1712345678901-k3j9x2`; `prefix` is prepended as given. */
  unique(prefix?: string): string
}
