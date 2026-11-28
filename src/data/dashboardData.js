import {
  Bug,
  CalendarClock,
  FolderPlus,
  GitPullRequest,
  ListTodo,
  Rocket,
  Send,
  Timer,
  UserPlus,
  Users,
  Building2,
} from 'lucide-react'

export const QUICK_ACTIONS = [
  { id: 'add-project', label: 'Add Project', icon: FolderPlus },
  { id: 'add-member', label: 'Add Employee', icon: UserPlus, path: '/employees?new=1' },
  { id: 'add-client', label: 'Add Client', icon: Building2 },
  { id: 'attendance', label: 'Attendance', icon: Timer, path: '/attendance' },
  { id: 'send-email', label: 'Send Email', icon: Send },
  { id: 'create-task', label: 'Create Task', icon: ListTodo },
]

export const REMINDER = { time: '2:30pm', text: 'Sprint review with', person: 'Sarah Liu' }

export const STATS = [
  { id: 'projects', label: 'Active projects', value: 11, delta: '+3', note: 'new', icon: Rocket },
  { id: 'prs', label: 'Open pull requests', value: 6, delta: '+7', note: 'last 24h', icon: GitPullRequest },
  { id: 'bugs', label: 'Open bugs', value: 12, delta: '+3', note: 'new', icon: Bug },
  { id: 'team', label: 'Team members', value: 24, delta: '+2', note: 'this month', icon: Users },
  { id: 'deadlines', label: 'Due this week', value: 7, delta: '+3', note: 'new', icon: CalendarClock },
]

export const RECENT_PROJECTS = [
  { id: 1, name: 'Mobile Banking App', client: 'Wavelength Finance', status: 'In progress', tone: 'info' },
  { id: 2, name: 'E-commerce Revamp', client: 'Northwind Retail', status: 'Review', tone: 'warning' },
  { id: 3, name: 'HR Portal', client: 'Acme Corp', status: 'In progress', tone: 'info' },
  { id: 4, name: 'Analytics Dashboard', client: 'Bluepeak Labs', status: 'Delivered', tone: 'success' },
]

export const RECENT_TEAM = [
  { id: 1, name: 'Sarah Liu', role: 'UI/UX Designer', status: 'Available', tone: 'success' },
  { id: 2, name: 'Daniel Abu', role: 'Backend Engineer', status: 'In a meeting', tone: 'warning' },
  { id: 3, name: 'Priya Nair', role: 'Frontend Engineer', status: 'Available', tone: 'success' },
  { id: 4, name: 'Harrison James', role: 'QA Engineer', status: 'On leave', tone: 'danger' },
]

export const RECENT_CLIENTS = [
  { id: 1, name: 'Riri Rora', company: 'Wavelength Finance', projects: 4 },
  { id: 2, name: 'Jesse James', company: 'Northwind Retail', projects: 2 },
  { id: 3, name: 'Sam Dan', company: 'Acme Corp', projects: 1 },
  { id: 4, name: 'Maya Chen', company: 'Bluepeak Labs', projects: 2 },
]

export const TASK_COLUMNS = [
  {
    id: 'development',
    title: 'Development',
    tone: 'info',
    tasks: [
      { id: 1, title: 'Integrate payments API for Mobile Banking', note: 'Use sandbox keys and cover refund flow.', due: 'Today' },
      { id: 2, title: 'Fix auth token refresh bug', note: 'Users logged out after 15 minutes.', due: 'Tomorrow' },
    ],
  },
  {
    id: 'design',
    title: 'Design',
    tone: 'purple',
    tasks: [
      { id: 3, title: 'Finalize checkout screens', note: 'Share with Northwind for sign-off.', due: 'Today' },
      { id: 4, title: 'Update design system tokens', note: 'Align spacing scale with dev.', due: 'Fri' },
    ],
  },
  {
    id: 'qa',
    title: 'QA & Testing',
    tone: 'success',
    tasks: [
      { id: 5, title: 'Regression test HR Portal v2.3', note: 'Focus on leave and payroll modules.', due: 'Wed' },
      { id: 6, title: 'Write e2e tests for onboarding', note: 'Cover email signup and invite flow.', due: 'Thu' },
    ],
  },
  {
    id: 'general',
    title: 'General',
    tone: 'warning',
    tasks: [
      { id: 7, title: 'Prepare monthly delivery report', note: 'Pull sprint velocity and bug stats.', due: 'Mon' },
      { id: 8, title: 'Plan Q1 hiring roadmap', note: 'Two backend and one QA role.', due: 'Next week' },
    ],
  },
]
