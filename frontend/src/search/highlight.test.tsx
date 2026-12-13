import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { Highlight } from './highlight'
import { fold, highlightRanges } from './text'

describe('fold', () => {
  it('matches the backend rules', () => {
    expect(fold('ＷＨ－２０００ Ｈｅａｄｐｈｏｎｅｓ')).toBe('wh-2000 headphones')
    expect(fold('ﾍｯﾄﾞﾎﾝ')).toBe('ヘッドホン')
    expect(fold('a　 b\n c')).toBe('a b c')
  })
})

describe('highlightRanges', () => {
  it('finds every occurrence regardless of case', () => {
    expect(highlightRanges('Lumen-7 and lumen', 'LUMEN')).toEqual([
      [0, 5],
      [12, 17],
    ])
  })

  it('folds full-width query terms', () => {
    expect(highlightRanges('WH-2000 が値下げ', 'ｗｈ－２０００ 値下げ')).toEqual([
      [0, 7],
      [9, 12],
    ])
  })

  it('maps a half-width kana match back without splitting a voiced mark', () => {
    expect(highlightRanges('ﾍｯﾄﾞﾎﾝ', 'ヘッドホン')).toEqual([[0, 6]])
    expect(highlightRanges('ﾍｯﾄﾞﾎﾝ', 'ド')).toEqual([[2, 4]])
  })

  it('keeps a base character together with a following combining mark', () => {
    expect(highlightRanges('Cafe\u0301 menu', 'café')).toEqual([[0, 5]])
  })

  it('merges overlapping ranges', () => {
    expect(highlightRanges('abcde', 'abc bcd')).toEqual([[0, 4]])
  })

  it('is empty for an empty query', () => {
    expect(highlightRanges('abc', '  ')).toEqual([])
  })

  it('keeps an astral character whole', () => {
    expect(highlightRanges('😀 lumen', 'lumen')).toEqual([[3, 8]])
  })
})

describe('Highlight', () => {
  it('marks every match', () => {
    const { container } = render(<Highlight text="Lumen and lumen" q="lumen" />)
    expect([...container.querySelectorAll('mark')].map((m) => m.textContent)).toEqual([
      'Lumen',
      'lumen',
    ])
    expect(container.textContent).toBe('Lumen and lumen')
  })

  it('renders plain text without a query', () => {
    const { container } = render(<Highlight text="Small Lumen" q="" />)
    expect(container.querySelector('mark')).toBeNull()
    expect(container.textContent).toBe('Small Lumen')
  })
})
