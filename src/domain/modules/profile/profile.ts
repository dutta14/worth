import type { Profile, ProfileApi } from '../../../api/modules/profile'
import type { Result } from '../../../api/result'
import type { Snapshot } from '../../../api/types'
import type { ProfileStore } from '../../ports/profileStore'

/** get reads the file; update merges the patch onto the current profile. Updates run one after another. */
export const createProfileApi = (store: ProfileStore): ProfileApi => {
  let queue: Promise<unknown> = Promise.resolve()

  return {
    get: () => store.load(),
    update: (patch, opts) => {
      const run = queue.then(async (): Promise<Result<Snapshot<Profile>>> => {
        const current = await store.load()
        if (!current.ok) return current
        return store.save({ ...current.value.value, ...patch }, opts)
      })
      queue = run.catch(() => undefined)
      return run
    },
  }
}
