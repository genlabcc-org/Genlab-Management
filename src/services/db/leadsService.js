import { createCrmCollectionService } from './crmCollection.js'
import { TABLES } from './supabaseDb.js'

const service = createCrmCollectionService({
  table: TABLES.leads,
  localKey: 'genlab_leads_v1',
  singularLabel: 'lead',
  moduleName: 'Leads',
})

export const subscribeLeads = service.subscribe
export const createLead = service.create
export const updateLead = service.update
export const deleteLead = service.remove
