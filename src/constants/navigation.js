import {
  Briefcase,
  FolderKanban,
  Home,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react'

export const NAV_ITEMS = [
  {
    id: 'home',
    label: 'Home',
    icon: Home,
    children: [
      { id: 'home-dashboard', label: 'Dashboard', path: '/' },
      { id: 'home-my-profile', label: 'My Profile', path: '/my-profile' },
      { id: 'home-approvals', label: 'Notification', path: '/approvals' },
    ],
  },
  {
    id: 'people',
    label: 'People (HRM)',
    icon: Users,
    children: [
      { id: 'people-directory', label: 'Employee Directory', path: '/employees' },
      { id: 'people-onboarding', label: 'Life Cycle', path: '/onboarding/employee' },
      { id: 'people-attendance', label: 'Attendance', path: '/attendance' },
      { id: 'people-movement', label: 'Movement Register', path: '/movement' },
      { id: 'people-leaves', label: 'Leave Management', path: '/leaves' },
      { id: 'people-calendar', label: 'Calendar', path: '/calendar', permissionId: 'people-leaves' },
      { id: 'people-announcements', label: 'Announcements', path: '/announcements' },
      { id: 'people-performance', label: 'Performance', path: '/performance' },
    ],
  },
  {
    id: 'sales-clients',
    label: 'Sales & Clients',
    icon: Briefcase,
    children: [
      { id: 'sales-clients-list', label: 'Customer', path: '/clients' },
      { id: 'sales-leads', label: 'Leads', path: '/leads' },
      { id: 'sales-services', label: 'Services', path: '/services' },
      { id: 'sales-quotes', label: 'Quotes', path: '/quotes' },
    ],
  },
  {
    id: 'finance',
    label: 'Finance',
    icon: Wallet,
    children: [
      { id: 'finance-invoicing', label: 'Invoicing', path: '/invoices' },
      { id: 'finance-expenses', label: 'Expenses', path: '/expenses' },
      { id: 'finance-reimbursements', label: 'Reimbursements', path: '/reimbursement' },
      { id: 'finance-payments', label: 'Payments Received', path: '/payments-received' },
      { id: 'finance-payroll', label: 'Payroll', path: '/payroll' },
      { id: 'finance-reports', label: 'Reports', path: '/finance-reports' },
    ],
  },
  {
    id: 'projects-work',
    label: 'Projects',
    icon: FolderKanban,
    children: [
      { id: 'work-projects', label: 'Projects', path: '/projects' },
      { id: 'work-tasks', label: 'Tasks', path: '/tasks' },
      { id: 'work-planner', label: 'Calendar', path: '/planner' },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    icon: ShieldCheck,
    children: [
      { id: 'admin-organizations', label: 'Organizations', path: '/organizations' },
      { id: 'admin-roles', label: 'Roles', path: '/roles' },
      { id: 'admin-users-role', label: 'Users', path: '/settings' },
      { id: 'admin-audit-log', label: 'Activity Logs', path: '/audit-log' },
    ],
  },
]

export const NAV_FOOTER = []
