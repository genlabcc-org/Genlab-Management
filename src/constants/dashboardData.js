import { Building2, FolderPlus, ListTodo, Send, Timer, UserPlus } from 'lucide-react'

/**
 * Dashboard quick actions. Actions with a `path` navigate; the others are
 * handled by the dashboard page (they open the matching "add" form).
 */
export const QUICK_ACTIONS = [
  { id: 'add-project', label: 'Add Project', icon: FolderPlus },
  { id: 'add-member', label: 'Add Employee', icon: UserPlus, path: '/employees?new=1' },
  { id: 'add-client', label: 'Add Client', icon: Building2 },
  { id: 'attendance', label: 'Attendance', icon: Timer, path: '/attendance' },
  { id: 'send-email', label: 'Send Email', icon: Send },
  { id: 'create-task', label: 'Create Task', icon: ListTodo },
]
