import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { saveFeedItemShape } from '../../items/input.js'
import {
  findDeleteMatches,
  trashItem,
  type DeleteMatch,
  type DeleteTarget,
} from '../../items/trash.js'
import { limited, text, toolError, type ToolDeps } from './result.js'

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

type DeleteArgs = { title?: string; type?: string; day?: string; dedupeKey?: string }

function targetOf(args: DeleteArgs): DeleteTarget | null {
  if (args.dedupeKey) return { dedupeKey: args.dedupeKey }
  if (!args.title) return null
  return {
    title: args.title,
    ...(args.type && { type: args.type }),
    ...(args.day && { day: args.day }),
  }
}

const ambiguous = (matches: DeleteMatch[]) =>
  text(
    JSON.stringify({
      status: 'ambiguous',
      message: 'Several items matched; nothing was deleted. Ask again with type, day or dedupeKey.',
      matches: matches.map(({ title, type, day, dedupeKey }) => ({ title, type, day, dedupeKey })),
    })
  )

const trashed = (match: DeleteMatch) =>
  text(
    JSON.stringify({
      status: 'trashed',
      id: match.id,
      title: match.title,
      type: match.type,
      day: match.day,
      note: 'Moved to the Trash; the owner can restore it from there.',
    })
  )

export function registerDeleteFeedItem(server: McpServer, { limiter, now }: ToolDeps) {
  server.registerTool(
    'delete_feed_item',
    {
      description:
        'Move one item to the Trash. Only use it when the owner asks you to delete an item. Name it by dedupeKey, or by title with an optional type and day (without a day it matches the title on any day). If nothing matches, nothing is deleted. If several items match, nothing is deleted and the matches are listed so you can ask again with type, day or dedupeKey. The owner can restore it from the Trash.',
      inputSchema: z.object(deleteFeedItemShape),
      annotations: { destructiveHint: true, idempotentHint: false },
    },
    limited(limiter, 'Failed to delete feed item', async (args) => {
      const target = targetOf(args)
      if (!target) return toolError('Give a title or a dedupeKey')
      const matches = await findDeleteMatches(target)
      if (matches.length > 1) return ambiguous(matches)
      const [match] = matches
      if (!match || !(await trashItem(match.id, 'muse', now())))
        return text(JSON.stringify(NO_MATCH))
      return trashed(match)
    })
  )
}
