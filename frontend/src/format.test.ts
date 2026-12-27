import { describe, it, expect } from 'vitest'
import { formatDate, formatPrice, formatRowDate, shortDate, typeLabel } from './format'

describe('format', () => {
  it('typeLabel turns an item type slug into a sentence-case label', () => {
    expect(typeLabel('news')).toBe('News')
    expect(typeLabel('price-watch')).toBe('Price watch')
    expect(typeLabel('deal_alert')).toBe('Deal alert')
  })

  it('formatPrice(32800) is ￥32,800', () => {
    expect(formatPrice(32800)).toBe(
      new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'JPY' }).format(32800)
    )
    expect(formatPrice(32800)).toContain('32,800')
  })

  it('formatDate uses Asia/Tokyo', () => {
    expect(formatDate('2026-11-15T00:00:00.000Z')).toBe('2026/11/15 09:00')
    expect(formatDate('2026-11-14T16:30:00.000Z')).toBe('2026/11/15 01:30')
  })

  it('shortDate is month/day in Tokyo', () => {
    expect(shortDate('2026-11-14T16:30:00.000Z')).toBe('11/15')
  })

  it('formatRowDate is the short Tokyo date, with the year only when it is not this year', () => {
    const now = new Date('2026-12-28T00:00:00Z')
    expect(formatRowDate('2026-12-27T08:17:00Z', now)).toBe('Dec 27')
    expect(formatRowDate('2025-11-15T00:00:00Z', now)).toBe('Nov 15, 2025')
  })

  it('formatRowDate compares years in Tokyo, not UTC', () => {
    expect(formatRowDate('2026-12-31T15:30:00Z', new Date('2026-12-31T16:00:00Z'))).toBe('Jan 1')
    expect(formatRowDate('2026-12-31T14:00:00Z', new Date('2026-12-31T16:00:00Z'))).toBe(
      'Dec 31, 2026'
    )
  })
})
