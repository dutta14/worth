import type {
  ChecklistCategory,
  TaxChecklistItem,
  TaxDocFile,
  TaxDocOwner,
  TaxTemplate,
  TaxTemplateItem,
  TaxYear,
} from '../../../api/modules/taxes'

/** Documents above this size are not uploaded. */
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024

/** What a new checklist item is made from. */
export interface ItemSpec {
  label: string
  owner: TaxDocOwner
  category: ChecklistCategory
}

export interface OwnerNames {
  primaryName: string
  partnerName: string
  hasPartner: boolean
}

/** The extension as it has always been taken: whatever follows the last dot (the whole name when there is none). */
export const documentExt = (fileName: string): string => fileName.split('.').pop() || ''

/** `Owner_Label.ext`; a joint item's owner reads "Joint" whatever name is given. */
export const documentDisplayName = (owner: TaxDocOwner, ownerName: string, label: string, fileName: string): string =>
  `${owner === 'joint' ? 'Joint' : ownerName}_${label}.${documentExt(fileName)}`

/** A name that does not collide with `existing`: `name (2).ext`, then `(3)` and so on. */
export const uniqueTaxFileName = (existing: Iterable<string>, desired: string): string => {
  const taken = new Set(existing)
  if (!taken.has(desired)) return desired
  const dot = desired.lastIndexOf('.')
  const base = dot > 0 ? desired.slice(0, dot) : desired
  const ext = dot > 0 ? desired.slice(dot) : ''
  let counter = 2
  while (taken.has(`${base} (${counter})${ext}`)) counter++
  return `${base} (${counter})${ext}`
}

const paystub = (name: string, owner: TaxDocOwner): ItemSpec => ({
  label: `${name}'s Paystubs`,
  owner,
  category: 'paystub',
})

/** The checklist a new year starts with: paystubs for the primary owner, and for the partner when there is one. */
export const defaultYearItems = ({ primaryName, partnerName, hasPartner }: OwnerNames): ItemSpec[] => [
  paystub(primaryName, 'primary'),
  ...(hasPartner ? [paystub(partnerName, 'partner')] : []),
]

/** The paystub items an existing year lacks, one per owner that has none. */
export const missingPaystubItems = (year: TaxYear, names: OwnerNames): ItemSpec[] =>
  defaultYearItems(names).filter(
    spec => !year.items.some(item => item.owner === spec.owner && item.category === 'paystub'),
  )

export const newItem = (
  nextId: () => string,
  { label, owner, category }: ItemSpec,
  accountIds: number[] = [],
): TaxChecklistItem => ({ id: nextId(), label, owner, category, accountIds, files: [] })

/** A year made of fresh items; template items bring no accounts and no documents. */
export const yearFromSpecs = (nextId: () => string, specs: readonly ItemSpec[]): TaxYear => ({
  items: specs.map(spec => newItem(nextId, spec)),
})

export const yearFromTemplate = (nextId: () => string, template: TaxTemplate): TaxYear =>
  yearFromSpecs(nextId, template.items)

export const addItem = (year: TaxYear, item: TaxChecklistItem): TaxYear => ({ ...year, items: [...year.items, item] })

export const removeItem = (year: TaxYear, itemId: string): TaxYear => ({
  ...year,
  items: year.items.filter(item => item.id !== itemId),
})

export type ItemUpdates = Partial<Pick<TaxChecklistItem, 'label' | 'owner' | 'accountIds'>>

export const updateItem = (year: TaxYear, itemId: string, updates: ItemUpdates): TaxYear => ({
  ...year,
  items: year.items.map(item => (item.id === itemId ? { ...item, ...updates } : item)),
})

export const addFile = (year: TaxYear, itemId: string, file: TaxDocFile): TaxYear => ({
  ...year,
  items: year.items.map(item => (item.id === itemId ? { ...item, files: [...item.files, file] } : item)),
})

export const removeFile = (year: TaxYear, itemId: string, fileId: string): TaxYear => ({
  ...year,
  items: year.items.map(item =>
    item.id === itemId ? { ...item, files: item.files.filter(file => file.id !== fileId) } : item,
  ),
})

/** The file's name inside the year's files folder. */
export const storedNameOf = (file: TaxDocFile): string => file.storedName || file.name

/** What a template keeps of a year's items: no ids, accounts or documents. */
export const templateItemsOf = (year: TaxYear): TaxTemplateItem[] =>
  year.items.map(({ label, owner, category }) => ({ label, owner, category }))

export const addTemplate = (
  templates: readonly TaxTemplate[],
  nextId: () => string,
  name: string,
  year: TaxYear,
): { templates: TaxTemplate[]; template: TaxTemplate } => {
  const template: TaxTemplate = { id: nextId(), name, items: templateItemsOf(year) }
  return { templates: [...templates, template], template }
}

export const replaceTemplateItems = (
  templates: readonly TaxTemplate[],
  templateId: string,
  year: TaxYear,
): TaxTemplate[] =>
  templates.map(template => (template.id === templateId ? { ...template, items: templateItemsOf(year) } : template))

export const removeTemplate = (templates: readonly TaxTemplate[], templateId: string): TaxTemplate[] =>
  templates.filter(template => template.id !== templateId)

/** Account ids that already have a checklist item in the year. */
export const linkedAccountIds = (year: TaxYear): Set<number> => new Set(year.items.flatMap(item => item.accountIds))

/** The accounts of this owner that have no checklist item in the year yet. */
export const suggestAccounts = <A extends { id: number; owner: string }>(
  accounts: readonly A[],
  alreadyLinked: ReadonlySet<number>,
  owner: TaxDocOwner,
): A[] => accounts.filter(account => account.owner === owner && !alreadyLinked.has(account.id))
