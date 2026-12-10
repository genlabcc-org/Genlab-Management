import { useDeals } from '../../hooks/useCollections.js'
import { createDeal, deleteDeal, updateDeal } from '../../services/db/dealsService.js'
import CrmRecordsPage from '../Leads/CrmRecordsPage.jsx'

function DealsPage() {
  const { deals, loading, error } = useDeals()

  return (
    <CrmRecordsPage
      title="Deals"
      subtitle="Track active deals with services, contacts, contact date, and pipeline status."
      singularLabel="deal"
      pluralLabel="deals"
      nameLabel="Company Name"
      includeServiceField
      includeDealFields
      records={deals}
      loading={loading}
      error={error}
      onCreate={createDeal}
      onUpdate={updateDeal}
      onDelete={deleteDeal}
    />
  )
}

export default DealsPage
