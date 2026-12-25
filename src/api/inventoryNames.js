import { entityCatalogV2API } from './v2'
import { createAsyncResourceCache } from '@/lib/asyncResourceCache.mjs'
import { inventoryNameIndex } from '@/lib/playerInventory.mjs'

// Inventories and the item picker share one bounded read of the local panel
// catalog. Never contact a running world for a name or a suggestion.
const cache = createAsyncResourceCache({ ttlMs: 10 * 60_000 })
const directory = () => cache.load(async () => {
  const items = (await entityCatalogV2API.directory()).items || []
  const names = inventoryNameIndex(items)
  const grants = items.filter(item => item.id && !item.modId && ['item', 'food', 'equipment'].includes(item.type))
    .map(item => ({ id: item.id, ...names.get(item.id) }))
  return { names, grants }
})
export const loadInventoryNames = async () => (await directory()).names
export const loadGrantItems = async () => (await directory()).grants
