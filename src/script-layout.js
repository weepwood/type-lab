import { load, inspect, centerline } from './type'
import { selectSource, scrollGlyph, wholeScroll } from './scroll'
import { guides } from './guides'

// The pen routes come from the selected calligraphic outline only. At a crossing
// the pair of branches with the most continuous tangents gets first refusal.
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const memo = new Map()
function recover(g, scale) {
  const pieces = []
  centerline(g, pieces)
  const lines = pieces.map((row) =>
    row.map(([x, y]) => [x * scale, 240 - y * scale]),
  )
  const ends = new Map()
  for (const line of lines)
    for (const point of [line[0], line.at(-1)]) {
      const k = point.join()
      if (!ends.has(k)) ends.set(k, [])
      ends.get(k).push(line)
    }
  const remain = new Set(lines),
    parts = []
  const length = (a) =>
    a.reduce((n, p, i) => (i ? n + dist(p, a[i - 1]) : 0), 0)
  for (const seed of lines.sort((a, b) => length(b) - length(a))) {
    if (!remain.delete(seed)) continue
    let path = seed.slice()
    for (let pass = 0; pass < 2; pass++) {
      for (;;) {
        const last = path.at(-1),
          from = path[Math.max(0, path.length - 5)]
        let best = -0.12,
          next
        for (const piece of ends.get(last.join())) {
          if (!remain.has(piece)) continue
          const v =
            dist(piece[0], last) < 0.01
              ? piece[Math.min(4, piece.length - 1)]
              : piece[Math.max(0, piece.length - 5)]
          const score =
            ((last[0] - from[0]) * (v[0] - last[0]) +
              (last[1] - from[1]) * (v[1] - last[1])) /
            (dist(last, from) * dist(last, v) || 1)
          if (score > best) {
            best = score
            next = piece
          }
        }
        if (!next) break
        remain.delete(next)
        const more = dist(next[0], last) < 0.01 ? next : next.slice().reverse()
        path = path.concat(more.slice(1))
      }
      path.reverse()
    }
    if (length(path) < 9 && parts.length) continue
    const [x, y] = path[0],
      [X, Y] = path.at(-1)
    if (Math.abs(X - x) > Math.abs(Y - y) * 1.75 ? X < x : Y < y) path.reverse()
    let clean = [path[0]]
    for (const pt of path.slice(1, -1))
      if (dist(pt, clean.at(-1)) > 5) clean.push(pt)
    clean.push(path.at(-1))
    parts.push(clean)
  }
  const score = (p) =>
    p[0][1] + 0.48 * p[0][0] + (Math.abs(p[0][1] - p.at(-1)[1]) > 100 ? 12 : 0)
  return parts.sort((a, b) => score(a) - score(b)).map((path) => path.flat())
}
function getGlyph(model, font, char) {
  const id = model.key + '-' + char
  if (memo.has(id)) return memo.get(id)
  const g = inspect(font, char),
    k = 300 / model.up
  if (!g.width || !g.d || g.top === g.bottom) return null
  const box = [g.x * k, 240 - g.top * k, g.width * k, (g.top - g.bottom) * k]
  const manual = guides[model.key]?.[char]
  const strokes = manual ?? recover(g, k)
  if (!strokes.length)
    strokes.push([box[0], box[1], box[0] + box[2], box[1] + box[3]])
  const result = { path: g.d, k, box, strokes, manual: !!manual }
  memo.set(id, result)
  if (memo.size > 260) memo.delete(memo.keys().next().value)
  return result
}
export function scriptLayout(
  text,
  tracking,
  face,
  vertical,
  pins = {},
  whole = false,
) {
  const scroll = face === 'lanting'
  if (scroll && whole) return wholeScroll()
  const borrowed = new Set(),
    counts = new Map(),
    charsIn = [...text.normalize('NFC')].filter((c) => c !== '\n')
  let pos = -1
  let model, font, fallback, alt
  let rows = [],
    total = 0,
    chars = 0,
    items = [],
    missing = new Set(),
    unknown = new Set(),
    still = new Set()
  const space = tracking * 0.3
  for (const line of text.normalize('NFC').split('\n')) {
    let row = [],
      cursor = 0
    for (const ch of line) {
      pos++
      let block = null,
        adv = 138
      if (!/\s/u.test(ch)) {
        const han = /\p{Script=Han}/u.test(ch)
        const occurrence = counts.get(ch) || 0
        const source =
          scroll && han
            ? selectSource(charsIn, pos, occurrence, pins[pos])
            : null
        counts.set(ch, occurrence + 1)
        if (!source && !model) {
          model = load(scroll ? 'wei' : face)
          font = model.fontAt(model.def)
        }
        const entry = source
          ? scrollGlyph(source)
          : model.has(ch)
            ? getGlyph(model, font, ch)
            : null
        if (scroll && han && entry && !source) borrowed.add(ch)
        if (entry && han) {
          const [l, t, w, h] = entry.box
          adv = Math.max(201, (vertical ? h : w) * 0.62 + 122)
          block = { char: ch, entry, pos, first: total }
          total += entry.strokes.length
          chars++
        } else {
          if (!entry && !fallback) {
            fallback = load('sc')
            alt = fallback.fontAt(400)
          }
          const glyph =
            entry ?? (fallback.has(ch) ? getGlyph(fallback, alt, ch) : null)
          if (glyph) {
            if (han) missing.add(ch)
            else still.add(ch)
            adv = han ? 282 : Math.max(100, glyph.box[vertical ? 3 : 2] + 32)
            block = { char: ch, still: glyph }
          } else unknown.add(ch)
        }
      }
      if (cursor && cursor + adv > (vertical ? 1320 : 1820)) {
        rows.push({ row, size: cursor - space })
        row = []
        cursor = 0
      }
      if (block) row.push({ ...block, center: cursor + adv / 2 })
      cursor += adv + space
    }
    rows.push({ row, size: cursor - space })
  }
  while (rows.length && !rows[0].row.length) rows.shift()
  while (rows.length && !rows.at(-1).row.length) rows.pop()
  const longest = Math.max(270, ...rows.map((r) => r.size)),
    breadth = Math.max(1, rows.length) * 338
  rows.forEach(({ row, size }, i) => {
    for (const g of row) {
      const [l, t, w, h] = (g.entry || g.still).box
      const center = (longest - size) / 2 + g.center
      const cx = vertical ? breadth - (i + 0.5) * 338 : center
      const cy = vertical ? center : (i + 0.5) * 338
      g.x = cx - l - w / 2
      g.y = cy - t - h / 2
      items.push(g)
    }
  })
  return {
    hand: true,
    cursive: true,
    brush: true,
    vertical,
    face,
    total,
    chars,
    items,
    width: vertical ? breadth : longest,
    height: vertical ? longest : breadth,
    borrowed: [...borrowed].join(''),
    missing: [...missing].join(''),
    unknown: [...unknown].join(''),
    still: [...still].join(''),
  }
}
