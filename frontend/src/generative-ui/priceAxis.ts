const TICK_INTERVALS = 4
const NICE_MULTIPLES = [1, 2, 5]
const FLAT_SPAN_RATIO = 0.1
const MIN_STEP_YEN = 1

export type PriceAxis = { min: number; max: number; ticks: number[] }

function niceStep(rough: number): number {
  const exponent = Math.floor(Math.log10(rough))
  const multiple = NICE_MULTIPLES.find((m) => m * 10 ** exponent >= rough)
  return multiple === undefined ? 10 ** (exponent + 1) : multiple * 10 ** exponent
}

export function priceAxis(prices: number[]): PriceAxis {
  const low = Math.min(...prices)
  const high = Math.max(...prices)
  const flat = low === high
  const span = flat ? Math.max(high * FLAT_SPAN_RATIO, 1) : high - low
  const step = Math.max(MIN_STEP_YEN, niceStep(span / TICK_INTERVALS))
  const pad = flat ? step : 0
  const min = Math.floor((low - pad) / step) * step
  const max = Math.ceil((high + pad) / step) * step
  const ticks: number[] = []
  for (let tick = max; tick >= min; tick -= step) ticks.push(tick)
  return { min, max, ticks }
}
