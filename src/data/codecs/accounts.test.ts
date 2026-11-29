import { describe, expect, it } from 'vitest'
import type { Account } from '../../api/modules/accounts'
import { openVault } from '../../test/golden/vault'
import { DecodeError } from '../repositories/fileValueRepository'
import { accountsCodec } from './accounts'

describe('accountsCodec', () => {
  it('reads a missing file as no accounts', () => {
    expect(accountsCodec.decode(undefined)).toEqual([])
  })

  it('rejects JSON that is not an array', () => {
    expect(() => accountsCodec.decode({})).toThrow(DecodeError)
  })

  it.each(['legacy-v0', 'legacy-v0-unknown-fields'])(
    'decodes then encodes the %s accounts.json to the identical bytes',
    async vault => {
      const text = await openVault(vault).readJSON<unknown>('accounts.json', null)
      const out = JSON.stringify(accountsCodec.encode(accountsCodec.decode(text)), null, 2)
      expect(out).toBe(JSON.stringify(text, null, 2))
    },
  )

  it('keeps fields this version does not know', async () => {
    const text = await openVault('legacy-v0-unknown-fields').readJSON<unknown>('accounts.json', null)
    expect(JSON.stringify(accountsCodec.decode(text))).toContain('futureField')
  })

  it('keeps linkedAccountId a number, as it is on disk', () => {
    const raw = [
      { id: 1, name: 'Card', linkedAccountId: 2 },
      { id: 2, name: 'Checking' },
    ]
    const decoded = accountsCodec.decode(raw) as Account[]
    expect(decoded[0].linkedAccountId).toBe(2)
    expect(JSON.parse(JSON.stringify(accountsCodec.encode(decoded)))).toEqual(raw)
  })
})
