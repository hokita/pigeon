import { describe, it, expect } from 'vitest'
import { z } from 'zod'
import { GUIDE_EXAMPLES, uiGuideText } from './guide.js'
import { validateUiTree } from '../ui/validate.js'
import { loadFixture } from '../testing/fixtures.js'

type Node = { _type: string; children?: unknown; [key: string]: unknown }

const examples = Object.entries(GUIDE_EXAMPLES)

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && '_type' in value && typeof value._type === 'string'

function childrenOf(node: Node): Node[] {
  const c = node.children
  return (Array.isArray(c) ? c : [c]).filter(isNode)
}

function findNode(list: Node[], matches: (n: Node) => boolean): Node {
  const found = list.find(matches)
  if (!found) throw new Error('No matching node')
  return found
}

const strings = z.array(z.string())

function nodes(node: Node): Node[] {
  return [node, ...childrenOf(node).flatMap(nodes)]
}

function rootOf(tree: { root: unknown }): Node {
  if (!isNode(tree.root)) throw new Error('Root is not a node')
  return tree.root
}

describe('get_ui_guide examples', () => {
  it.each(examples)('the %s example is a valid tree', (_name, tree) => {
    expect(validateUiTree(tree)).toMatchObject({ ok: true })
  })

  it.each(examples)('the %s example does not open with a Header', (_name, tree) => {
    expect(childrenOf(rootOf(tree))[0]._type).not.toBe('Header')
    expect(nodes(rootOf(tree)).filter((n) => n._type === 'Header')).toEqual([])
  })

  it.each(examples)('the %s example has no inline source lines', (_name, tree) => {
    expect(JSON.stringify(tree)).not.toMatch(/出典/)
  })

  it.each(examples)('the %s example does not repeat a tab name inside the tab', (_name, tree) => {
    for (const tabs of nodes(rootOf(tree)).filter((n) => n._type === 'Tabs')) {
      const names = strings.parse(tabs.tabs)
      childrenOf(tabs).forEach((child, i) => {
        for (const n of nodes(child)) {
          expect(n._type === 'Header' && n.text === names[i]).toBe(false)
          expect(n._type === 'Card' && n.title === names[i]).toBe(false)
        }
      })
    }
  })

  it.each(examples)('the %s example makes no price-history claim in text', (_name, tree) => {
    expect(JSON.stringify(tree)).not.toMatch(/lowest|highest|recorded price|all-time/i)
  })

  it('the digest example has the digest shape', () => {
    const root = rootOf(GUIDE_EXAMPLES.digest)
    const top = childrenOf(root)
    const table = findNode(top, (n) => n._type === 'Table')
    const tabs = findNode(top, (n) => n._type === 'Tabs')
    const labels = z
      .array(z.object({ label: z.string() }))
      .parse(table.columns)
      .map((c) => c.label)
    expect(labels).toEqual(expect.arrayContaining(['Category', 'Subject', 'Date', 'Point']))
    expect(z.array(z.unknown()).parse(table.rows).length).toBe(strings.parse(tabs.tabs).length)
    expect(childrenOf(tabs).every((c) => c._type === 'Card')).toBe(true)
    expect(top.some((n) => n._type === 'Timeline')).toBe(true)
    expect(top.some((n) => n._type === 'Alert' && n.tone === 'warning')).toBe(true)
    const take = findNode(top, (n) => n._type === 'Alert' && n.title === "Muse's take")
    expect(z.string().parse(take.description).length).toBeGreaterThanOrEqual(80)
    expect(nodes(root).some((n) => n._type === 'Fact')).toBe(true)
  })

  it('the guide lists the layout rules', () => {
    const guide = uiGuideText([])
    expect(guide).toContain("Don't start the layout with a Header that repeats the title")
    expect(guide).toContain('（出典：…）')
    expect(guide).toContain("Don't repeat a tab's name as a heading inside it")
    expect(guide).toContain("- Don't add a Badge that restates a Fact's delta or the title.")
    expect(guide).toContain('Always send ui.')
    expect(guide).toContain(
      'Only delete an item with delete_feed_item when the owner asks you to; it goes to the Trash, where the owner can restore it.'
    )
    expect(guide).toContain('### digest')
    expect(guide).toContain(
      "To show an image you have as a file, upload it with create_image_upload and use the returned url as the Image node's src, unchanged."
    )
  })

  it('says PriceHistory already shows the name, shop, price and change', () => {
    const guide = uiGuideText([])
    expect(guide).toContain(
      "- PriceHistory already shows the product's name, shop, current price and change since the previous check; don't repeat them in a Table or Facts."
    )
    expect(guide).toContain(
      "- PriceHistory: The product's name, shop link, current price and change since the previous check, above a line chart of its price history"
    )
  })

  it('the priceWatch example leaves name, price and change to PriceHistory', () => {
    const all = nodes(rootOf(GUIDE_EXAMPLES.priceWatch))
    expect(all.some((n) => n._type === 'PriceHistory')).toBe(true)
    expect(all.filter((n) => n._type === 'Table' || n._type === 'Fact')).toEqual([])
  })

  it('leaves refused types out of the types in use', () => {
    expect(uiGuideText(['news', 'note', 'research', 'misc'])).toContain(
      '- Item types already in use: news, research.'
    )
  })

  it('prints none yet when only refused types exist', () => {
    expect(uiGuideText(['note'])).toContain('- Item types already in use: (none yet).')
  })

  it('asks for a specific type', () => {
    expect(uiGuideText([])).toContain(
      '- Pick a type for what the item is about (dev, health, news, price-watch, research, …); catch-all types like note, other, misc, memo and general are refused.'
    )
  })

  it('no longer calls sourceless items notes', () => {
    const guide = uiGuideText([])
    expect(guide).toContain('your own findings and summaries can have none')
    expect(guide).not.toContain('your own notes')
  })
})

describe('the sample items follow the guide', () => {
  it.each(['sample-news', 'sample-research', 'sample-price-drop'] as const)(
    '%s does not open its layout with a Header',
    (name) => {
      expect(childrenOf(rootOf(loadFixture(name).ui))[0]._type).not.toBe('Header')
    }
  )
})

describe('the sample price-drop item follows the guide', () => {
  const root = rootOf(loadFixture('sample-price-drop').ui)

  it('has no Citation nodes, since the page lists content.sources', () => {
    expect(nodes(root).filter((n) => n._type === 'Citation')).toEqual([])
  })

  it('has no Badge restating the price delta', () => {
    expect(nodes(root).filter((n) => n._type === 'Badge')).toEqual([])
  })

  it('leaves name, price and change to PriceHistory instead of a Table or Facts', () => {
    expect(nodes(root).some((n) => n._type === 'PriceHistory')).toBe(true)
    expect(nodes(root).filter((n) => n._type === 'Table' || n._type === 'Fact')).toEqual([])
  })
})
