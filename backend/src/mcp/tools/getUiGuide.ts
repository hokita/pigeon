import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { listTypes } from '../../items/read.js'
import { uiGuideText } from '../guide.js'
import { limited, text, type ToolDeps } from './result.js'

export function registerGetUiGuide(server: McpServer, { limiter }: ToolDeps) {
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
}
