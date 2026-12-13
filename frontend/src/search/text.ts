export const MAX_QUERY_TERMS = 5

const HALF_WIDTH_SOUND_MARK = /^[ﾞﾟ]$/

export function fold(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ')
}

export function queryTerms(q: string): string[] {
  return fold(q).trim().split(' ').filter(Boolean)
}

type Unit = { start: number; end: number }

function units(text: string): Unit[] {
  const out: Unit[] = []
  let at = 0
  for (const c of text) {
    const last = out[out.length - 1]
    if (last && HALF_WIDTH_SOUND_MARK.test(c)) last.end += c.length
    else out.push({ start: at, end: at + c.length })
    at += c.length
  }
  return out
}

export function highlightRanges(text: string, q: string): [number, number][] {
  const terms = queryTerms(q)
  if (terms.length === 0) return []
  const parts = units(text)
  let folded = ''
  const origin: number[] = []
  parts.forEach((u, i) => {
    const f = fold(text.slice(u.start, u.end))
    folded += f
    for (let k = 0; k < f.length; k++) origin.push(i)
  })
  const found: [number, number][] = []
  for (const term of terms) {
    for (let i = folded.indexOf(term); i >= 0; i = folded.indexOf(term, i + 1)) {
      found.push([parts[origin[i]].start, parts[origin[i + term.length - 1]].end])
    }
  }
  found.sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  for (const r of found) {
    const last = merged[merged.length - 1]
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1])
    else merged.push([r[0], r[1]])
  }
  return merged
}
