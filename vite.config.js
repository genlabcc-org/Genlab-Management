import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { createHikvisionMiddleware } from './server/hikvisionBridge.js'

function hikvisionBridgePlugin() {
  const middleware = createHikvisionMiddleware()
  return {
    name: 'genlab-hikvision-isapi-bridge',
    configureServer(server) {
      server.middlewares.use(middleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware)
    },
  }
}

// https://vite.dev/config/ — Hikvision ISAPI bridge (live 5s scan sync)
export default defineConfig({
  server: {
    host: true,
  },
  plugins: [react(), hikvisionBridgePlugin()],
})
