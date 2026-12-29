import type { DocumentData } from 'firebase-admin/firestore'

const MAX_QUERY_LENGTH = 100
const MAX_QUERY_TERMS = 5
const SNIPPET_LENGTH = 120
const SNIPPET_LEAD = 30

const SKIPPED_KEYS = new Set([
  '_type',
  '$type',
  'src',
  'url',
  'href',
  'product',
  'variant',
  'size',
  'color',
  'align',
  'justify',
  'gap',
  'padding',
  'format',
  'tone',
])

export function fold(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ')
}

export function parseQuery(raw: unknown): string[] | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (trimmed.length === 0 || trimmed.length > MAX_QUERY_LENGTH) return null
  const terms = fold(trimmed).trim().split(' ')
  return terms.length > MAX_QUERY_TERMS ? null : terms
}

function plainMarkdown(markdown: string): string {
  return markdown
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/^[ \t]*(?:#{1,6}|>+)[ \t]+/gm, '')
    .replace(/(\*\*|__|~~|`)(\S(?:.*?\S)?)\1/g, '$2')
    .replace(/(^|[^\w*])\*(\S(?:[^*]*?\S)?)\*(?![\w*])/g, '$1$2')
    .replace(/(^|[^\w_])_(\S(?:[^_]*?\S)?)_(?!\w)/g, '$1$2')
}

function treeText(uiJson: unknown): string[] {
  if (typeof uiJson !== 'string') return []
  const out: string[] = []
  const walk = (value: unknown) => {
    if (typeof value === 'string') out.push(value)
    else if (typeof value === 'number') out.push(String(value))
    else if (Array.isArray(value)) value.forEach(walk)
    else if (value && typeof value === 'object') {
      for (const [key, v] of Object.entries(value)) if (!SKIPPED_KEYS.has(key)) walk(v)
    }
  }
  try {
    const ui: unknown = JSON.parse(uiJson)
    if (typeof ui === 'object' && ui !== null && 'root' in ui) walk(ui.root)
  } catch {
    return []
  }
  return out.map((s) => s.replace(/https?:\/\/\S+/g, ' '))
}

function bodyParts(doc: DocumentData): string[] {
  const sources: DocumentData[] = doc.content?.sources ?? []
  const products: DocumentData[] = doc.products ?? []
  return [
    plainMarkdown(String(doc.content?.markdown ?? '')),
    ...treeText(doc.uiJson),
    ...sources.flatMap((s) => [s.title, s.publisher]),
    ...products.flatMap((p) => [p.name, p.retailer]),
  ].filter((s): s is string => typeof s === 'string' && s.length > 0)
}

export function searchableText(doc: DocumentData): { head: string; body: string } {
  return {
    head: fold(`${doc.title ?? ''} ${doc.summary ?? ''}`),
    body: fold(bodyParts(doc).join(' ')),
  }
}

export function matchesAll(text: { head: string; body: string }, terms: string[]): boolean {
  return terms.every((t) => text.head.includes(t) || text.body.includes(t))
}

const MARK = /^[\p{M}\uFF9E\uFF9F]$/u

function foldUnits(text: string): string[] {
  const units: string[] = []
  for (const c of text) {
    if (units.length > 0 && MARK.test(c)) units[units.length - 1] += c
    else units.push(c)
  }
  return units
}

export function snippetFor(doc: DocumentData, terms: string[]): string | undefined {
  const head = fold(`${doc.title ?? ''} ${doc.summary ?? ''}`)
  if (terms.some((t) => head.includes(t))) return undefined
  const chars = foldUnits(bodyParts(doc).join(' ').replace(/\s+/g, ' ').trim())
  let folded = ''
  const origin: number[] = []
  chars.forEach((c, i) => {
    const f = fold(c)
    folded += f
    for (let k = 0; k < f.length; k++) origin.push(i)
  })
  const hits = terms.map((t) => folded.indexOf(t)).filter((i) => i >= 0)
  if (hits.length === 0) return undefined
  const at = origin[Math.min(...hits)]
  const start = Math.max(0, at - SNIPPET_LEAD)
  const end = Math.min(chars.length, start + SNIPPET_LENGTH - 2)
  return `${start > 0 ? '…' : ''}${chars.slice(start, end).join('')}${end < chars.length ? '…' : ''}`
}

export const SEARCH_BATCH = 100
export const SEARCH_BUDGET = 500

export type ScannedDoc = { id: string; data: DocumentData }

export type ScanResult<D extends ScannedDoc> = {
  matches: { doc: D; snippet?: string }[]
  lastScanned: D | null
  scanned: number
  more: boolean
}

export async function scanForMatches<D extends ScannedDoc>(
  fetchBatch: (after: D | null, size: number) => Promise<D[]>,
  terms: string[],
  limit: number
): Promise<ScanResult<D>> {
  const matches: { doc: D; snippet?: string }[] = []
  let lastScanned: D | null = null
  let scanned = 0
  while (scanned < SEARCH_BUDGET) {
    const size = Math.min(SEARCH_BATCH, SEARCH_BUDGET - scanned)
    const batch = await fetchBatch(lastScanned, size)
    for (const [i, doc] of batch.entries()) {
      scanned++
      lastScanned = doc
      if (!matchesAll(searchableText(doc.data), terms)) continue
      const snippet = snippetFor(doc.data, terms)
      matches.push(snippet === undefined ? { doc } : { doc, snippet })
      if (matches.length === limit) {
        const more = i < batch.length - 1 || batch.length === size
        return { matches, lastScanned, scanned, more }
      }
    }
    if (batch.length < size) return { matches, lastScanned, scanned, more: false }
  }
  return { matches, lastScanned, scanned, more: true }
}
