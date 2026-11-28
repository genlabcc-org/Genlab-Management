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

export const SEED_EMPLOYEES = [
  { id: 'e1', code: 'GL-001', name: 'Sarah Liu', email: 'sarah.liu@genlab.io', phone: '+1 415 555 0101', department: 'Design', role: 'Lead UI/UX Designer', type: 'Full-time', location: 'Hybrid', joinDate: '2022-03-14', status: 'Active' },
  { id: 'e2', code: 'GL-002', name: 'Daniel Abu', email: 'daniel.abu@genlab.io', phone: '+1 415 555 0102', department: 'Engineering', role: 'Senior Backend Engineer', type: 'Full-time', location: 'Office', joinDate: '2021-08-02', status: 'Active' },
  { id: 'e3', code: 'GL-003', name: 'Priya Nair', email: 'priya.nair@genlab.io', phone: '+1 415 555 0103', department: 'Engineering', role: 'Frontend Engineer', type: 'Full-time', location: 'Remote', joinDate: '2023-01-09', status: 'Active' },
  { id: 'e4', code: 'GL-004', name: 'Harrison James', email: 'harrison.james@genlab.io', phone: '+1 415 555 0104', department: 'QA', role: 'QA Engineer', type: 'Full-time', location: 'Office', joinDate: '2022-11-21', status: 'On leave' },
  { id: 'e5', code: 'GL-005', name: 'Maya Chen', email: 'maya.chen@genlab.io', phone: '+1 415 555 0105', department: 'Product', role: 'Product Manager', type: 'Full-time', location: 'Hybrid', joinDate: '2020-06-15', status: 'Active' },
  { id: 'e6', code: 'GL-006', name: 'Omar Haddad', email: 'omar.haddad@genlab.io', phone: '+1 415 555 0106', department: 'Engineering', role: 'DevOps Engineer', type: 'Contract', location: 'Remote', joinDate: '2024-02-01', status: 'Active' },
  { id: 'e7', code: 'GL-007', name: 'Lena Fischer', email: 'lena.fischer@genlab.io', phone: '+1 415 555 0107', department: 'HR', role: 'HR Manager', type: 'Full-time', location: 'Office', joinDate: '2019-10-07', status: 'Active' },
  { id: 'e8', code: 'GL-008', name: 'Arjun Mehta', email: 'arjun.mehta@genlab.io', phone: '+1 415 555 0108', department: 'Engineering', role: 'Mobile Engineer', type: 'Full-time', location: 'Office', joinDate: '2023-05-22', status: 'Active' },
  { id: 'e9', code: 'GL-009', name: 'Sofia Rossi', email: 'sofia.rossi@genlab.io', phone: '+1 415 555 0109', department: 'Sales', role: 'Account Executive', type: 'Full-time', location: 'Hybrid', joinDate: '2022-09-12', status: 'Active' },
  { id: 'e10', code: 'GL-010', name: 'Kenji Tanaka', email: 'kenji.tanaka@genlab.io', phone: '+1 415 555 0110', department: 'QA', role: 'Automation Tester', type: 'Part-time', location: 'Remote', joinDate: '2024-07-01', status: 'Active' },
  { id: 'e11', code: 'GL-011', name: 'Grace Okafor', email: 'grace.okafor@genlab.io', phone: '+1 415 555 0111', department: 'Operations', role: 'Office Administrator', type: 'Full-time', location: 'Office', joinDate: '2021-02-17', status: 'Inactive' },
  { id: 'e12', code: 'GL-012', name: 'Leo Martins', email: 'leo.martins@genlab.io', phone: '+1 415 555 0112', department: 'Design', role: 'Design Intern', type: 'Intern', location: 'Office', joinDate: '2026-11-03', status: 'Active' },
]
