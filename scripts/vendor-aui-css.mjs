#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const SOURCE = 'https://r.assistant-ui.com/generative-ui-style.json'
const [input, output] = process.argv.slice(2)
if (!input || !output) {
  console.error('Usage: vendor-aui-css.mjs <registry-json-path> <out-css-path>')
  process.exit(1)
}

const raw = readFileSync(input)
const item = JSON.parse(raw.toString('utf8'))
const sha256 = createHash('sha256').update(raw).digest('hex')
const today = new Date().toISOString().slice(0, 10)

const FONT_SIZE_SCALE = {
  '0.6875rem': '0.75rem',
  '0.8125rem': '0.875rem',
  '0.9375rem': '1rem',
  '1.125rem': '1rem',
  '1.25rem': '1rem',
  '2.25rem': '1.5rem',
  '0.8125em': '0.75rem',
  '1.0625em': '1rem',
  '1.125em': '1rem',
}

const ONE_RADIUS = {
  'calc(var(--radius) - 2px)': 'var(--radius)',
  'calc(var(--radius) - 4px)': 'var(--radius)',
}

const TOKEN_MAPS = { 'font-size': FONT_SIZE_SCALE, 'border-radius': ONE_RADIUS }

const onScale = (key, value) => TOKEN_MAPS[key]?.[value] ?? value

function block(selector, body, indent) {
  const pad = '  '.repeat(indent)
  const lines = [`${pad}${selector} {`]
  for (const [key, value] of Object.entries(body)) {
    if (typeof value === 'string') lines.push(`${pad}  ${key}: ${onScale(key, value)};`)
    else lines.push(block(key, value, indent + 1))
  }
  lines.push(`${pad}}`)
  return lines.join('\n')
}

const parts = [
  `/*\n * Vendored from ${SOURCE}\n * sha256 ${sha256}, generated ${today} by scripts/vendor-aui-css.mjs.\n * assistant-ui, MIT License (see NOTICE.md). Do not edit by hand; regenerate instead.\n */`,
  block(':root', item.cssVars?.light ?? {}, 0),
  `@media (prefers-color-scheme: dark) {\n${block(':root', item.cssVars?.dark ?? {}, 1)}\n}`,
  ...Object.entries(item.css).map(([selector, body]) => block(selector, body, 0)),
]
const css = parts.join('\n\n') + '\n'
if (css.includes('@import') || css.includes('url(')) {
  console.error('Refusing to write CSS that loads remote resources')
  process.exit(1)
}
writeFileSync(output, css)
console.log(`Wrote ${output} (${Object.keys(item.css).length} rules, sha256 ${sha256})`)
