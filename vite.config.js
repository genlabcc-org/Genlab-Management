import { handleEmployeePhoto } from './server/employeePhotoApi.js'
import { handlePush } from './server/pushApi.js'
import { handleUsers } from './server/usersApi.js'
import { handleFinance } from './server/financeApi.js'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { createHikvisionMiddleware } from './server/hikvisionBridge.js'
import { createLeaveRequestsMiddleware } from './server/leaveRequestsApi.js'

function serverRoutesPlugin(env) {
  // Pass Vite's current server environment directly. Do not retain a stale or
  // missing Finance key in process.env across development server reloads.
  const finance = (req, res) => handleFinance(req, res, env)
  const users = (req, res) => handleUsers(req, res, env)
  const employeePhoto = (req, res) => handleEmployeePhoto(req, res, env)
  const push = (req, res) => handlePush(req, res, env)
  const middleware = createHikvisionMiddleware()
  return {
    name: 'genlab-hikvision-isapi-bridge',
    configureServer(server) {
      server.middlewares.use('/api/finance', finance)
      server.middlewares.use('/api/users', users)
      server.middlewares.use('/api/employee-photo', employeePhoto)
      server.middlewares.use('/api/push', push)
      server.middlewares.use(middleware)
      server.middlewares.use(createLeaveRequestsMiddleware())
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/finance', finance)
      server.middlewares.use('/api/users', users)
      server.middlewares.use('/api/employee-photo', employeePhoto)
      server.middlewares.use('/api/push', push)
      server.middlewares.use(middleware)
      server.middlewares.use(createLeaveRequestsMiddleware())
    },
  }
}

// https://vite.dev/config/ — Hikvision ISAPI bridge (live 5s scan sync)
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  process.env.FIREBASE_API_KEY =
    process.env.FIREBASE_API_KEY || env.FIREBASE_API_KEY || env.VITE_FIREBASE_API_KEY || ''
  process.env.SUPABASE_URL =
    process.env.SUPABASE_URL ||
    env.SUPABASE_URL ||
    env.VITE_SUPABASE_URL ||
    env.NEXT_PUBLIC_SUPABASE_URL ||
    ''
  if (env.SUPABASE_SERVICE_ROLE_KEY) {
    process.env.SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY
  }

  return {
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    server: {
      host: true,
    },
    plugins: [react(), serverRoutesPlugin(env)],
  }
})
