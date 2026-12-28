import { use } from 'react'
import {
  defaultGenerativeUILibrary as official,
  renderGenerativeUI,
  type GenerativeUILibrary,
} from '@assistant-ui/generative-ui/react'
import { PriceChart } from './PriceChart'
import { PriceProductHeader } from './PriceProductHeader'
import { PriceHistoryContext } from './priceHistoryContext'
import { resolveProduct } from './canonicalUrl'
import { formatPrice, shortDate } from '../format'

const lib = official as GenerativeUILibrary
const factOnly: GenerativeUILibrary = { Fact: lib.Fact }

export function PriceHistory({ product, title }: { product: string; title?: string }) {
  const { products, priceHistories } = use(PriceHistoryContext)
  const id = resolveProduct(product, products)
  const points = id ? (priceHistories[id] ?? []) : []
  const tracked = products.find((p) => p.productId === id)
  if (!tracked || points.length === 0) return null
  const header = <PriceProductHeader product={tracked} name={title ?? tracked.name} />
  if (points.length === 1) {
    return (
      <div>
        {header}
        {renderGenerativeUI(
          {
            $type: 'Fact',
            label: 'First price check',
            value: `${formatPrice(points[0].price)} on ${shortDate(points[0].observedAt)}`,
          },
          factOnly
        )}
      </div>
    )
  }
  return (
    <figure className="m-0">
      {header}
      <PriceChart
        points={points.map((p) => ({ label: shortDate(p.observedAt), price: p.price }))}
      />
      <figcaption className="text-sm text-muted-foreground mt-1">
        {points.length} price checks recorded by pigeon
      </figcaption>
    </figure>
  )
}
