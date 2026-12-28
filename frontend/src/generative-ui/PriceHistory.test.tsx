import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { renderGenerativeUI } from '@assistant-ui/generative-ui/react'
import { renderLibrary } from './renderLibrary'
import { PriceHistoryContext } from './priceHistoryContext'
import type { FeedProduct, PricePoint } from '../types'

const product: FeedProduct = {
  productId: 'p_a',
  productKey: 'sku:wh',
  name: 'WH-2000',
  url: 'https://shop.example.com/p/wh?utm_source=x',
  canonicalUrl: 'https://shop.example.com/p/wh',
  price: 32800,
  observedAt: '2026-11-03T00:00:00.000Z',
}
const points: PricePoint[] = [
  { observedAt: '2026-11-01T00:00:00.000Z', price: 39600 },
  { observedAt: '2026-11-02T00:00:00.000Z', price: 35000 },
  { observedAt: '2026-11-03T00:00:00.000Z', price: 32800 },
]

function show(node: unknown, history: PricePoint[] = points, over: Partial<FeedProduct> = {}) {
  return render(
    <PriceHistoryContext
      value={{ products: [{ ...product, ...over }], priceHistories: { p_a: history } }}
    >
      {renderGenerativeUI(node, renderLibrary)}
    </PriceHistoryContext>
  )
}

describe('PriceHistory', () => {
  it('PriceHistory draws a line chart from recorded points, ignoring tree data', () => {
    const { container } = show({ $type: 'PriceHistory', product: 'sku:wh' })
    expect(container.querySelector('svg[data-aui="chart"]')).not.toBeNull()
    const caption = container.querySelector('figcaption')!.textContent!
    expect(caption).toBe('3 price checks recorded by pigeon')
  })

  it('labels the y-axis from the observed price range so a drop is visible', () => {
    const { container } = show({ $type: 'PriceHistory', product: 'sku:wh' })
    const ticks = [...container.querySelectorAll('[data-aui="chart-ticks"] > *')].map(
      (t) => t.textContent
    )
    expect(ticks[0]).toBe('￥40,000')
    expect(ticks.at(-1)).toBe('￥32,000')
    expect(container.querySelector('svg[data-aui="chart"]')!.getAttribute('aria-label')).toBe(
      'Price from ￥39,600 on 11/1 to ￥32,800 on 11/3'
    )
  })

  it('names the product and its current price above the chart', () => {
    show({ $type: 'PriceHistory', product: 'sku:wh' })
    expect(screen.getByTestId('price-product')).toHaveTextContent('WH-2000')
    expect(screen.getByTestId('price-now')).toHaveTextContent('￥32,800')
  })

  it('uses the title prop as the product name', () => {
    show({ $type: 'PriceHistory', product: 'sku:wh', title: 'Headphones' })
    expect(screen.getByTestId('price-product')).toHaveTextContent('Headphones')
  })

  it('a drop says how much from the previous price, in green', () => {
    show({ $type: 'PriceHistory', product: 'sku:wh' }, points, {
      change: { amount: -6800, percent: -17.2 },
    })
    const change = screen.getByTestId('price-change')
    expect(change).toHaveTextContent(/^−17\.2% from ￥39,600$/)
    expect(change.className).toContain('text-green-700')
  })

  it('a rise says how much from the previous price, in red', () => {
    show({ $type: 'PriceHistory', product: 'sku:wh' }, points, {
      change: { amount: 2000, percent: 6.5 },
    })
    const change = screen.getByTestId('price-change')
    expect(change).toHaveTextContent(/^\+6\.5% from ￥30,800$/)
    expect(change.className).toContain('text-red-700')
  })

  it('an unchanged price says No change', () => {
    show({ $type: 'PriceHistory', product: 'sku:wh' }, points, {
      change: { amount: 0, percent: 0 },
    })
    expect(screen.getByTestId('price-change')).toHaveTextContent(/^No change$/)
  })

  it('a product seen for the first time has no change line', () => {
    show({ $type: 'PriceHistory', product: 'sku:wh' })
    expect(screen.queryByTestId('price-change')).toBeNull()
  })

  it('links the shop by its name to the product page', () => {
    show({ $type: 'PriceHistory', product: 'sku:wh' }, points, { retailer: 'Shop Example' })
    const link = screen.getByRole('link', { name: 'Shop Example' })
    expect(link).toHaveAttribute('href', 'https://shop.example.com/p/wh?utm_source=x')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow')
  })

  it('shows no shop line without a retailer', () => {
    show({ $type: 'PriceHistory', product: 'sku:wh' })
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.queryByTestId('price-shop')).toBeNull()
  })

  it('names the shop without a link when the product url is unsafe', () => {
    show({ $type: 'PriceHistory', product: 'sku:wh' }, points, {
      retailer: 'Shop Example',
      url: 'javascript:alert(1)',
    })
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByTestId('price-shop')).toHaveTextContent('Shop Example')
  })

  it('PriceHistory matches by productKey, and matches a url with tracking params', () => {
    expect(
      show({ $type: 'PriceHistory', product: 'sku:wh' }).container.querySelector('figure')
    ).not.toBeNull()
    const byUrl = show({
      $type: 'PriceHistory',
      product: 'https://www.shop.example.com/p/wh?fbclid=1',
    })
    expect(byUrl.container.querySelector('figure')).not.toBeNull()
  })

  it('PriceHistory with one point shows First price check', () => {
    const { container } = show({ $type: 'PriceHistory', product: 'sku:wh' }, points.slice(0, 1))
    expect(container.querySelector('svg[data-aui="chart"]')).toBeNull()
    expect(container.textContent).toContain('First price check')
    expect(container.textContent).toContain('39,600')
    expect(screen.getByTestId('price-product')).toHaveTextContent('WH-2000')
  })

  it('PriceHistory with an unknown url renders nothing', () => {
    const { container } = show({ $type: 'PriceHistory', product: 'https://other.example.com/x' })
    expect(container.innerHTML).toBe('')
  })

  it('renders nothing with no recorded points', () => {
    expect(show({ $type: 'PriceHistory', product: 'sku:wh' }, []).container.innerHTML).toBe('')
  })
})
