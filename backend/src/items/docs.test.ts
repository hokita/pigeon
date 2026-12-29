import { describe, it, expect } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'
import {
  parseItemDoc,
  parseItemSummaryDoc,
  parseObservation,
  parseStoredUi,
  parseTrashDoc,
  parseTypeDoc,
  StoredDocError,
} from './docs.js'

const at = Timestamp.fromDate(new Date('2026-11-15T00:00:00.000Z'))
const ui = { schemaVersion: 1, root: { $type: 'Col', children: [{ $type: 'Text', value: 'Hi' }] } }

const product = {
  productId: 'p_1',
  productKey: 'sku:wh-2000',
  name: 'WH-2000',
  url: 'https://shop.example.com/a',
  canonicalUrl: 'https://shop.example.com/a',
  price: 29800,
  observedAt: at,
  change: { amount: -3200, percent: -9.7 },
}

const saved = {
  uiJson: JSON.stringify(ui),
  type: 'price-watch',
  title: 'Headphones dropped',
  titleKey: 'headphones dropped',
  summary: 'Down 10%.',
  content: {
    markdown: 'Write-up',
    sources: [{ title: 'Shop', url: 'https://shop.example.com/a' }],
  },
  products: [product],
  uiStatus: 'valid',
  uiSchemaVersion: 1,
  dedupeKey: 'price-watch:headphones dropped:2026-11-15',
  contentHash: 'abc',
  publishedAt: at,
  createdAt: at,
  updatedAt: at,
  origin: 'mcp',
  unread: true,
}

describe('stored document parsers', () => {
  it('parses an item doc as save writes it', () => {
    expect(parseItemDoc(saved)).toEqual({
      type: 'price-watch',
      title: 'Headphones dropped',
      summary: 'Down 10%.',
      content: saved.content,
      products: [product],
      uiJson: saved.uiJson,
      uiStatus: 'valid',
      dedupeKey: saved.dedupeKey,
      contentHash: 'abc',
      publishedAt: at,
      createdAt: at,
      updatedAt: at,
      unread: true,
    })
  })

  it('legacy shapes: an item doc without products, unread, publishedAt or uiJson gets the defaults read.ts used', () => {
    const added = ['products', 'unread', 'publishedAt', 'uiJson']
    const legacy = Object.fromEntries(Object.entries(saved).filter(([key]) => !added.includes(key)))
    expect(parseItemDoc(legacy)).toMatchObject({
      products: [],
      unread: false,
      publishedAt: null,
      uiJson: null,
    })
  })

  it('a feed summary needs only the fields the feed shows', () => {
    const shown = { type: 'news', title: 'T', summary: 'S', createdAt: at }
    expect(parseItemSummaryDoc(shown)).toEqual({
      ...shown,
      products: [],
      publishedAt: null,
      unread: false,
    })
    expect(() => parseItemDoc(shown)).toThrow(StoredDocError)
  })

  it('an item doc whose createdAt is not a Timestamp throws StoredDocError naming createdAt', () => {
    expect(() => parseItemDoc({ ...saved, createdAt: '2026-11-15' })).toThrow(StoredDocError)
    expect(() => parseItemDoc({ ...saved, createdAt: '2026-11-15' })).toThrow(/items.*createdAt/)
  })

  it('an observation whose observedAt is not a Timestamp throws StoredDocError naming observedAt', () => {
    const observation = { itemId: 'i_1', price: 100, observedAt: at, createdAt: at, sourceUrl: 'u' }
    expect(parseObservation(observation)).toEqual(observation)
    expect(() => parseObservation({ ...observation, observedAt: 1 })).toThrow(
      /observations.*observedAt/
    )
  })

  it('parses a trash doc with who trashed it and when', () => {
    expect(parseTrashDoc({ ...saved, trashedAt: at, trashedBy: 'muse' })).toMatchObject({
      title: 'Headphones dropped',
      trashedAt: at,
      trashedBy: 'muse',
    })
    expect(() => parseTrashDoc({ ...saved, trashedAt: at, trashedBy: 'cat' })).toThrow(
      /trash.*trashedBy/
    )
  })

  it('parses a type doc', () => {
    expect(parseTypeDoc({ type: 'news', count: 2, lastItemAt: at })).toEqual({
      type: 'news',
      count: 2,
      lastItemAt: at,
    })
    expect(() => parseTypeDoc({ type: 'news', lastItemAt: at })).toThrow(/types.*count/)
  })

  it('parseStoredUi reads back what save stored', () => {
    expect(parseStoredUi(JSON.stringify(ui))).toEqual(ui)
  })

  it('parseStoredUi rejects JSON that is not { schemaVersion, root }', () => {
    expect(() => parseStoredUi(JSON.stringify({ root: ui.root }))).toThrow(StoredDocError)
    expect(() => parseStoredUi(JSON.stringify({ schemaVersion: 1, root: { value: 'x' } }))).toThrow(
      /root/
    )
  })
})
