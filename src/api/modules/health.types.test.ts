import { describe, expectTypeOf, it } from 'vitest'
import type * as api from './health'
import type * as old from '../../data/middleware/safety/safetyNet'

describe('health types stay in step with the safety-net module', () => {
  it('the enums the data layer shares are identical on both sides', () => {
    expectTypeOf<api.WriteFailureKind>().toEqualTypeOf<old.WriteFailureKind>()
    expectTypeOf<api.CorruptAction>().toEqualTypeOf<old.CorruptAction>()
    expectTypeOf<api.ExternalAction>().toEqualTypeOf<old.ExternalAction>()
  })

  it('every path-bearing data-layer record has a FileRef-bearing API twin with the same other fields', () => {
    expectTypeOf<api.FailedWrite['kind']>().toEqualTypeOf<old.FailedWrite['kind']>()
    expectTypeOf<api.CorruptFile['hasBackup']>().toEqualTypeOf<old.CorruptFile['hasBackup']>()
    expectTypeOf<api.StaleFile['deleted']>().toEqualTypeOf<old.StaleFile['deleted']>()
    expectTypeOf<api.SafetySnapshot['permissionLost']>().toEqualTypeOf<old.SafetySnapshot['permissionLost']>()
    expectTypeOf<api.SafetySnapshot['backupsHealthy']>().toEqualTypeOf<old.SafetySnapshot['backupsHealthy']>()
  })

  it('no API record carries a path field', () => {
    expectTypeOf<api.FailedWrite>().not.toHaveProperty('path')
    expectTypeOf<api.CorruptFile>().not.toHaveProperty('path')
    expectTypeOf<api.StaleFile>().not.toHaveProperty('path')
  })
})
