import type { z } from 'zod'
import type {
  feedItemDetailSchema,
  feedItemSummarySchema,
  feedProductSchema,
  feedSourceSchema,
  itemResponseSchema,
  itemTypeSchema,
  pricePointSchema,
  trashItemSchema,
} from './apiSchemas'

export type PricePoint = z.infer<typeof pricePointSchema>
export type FeedItemSummary = z.infer<typeof feedItemSummarySchema>
export type FeedProduct = z.infer<typeof feedProductSchema>
export type FeedSource = z.infer<typeof feedSourceSchema>
export type FeedItemDetail = z.infer<typeof feedItemDetailSchema>
export type ItemResponse = z.infer<typeof itemResponseSchema>
export type ItemType = z.infer<typeof itemTypeSchema>
export type TrashItem = z.infer<typeof trashItemSchema>
