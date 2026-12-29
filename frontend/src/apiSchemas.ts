import { z } from 'zod'

const priceChangeSchema = z.object({ amount: z.number(), percent: z.number() })

export const pricePointSchema = z.object({ observedAt: z.string(), price: z.number() })

export const feedItemSummarySchema = z.object({
  id: z.string(),
  type: z.string(),
  title: z.string(),
  summary: z.string(),
  createdAt: z.string(),
  publishedAt: z.string().nullable(),
  unread: z.boolean(),
  products: z.array(
    z.object({ name: z.string(), price: z.number(), change: priceChangeSchema.optional() })
  ),
  snippet: z.string().optional(),
})

export const feedProductSchema = z.object({
  productId: z.string(),
  productKey: z.string().optional(),
  name: z.string(),
  url: z.string(),
  canonicalUrl: z.string(),
  price: z.number(),
  listPrice: z.number().optional(),
  imageUrl: z.string().optional(),
  retailer: z.string().optional(),
  observedAt: z.string(),
  change: priceChangeSchema.optional(),
})

export const feedSourceSchema = z.object({
  title: z.string(),
  url: z.string().optional(),
  publisher: z.string().optional(),
  publishedAt: z.string().optional(),
})

export const feedItemDetailSchema = feedItemSummarySchema.omit({ products: true }).extend({
  updatedAt: z.string(),
  content: z.object({ markdown: z.string(), sources: z.array(feedSourceSchema) }),
  ui: z.object({ schemaVersion: z.number(), root: z.unknown() }).nullable(),
  uiStatus: z.enum(['valid', 'invalid', 'missing']),
  products: z.array(feedProductSchema),
})

export const itemResponseSchema = z.object({
  item: feedItemDetailSchema,
  priceHistories: z.record(z.string(), z.array(pricePointSchema)),
})

export const itemTypeSchema = z.object({
  type: z.string(),
  count: z.number(),
  lastItemAt: z.string(),
})

export const trashItemSchema = z.object({
  id: z.string(),
  type: z.string(),
  title: z.string(),
  trashedAt: z.string(),
  trashedBy: z.enum(['owner', 'muse']),
})

export const feedPageSchema = z.object({
  items: z.array(feedItemSummarySchema),
  nextCursor: z.string().nullable(),
  scanned: z.number().optional(),
})

export const typesSchema = z.object({ types: z.array(itemTypeSchema) })

export const trashListSchema = z.object({ items: z.array(trashItemSchema) })
