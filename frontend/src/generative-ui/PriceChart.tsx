import { formatPrice } from '../format'
import { priceAxis } from './priceAxis'

const WIDTH = 100
const HEIGHT = 40

type PriceChartPoint = { label: string; price: number }

export function PriceChart({ points }: { points: PriceChartPoint[] }) {
  const axis = priceAxis(points.map((p) => p.price))
  const x = (i: number) => (i / (points.length - 1)) * WIDTH
  const y = (price: number) => HEIGHT - ((price - axis.min) / (axis.max - axis.min)) * HEIGHT
  const first = points[0]
  const last = points[points.length - 1]
  return (
    <div data-aui="chart-frame">
      <div data-aui="chart-ticks">
        {axis.ticks.map((tick) => (
          <div key={tick}>{formatPrice(tick)}</div>
        ))}
      </div>
      <svg
        data-aui="chart"
        data-aui-variant="line"
        role="img"
        aria-label={`Price from ${formatPrice(first.price)} on ${first.label} to ${formatPrice(last.price)} on ${last.label}`}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
      >
        <polyline
          points={points.map((p, i) => `${x(i)},${y(p.price)}`).join(' ')}
          fill="none"
          stroke="currentColor"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div data-aui="chart-xlabels">
        {points.map((p, i) => (
          <div key={i}>{p.label}</div>
        ))}
      </div>
    </div>
  )
}
