import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { parseFeedItemInput, saveFeedItemShape } from '../../items/input.js'
import { saveFeedItem } from '../../items/store.js'
import { limited, text, toolError, type ToolDeps } from './result.js'

export const MISSING_UI_HINT =
  'No layout sent; this item shows as plain text. Call get_ui_guide and save again with a ui.'

export function registerSaveFeedItem(server: McpServer, { limiter, frontendUrl, now }: ToolDeps) {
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
}
