import { safeLinkUrl } from './safeUrl'
import { changeToneClass, signedPercent } from '../components/priceChange'
import { formatPrice } from '../format'
import type { FeedProduct } from '../types'

function ChangeLine({ product }: { product: FeedProduct }) {
  const { change } = product
  if (!change) return null
  if (change.amount === 0) {
    return (
      <p data-testid="price-change" className="m-0 text-sm text-muted-foreground">
        No change
      </p>
    )
  }
  return (
    <p data-testid="price-change" className={`m-0 text-sm font-medium ${changeToneClass(change)}`}>
      {`${signedPercent(change)} from ${formatPrice(product.price - change.amount)}`}
    </p>
  )
}

export function PriceProductHeader({ product, name }: { product: FeedProduct; name: string }) {
  const href = safeLinkUrl(product.url)
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 mb-2">
      <div className="min-w-0">
        <p data-testid="price-product" className="m-0 font-semibold break-words">
          {name}
        </p>
        {product.retailer && (
          <p data-testid="price-shop" className="m-0 text-sm text-muted-foreground">
            {href ? (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="underline"
              >
                {product.retailer}
              </a>
            ) : (
              product.retailer
            )}
          </p>
        )}
      </div>
      <div className="text-right">
        <p data-testid="price-now" className="m-0 text-2xl font-bold">
          {formatPrice(product.price)}
        </p>
        <ChangeLine product={product} />
      </div>
    </div>
  )
}
