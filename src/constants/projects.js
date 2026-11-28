export const PROJECT_STATUSES = [
  { value: 'Planning', tone: 'neutral' },
  { value: 'In progress', tone: 'info' },
  { value: 'Review', tone: 'warning' },
  { value: 'Delivered', tone: 'success' },
  { value: 'On hold', tone: 'danger' },
]

/** Statuses that count as an "active" project on the dashboard. */
export const ACTIVE_PROJECT_STATUSES = ['Planning', 'In progress', 'Review']

export const projectTone = (status) =>
  PROJECT_STATUSES.find((s) => s.value === status)?.tone || 'neutral'
