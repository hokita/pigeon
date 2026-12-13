import { describe, it, expect } from 'vitest'
import { fold, matchesAll, parseQuery, searchableText, snippetFor } from './search.js'
import { loadFixture } from '../testing/fixtures.js'

function storedNews() {
  const raw = loadFixture('sample-news')
  return {
    title: raw.title,
    summary: raw.summary,
    content: raw.content,
    products: [],
    uiJson: JSON.stringify(raw.ui),
  }
}

function storedWith(root: unknown, markdown = 'Plain write-up.') {
  return {
    title: 'A title',
    summary: 'A summary.',
    content: { markdown, sources: [] },
    products: [],
    uiJson: JSON.stringify({ schemaVersion: 1, root }),
  }
}

describe('fold', () => {
  it('turns full-width Latin and digits into lowercase ASCII', () => {
    expect(fold('ＷＨ－２０００ Ｈｅａｄｐｈｏｎｅｓ')).toBe('wh-2000 headphones')
  })

  it('turns half-width kana into full-width kana', () => {
    expect(fold('ﾍｯﾄﾞﾎﾝ')).toBe('ヘッドホン')
  })

  it('collapses runs of whitespace, including the ideographic space', () => {
    expect(fold('a　 b\n c')).toBe('a b c')
  })
})

describe('parseQuery', () => {
  it('trims, folds and splits into terms', () => {
    expect(parseQuery('  Lumen  7 ')).toEqual(['lumen', '7'])
  })

  it('splits on the ideographic space', () => {
    expect(parseQuery('値下げ　ＷＨ')).toEqual(['値下げ', 'wh'])
  })

  it.each([[''], ['   '], ['x'.repeat(101)], ['a b c d e f'], [42], [['a']], [undefined]])(
    'rejects %j',
    (raw) => {
      expect(parseQuery(raw)).toBeNull()
    }
  )

  it('accepts exactly 100 characters and 5 terms', () => {
    expect(parseQuery('x'.repeat(100))).toEqual(['x'.repeat(100)])
    expect(parseQuery('a b c d e')).toEqual(['a', 'b', 'c', 'd', 'e'])
  })
})

describe('searchableText', () => {
  it('puts title and summary in head', () => {
    expect(searchableText(storedNews()).head).toContain('small models close the gap')
  })

  it('puts Markdown, tree text and source publishers in body', () => {
    const { body } = searchableText(storedNews())
    expect(body).toContain('kestrel mini')
    expect(body).toContain('first community benchmarks')
    expect(body).toContain('northwind labs')
  })

  it('leaves URLs out of body', () => {
    const { body } = searchableText(storedNews())
    expect(body).not.toContain('https://')
    expect(body).not.toContain('northwind.example.com')
    expect(body).not.toContain('images.example.com')
  })

  it('reads Markdown only when there is no tree', () => {
    const doc = { ...storedWith(null, 'Only **this** text.'), uiJson: null }
    expect(searchableText(doc).body).toContain('only this text.')
  })

  it('finds a Fact value and skips an Image src', () => {
    const root = {
      _type: 'Col',
      children: [
        { _type: 'Fact', label: 'Context', value: '128k tokens' },
        { _type: 'Image', src: 'https://img.example.com/x.png', alt: 'A chip' },
      ],
    }
    const { body } = searchableText(storedWith(root))
    expect(body).toContain('128k tokens')
    expect(body).toContain('a chip')
    expect(body).not.toContain('img.example.com')
  })

  it('drops Markdown link targets and bare URLs but keeps link text', () => {
    const doc = storedWith(
      null,
      'See [the post](https://blog.example.com/a) or https://x.example.org/b'
    )
    const { body } = searchableText({ ...doc, uiJson: null })
    expect(body).toContain('the post')
    expect(body).not.toContain('blog.example.com')
    expect(body).not.toContain('x.example.org')
  })

  it('includes product names and retailers', () => {
    const doc = {
      ...storedWith(null),
      uiJson: null,
      products: [{ name: 'WH-2000', retailer: 'Shop A', url: 'https://shop.example.com/p' }],
    }
    const { body } = searchableText(doc)
    expect(body).toContain('wh-2000')
    expect(body).toContain('shop a')
    expect(body).not.toContain('shop.example.com')
  })
})

describe('matchesAll', () => {
  const text = { head: 'small models', body: 'kestrel mini' }

  it('is true when every term is in head or body', () => {
    expect(matchesAll(text, ['small', 'kestrel'])).toBe(true)
  })

  it('is false when one term is missing', () => {
    expect(matchesAll(text, ['small', 'orbit'])).toBe(false)
  })
})

describe('snippetFor', () => {
  it('returns plain text around a match that is only in the write-up', () => {
    const doc = storedWith(
      null,
      'Intro paragraph that goes on for a while before the point. The **Kestrel Mini** runs offline on phones, see [notes](https://n.example.com).'
    )
    const snippet = snippetFor({ ...doc, uiJson: null }, ['kestrel'])
    expect(snippet).toBeDefined()
    expect(snippet!.length).toBeLessThanOrEqual(120)
    expect(snippet).toContain('Kestrel Mini')
    expect(snippet).not.toContain('**')
    expect(snippet).not.toContain('](')
  })

  it('is undefined when a term is in the title or summary', () => {
    expect(snippetFor(storedNews(), ['lumen'])).toBeUndefined()
  })
})
