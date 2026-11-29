import { describe, expect, it } from 'vitest'
import type { TaxChecklistItem, TaxTemplate, TaxYear } from '../../../api/modules/taxes'
import {
  addFile,
  addItem,
  addTemplate,
  defaultYearItems,
  documentDisplayName,
  documentExt,
  linkedAccountIds,
  missingPaystubItems,
  newItem,
  removeFile,
  removeItem,
  removeTemplate,
  replaceTemplateItems,
  storedNameOf,
  suggestAccounts,
  uniqueTaxFileName,
  updateItem,
  yearFromTemplate,
} from './rules'

const counter = () => {
  let n = 0
  return () => String(++n)
}

const item = (over: Partial<TaxChecklistItem> = {}): TaxChecklistItem => ({
  id: 'i1',
  label: 'W-2',
  owner: 'primary',
  category: 'paystub',
  accountIds: [],
  files: [],
  ...over,
})

const names = { primaryName: 'Alex', partnerName: 'Sam', hasPartner: true }

describe('uniqueTaxFileName', () => {
  it('keeps a free name', () => {
    expect(uniqueTaxFileName([], 'W-2.pdf')).toBe('W-2.pdf')
  })

  it('appends a counter before the extension and keeps counting past duplicates', () => {
    expect(uniqueTaxFileName(['W-2.pdf'], 'W-2.pdf')).toBe('W-2 (2).pdf')
    expect(uniqueTaxFileName(['W-2.pdf', 'W-2 (2).pdf'], 'W-2.pdf')).toBe('W-2 (3).pdf')
  })

  it('treats a leading dot as part of the name rather than an extension', () => {
    expect(uniqueTaxFileName(['.env'], '.env')).toBe('.env (2)')
  })
})

describe('document names', () => {
  it('takes the extension after the last dot, or the whole name when there is no dot', () => {
    expect(documentExt('a.b.pdf')).toBe('pdf')
    expect(documentExt('scan')).toBe('scan')
  })

  it('builds Owner_Label.ext, with Joint for a joint item', () => {
    expect(documentDisplayName('primary', 'Alex', 'W-2', 'x.pdf')).toBe('Alex_W-2.pdf')
    expect(documentDisplayName('joint', 'Alex', '1099', 'x.csv')).toBe('Joint_1099.csv')
  })

  it('names the stored file by storedName, falling back to name', () => {
    const base = { id: 'f', name: 'a.pdf', content: undefined, ext: 'pdf', uploadedAt: '' }
    expect(storedNameOf({ ...base, storedName: 's.pdf' })).toBe('s.pdf')
    expect(storedNameOf(base)).toBe('a.pdf')
  })
})

describe('new year', () => {
  it('starts with primary paystubs, plus partner paystubs when there is a partner', () => {
    expect(defaultYearItems({ ...names, hasPartner: false })).toEqual([
      { label: "Alex's Paystubs", owner: 'primary', category: 'paystub' },
    ])
    expect(defaultYearItems(names).map(s => s.label)).toEqual(["Alex's Paystubs", "Sam's Paystubs"])
  })

  it('lists only the paystubs an existing year lacks', () => {
    expect(missingPaystubItems({ items: [] }, names).map(s => s.owner)).toEqual(['primary', 'partner'])
    expect(missingPaystubItems({ items: [item()] }, names).map(s => s.owner)).toEqual(['partner'])
    expect(missingPaystubItems({ items: [item()] }, { ...names, hasPartner: false })).toEqual([])
  })

  it('imports a template as fresh items with no accounts and no documents', () => {
    const template: TaxTemplate = {
      id: 't',
      name: 'T',
      items: [{ label: 'W-2', owner: 'primary', category: 'paystub' }],
    }
    expect(yearFromTemplate(counter(), template)).toEqual({
      items: [{ id: '1', label: 'W-2', owner: 'primary', category: 'paystub', accountIds: [], files: [] }],
    })
  })
})

describe('item and file edits', () => {
  const year: TaxYear = { items: [item(), item({ id: 'i2', label: 'B' })] }
  const file = { id: 'f1', name: 'a.pdf', content: undefined, ext: 'pdf', uploadedAt: '' }

  it('appends, updates and removes items', () => {
    const added = addItem(year, newItem(counter(), { label: 'C', owner: 'joint', category: 'custom' }, [3]))
    expect(added.items.map(i => i.id)).toEqual(['i1', 'i2', '1'])
    expect(added.items[2].accountIds).toEqual([3])
    expect(updateItem(year, 'i2', { label: 'Renamed' }).items[1].label).toBe('Renamed')
    expect(removeItem(year, 'i1').items.map(i => i.id)).toEqual(['i2'])
  })

  it('adds a file to one item and removes it again', () => {
    const withFile = addFile(year, 'i1', file)
    expect(withFile.items[0].files).toEqual([file])
    expect(withFile.items[1].files).toEqual([])
    expect(removeFile(withFile, 'i1', 'f1').items[0].files).toEqual([])
  })
})

describe('templates', () => {
  const year: TaxYear = { items: [item({ accountIds: [1], files: [] })] }

  it('keeps only label, owner and category of the items', () => {
    const { templates, template } = addTemplate([], counter(), 'Std', year)
    expect(templates).toEqual([template])
    expect(template).toEqual({ id: '1', name: 'Std', items: [{ label: 'W-2', owner: 'primary', category: 'paystub' }] })
  })

  it('replaces the items of one template and removes a template', () => {
    const { templates } = addTemplate([], counter(), 'Std', { items: [] })
    expect(replaceTemplateItems(templates, '1', year)[0].items).toHaveLength(1)
    expect(replaceTemplateItems(templates, 'other', year)[0].items).toHaveLength(0)
    expect(removeTemplate(templates, '1')).toEqual([])
  })
})

describe('account suggestions', () => {
  const accounts = [
    { id: 1, owner: 'primary' },
    { id: 2, owner: 'primary' },
    { id: 3, owner: 'partner' },
  ]

  it('suggests the owner accounts that have no item in the year', () => {
    const linked = linkedAccountIds({ items: [item({ accountIds: [1] })] })
    expect(suggestAccounts(accounts, linked, 'primary').map(a => a.id)).toEqual([2])
    expect(suggestAccounts(accounts, linked, 'partner').map(a => a.id)).toEqual([3])
    expect(suggestAccounts(accounts, linked, 'joint')).toEqual([])
  })
})
