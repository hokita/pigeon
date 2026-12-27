import { describe, it, expect } from 'vitest'
import { priceAxis } from './priceAxis'

describe('priceAxis', () => {
  it('spans the observed prices on round steps instead of starting at zero', () => {
    expect(priceAxis([39600, 35000, 32800])).toEqual({
      min: 32000,
      max: 40000,
      ticks: [40000, 38000, 36000, 34000, 32000],
    })
  })

  it('keeps an unchanged price inside the axis rather than on its edge', () => {
    const axis = priceAxis([14980, 14980])
    expect(axis.min).toBeLessThan(14980)
    expect(axis.max).toBeGreaterThan(14980)
    expect(axis.ticks[0]).toBe(axis.max)
    expect(axis.ticks.at(-1)).toBe(axis.min)
  })

  it('steps by at least one yen so prices a yen apart get distinct whole-yen ticks', () => {
    expect(priceAxis([32800, 32801]).ticks).toEqual([32801, 32800])
  })
})
