import express from 'express'
import cors from 'cors'
import { authMiddleware } from './middleware/auth.js'
import { apiTokenAuth, apiTokenMatcher } from './middleware/apiToken.js'
import { requireHttps } from './middleware/https.js'
import { createRateLimiter } from './middleware/rateLimit.js'
import { createItemsRouter, createTypesRouter } from './routes/items.js'
import { createTrashRouter } from './routes/trash.js'
import { createMcpRequestHandler } from './mcp/server.js'
import { createImagesRouter } from './routes/images.js'
import { createUploadsRouter } from './routes/uploads.js'

const MCP_CALLS_PER_HOUR = 120

const DEV_FRONTEND_URL = 'http://localhost:5180'

export type AppDeps = { mcpToken?: string; frontendUrl?: string; imageBaseUrl?: string }

export function createApp({ mcpToken, frontendUrl, imageBaseUrl }: AppDeps = {}) {
  const app = express()
  app.use(requireHttps())
  app.use(cors({ origin: frontendUrl || '*' }))
  app.get('/health', (_req, res) => {
    res.json({ ok: true })
  })

  app.use('/api', express.json({ limit: '100kb' }))
  app.use('/api/items', createItemsRouter({ userAuth: authMiddleware }))
  app.use('/api/types', createTypesRouter({ userAuth: authMiddleware }))
  app.use('/api/trash', createTrashRouter({ userAuth: authMiddleware }))

  app.use('/images', createImagesRouter())
  app.use(
    '/uploads',
    createUploadsRouter({ imageBaseUrl: imageBaseUrl || frontendUrl || DEV_FRONTEND_URL })
  )

  const matches = apiTokenMatcher(mcpToken)
  const limiter = createRateLimiter({ limit: MCP_CALLS_PER_HOUR, windowMs: 60 * 60 * 1000 })
  app.all(
    '/mcp',
    apiTokenAuth({ matches }),
    express.json({ limit: '512kb' }),
    createMcpRequestHandler({ limiter, frontendUrl: frontendUrl || DEV_FRONTEND_URL })
  )
  return app
}
