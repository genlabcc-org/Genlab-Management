import { useLeads } from '../../hooks/useCollections.js'
import { createLead, deleteLead, updateLead } from '../../services/db/leadsService.js'
import CrmRecordsPage from './CrmRecordsPage.jsx'

function LeadsPage() {
  const { leads, loading, error } = useLeads()

  return (
    <CrmRecordsPage
      title="Leads"
      subtitle="Manage prospective clients, assigned organizations, and contact info."
      singularLabel="lead"
      pluralLabel="leads"
      includeServiceField
      includeDealFields={false}
      records={leads}
      loading={loading}
      error={error}
      onCreate={createLead}
      onUpdate={updateLead}
      onDelete={deleteLead}
    />
  )
}

export default LeadsPage
