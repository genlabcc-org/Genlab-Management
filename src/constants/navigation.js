import {
  Briefcase,
  Building2,
  CalendarCheck,
  FolderKanban,
  Home,
  Settings,
  UserPlus,
  Users,
} from 'lucide-react'

export const NAV_ITEMS = [
  { id: 'home', label: 'Home', icon: Home, path: '/' },
  { id: 'projects', label: 'Projects', icon: FolderKanban, path: '/projects' },
  { id: 'employees', label: 'Employees', icon: Users, path: '/employees' },
  { id: 'attendance', label: 'Attendance', icon: CalendarCheck, path: '/attendance' },
  { id: 'clients', label: 'Clients', icon: Building2, path: '/clients' },
  { id: 'hiring', label: 'Hiring', icon: Briefcase, path: '/hiring' },
  {
    id: 'onboarding',
    label: 'Onboarding',
    icon: UserPlus,
    children: [
      { id: 'onboarding-employee', label: 'Employee', path: '/onboarding/employee' },
      { id: 'onboarding-client', label: 'Client', path: '/onboarding/client' },
    ],
  },
]

export const NAV_FOOTER = [{ id: 'settings', label: 'Settings', icon: Settings, path: '/settings' }]
