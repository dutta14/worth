/*
 * TODO(M9): delete. The tax rules the page and its hook apply, reachable from the UI through the composition root.
 * The layer rules stop UI files importing src/domain, so the tax hook, which still holds the years in state so edits
 * show at once, takes the pure rules from here until that state moves behind api.taxes.
 */
export {
  addFile,
  addItem,
  addTemplate,
  defaultYearItems,
  documentDisplayName,
  linkedAccountIds,
  MAX_DOCUMENT_BYTES,
  missingPaystubItems,
  newItem,
  removeFile,
  removeItem,
  removeTemplate,
  replaceTemplateItems,
  storedNameOf,
  suggestAccounts,
  updateItem,
  yearFromSpecs,
  yearFromTemplate,
} from '../domain/modules/taxes/rules'
export type { ItemSpec, ItemUpdates, OwnerNames } from '../domain/modules/taxes/rules'
