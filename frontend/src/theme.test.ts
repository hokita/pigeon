import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const css = readFileSync('src/index.css', 'utf8')
const darkStart = css.indexOf('@media (prefers-color-scheme: dark)')
const schemes = { light: css.slice(0, darkStart), dark: css.slice(darkStart) }

function grayLightness(block: string, name: string): number {
  const match = block.match(new RegExp(`--${name}: oklch\\(([0-9.]+) 0 0\\);`))
  if (!match) throw new Error(`--${name} is not an opaque gray in this block`)
  return Number(match[1])
}

const luminance = (oklchL: number) => oklchL ** 3
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)

describe('theme tokens', () => {
  it.each(Object.entries(schemes))(
    'focus ring stands out from the page at 3:1 or more (%s)',
    (_, block) => {
      const ring = luminance(grayLightness(block, 'ring'))
      const page = luminance(grayLightness(block, 'background'))
      expect(contrast(ring, page)).toBeGreaterThanOrEqual(3)
    }
  )

  it('exposes one corner radius to Tailwind, taken from --radius', () => {
    const theme = css.slice(css.indexOf('@theme inline'))
    const radii = [...theme.matchAll(/--radius-[a-z]+: ([^;]+);/g)].map((m) => m[1])
    expect(radii).toEqual(['var(--radius)'])
  })
})
