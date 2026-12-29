import { load, shape, metrics, clamp } from './type'
export const defaults = {
  text: '永和九年',
  whole: false,
  overview: false,
  pins: {},
  cursive: true,
  face: 'lanting',
  vertical: false,
  brush: true,
  pressure: 78,
  ink: 91,
  fly: 49,
  tool: true,
  rice: true,
  copybook: false,
  hand: true,
  speed: 1,
  pen: true,
  highlight: true,
  paperGhost: true,
  squares: true,
  parallel: true,
  seconds: 8,
  points: true,
  fill: true,
  guides: true,
  ghost: true,
  tracking: 15,
  loop: true,
}
export function compose(text, model, weight, tracking) {
  const missing = new Set()
  const families = new Map()
  function get(m) {
    if (!families.has(m)) families.set(m, m.fontAt(clamp(weight, m.min, m.max)))
    return families.get(m)
  }
  const [cap, xheight, , desc] = metrics(get(model)).map(
    (v) => (v * 1000) / model.up,
  )
  const rows = []
  let substitute = false
  for (const line of text.normalize('NFC').replace(/\t/g, '  ').split('\n')) {
    const runs = []
    for (const char of line) {
      const m = model.has(char)
        ? model
        : load('sc').has(char)
          ? load('sc')
          : null
      if (!m) {
        missing.add(char)
        continue
      }
      if (m !== model && char.trim()) substitute = true
      if (runs.at(-1)?.m !== m) runs.push({ m, text: '' })
      runs.at(-1).text += char
    }
    let row = []
    for (const { m, text } of runs) {
      const factor = 1000 / m.up
      const shaped = shape(get(m), text, true)
      shaped.list.forEach((g, i) => {
        const advance =
          ((shaped.list[i + 1]?.origin ?? shaped.width) - g.origin) * factor
        if (row.length && row.at(-1).right + advance > 8400) {
          rows.push(row)
          row = []
        }
        const origin = row.length ? row.at(-1).right + tracking : 0
        row.push({
          x: origin + (g.offset - g.origin) * factor,
          y: -g.dy * factor,
          right: origin + advance,
          top: -g.top * factor,
          bottom: -g.bottom * factor,
          left: g.x * factor,
          inkRight: (g.x + g.width) * factor,
          ops: g.commands.map(({ type, values }) => [
            type,
            ...values.map((v) => +(v * factor).toFixed(4)),
          ]),
        })
      })
    }
    rows.push(row)
  }
  let lines = [],
    items = [],
    width = 0
  let top = Infinity,
    bottom = -Infinity
  rows.forEach((row, i) => {
    const y = i * 1250
    lines.push({ y, cap, xheight, desc })
    const glyphs = row.filter((g) => g.ops.length)
    if (!glyphs.length) return
    const l = Math.min(...glyphs.map((g) => g.x + g.left))
    const r = Math.max(...glyphs.map((g) => g.x + g.inkRight))
    width = Math.max(width, r - l)
    for (const g of glyphs) {
      top = Math.min(top, y + g.y + g.top)
      bottom = Math.max(bottom, y + g.y + g.bottom)
      items.push({ x: g.x - (l + r) / 2, y: y + g.y, ops: g.ops })
    }
  })
  if (!items.length) {
    top = -cap
    bottom = -desc
  }
  const height = Math.max(960, bottom - top)
  return {
    items,
    lines,
    width: Math.max(width, 400),
    height,
    top,
    bottom,
    substitute,
    missing: [...missing].join(''),
  }
}
