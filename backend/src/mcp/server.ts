import type { Request, RequestHandler, Response } from 'express'
import { McpServer, createMcpHandler } from '@modelcontextprotocol/server'
import type { McpRequestContext } from '@modelcontextprotocol/server'
import { toNodeHandler } from '@modelcontextprotocol/node'
import type { RateLimiter } from '../middleware/rateLimit.js'
import { registerCreateImageUpload } from './tools/createImageUpload.js'
import { registerDeleteFeedItem } from './tools/deleteFeedItem.js'
import { registerGetUiGuide } from './tools/getUiGuide.js'
import { registerSaveFeedItem } from './tools/saveFeedItem.js'

export const SERVER_INSTRUCTIONS =
  "pigeon stores feed items for the owner. Always include a ui layout with every save_feed_item; call get_ui_guide once before building one. Use only URLs you actually visited; leave url out when there is none, and never invent one. Never invent prices or past prices; use PriceHistory for price history. Save each item once with save_feed_item; saving again with the same dedupeKey updates it. Only delete an item with delete_feed_item when the owner asks you to; it goes to the Trash, where the owner can restore it. To show an image you have as a file, upload it with create_image_upload and use the returned url as the Image node's src, unchanged."

function requestOrigin(request: globalThis.Request | undefined): string | undefined {
  if (!request) return undefined
  const url = new URL(request.url)
  const forwarded = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
  const protocol = forwarded || url.protocol.slice(0, -1)
  const host = request.headers.get('host') || url.host
  return `${protocol}://${host}`
}

function createPigeonMcpServer({
  limiter,
  frontendUrl,
  uploadOrigin,
  now = () => new Date(),
}: {
  limiter: RateLimiter
  frontendUrl: string
  uploadOrigin?: string
  now?: () => Date
}): McpServer {
  const server = new McpServer(
    { name: 'pigeon', version: '1.0.0' },
    { instructions: SERVER_INSTRUCTIONS }
  )

  const deps = { limiter, frontendUrl, uploadOrigin, now }
  registerSaveFeedItem(server, deps)
  registerDeleteFeedItem(server, deps)
  registerCreateImageUpload(server, deps)
  registerGetUiGuide(server, deps)
  return server
}

function logMcpError(err: Error) {
  console.error('MCP request failed:', err.message)
}

export function createMcpRequestHandler({
  limiter,
  frontendUrl,
}: {
  limiter: RateLimiter
  frontendUrl: string
}): RequestHandler {
  const factory = ({ requestInfo }: McpRequestContext) => {
    const server = createPigeonMcpServer({
      limiter,
      frontendUrl,
      uploadOrigin: requestOrigin(requestInfo),
    })
    server.server.onerror = logMcpError
    return server
  }
  const handle = toNodeHandler(createMcpHandler(factory, { onerror: logMcpError }), {
    onerror: logMcpError,
  })
  return (req: Request, res: Response) => {
    void handle(req, res, req.body)
  }
}
