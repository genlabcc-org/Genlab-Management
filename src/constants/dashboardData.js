import { Building2, FolderKanban, ListTodo, Send, Timer, Users } from 'lucide-react'

/**
 * Dashboard quick actions. Actions with a `path` navigate; the others are
 * handled by the dashboard page.
 */
export const QUICK_ACTIONS = [
  { id: 'view-projects', label: 'Projects', icon: FolderKanban, path: '/projects' },
  { id: 'view-employees', label: 'Employees', icon: Users, path: '/employees' },
  { id: 'view-clients', label: 'Clients', icon: Building2, path: '/clients' },
  { id: 'attendance', label: 'Attendance', icon: Timer, path: '/attendance' },
  { id: 'send-email', label: 'Send Email', icon: Send },
  { id: 'create-task', label: 'Create Task', icon: ListTodo },
]
