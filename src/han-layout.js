import { inflateSync, strFromU8 } from 'fflate'
import { load, inspect } from './type'
const pages = new Map()
export function cachePage(page, bytes) {
  pages.set(page, JSON.parse(strFromU8(inflateSync(bytes))))
  if (pages.size > 40) pages.delete(pages.keys().next().value)
}
export function findHanzi(ch) {
  const page = ch.codePointAt(0) >> 6
  if (!window.strokeFiles[page]) return null
  if (!pages.has(page)) {
    const packed = window.strokeFiles[page]
    const bytes =
      typeof packed !== 'string'
        ? packed
        : Uint8Array.fromBase64
          ? Uint8Array.fromBase64(packed)
          : Uint8Array.from(atob(packed), (c) => c.charCodeAt(0))
    cachePage(page, bytes)
  }
  return pages.get(page)[ch]
}

// Stroke coordinates are in a 1024-unit square, with the y-axis pointing upwards.
export function handwritingLayout(text, tracking) {
  let model, font
  const missing = new Set(),
    still = new Set(),
    unknown = new Set(),
    rows = []
  let total = 0
  for (const line of text.normalize('NFC').split('\n')) {
    let row = [],
      cursor = 0
    for (const char of line) {
      const entry = findHanzi(char)
      let item = { char },
        width = 1024
      if (entry) {
        item.entry = entry
        item.first = total
        total += entry.strokes.length
      } else if (/\s/u.test(char)) width = char === '　' ? 1024 : 512
      else if ((model ??= load('sc')).has(char)) {
        font ??= model.fontAt(400)
        const g = inspect(font, char)
        item.path = g.d
        item.factor = 820 / model.up
        width = Math.max(360, g.advance * item.factor)
        if (/\p{Script=Han}/u.test(char)) missing.add(char)
        else still.add(char)
      } else {
        unknown.add(char)
        continue
      }
      if (row.length && cursor + width > 6550) {
        rows.push({ row, width: cursor - tracking - 48 })
        row = []
        cursor = 0
      }
      item.left = cursor
      item.width = width
      row.push(item)
      cursor += width + tracking + 48
    }
    rows.push({ row, width: Math.max(0, cursor - tracking - 48) })
  }
  const items = [],
    columns = Math.max(1024, ...rows.map((r) => r.width))
  const nonblank = rows.filter((r) => r.row.some((i) => i.entry || i.path))
  const start = rows.indexOf(nonblank[0])
  const last = rows.indexOf(nonblank.at(-1))
  let chars = 0
  for (let rowIndex = Math.max(0, start); rowIndex <= last; rowIndex++) {
    const row = rows[rowIndex]
    for (const g of row.row) {
      if (!g.entry && !g.path) continue
      const { left, ...rest } = g
      if (g.entry) rest.charIndex = chars++
      items.push({
        ...rest,
        x: left - row.width / 2,
        y: (rowIndex - start) * 1140,
      })
    }
  }
  return {
    hand: true,
    total,
    chars,
    items,
    width: columns,
    height: 1024 + Math.max(0, last - start) * 1140,
    missing: [...missing].join(''),
    still: [...still].join(''),
    unknown: [...unknown].join(''),
  }
}
