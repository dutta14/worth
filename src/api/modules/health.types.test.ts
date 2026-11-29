import { describe, expectTypeOf, it } from 'vitest'
import type * as api from './health'
import type * as old from '../../utils/safetyNet'

describe('health types stay in step with the safety-net module', () => {
  it('every shared type is identical on both sides', () => {
    expectTypeOf<api.WriteFailureKind>().toEqualTypeOf<old.WriteFailureKind>()
    expectTypeOf<api.FailedWrite>().toEqualTypeOf<old.FailedWrite>()
    expectTypeOf<api.CorruptFile>().toEqualTypeOf<old.CorruptFile>()
    expectTypeOf<api.StaleFile>().toEqualTypeOf<old.StaleFile>()
    expectTypeOf<api.CorruptAction>().toEqualTypeOf<old.CorruptAction>()
    expectTypeOf<api.ExternalAction>().toEqualTypeOf<old.ExternalAction>()
    expectTypeOf<api.SafetySnapshot>().toEqualTypeOf<old.SafetySnapshot>()
    expectTypeOf<api.SafetyIssue>().toEqualTypeOf<old.SafetyIssue>()
    expectTypeOf<api.BackupEntry>().toEqualTypeOf<old.BackupEntry>()
  })
})
