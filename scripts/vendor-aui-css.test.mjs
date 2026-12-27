import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const script = join(dirname(fileURLToPath(import.meta.url)), 'vendor-aui-css.mjs')

function generate(css) {
  const dir = mkdtempSync(join(tmpdir(), 'aui-css-'))
  try {
    const input = join(dir, 'registry.json')
    const output = join(dir, 'aui.css')
    writeFileSync(input, JSON.stringify({ cssVars: { light: {}, dark: {} }, css }))
    const run = spawnSync(process.execPath, [script, input, output], { encoding: 'utf8' })
    assert.equal(run.status, 0, run.stderr)
    return readFileSync(output, 'utf8')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('maps off-scale font sizes onto the 12/14/16/24px scale', () => {
  const css = generate({
    '[data-aui="fact-delta"]': { 'font-size': '0.6875rem' },
    '[data-aui="alert-desc"]': { 'font-size': '0.8125rem' },
    '[data-aui="card-title"]': { 'font-size': '0.9375rem' },
    '[data-aui="text"][data-aui-size="lg"]': { 'font-size': '1.125rem' },
    '[data-aui="header"]': { 'font-size': '1.25rem' },
    '[data-aui="text"][data-aui-size="3xl"]': { 'font-size': '2.25rem' },
    '[data-aui="markdown"] code': { 'font-size': '0.8125em' },
    '[data-aui="markdown"] h1': { 'font-size': '1.125em' },
    '[data-aui="markdown"] h2': { 'font-size': '1.0625em' },
  })
  const sizes = [...css.matchAll(/font-size: ([^;]+);/g)].map((m) => m[1])
  assert.deepEqual(sizes, [
    '0.75rem',
    '0.875rem',
    '1rem',
    '1rem',
    '1rem',
    '1.5rem',
    '0.75rem',
    '1rem',
    '1rem',
  ])
})

test('keeps on-scale sizes, relative sizes and other properties as they are', () => {
  const css = generate({
    '[data-aui="caption"]': { 'font-size': '0.75rem', 'line-height': '1.25rem' },
    '[data-aui="button"]': { 'font-size': 'var(--aui-control-font-size, 0.875rem)' },
    '[data-aui="markdown"] h3': { 'font-size': '1em', 'margin-top': '1.25rem' },
  })
  assert.match(css, /font-size: 0\.75rem;\n {2}line-height: 1\.25rem;/)
  assert.match(css, /font-size: var\(--aui-control-font-size, 0\.875rem\);/)
  assert.match(css, /font-size: 1em;\n {2}margin-top: 1\.25rem;/)
})

test('derives every corner radius from the one --radius token', () => {
  const css = generate({
    '[data-aui="card"]': { 'border-radius': 'var(--radius)' },
    '[data-aui="button"]': { 'border-radius': 'calc(var(--radius) - 2px)' },
    '[data-aui="markdown"] code': { 'border-radius': 'calc(var(--radius) - 4px)' },
    '[data-aui="badge"]': { 'border-radius': '9999px' },
    '[data-aui="card"] [data-aui="card"]': { 'border-radius': '0' },
  })
  const radii = [...css.matchAll(/border-radius: ([^;]+);/g)].map((m) => m[1])
  assert.deepEqual(radii, ['var(--radius)', 'var(--radius)', 'var(--radius)', '9999px', '0'])
})
