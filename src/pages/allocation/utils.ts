import { CustomRatio } from './types'

export const makeDefaultRatio = (id: string): CustomRatio => ({
  id,
  name: 'New Ratio',
  scope: 'total',
  groups: [
    { label: 'Group A', classes: [] },
    { label: 'Group B', classes: [] },
  ],
})
