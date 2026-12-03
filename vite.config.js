import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { createHikvisionMiddleware } from './server/hikvisionBridge.js'
import { createLeaveRequestsMiddleware } from './server/leaveRequestsApi.js'

function hikvisionBridgePlugin() {
  const middleware = createHikvisionMiddleware()
  return {
    name: 'genlab-hikvision-isapi-bridge',
    configureServer(server) {
      server.middlewares.use(middleware)
      server.middlewares.use(createLeaveRequestsMiddleware())
    },
    configurePreviewServer(server) {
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
  process.env.SUPABASE_SERVICE_ROLE_KEY =
    process.env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY || ''

  return {
    envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
    server: {
      host: true,
    },
    plugins: [react(), hikvisionBridgePlugin()],
  }
})
