import type { Request, RequestHandler, Response } from 'express'
import { McpServer, createMcpHandler } from '@modelcontextprotocol/server'
import type { CallToolResult, McpRequestContext } from '@modelcontextprotocol/server'
import { toNodeHandler } from '@modelcontextprotocol/node'
import { z } from 'zod'
import { parseFeedItemInput, saveFeedItemShape } from '../items/input.js'
import { saveFeedItem } from '../items/store.js'
import { listTypes } from '../items/read.js'
import { findDeleteMatches, trashItem, type DeleteTarget } from '../items/trash.js'
import { IMAGE_TYPES, MAX_IMAGE_BYTES } from '../images/check.js'
import { createUploadToken } from '../images/uploads.js'
import type { RateLimiter } from '../middleware/rateLimit.js'
import { uiGuideText } from './guide.js'

export const SERVER_INSTRUCTIONS =
  "pigeon stores feed items for the owner. Always include a ui layout with every save_feed_item; call get_ui_guide once before building one. Use only URLs you actually visited; leave url out when there is none, and never invent one. Never invent prices or past prices; use PriceHistory for price history. Save each item once with save_feed_item; saving again with the same dedupeKey updates it. Only delete an item with delete_feed_item when the owner asks you to; it goes to the Trash, where the owner can restore it. To show an image you have as a file, upload it with create_image_upload and use the returned url as the Image node's src, unchanged."

const NO_MATCH = { status: 'no_match', message: 'No item matched; nothing was deleted.' }

const deleteFeedItemShape = {
  title: saveFeedItemShape.title
    .optional()
    .describe('The title the item was saved with. Case and extra spaces don’t matter.'),
  type: saveFeedItemShape.type
    .optional()
    .describe('The item’s type, to narrow the match when the same title is used by several types.'),
  day: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
    .optional()
    .describe(
      'The item’s day in Tokyo, YYYY-MM-DD (its publishedAt date, or the day it was first saved). Leave it out to match any day.'
    ),
  dedupeKey: z
    .string()
    .min(1)
    .max(500)
    .optional()
    .describe(
      'The dedupeKey the item was saved with, exactly as save_feed_item or an ambiguous answer gave it (it may contain spaces). When given, it alone picks the item.'
    ),
}

export const MISSING_UI_HINT =
  'No layout sent; this item shows as plain text. Call get_ui_guide and save again with a ui.'

function text(value: string): CallToolResult {
  return { content: [{ type: 'text', text: value }] }
}

function toolError(message: string): CallToolResult {
  return { ...text(message), isError: true }
}

function limited<A>(
  limiter: RateLimiter,
  failure: string,
  run: (args: A) => Promise<CallToolResult>
): (args: A) => Promise<CallToolResult> {
  return async (args) => {
    const allowed = limiter.take()
    if (!allowed.ok) {
      return toolError(`Rate limit reached: try again in ${allowed.retryAfterSeconds} seconds`)
    }
    try {
      return await run(args)
    } catch (err) {
      console.error(failure, err instanceof Error ? err.message : err)
      return toolError('Internal error')
    }
  }
}

function requestOrigin(request: globalThis.Request | undefined): string | undefined {
  if (!request) return undefined
  const url = new URL(request.url)
  const forwarded = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
  const protocol = forwarded || url.protocol.slice(0, -1)
  const host = request.headers.get('host') || url.host
  return `${protocol}://${host}`
}

export function createPigeonMcpServer({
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

  server.registerTool(
    'save_feed_item',
    {
      description:
        'Save one item (news, research, a price drop, anything) to the owner’s pigeon feed. Always include a ui layout for how to show it; without one the item shows as plain text. Saving again with the same dedupeKey replaces the item.',
      inputSchema: z.object(saveFeedItemShape),
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    limited(limiter, 'Failed to save feed item', async (args) => {
      const parsed = parseFeedItemInput(args, now())
      if (!parsed.ok) return toolError(parsed.error)
      const { id, status } = await saveFeedItem(parsed.value, parsed.ui)
      return text(
        JSON.stringify({
          id,
          status,
          uiStatus: parsed.ui.status,
          ...(parsed.ui.status === 'invalid' && { uiIssues: parsed.ui.issues }),
          ...(parsed.ui.status === 'missing' && { hint: MISSING_UI_HINT }),
          url: `${frontendUrl}/items/${id}`,
        })
      )
    })
  )

  server.registerTool(
    'delete_feed_item',
    {
      description:
        'Move one item to the Trash. Only use it when the owner asks you to delete an item. Name it by dedupeKey, or by title with an optional type and day (without a day it matches the title on any day). If nothing matches, nothing is deleted. If several items match, nothing is deleted and the matches are listed so you can ask again with type, day or dedupeKey. The owner can restore it from the Trash.',
      inputSchema: z.object(deleteFeedItemShape),
      annotations: { destructiveHint: true, idempotentHint: false },
    },
    limited(limiter, 'Failed to delete feed item', async (args) => {
      let target: DeleteTarget
      if (args.dedupeKey) target = { dedupeKey: args.dedupeKey }
      else if (args.title) {
        target = {
          title: args.title,
          ...(args.type && { type: args.type }),
          ...(args.day && { day: args.day }),
        }
      } else return toolError('Give a title or a dedupeKey')
      const matches = await findDeleteMatches(target)
      if (matches.length > 1) {
        return text(
          JSON.stringify({
            status: 'ambiguous',
            message:
              'Several items matched; nothing was deleted. Ask again with type, day or dedupeKey.',
            matches: matches.map(({ title, type, day, dedupeKey }) => ({
              title,
              type,
              day,
              dedupeKey,
            })),
          })
        )
      }
      const [match] = matches
      if (!match || !(await trashItem(match.id, 'muse', now())))
        return text(JSON.stringify(NO_MATCH))
      return text(
        JSON.stringify({
          status: 'trashed',
          id: match.id,
          title: match.title,
          type: match.type,
          day: match.day,
          note: 'Moved to the Trash; the owner can restore it from there.',
        })
      )
    })
  )

  server.registerTool(
    'create_image_upload',
    {
      description:
        'Get a one-time link to upload an image (PNG, JPEG or WebP, at most 800 KB) that you have as a file. Within 10 minutes, PUT the raw file bytes to uploadUrl with the given Content-Type header (for example: curl -sS --fail -X PUT -H "Content-Type: image/webp" --data-binary @hero.webp "<uploadUrl>"). The PUT answers with { url, sha256, contentType, bytes, status }; use url unchanged as an Image node\'s src. Each link works once, even when the upload fails; a file over 800 KB gets 413, so compress it and ask for a new link.',
      inputSchema: z.object({
        contentType: z
          .enum(IMAGE_TYPES)
          .describe('The image type: image/png, image/jpeg or image/webp. It must match the file.'),
      }),
      annotations: { destructiveHint: false, idempotentHint: false },
    },
    limited(limiter, 'Failed to create an image upload', async ({ contentType }) => {
      if (!uploadOrigin) return toolError('Internal error')
      const { token, expiresAt } = await createUploadToken(contentType, now())
      return text(
        JSON.stringify({
          uploadUrl: `${uploadOrigin}/uploads/${token}`,
          method: 'PUT',
          headers: { 'Content-Type': contentType },
          maxBytes: MAX_IMAGE_BYTES,
          expiresAt: expiresAt.toISOString(),
        })
      )
    })
  )

  server.registerTool(
    'get_ui_guide',
    {
      description:
        'Read the rules for building a ui tree: allowed components, limits, examples and the item types already in use. Call it once before building a tree.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    limited(limiter, 'Failed to build the UI guide', async () => {
      const types = await listTypes()
      return text(uiGuideText(types.map((t) => t.type)))
    })
  )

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
