import { createCrmCollectionService } from './crmCollection.js'
import { TABLES } from './supabaseDb.js'

const service = createCrmCollectionService({
  table: TABLES.deals,
  localKey: 'genlab_deals_v1',
  singularLabel: 'deal',
  moduleName: 'Deals',
})

export const subscribeDeals = service.subscribe
export const createDeal = service.create
export const updateDeal = service.update
export const deleteDeal = service.remove
