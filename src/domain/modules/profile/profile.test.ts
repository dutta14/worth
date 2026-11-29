import { describe, expect, it } from 'vitest'
import { err, ok } from '../../../api/result'
import type { Profile } from '../../../api/modules/profile'
import type { ProfileStore } from '../../ports/profileStore'
import { createProfileApi } from './profile'

const memoryStore = (initial: Profile) => {
  let value = initial
  const store: ProfileStore = {
    load: async () => ok({ value, revision: JSON.stringify(value) }),
    save: async next => {
      await Promise.resolve()
      value = next
      return ok({ value, revision: JSON.stringify(value) })
    },
  }
  return { store, current: () => value }
}

const base: Profile = { name: 'Alex', avatarDataUrl: '', birthday: '1992-03-15' }

describe('createProfileApi', () => {
  it('merges a patch onto the stored profile', async () => {
    const { store, current } = memoryStore(base)
    const result = await createProfileApi(store).update({ name: 'Jordan' })
    expect(result.ok && result.value.value).toEqual({ ...base, name: 'Jordan' })
    expect(current()).toEqual({ ...base, name: 'Jordan' })
  })

  it('applies concurrent updates one after another so neither is lost', async () => {
    const { store, current } = memoryStore(base)
    const api = createProfileApi(store)
    await Promise.all([api.update({ name: 'A' }), api.update({ birthday: '2000-01-01' })])
    expect(current()).toEqual({ name: 'A', avatarDataUrl: '', birthday: '2000-01-01' })
  })

  it('returns the load error without saving', async () => {
    let saved = false
    const store: ProfileStore = {
      load: async () => err('Corrupt', 'bad'),
      save: async () => {
        saved = true
        return err('Internal', 'unexpected')
      },
    }
    const result = await createProfileApi(store).update({ name: 'x' })
    expect(!result.ok && result.error.code).toBe('Corrupt')
    expect(saved).toBe(false)
  })

  it('keeps accepting updates after one failed', async () => {
    let fail = true
    const { store: inner, current } = memoryStore(base)
    const store: ProfileStore = {
      load: inner.load,
      save: (value, opts) => (fail ? Promise.resolve(err('Unavailable', 'no')) : inner.save(value, opts)),
    }
    const api = createProfileApi(store)
    await api.update({ name: 'first' })
    fail = false
    await api.update({ name: 'second' })
    expect(current().name).toBe('second')
  })
})
