export const DEPARTMENTS = ['Engineering', 'Design', 'QA', 'Product', 'HR', 'Sales', 'Operations']

export const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Contract', 'Intern']

export const WORK_LOCATIONS = ['Office', 'Remote', 'Hybrid']

export const EMPLOYEE_STATUSES = [
  { value: 'Active', tone: 'success' },
  { value: 'On leave', tone: 'warning' },
  { value: 'Inactive', tone: 'neutral' },
]

export const statusTone = (status) =>
  EMPLOYEE_STATUSES.find((s) => s.value === status)?.tone || 'neutral'

