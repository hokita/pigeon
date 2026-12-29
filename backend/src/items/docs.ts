import { Timestamp, type DocumentData } from 'firebase-admin/firestore'
import { z } from 'zod'
import type { StoredUi, UiNode } from '../ui/validate.js'

export class StoredDocError extends Error {
  constructor(collection: string, issue: z.core.$ZodIssue) {
    super(
      `Stored ${collection} doc has a bad ${issue.path.map(String).join('.') || '(root)'}: ${issue.message}`
    )
  }
}

function parser<T>(collection: string, schema: z.ZodType<T>) {
  return (data: unknown): T => {
    const parsed = schema.safeParse(data)
    if (!parsed.success) throw new StoredDocError(collection, parsed.error.issues[0])
    return parsed.data
  }
}

const timestamp = z.instanceof(Timestamp)

const storedProductSchema = z.object({
  productId: z.string(),
  productKey: z.string().optional(),
  name: z.string(),
  url: z.string(),
  canonicalUrl: z.string(),
  price: z.number(),
  listPrice: z.number().optional(),
  imageUrl: z.string().optional(),
  retailer: z.string().optional(),
  observedAt: timestamp,
  change: z.object({ amount: z.number(), percent: z.number() }).optional(),
})

const itemSummaryDocSchema = z.object({
  type: z.string(),
  title: z.string(),
  summary: z.string(),
  products: z.array(storedProductSchema).default([]),
  publishedAt: timestamp.nullable().default(null),
  createdAt: timestamp,
  unread: z.boolean().default(false),
})

const itemDocSchema = itemSummaryDocSchema.extend({
  content: z.object({
    markdown: z.string(),
    sources: z.array(
      z.object({
        title: z.string(),
        url: z.string().optional(),
        publisher: z.string().optional(),
        publishedAt: z.string().optional(),
      })
    ),
  }),
  uiJson: z.string().nullable().default(null),
  uiStatus: z.enum(['valid', 'invalid', 'missing']),
  dedupeKey: z.string(),
  contentHash: z.string(),
  updatedAt: timestamp,
})

const trashDocSchema = itemDocSchema.extend({
  trashedAt: timestamp,
  trashedBy: z.enum(['owner', 'muse']),
})

const observationSchema = z.object({
  itemId: z.string(),
  price: z.number(),
  observedAt: timestamp,
  createdAt: timestamp,
  sourceUrl: z.string(),
})

const typeDocSchema = z.object({ type: z.string(), count: z.number(), lastItemAt: timestamp })

const uiChildSchema: z.ZodType<UiNode | string | number> = z.lazy(() =>
  z.union([uiNodeSchema, z.string(), z.number()])
)

const uiNodeSchema: z.ZodType<UiNode> = z.looseObject({
  $type: z.string(),
  children: z.union([uiChildSchema, z.array(uiChildSchema)]).optional(),
})

const storedUiSchema: z.ZodType<StoredUi> = z.object({
  schemaVersion: z.literal(1),
  root: uiNodeSchema,
})

export type StoredProduct = z.infer<typeof storedProductSchema>
export type ItemSummaryDoc = z.infer<typeof itemSummaryDocSchema>
export type ItemDoc = z.infer<typeof itemDocSchema>
export type TrashDoc = z.infer<typeof trashDocSchema>
export type Observation = z.infer<typeof observationSchema>

export const parseItemSummaryDoc: (data: DocumentData) => ItemSummaryDoc = parser(
  'items',
  itemSummaryDocSchema
)
export const parseItemDoc: (data: DocumentData) => ItemDoc = parser('items', itemDocSchema)
export const parseTrashDoc: (data: DocumentData) => TrashDoc = parser('trash', trashDocSchema)
export const parseObservation: (data: DocumentData) => Observation = parser(
  'observations',
  observationSchema
)
export const parseTypeDoc = parser('types', typeDocSchema)

const parseUi = parser('items uiJson', storedUiSchema)

export function parseStoredUi(json: string): StoredUi {
  return parseUi(JSON.parse(json))
}
