import { brushState, wetStroke, ricePaper } from './ink'
import { drawTool, pose } from './brush'
// This renderer also runs in the exported player. It only uses embedded stroke paths.
const ink = '#23241f',
  red = '#e8502b'
const clamp = (x) => Math.max(0, Math.min(1, x))
const smooth = (x) => x * x * (3 - 2 * x)
const lerp = (a, b, p) => [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p]
const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1])

// Round sampled corners locally. Preserve the direction, start, end and sharp hooks.
function trajectory(raw) {
  const a = raw.filter((p, i) => !i || distance(p, raw[i - 1]) > 0.01)
  const points = [a[0]]
  for (let i = 1; i < a.length - 1; i++) {
    const p = a[i],
      before = lerp(p, a[i - 1], Math.min(0.42, 25 / distance(p, a[i - 1])))
    const after = lerp(p, a[i + 1], Math.min(0.42, 25 / distance(p, a[i + 1])))
    points.push(before)
    for (let k = 1; k <= 5; k++) {
      const t = k / 5
      points.push(lerp(lerp(before, p, t), lerp(p, after, t), t))
    }
  }
  points.push(a.at(-1))
  let len = 0
  const offsets = points.map((p, i) =>
    i ? (len += distance(points[i - 1], p)) : 0,
  )
  return { len, points, offsets }
}
export function prepareHand(layout) {
  let clock = 0
  const steps = []
  const items = layout.items.map((item) => {
    if (!item.entry) {
      const start = clock
      clock += 0.33
      return { ...item, start, path: new Path2D(item.path) }
    }
    const parts = item.entry.strokes.map((path, i) => {
      const a = trajectory(item.entry.medians[i])
      const start = clock
      const end = start + 0.38 + Math.pow(a.len / 400, 0.72)
      const done = end + (layout.brush ? 0.41 : 0.24)
      const part = {
        ...a,
        gx: item.x + layout.width / 2,
        gy: item.y,
        path: new Path2D(path),
        start,
        end,
        done,
        index: steps.length,
        local: i + 1,
        char: item.char,
        n: item.entry.strokes.length,
      }
      steps.push(part)
      clock = done
      return part
    })
    clock += 0.48
    return { ...item, parts }
  })
  // Leave time for the last character to settle and for a clean loop.
  const duration = Math.max(0.01, clock / 0.935)
  for (const p of steps) {
    p.start /= duration
    p.end /= duration
    p.done /= duration
  }
  for (const item of items)
    if (!item.entry) {
      item.start /= duration
      item.span = 0.3 / duration
    }
  return { ...layout, steps, items }
}
function practiceGrid(ctx, unit, current) {
  ctx.save()
  ctx.lineWidth = unit
  ctx.strokeStyle = current ? '#d8987e' : '#d8b6a6'
  ctx.strokeRect(2, 2, 1020, 1020)
  ctx.setLineDash([5 * unit, 5 * unit])
  ctx.strokeStyle = current ? '#dfb5a5' : '#e6ccc1'
  ctx.beginPath()
  ctx.moveTo(2, 2)
  ctx.lineTo(1022, 1022)
  ctx.moveTo(1022, 2)
  ctx.lineTo(2, 1022)
  ctx.moveTo(512, 2)
  ctx.lineTo(512, 1022)
  ctx.moveTo(2, 512)
  ctx.lineTo(1022, 512)
  ctx.stroke()
  ctx.restore()
}
// Project each point of the ink mask onto its closest median segment.
// Near hooks and sharp returns, the outgoing line must not reveal incoming ink.
let lastMask
function maskFor(part, scale, brush = false) {
  const { points, offsets, len } = part
  const k = brush ? scale : Math.min(1, Math.max(0.15, scale))
  if (lastMask?.part === part && lastMask.k === k && !!lastMask.side === brush)
    return lastMask
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1])
  const x0 = Math.floor(Math.min(...xs) - 140),
    y0 = Math.floor(Math.min(...ys) - 140)
  const surface = document.createElement('canvas')
  const w = (surface.width = Math.ceil((Math.max(...xs) + 140 - x0) * k))
  const h = (surface.height = Math.ceil((Math.max(...ys) + 140 - y0) * k))
  const paint = surface.getContext('2d')
  const rgba = paint.createImageData(w, h)
  const side = brush ? new Float32Array(w * h) : null
  const best = new Float32Array(w * h).fill(Infinity)
  const when = new Float32Array(w * h).fill(len + 56)
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      span = offsets[i] - offsets[i - 1]
    if (!span) continue
    const dx = (b[0] - a[0]) / span,
      dy = (b[1] - a[1]) / span
    const lo = i === 1 ? -55 : 0,
      hi = i === points.length - 1 ? span + 55 : span
    const left = Math.max(0, Math.floor((Math.min(a[0], b[0]) - 130 - x0) * k))
    const right = Math.min(w, Math.ceil((Math.max(a[0], b[0]) + 130 - x0) * k))
    const top = Math.max(0, Math.floor((Math.min(a[1], b[1]) - 130 - y0) * k))
    const bottom = Math.min(h, Math.ceil((Math.max(a[1], b[1]) + 130 - y0) * k))
    for (let j = top; j < bottom; j++) {
      const v = y0 + (j + 0.5) / k - a[1]
      for (let x = left; x < right; x++) {
        const u = x0 + (x + 0.5) / k - a[0]
        const l = Math.max(lo, Math.min(hi, dx * u + dy * v))
        const d = (u - l * dx) ** 2 + (v - l * dy) ** 2
        const index = j * w + x
        if (d < best[index]) {
          best[index] = d
          // Round the advancing tip slightly, without widening the strokes.
          if (side) side[index] = v * dx - u * dy
          when[index] =
            offsets[i - 1] + l + (brush ? 0 : Math.min(20, d * 0.006))
        }
      }
    }
  }
  const rgb = rgba.data
  for (let i = 0; i < w * h; i++) {
    rgb[4 * i] = rgb[4 * i + 1] = rgb[4 * i + 2] = 255
  }
  return (lastMask = {
    part,
    k,
    x0,
    y0,
    w,
    h,
    surface,
    paint,
    rgba,
    when,
    side,
  })
}
function writePart(ctx, part, progress, color) {
  const { path, len, points, offsets } = part
  const target = progress * (len + 130) - 55
  let i = 1
  while (i < points.length - 1 && offsets[i] < target) i++
  const a = points[i - 1],
    b = points[i]
  const q = (target - offsets[i - 1]) / (offsets[i] - offsets[i - 1] || 1)
  const pos = lerp(a, b, clamp(q))
  const { k, x0, y0, w, h, surface, paint, rgba, when } = maskFor(
    part,
    ctx.getTransform().a,
  )
  const rgb = rgba.data
  for (let j = 0; j < when.length; j++)
    rgb[4 * j + 3] = 255 * clamp((target - when[j]) * k * 0.8 + 0.5)
  paint.putImageData(rgba, 0, 0)
  paint.globalCompositeOperation = 'source-in'
  paint.fillStyle = color
  paint.fillRect(0, 0, w, h)
  ctx.save()
  ctx.clip(path)
  ctx.drawImage(surface, x0, y0, w / k, h / k)
  ctx.restore()
  return pos
}

function drawPen(ctx, point, unit) {
  ctx.save()
  ctx.beginPath()
  ctx.arc(...point, 12 * unit, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(237,79,37,.18)'
  ctx.fill()
  ctx.beginPath()
  ctx.arc(...point, 5 * unit, 0, Math.PI * 2)
  ctx.fillStyle = red
  ctx.fill()
  ctx.lineWidth = 1.8 * unit
  ctx.strokeStyle = '#fff'
  ctx.stroke()
  ctx.restore()
}
export function handPaint(ctx, scene, opt, time, w, h, unit, cycling) {
  const fade = cycling && opt.loop ? smooth(clamp((time - 0.96) / 0.04)) : 0
  const s = Math.min((w * 0.87) / scene.width, (h * 0.735) / scene.height)
  const x = (w - s * scene.width) / 2,
    y = (h - s * scene.height) / 2
  const pixels = unit / s
  if (opt.brush) ricePaper(ctx, w, h, unit, opt.rice)
  else {
    ctx.fillStyle = '#faf8f3'
    ctx.fillRect(0, 0, w + 1, h + 1)
  }
  const idx = scene.steps.findIndex((a) => time <= a.done + 1e-8)
  const active = scene.steps[idx < 0 ? scene.steps.length - 1 : idx]
  const tool = opt.brush ? pose(scene, active, time, opt) : null
  for (const g of scene.items) {
    ctx.save()
    ctx.translate(x + (g.x + scene.width / 2) * s, y + g.y * s)
    ctx.scale(s, s)
    if (!g.entry) {
      ctx.translate(0, 812)
      ctx.scale(g.factor, -g.factor)
      const shown = smooth(clamp((time - g.start) / g.span)) * (1 - fade)
      ctx.globalAlpha =
        !opt.brush && opt.paperGhost ? 0.13 + 0.87 * shown : shown
      ctx.fillStyle = ink
      ctx.fill(g.path)
      ctx.restore()
      continue
    }
    const inCell =
      active &&
      active.index >= g.first &&
      active.index < g.first + g.parts.length
    if (opt.brush ? opt.copybook : opt.squares)
      practiceGrid(ctx, pixels, inCell && time < 0.935)
    ctx.translate(0, 900)
    ctx.scale(1, -1)
    if (opt.brush ? opt.copybook : opt.paperGhost) {
      ctx.fillStyle = '#e6dfd4'
      for (const p of g.parts) ctx.fill(p.path)
    }
    for (const p of g.parts) {
      if (time <= p.start) break
      const t = clamp((time - p.start) / (p.end - p.start))
      if (opt.brush) {
        ctx.globalAlpha = 1 - fade
        wetStroke(ctx, p, opt, t < 1 ? brushState(p, time, opt) : null, maskFor)
        continue
      }
      const dry = clamp((time - p.end) / (p.done - p.end))
      const color =
        opt.highlight && dry < 1
          ? 'rgb(' +
            [223, 75, 37]
              .map((v, i) =>
                Math.round(v + ([35, 36, 31][i] - v) * smooth(dry)),
              )
              .join(',') +
            ')'
          : ink
      ctx.globalAlpha = 1 - fade
      if (t >= 1) {
        ctx.fillStyle = color
        ctx.fill(p.path)
      } else {
        const pen = writePart(ctx, p, 0.67 * t + 0.33 * smooth(t), color)
        if (opt.pen) drawPen(ctx, pen, pixels)
      }
    }
    ctx.restore()
  }
  if (opt.tool && tool && !fade) drawTool(ctx, tool, x, y, s, unit)
  return { count: active?.index + 1 || 0, detail: active, tool }
}
