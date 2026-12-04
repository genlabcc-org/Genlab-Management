import {
  Briefcase,
  Home,
  Receipt,
  Settings,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react'

export const NAV_ITEMS = [
  { id: 'home', label: 'Home', icon: Home, path: '/' },
  {
    id: 'employee',
    label: 'Employee',
    icon: Users,
    children: [
      { id: 'employee-onboarding', label: 'Onboarding', path: '/onboarding/employee' },
      { id: 'employee-attendance', label: 'Attendance', path: '/attendance' },
      { id: 'employee-leave', label: 'Leave', path: '/leaves' },
      { id: 'employee-performance', label: 'Performance Metrics', path: '/performance-metrics' },
    ],
  },
  {
    id: 'business',
    label: 'Business',
    icon: Briefcase,
    children: [
      { id: 'business-customer', label: 'Customer', path: '/onboarding/client' },
      { id: 'business-service', label: 'Service', path: '/services' },
      { id: 'business-invoice', label: 'Invoice', path: '/invoices' },
    ],
  },
  {
    id: 'finance',
    label: 'Finance',
    icon: Wallet,
    children: [
      { id: 'finance-reimbursement', label: 'Reimbursement', path: '/reimbursement' },
      { id: 'finance-expenses', label: 'Expenses', path: '/expenses' },
    ],
  },
  { id: 'pay-slip', label: 'Pay Roll', icon: Receipt, path: '/payslips' },
  {
    id: 'progress',
    label: 'Progress',
    icon: TrendingUp,
    children: [
      { id: 'progress-task', label: 'Task', path: '/tasks' },
      { id: 'progress-planner', label: 'Planner', path: '/planner' },
    ],
  },
]

export const NAV_FOOTER = [{ id: 'admin-setting', label: 'Admin Setting', icon: Settings, path: '/settings' }]
