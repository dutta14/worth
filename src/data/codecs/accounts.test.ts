import { describe, expect, it } from 'vitest'
import type { Account } from '../../api/modules/accounts'
import { openVault } from '../../test/golden/vault'
import { DecodeError } from '../repositories/fileValueRepository'
import { accountsCodec } from './accounts'

describe('accountsCodec', () => {
  const roundTrip = (raw: unknown) => {
    const { known, extra } = accountsCodec.decode(raw)
    return accountsCodec.encode(known, extra)
  }

  it('reads a missing file as no accounts', () => {
    expect(accountsCodec.decode(undefined).known).toEqual([])
  })

  it('rejects JSON that is not an array', () => {
    expect(() => accountsCodec.decode({})).toThrow(DecodeError)
  })

  it.each(['legacy-v0', 'legacy-v0-unknown-fields'])(
    'decodes then encodes the %s accounts.json to the identical bytes',
    async vault => {
      const text = await openVault(vault).readJSON<unknown>('accounts.json', null)
      expect(JSON.stringify(roundTrip(text), null, 2)).toBe(JSON.stringify(text, null, 2))
    },
  )

  it('keeps fields this version does not know out of the value and writes them back with the account', async () => {
    const text = await openVault('legacy-v0-unknown-fields').readJSON<unknown>('accounts.json', null)
    const { known, extra } = accountsCodec.decode(text)
    expect(JSON.stringify(known)).not.toContain('futureField')
    expect(JSON.stringify(accountsCodec.encode(known, extra))).toContain('futureField')
  })

  it('writes an unknown field back with its account after the account is edited and the list reordered', () => {
    const { known, extra } = accountsCodec.decode([
      { id: 1, name: 'A', future: 'x' },
      { id: 2, name: 'B' },
    ])
    const edited = [
      { ...known[1], name: 'B2' },
      { ...known[0], name: 'A2' },
    ]
    expect(accountsCodec.encode(edited, extra)).toEqual([
      { id: 2, name: 'B2' },
      { id: 1, name: 'A2', future: 'x' },
    ])
  })

  it('drops the unknown fields of an account that was deleted', () => {
    const { known, extra } = accountsCodec.decode([
      { id: 1, name: 'A', future: 'x' },
      { id: 2, name: 'B' },
    ])
    expect(accountsCodec.encode([known[1]], extra)).toEqual([{ id: 2, name: 'B' }])
  })

  it('keeps linkedAccountId a number, as it is on disk', () => {
    const raw = [
      { id: 1, name: 'Card', linkedAccountId: 2 },
      { id: 2, name: 'Checking' },
    ]
    const { known } = accountsCodec.decode(raw)
    expect((known[0] as Account).linkedAccountId).toBe(2)
    expect(JSON.parse(JSON.stringify(roundTrip(raw)))).toEqual(raw)
  })
})
