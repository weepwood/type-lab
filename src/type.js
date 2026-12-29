let hb
export async function engine() {
  hb ??= await import('harfbuzzjs')
}
export const hasFont = (key) => !window.webAssets || cache.has(key)
export const fonts = {
  serif: 'Source Serif 4',
  PlayfairDisplay: 'Playfair Display',
  sans: 'Source Sans 3',
  Fraunces: 'Fraunces',
  mono: 'JetBrains Mono',
  sc: 'Noto Sans SC',
}
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
export const code = (c) =>
  'U+' + c.codePointAt(0).toString(16).padStart(4, '0').toUpperCase()
const cache = new Map()
// Synchronous geometry may discover a fallback only after shaping the selected font.
export class FontNeeded extends Error {
  constructor(key) {
    super(key)
    this.key = key
  }
}
export function load(key, data) {
  if (cache.has(key)) return cache.get(key)
  if (!data && window.webAssets) throw new FontNeeded(key)
  const raw =
    data ||
    (Uint8Array.fromBase64
      ? Uint8Array.fromBase64(window.typeFiles[key])
      : Uint8Array.from(atob(window.typeFiles[key]), (c) => c.charCodeAt(0))
    ).buffer
  if (!data) delete window.typeFiles[key]
  const face = new hb.Face(new hb.Blob(raw)),
    base = new hb.Font(face)
  const axis = face.getAxisInfos().wght,
    up = face.upem
  const os = face.referenceTable('OS/2')
  const def = axis?.default || (os?.length > 6 ? os[4] * 256 + os[5] : 400)
  const min = axis?.min ?? def,
    max = axis?.max ?? def
  function fontAt(w) {
    const font = new hb.Font(face)
    if (axis) font.setVariations([new hb.Variation('wght', w)])
    return font
  }
  const has = (c) => !!c && !!base.nominalGlyph(c.codePointAt(0))
  const name =
    fonts[key] || face.getName(1, 'en') || face.getName(1, 'zh') || '本地字体'
  const family = 'lab' + key
  if (
    !face.referenceTable('glyf') &&
    !face.referenceTable('CFF ') &&
    !face.referenceTable('CFF2')
  )
    throw Error('请选择带轮廓的 TTF 或 OTF 字体')
  const style = new FontFace(family, raw, {
    weight: min === max ? String(def) : min + ' ' + max,
  })
  document.fonts.add(style)
  style.load().catch(() => {})
  const model = { key, name, family, up, min, max, has, fontAt, def, face }
  cache.set(key, model)
  return model
}
if (!window.webAssets) {
  await engine()
  load('sc')
  load('mono')
}
export function inspect(font, c, id = font.nominalGlyph(c.codePointAt(0))) {
  const {
    xBearing: x = 0,
    yBearing: top = 0,
    width = 0,
    height = 0,
  } = font.glyphExtents(id) || {}
  return outline(
    { x, top, width, bottom: top + height, advance: font.glyphHAdvance(id) },
    font.glyphToJson(id),
  )
}
export function outline(box, commands) {
  const d = commands.map((v) => v.type + v.values.join(' ')).join('')
  const nodes = [],
    controls = [],
    links = []
  let from, start
  for (const { type, values: v } of commands) {
    if (type === 'Z') continue
    const end = v.slice(-2)
    if (type === 'M' || end[0] !== start[0] || end[1] !== start[1])
      nodes.push(end)
    if (type === 'M') start = end
    if (type === 'C' || type === 'Q') {
      let a = v.slice(0, 2),
        b = v.slice(-4, -2)
      controls.push(a)
      if (type === 'C') controls.push(b)
      links.push([from, a], [end, b])
    }
    from = end
  }
  return {
    ...box,
    d,
    commands,
    nodes,
    controls,
    links,
    contours: commands.filter((c) => c.type === 'M').length,
  }
}
export function metrics(font) {
  const get = (k) => font.getMetricPositionWithFallback(hb.MetricsTag[k])
  return [get('CAP_HEIGHT'), get('X_HEIGHT'), 0, get('HORIZONTAL_DESCENDER')]
}
export function shape(font, pair, kern) {
  const buf = new hb.Buffer()
  buf.addText(pair)
  buf.guessSegmentProperties()
  hb.shape(
    font,
    buf,
    ['liga', 'clig', 'calt', 'dlig', 'kern'].map(
      (k) => new hb.Feature(k, +(k === 'kern' && kern)),
    ),
  )
  const pos = buf.getGlyphPositions()
  let x = 0
  const list = buf.getGlyphInfos().map(({ codepoint }, i) => {
    const item = {
      ...inspect(font, '', codepoint),
      offset: x + pos[i].xOffset,
      dy: pos[i].yOffset,
      origin: x,
    }
    x += pos[i].xAdvance
    return item
  })
  return { list, width: x }
}
// Change a single off-curve point without mutating the font or the source commands.
export function bend(g, index, x, y) {
  let i = 0
  return outline(
    { ...g, modified: true },
    g.commands.map((cmd) => {
      const values = cmd.values.slice()
      for (let j = 0; j < values.length - 2; j += 2) {
        if (i++ === index) {
          values[j] = x
          values[j + 1] = y
        }
      }
      return { type: cmd.type, values }
    }),
  )
}
// Zhang–Suen thinning on the filled, non-zero winding outline.
const lut = [0, 1].map((pass) =>
  Uint8Array.from({ length: 256 }, (_, mask) => {
    const bits = Array.from({ length: 8 }, (_, j) => (mask >> j) & 1)
    const n = bits.reduce((a, b) => a + b, 0),
      turns = bits.filter((b, j) => !b && bits[(j + 1) % 8]).length
    const [a, , b, , c, , d] = bits
    return (
      n >= 2 &&
      n <= 6 &&
      turns === 1 &&
      (pass ? !(a * b * d || a * c * d) : !(a * b * c || b * c * d))
    )
  }),
)
export function centerline(g, pieces) {
  if (!g.width || g.top <= g.bottom) return ''
  if (g.modified) {
    const coords = g.commands.flatMap((cmd) => cmd.values)
    const xs = coords.filter((_, i) => !(i % 2)),
      ys = coords.filter((_, i) => i % 2)
    g = {
      ...g,
      x: Math.min(...xs),
      width: Math.max(...xs) - Math.min(...xs),
      top: Math.max(...ys),
      bottom: Math.min(...ys),
    }
  }
  const s = (pieces ? 202 : 470) / Math.max(g.width, g.top - g.bottom),
    cv = document.createElement('canvas')
  const w = (cv.width = Math.ceil(g.width * s) + 10),
    h = (cv.height = Math.ceil((g.top - g.bottom) * s) + 10)
  const ctx = cv.getContext('2d')
  ctx.setTransform(s, 0, 0, -s, 5 - g.x * s, 5 + g.top * s)
  ctx.fill(new Path2D(g.d))
  const pixels = ctx.getImageData(0, 0, w, h).data
  const field = Uint8Array.from(
    { length: w * h },
    (_, i) => pixels[i * 4 + 3] > 100,
  )
  let active = [],
    changed = true
  for (let i = w + 1; i < field.length - w - 1; i++)
    if (field[i]) active.push(i)
  const steps = [-w, 1 - w, 1, 1 + w, w, w - 1, -1, -1 - w]
  while (changed) {
    changed = false
    for (const rule of lut) {
      const erase = []
      for (const i of active) {
        const mask =
          field[i - w] +
          2 * field[i - w + 1] +
          4 * field[i + 1] +
          8 * field[i + w + 1] +
          16 * field[i + w] +
          32 * field[i + w - 1] +
          64 * field[i - 1] +
          128 * field[i - w - 1]
        if (rule[mask]) erase.push(i)
      }
      if (erase.length) {
        changed = true
        for (const i of erase) field[i] = 0
        active = active.filter((i) => field[i])
      }
    }
  }
  const neighbors = (i) =>
    steps
      .filter(
        (d, j) =>
          field[i + d] &&
          (!(j % 2) ||
            (!field[i + steps[j - 1]] && !field[i + steps[(j + 1) % 8]])),
      )
      .map((d) => i + d)
  const seen = new Set(),
    pt = (i) => [i % w, Math.floor(i / w)]
  const xy = ([x, y]) =>
    (g.x + (x - 4.5) / s).toFixed(2) + ' ' + (g.top - (y - 4.5) / s).toFixed(2)
  let path = ''
  const trace = (i) => {
    for (let j of neighbors(i)) {
      if (seen.has(i * w * h + j)) continue
      let prev = i,
        arr = [pt(i)]
      while (!seen.has(prev * w * h + j)) {
        seen.add(prev * w * h + j)
        seen.add(j * w * h + prev)
        arr.push(pt(j))
        const adj = neighbors(j)
        if (adj.length !== 2) break
        const next = adj.find((v) => v !== prev)
        prev = j
        j = next
      }
      if (
        arr.length < 6 &&
        (neighbors(i).length === 1 || neighbors(j).length === 1)
      )
        continue
      if (pieces) {
        pieces.push(
          arr
            .filter((_, i) => i % 2 === 0 || i === arr.length - 1)
            .map(([x, y]) => [g.x + (x - 4.5) / s, g.top - (y - 4.5) / s]),
        )
        continue
      }
      path += 'M' + xy(arr[0])
      for (let k = 3; k < arr.length - 3; k += 3) {
        const a = arr[k],
          b = arr[k + 3]
        path += 'Q' + xy(a) + ' ' + xy([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
      }
      path += 'L' + xy(arr.at(-1))
    }
  }
  active.filter((i) => neighbors(i).length !== 2).forEach(trace)
  active.forEach(trace)
  return path
}
