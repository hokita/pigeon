import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const config = JSON.parse(
  readFileSync(new URL('../../../firestore.indexes.json', import.meta.url), 'utf8')
)

const itemsIndex = (fields: [string, 'ASCENDING' | 'DESCENDING'][]) => ({
  collectionGroup: 'items',
  queryScope: 'COLLECTION',
  fields: fields.map(([fieldPath, order]) => ({ fieldPath, order })),
})

describe('firestore.indexes.json', () => {
  it('has an index for the unread feed query', () => {
    expect(config.indexes).toContainEqual(
      itemsIndex([
        ['unread', 'ASCENDING'],
        ['createdAt', 'DESCENDING'],
        ['__name__', 'DESCENDING'],
      ])
    )
  })

  it('has an index for the unread feed query filtered by type', () => {
    expect(config.indexes).toContainEqual(
      itemsIndex([
        ['type', 'ASCENDING'],
        ['unread', 'ASCENDING'],
        ['createdAt', 'DESCENDING'],
        ['__name__', 'DESCENDING'],
      ])
    )
  })
})
