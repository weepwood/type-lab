import { prepareScript, scriptPaint } from './script-paint'
import { prepareHand, handPaint } from './hand'
// Pure geometry + drawing shared by the editor, the video encoder and the miniature offline player.
const limit = (v) => Math.min(1, Math.max(0, v))
const ease = (t) => {
  t = limit(t)
  return t * t * (3 - 2 * t)
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
// The left edge of the de Casteljau triangle describes the exact visible subcurve.
function split(points, t) {
  let row = points,
    left = [row[0]]
  while (row.length > 1) {
    row = row.slice(1).map((p, i) => mix(row[i], p, t))
    left.push(row[0])
  }
  return left
}
function prep(item) {
  let p,
    origin,
    len = 0,
    parts = [],
    full = new Path2D()
  for (const [op, ...v] of item.ops) {
    if (op === 'M') {
      origin = p = v
      full.moveTo(...v)
      continue
    }
    let pts = [p]
    if (op === 'Z') pts.push(origin)
    else for (let i = 0; i < v.length; i += 2) pts.push([v[i], v[i + 1]])
    if (op === 'Z') full.closePath()
    else append(full, pts)
    const begin = len,
      table = [len]
    let prev = p
    const n = pts.length === 2 ? 1 : 32
    for (let i = 1; i <= n; i++) {
      const next = split(pts, i / n).at(-1)
      len += dist(prev, next)
      table.push(len)
      prev = next
    }
    if (len - begin > 1e-6) parts.push({ pts, begin, end: len, table })
    p = pts.at(-1)
  }
  return { ...item, parts, len, full }
}
function append(path, pts) {
  if (pts.length === 2) path.lineTo(...pts[1])
  else if (pts.length === 3) path.quadraticCurveTo(...pts[1], ...pts[2])
  else path.bezierCurveTo(...pts[1], ...pts[2], ...pts[3])
}
function parameter(part, l) {
  let a = part.table,
    i = 1
  while (i < a.length - 1 && a[i] < l) i++
  return (
    (i - 1 + limit((l - a[i - 1]) / (a[i] - a[i - 1] || 1))) / (a.length - 1)
  )
}
export function compile(layout) {
  if (layout.cursive) return prepareScript(layout)
  if (layout.hand) return prepareHand(layout)
  const items = layout.items.map(prep).filter((it) => it.len > 0)
  // Weight longer outlines more heavily, with a lower bound for punctuation.
  let length = 0
  for (const item of items) {
    item.start = length
    length += item.duration = Math.max(0.8, Math.sqrt(item.len / 1000))
  }
  for (const item of items) {
    item.start = (item.start / length) * 0.83
    item.span = (item.duration / length) * 0.83
  }
  return { ...layout, items }
}
const red = '#ed5229',
  ink = '#222320'
function guides(ctx, scene, s, ox, oy, w, h, unit) {
  ctx.save()
  ctx.lineWidth = unit
  ctx.font = 11 * unit + 'px monospace'
  ctx.fillStyle = '#868780'
  for (const line of scene.lines) {
    const y = oy + line.y * s
    const rows =
      scene.lines.length === 1
        ? [
            [line.cap, 'Cap height'],
            [line.xheight, 'x-height'],
            [0, 'Baseline'],
            [line.desc, 'Descender'],
          ]
        : [[0, '']]
    let last = -1e6
    for (const [v, name] of rows) {
      const py = y - v * s
      if (py - last < 24 * unit || py < 57 * unit || py > h - 45 * unit)
        continue
      last = py
      ctx.beginPath()
      ctx.setLineDash(v ? [5 * unit, 5 * unit] : [])
      ctx.strokeStyle = v ? '#c8c9c2' : '#adafa8'
      ctx.moveTo(0, py)
      ctx.lineTo(w, py)
      ctx.stroke()
      if (w > 690 * unit && name) {
        ctx.fillText(name, 17 * unit, py - 7 * unit)
      }
    }
  }
  ctx.restore()
}
function plot(ctx, item, progress, settle, s, unit, opt) {
  const a = unit / s,
    length = progress * item.len
  const partial = progress > 0 && progress < 1
  const withPoints = opt.points && settle < 1
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (opt.ghost && settle < 1) {
    ctx.globalAlpha = 1 - settle
    ctx.fillStyle = '#e9e9e3'
    ctx.fill(item.full)
    ctx.strokeStyle = '#c8c9c1'
    ctx.lineWidth = 0.95 * a
    ctx.stroke(item.full)
    ctx.globalAlpha = 1
  }
  if (progress <= 0) return
  if (opt.fill) {
    ctx.globalAlpha = opt.ghost ? 0.17 * ease(progress) + 0.83 * settle : settle
    ctx.fillStyle = ink
    ctx.fill(item.full)
    ctx.globalAlpha = 1
  }
  if (1 - settle < 0.00001 && opt.fill) return
  ctx.strokeStyle = ink
  ctx.lineWidth = (opt.fill ? 2.2 : 2) * a
  if (!partial) {
    ctx.globalAlpha = opt.fill ? 1 - settle : 1
    ctx.stroke(item.full)
    ctx.globalAlpha = 1
  }
  const path = new Path2D(),
    arms = new Path2D(),
    nodes = new Path2D(),
    controls = new Path2D()
  let current, pen, t, prev
  const dot = a * Math.max(0.49, Math.min(1, (s * 1000) / (290 * unit)))
  const mark = (p) =>
    nodes.rect(p[0] - 2.9 * dot, p[1] - 2.9 * dot, 5.8 * dot, 5.8 * dot)
  const handle = (p, q) => {
    arms.moveTo(...p)
    arms.lineTo(...q)
    controls.moveTo(q[0] + 2.55 * dot, q[1])
    controls.arc(...q, 2.55 * dot, 0, 2 * Math.PI)
  }
  if (partial || withPoints) {
    for (const part of item.parts) {
      if (part.begin > length) break
      let pts = part.pts
      if (prev !== pts[0]) path.moveTo(...pts[0])
      if (withPoints) {
        mark(pts[0])
        if (pts.length > 2) {
          handle(pts[0], pts[1])
          handle(pts.at(-1), pts.at(-2))
        }
      }
      if (part.end > length) {
        t = parameter(part, length)
        const left = split(pts, t)
        append(path, left)
        pen = left.at(-1)
        current = pts
        if (withPoints) mark(pts.at(-1))
        break
      }
      append(path, pts)
      prev = pts.at(-1)
    }
  }
  if (partial) ctx.stroke(path)
  if (withPoints) {
    ctx.globalAlpha = 1 - settle
    ctx.lineWidth = 1.05 * a
    ctx.strokeStyle = red
    ctx.stroke(arms)
    ctx.fillStyle = red
    ctx.fill(controls)
    ctx.lineWidth = 1.35 * dot
    ctx.fillStyle = '#fffefa'
    ctx.fill(nodes)
    ctx.stroke(nodes)
    if (current && current.length > 2) {
      let row = current
      while (row.length > 2) {
        row = row.slice(1).map((pt, i) => mix(row[i], pt, t))
        ctx.beginPath()
        ctx.moveTo(...row[0])
        for (const p of row.slice(1)) ctx.lineTo(...p)
        ctx.strokeStyle = 'rgba(236,82,41,.65)'
        ctx.stroke()
        for (const p of row) {
          ctx.beginPath()
          ctx.arc(...p, 1.9 * a, 0, Math.PI * 2)
          ctx.fillStyle = red
          ctx.fill()
        }
      }
    }
    ctx.globalAlpha = 1
  }
  if (pen) {
    ctx.beginPath()
    ctx.arc(...pen, 11 * a, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(235,77,32,.17)'
    ctx.fill()
    ctx.beginPath()
    ctx.arc(...pen, 5 * a, 0, Math.PI * 2)
    ctx.fillStyle = red
    ctx.fill()
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 1.6 * a
    ctx.stroke()
    return { t, degree: current.length - 1 }
  }
}
// Cache only the static background. A scrubbed frame never depends on earlier frames.
const backgrounds = new WeakMap()
export function paint(ctx, scene, opt, time, w, h, unit = 1, cycling = false) {
  if (scene.cursive)
    return scriptPaint(ctx, scene, opt, time, w, h, unit, cycling)
  if (scene.hand) return handPaint(ctx, scene, opt, time, w, h, unit, cycling)
  const fade = cycling && opt.loop ? ease((time - 0.96) / 0.04) : 0
  const scale = Math.min((w * 0.86) / scene.width, (h * 0.735) / scene.height)
  const ox = w / 2,
    oy = h / 2 - ((scene.top + scene.bottom) * scale) / 2
  const canvas = ctx.canvas,
    r = ctx.getTransform().a
  const key = [w, h, r, unit, scale, ox, oy].join(',')
  let bg = backgrounds.get(ctx)
  if (opt.guides && (!bg || bg.key !== key || bg.scene !== scene)) {
    const surface = document.createElement('canvas')
    surface.width = canvas.width
    surface.height = canvas.height
    const ctx = surface.getContext('2d', { alpha: false })
    ctx.scale(r, r)
    ctx.fillStyle = '#f8f8f5'
    ctx.fillRect(0, 0, w + 1, h + 1)
    ctx.fillStyle = '#d8d9d3'
    ctx.beginPath()
    for (let x = 10 * unit; x < w; x += 20 * unit)
      for (let y = 10 * unit; y < h; y += 20 * unit) {
        ctx.moveTo(x + unit, y)
        ctx.arc(x, y, 0.86 * unit, 0, 2 * Math.PI)
      }
    ctx.fill()
    guides(ctx, scene, scale, ox, oy, w, h, unit)
    bg = { key, scene, surface }
    backgrounds.set(canvas.getContext('2d'), bg)
  }
  if (opt.guides) {
    ctx.save()
    ctx.resetTransform()
    ctx.drawImage(bg.surface, 0, 0)
    ctx.restore()
  } else {
    ctx.fillStyle = '#f8f8f5'
    ctx.fillRect(0, 0, w + 1, h + 1)
  }
  let count = 0,
    detail
  for (const item of scene.items) {
    const start = opt.parallel ? 0 : item.start
    const span = opt.parallel ? 0.83 : item.span
    const p = limit((time - start) / span)
    const settle = ease((time - start - span) / Math.min(0.085, span * 0.65))
    if (p > 0) count++
    ctx.save()
    ctx.translate(ox + item.x * scale, oy + item.y * scale)
    ctx.scale(scale, -scale)
    if (fade) {
      if (opt.ghost) plot(ctx, item, 0, 0, scale, unit, opt)
      ctx.globalAlpha = 1 - fade
      if (opt.fill) {
        ctx.fillStyle = ink
        ctx.fill(item.full)
      } else {
        ctx.lineWidth = (2 * unit) / scale
        ctx.strokeStyle = ink
        ctx.stroke(item.full)
      }
      ctx.restore()
      continue
    }
    const state = plot(ctx, item, p, settle, scale, unit, opt)
    if (state && (!detail || state.degree >= detail.degree)) detail = state
    ctx.restore()
  }
  return { count, detail }
}
