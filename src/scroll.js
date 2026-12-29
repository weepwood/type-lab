import pen from '../assets/pen.json'
const equivalents =
  '岁歲 会會 兰蘭 阴陰 修脩 群羣 贤賢 毕畢 长長 岭領 嶺領 带帶 为為 觞觴 虽雖 无無 丝絲 弦絃 诠詮 咏詠 畅暢 叙敘 敍敘 气氣 风風 观觀 类類 游遊 骋騁 怀懷 懐懷 极極 视視 听聽 娱娛 乐樂 与與 诸諸 内內 托託 万萬 静靜 当當 於於 扵於 暂暫 将將 随隨 迁遷 系係 俛俛 间間 閒間 陈陳 迹迹 跡迹 犹猶 况況 终終 尽盡 岂豈 览攬 覽攬 揽攬 尝嘗 临臨 虚虛 诞誕 齐齊 殇殤 后後 录錄 异異 撰撰 嵗歲 隂陰 暎映'.split(
    ' ',
  )
const aliases = Object.fromEntries(equivalents.map((x) => [x[0], x[1]]))
export const corpus = window.lantingData
const index = new Map(),
  cached = new Map()
corpus.forEach((d, id) => {
  d.id = id
  if (!index.has(d.ch)) index.set(d.ch, [])
  index.get(d.ch).push(d)
})
export function matches(ch) {
  return index.get(aliases[ch] || ch) || []
}
export function selectSource(text, pos, occurrence, override) {
  const group = matches(text[pos])
  if (!group.length) return null
  const forced = group.find((d) => d.id === override)
  if (forced) return forced
  const score = (d) => {
    let n = 0
    for (const step of [-1, 1]) {
      for (let k = step; Math.abs(k) < 8; k += step) {
        const ch = text[pos + k]
        if (!ch || corpus[d.id + k]?.ch !== (aliases[ch] || ch)) break
        n++
      }
    }
    return n
  }
  const scores = group.map(score),
    best = Math.max(...scores)
  const ties = group.filter((d, i) => scores[i] === best)
  return ties[occurrence % ties.length]
}
export function scrollGlyph(d, originalSize = false) {
  const key = d.id + '-' + originalSize
  if (cached.has(key)) return cached.get(key)
  const [sx, sy, w, h] = d.rect
  const k = originalSize
    ? 3
    : Math.min(4.35, Math.max(2.3, 245 / Math.max(w, h)))
  const path = d.loops
    .map((loop) => {
      const n = loop.length
      const mid = (i) => (loop[i] + loop[(i + 2) % n]) / 2
      let s = 'M' + mid(n - 2) + ' ' + mid(n - 1)
      for (let i = 0; i < n; i += 2)
        s += 'Q' + loop[i] + ' ' + loop[i + 1] + ' ' + mid(i) + ' ' + mid(i + 1)
      return s + 'Z'
    })
    .join('')
  const { parts, beat } = pen[d.id]
  const strokes = parts.map(([, , r]) => {
    const xy = []
    for (let j = 0; j < r.length; j += 3)
      xy.push((r[j] * k) / 10, 240 - h * k + (r[j + 1] * k) / 10)
    return xy
  })
  const notation = parts.map(([group, mark, r]) => ({
    group,
    mark,
    force: r.filter((_, j) => j % 3 === 2).map((f) => f * 0.01),
  }))
  const entry = {
    source: d.id,
    box: [0, 240 - h * k, w * k, h * k],
    k,
    path,
    strokes,
    manual: true,
    notation,
    beat,
    density: d.density,
    raster: [w, h],
  }
  cached.set(key, entry)
  return entry
}
export function wholeScroll() {
  let total = 0
  const items = corpus.map((d) => {
    const entry = scrollGlyph(d, true),
      [x, y, w, h] = d.rect,
      first = total
    total += entry.strokes.length
    return {
      char: d.ch,
      entry,
      first,
      x: x * 3,
      y: (y + h) * 3 - 240,
      col: d.col,
    }
  })
  return {
    hand: true,
    cursive: true,
    brush: true,
    vertical: true,
    face: 'lanting',
    whole: true,
    total,
    chars: items.length,
    items,
    width: 3629 * 3,
    height: 1190 * 3,
  }
}
