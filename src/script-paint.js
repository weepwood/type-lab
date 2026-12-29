import { ricePaper, noise, distances } from './ink'
import { drawTool } from './brush'
const cap = (v) => Math.min(1, Math.max(0, v))
const smooth = (v) => cap(v) ** 2 * (3 - 2 * cap(v))
const mix = (a, b, t) => a + (b - a) * t
function route(raw, note, weight) {
  const pts = []
  for (let i = 0; i < raw.length; i += 2)
    pts.push(
      note ? [raw[i], raw[i + 1], note.force[i / 2]] : [raw[i], raw[i + 1]],
    )
  const out = [pts[0]]
  for (let i = 1; i < pts.length - 1; i++) {
    const mid = pts[i]
    const near = (q) => {
      const r = Math.min(
        0.44,
        21 / (Math.hypot(q[0] - mid[0], q[1] - mid[1]) || 1),
      )
      return mid.map((v, j) => mix(v, q[j], r))
    }
    const a = near(pts[i - 1]),
      b = near(pts[i + 1])
    const samples = note ? 2 : 5
    for (let k = 0; k <= samples; k++) {
      const t = k / samples
      out.push(a.map((v, j) => mix(mix(v, mid[j], t), mix(mid[j], b[j], t), t)))
    }
  }
  out.push(pts.at(-1))
  let length = 0
  const points = []
  for (const [x, y, f] of out) {
    const last = points.at(-1)
    const d = last ? Math.hypot(x - last.x, y - last.y) : 0
    if (last && d < 0.05) continue
    if (last) {
      last.vx = (x - last.x) / d
      last.vy = (y - last.y) / d
      const prev = points.at(-2)
      const turn = prev ? 1 - (prev.vx * last.vx + prev.vy * last.vy) : 0
      if (note) {
        // The time coordinate is shared by contact projection and brush pose.
        const resistance = 0.61 + (0.77 * (f + last.force)) / 2
        const corner = Math.min(1.4, Math.sqrt(Math.max(0, turn)) * 1.32)
        length += d * resistance + corner * Math.min(10, d * 1.25)
      } else length += d + Math.min(d * 0.82, turn * 26)
    }
    points.push({
      x,
      y,
      l: length,
      force: note ? cap(f + (weight - 5) * 0.046) : undefined,
    })
  }
  if (points.length < 2)
    return route([out[0][0], out[0][1], out[0][0] + 1, out[0][1] + 1])
  Object.assign(points.at(-1), { vx: points.at(-2).vx, vy: points.at(-2).vy })
  return { points, length }
}
export function prepareScript(layout) {
  let clock = 0
  const steps = []
  const items = layout.items.map((base, i) => {
    const data = base.entry || base.still
    const item = {
      ...base,
      order: i,
      path: new Path2D(data.path),
      data,
      start: clock,
      parts: [],
    }
    if (!base.entry) {
      clock += 117
      item.end = clock
      return item
    }
    for (const raw of base.entry.strokes) {
      const note = data.notation?.[item.parts.length]
      const [pace, weight] = data.beat ?? [5, 5]
      const { points, length } = route(raw, note, weight),
        n = data.strokes.length
      const prev = steps.at(-1)
      if (note && prev?.note && prev.item.order >= i - 1) {
        const a = prev.points.at(-1),
          b = points[0],
          dx = b.x + item.x - a.x - prev.x,
          dy = b.y + item.y - a.y - prev.y
        const distance = Math.hypot(dx, dy)
        const different = prev.item !== item,
          column = different && layout.whole && prev.item.col !== item.col
        const link = !different && note.group === prev.note.group
        const align =
          (dx * (a.vx + b.vx) + dy * (a.vy + b.vy)) /
          (2 * Math.max(1, distance))
        const gap = column
          ? 318
          : (different ? 41 : link ? 7 : 14) +
            Math.min(different ? 124 : 88, Math.pow(distance, 0.78) * 1.37) *
              (1 - 0.25 * align)
        prev.air = column ? 1 : cap((distance + 15) / (link ? 230 : 158))
        prev.reach = column ? 0 : Math.min(different ? 68 : 36, distance * 0.36)
        clock = prev.done =
          prev.end +
          gap +
          (different ? Math.max(0, prev.item.data.beat[0] - 5) * 17 : 0)
        if (different) item.start = clock
      }
      const factor = note
        ? (1 + (pace - 5) * 0.072) *
          (note.mark === '!' ? 1.08 : note.mark === '.' ? 0.84 : 1)
        : 1 + 0.074 * Math.sin(steps.length * 2.3)
      const start = clock,
        end = start + (note ? 30 : 36) + length * factor
      const step = {
        start,
        end,
        done: end + 46,
        note,
        points,
        length,
        x: item.x,
        y: item.y,
        index: steps.length,
        char: item.char,
        n,
        local: item.parts.length + 1,
      }
      steps.push(step)
      step.item = item
      item.parts.push(step)
      clock = step.done
    }
    item.travel = item.parts.reduce((n, p) => n + p.length + 33, 0)
    item.end = item.parts.at(-1).end
    clock += 72
    return item
  })
  const span = Math.max(1, clock / (layout.whole ? 0.993 : 0.934))
  for (const p of [...steps, ...items]) {
    p.start /= span
    p.end /= span
    if (p.done) p.done /= span
  }
  return { ...layout, items, steps, seconds: span / (layout.whole ? 810 : 377) }
}
// Assign a time of first contact to each pixel of the *original* filled glyph.
// The wide brush deposits ink over crossings before the second pass. No part
// of this map ever creates connecting lines outside of the font outline.
function makeMap(g, k) {
  const [left, top, width, height] = g.data.box
  const x0 = left - 4,
    y0 = top - 4
  const canvas = document.createElement('canvas')
  const w = (canvas.width = Math.ceil((width + 8) * k)),
    h = (canvas.height = Math.ceil((height + 8) * k))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.setTransform(g.data.k * k, 0, 0, -g.data.k * k, -x0 * k, (240 - y0) * k)
  ctx.fill(g.path)
  ctx.resetTransform()
  const img = ctx.getImageData(0, 0, w, h),
    buf = img.data,
    field = distances(buf, w, h)
  const at = new Float32Array(w * h).fill(1),
    best = new Float32Array(w * h).fill(Infinity)
  const force = g.data.notation ? new Float32Array(w * h) : null,
    side = new Float32Array(w * h),
    adv = new Float32Array(w * h)
  const targetX = new Int16Array(w * h),
    targetY = new Int16Array(w * h)
  const duration = g.end - g.start
  for (const p of g.parts) {
    for (let m = 1; m < p.points.length; m++) {
      const a = p.points[m - 1],
        b = p.points[m]
      const r = g.data.manual ? 27 : 19
      const x1 = Math.max(0, Math.floor((Math.min(a.x, b.x) - r - x0) * k)),
        x2 = Math.min(w, Math.ceil((Math.max(a.x, b.x) + r - x0) * k))
      const y1 = Math.max(0, Math.floor((Math.min(a.y, b.y) - r - y0) * k)),
        y2 = Math.min(h, Math.ceil((Math.max(a.y, b.y) + r - y0) * k))
      const d = Math.hypot(b.x - a.x, b.y - a.y)
      for (let y = y1; y < y2; y++) {
        const dy = y0 + (y + 0.5) / k - a.y
        for (let x = x1; x < x2; x++) {
          const j = y * w + x
          if (!buf[4 * j + 3]) continue
          const dx = x0 + (x + 0.5) / k - a.x
          const len = dx * a.vx + dy * a.vy,
            u = cap(len / d)
          const offset = dy * a.vx - dx * a.vy
          const gap = (len - d * u) ** 2 + offset * offset
          if (gap >= best[j] || gap > r * r) continue
          const along = mix(a.l, b.l, u)
          const t = cap(
            (along + 12 + (len - u * d) * 0.52 + Math.min(13, gap * 0.032)) /
              (p.length + 33),
          )
          const v = (mix(p.start, p.end, t) - g.start) / duration
          if (
            best[j] < Math.min(145, (field[j] / k + 4) ** 2 * 0.76) &&
            v > at[j] + 0.06
          )
            continue
          targetX[j] = Math.round((u * d * a.vx - dx) * k)
          targetY[j] = Math.round((u * d * a.vy - dy) * k)
          best[j] = gap
          side[j] = offset
          adv[j] = along
          if (force) force[j] = mix(a.force, b.force, u)
          at[j] = v
        }
      }
    }
  }
  // Test the winning projection only. Drop it if the path crosses bare paper.
  for (let j = 0; j < w * h; j++) {
    if (!isFinite(best[j]) || best[j] <= (field[j] / k + 1.2) ** 2) continue
    const n = Math.ceil(Math.sqrt(best[j]) * Math.min(k, 0.87))
    for (let z = 1; z < n; z++) {
      const atPixel =
        j +
        Math.round((targetX[j] * z) / n) +
        w * Math.round((targetY[j] * z) / n)
      if (!buf[4 * atPixel + 3]) {
        best[j] = Infinity
        break
      }
    }
  }
  // Extend the timing through thin tips connected to the same ink region.
  for (let pass = 0; pass < 2; pass++) {
    const step = pass ? -1 : 1
    for (let j = pass ? w * h - 1 : 0; j >= 0 && j < w * h; j += step) {
      if (!buf[4 * j + 3] || isFinite(best[j])) continue
      for (const r of [
        j - step,
        j - w * step,
        j - (w + 1) * step,
        j - (w - 1) * step,
      ]) {
        if (!isFinite(best[r])) continue
        best[j] = best[r] + 1
        at[j] = at[r]
        side[j] = side[r]
        adv[j] = adv[r]
        if (force) force[j] = force[r]
        break
      }
    }
  }
  // Small isolated specks are carried by the closest portion of the brush.
  for (let j = 0; j < w * h; j++)
    if (buf[4 * j + 3] && !isFinite(best[j])) {
      let min = Infinity
      const x = x0 + (j % w) / k,
        y = y0 + Math.floor(j / w) / k
      for (const p of g.parts)
        for (const q of p.points) {
          const d = (q.x - x) ** 2 + (q.y - y) ** 2
          if (d < min) {
            min = d
            if (force) force[j] = q.force
            at[j] = (mix(p.start, p.end, q.l / p.length) - g.start) / duration
          }
        }
    }
  return {
    canvas,
    ctx,
    img,
    x0,
    y0,
    w,
    h,
    k,
    at,
    opacity: new Uint8ClampedArray(w * h),
    field,
    side,
    adv,
    force,
    original: buf.slice(),
  }
}
function tint(rec, g, opt) {
  const { w, h, img, x0, y0, k, at, opacity, field, side, adv, original } = rec
  const buf = img.data
  const map = g.data.density ? atob(g.data.density) : null
  function deposited(x, y) {
    const [sw, sh] = g.data.raster
    const dx = Math.min(sw - 1, Math.max(0, x / g.data.k)),
      dy = Math.min(sh - 1, Math.max(0, sh + (y - 240) / g.data.k))
    const i = Math.floor(dx),
      r = Math.floor(dy)
    const sample = (row) =>
      mix(
        map.charCodeAt(row * sw + i),
        map.charCodeAt(row * sw + Math.min(sw - 1, i + 1)),
        dx - i,
      )
    return mix(sample(r), sample(Math.min(sh - 1, r + 1)), dy - r) / 255
  }
  buf.set(original)
  const ink = opt.ink * 0.01,
    dry = opt.fly * 0.01,
    press = opt.pressure * 0.01
  const seed = g.order * 43.35 + g.char.codePointAt(0) * 0.143
  for (let j = 0; j < w * h; j++) {
    const v = 4 * j
    if (!buf[v + 3]) continue
    const x = x0 + (j % w) / k,
      y = y0 + Math.floor(j / w) / k
    const grain = noise(x * 1.93, y * 1.93),
      wet = noise(x / 14 + seed, y / 14)
    const depth = field[j] / k
    const drag = adv[j],
      u = at[j]
    const hairs =
      side[j] +
      0.55 * noise(drag / 21, seed + side[j] / 6) +
      0.35 * Math.sin(drag * 0.041 + seed)
    const split =
      0.82 * noise(hairs * 1.3 + seed, drag / 31) +
      0.45 * noise(hairs * 0.54, drag / 12 + seed) +
      0.26 * noise(hairs * 2.2, drag / 7)
    const pressure = rec.force
      ? rec.force[j]
      : cap(
          0.42 +
            Math.min(0.31, depth * 0.036) +
            0.26 * Math.sin(drag * 0.043 + seed),
        )
    const pool = cap(
      0.72 +
        0.24 * pressure +
        0.11 * wet +
        0.085 * split -
        0.32 * u +
        0.07 * Math.sin(seed),
    )
    const white =
      cap((split + 0.92 * dry + 0.38 * (1 - pool) - 1.34) * 3.2) * dry
    const rim = cap(0.57 + depth * k * 0.64 + grain * 0.66 + wet * 0.18)
    const shade = cap(
      0.143 +
        ink * 0.73 +
        0.25 * (pool - 0.4) +
        press * 0.13 * (pressure - 0.36) +
        0.051 * grain +
        0.047 * wet,
    )
    const tone = Math.round(10 + 13 * (1 - pool) + grain * 4)
    buf[v] = tone
    buf[v + 1] = tone + 1
    buf[v + 2] = tone
    opacity[j] =
      buf[v + 3] *
      (map
        ? (0.27 + 0.73 * deposited(x, y)) *
          (0.49 * shade + 0.51 * ink) *
          (1 + (pressure - 0.55) * 0.21 * press)
        : shade) *
      (1 - white) *
      rim
  }
  rec.last = -1
}
const cache = new WeakMap()
function show(ctx, item, t, k, opt) {
  const key = [k, opt.ink, opt.fly, opt.pressure].join('-')
  let rec = cache.get(item)
  if (!rec || rec.k !== k) {
    rec = makeMap(item, k)
    cache.set(item, rec)
  }
  if (rec.key !== key) {
    tint(rec, item, opt)
    rec.key = key
  }
  if (t !== rec.last) {
    const { img, opacity, at } = rec
    for (let i = 0; i < at.length; i++) {
      if (!opacity[i]) continue
      const age = (t - at[i]) * item.travel
      img.data[i * 4 + 3] =
        opacity[i] *
        (t === 1 ? 1 : smooth(age / 5) * (1 + 0.095 * cap(1 - age / 54)))
    }
    rec.ctx.putImageData(img, 0, 0)
    rec.last = t
  }
  ctx.drawImage(rec.canvas, rec.x0, rec.y0, rec.w / k, rec.h / k)
}
export function pose(scene, p, time, opt) {
  if (!p || time < scene.steps[0].start) return null
  if (time < p.start) p = scene.steps[p.index - 1]
  const f = cap((time - p.start) / (p.end - p.start))
  const l = cap((f * (p.length + 33) - 12) / p.length) * p.length
  let i = 1
  while (i < p.points.length - 1 && p.points[i].l < l) i++
  const a = p.points[i - 1],
    b = p.points[i],
    u = (l - a.l) / (b.l - a.l)
  const x = mix(a.x, b.x, u),
    y = mix(a.y, b.y, u)
  const next = scene.steps[p.index + 1],
    fly = cap((time - p.end) / ((next?.start ?? p.done) - p.end))
  const q = next?.points[0] ?? b,
    z = smooth(fly)
  const rec = cache.get(p.item)
  let thickness = 0
  if (rec) {
    const cx = Math.round((x - rec.x0) * rec.k),
      cy = Math.round((y - rec.y0) * rec.k)
    const at = cy * rec.w + cx
    thickness = rec.opacity[at] ? cap((rec.field[at] || 0) / (rec.k * 17)) : 0
  }
  const load = mix(
    0.56,
    p.note ? mix(a.force, b.force, u) : 0.17 + 0.74 * thickness,
    opt.pressure * 0.01,
  )
  // Preserve the exit tangent through an air movement, turning toward the next entry.
  const offset = (axis) =>
    3 * z * (1 - z) * (p.reach || 0) * ((1 - z) * b[axis] - z * q[axis])
  const lift = next ? Math.sin(Math.PI * fly) * (p.air ?? 1) : fly
  const depth =
    load *
    (0.14 + 0.86 * smooth(f * 10)) *
    (1 - 0.93 * smooth((f - 0.88) / 0.12))
  return {
    x: mix(x + p.x, q.x + (next?.x ?? p.x), z) + offset('vx'),
    y: mix(y + p.y, q.y + (next?.y ?? p.y), z) + offset('vy'),
    vx: mix(mix(a.vx, b.vx, u), q.vx, z),
    vy: -mix(mix(a.vy, b.vy, u), q.vy, z),
    lift,
    depth,
    alpha: next ? 1 : 1 - smooth(fly),
    phase:
      fly > 0
        ? '提锋'
        : f < 0.1
          ? '落笔'
          : f > 0.89
            ? '收锋'
            : depth > 0.65
              ? '按笔'
              : depth < 0.38
                ? '牵丝'
                : '行笔',
  }
}
export function scriptPaint(ctx, scene, opt, time, w, h, unit, cycling) {
  ricePaper(ctx, w, h, unit, opt.rice)
  const s =
    scene.whole && !opt.overview
      ? Math.min((h * 0.85) / scene.height, w / (3 * 480))
      : Math.min((w * 0.86) / scene.width, (h * 0.76) / scene.height)
  let ox = (w - scene.width * s) / 2,
    oy = (h - scene.height * s) / 2
  const k = Math.min(
    3.55,
    Math.max(
      scene.whole ? 0.16 : 0.42,
      Math.round(ctx.getTransform().a * s * 11) / 10,
    ),
  )
  const fade =
    cycling && opt.loop
      ? scene.whole
        ? smooth((time - 0.995) * 200)
        : smooth((time - 0.96) * 25)
      : 0
  const active =
    scene.steps.find((p) => time <= p.done + 1e-8) ?? scene.steps.at(-1)
  ctx.save()
  if (scene.whole && !opt.overview) {
    // A camera follows the current column without jumping between individual glyphs.
    const g = active.item

    const first = scene.items.find((it) => it.col === g.col)
    const col =
      g.col > 1
        ? g.col - 1 + smooth((time - first.start + 0.0003) / 0.0014)
        : g.col
    const cx = ((1550 - (col - 1) * 55.6) * 3 * 3629) / 1760
    ox =
      w >= scene.width * s
        ? ox
        : Math.min(
            w * 0.06,
            Math.max(w * 1.07 - scene.width * s, w * 0.37 - cx * s),
          )
  }
  ctx.translate(ox, oy)
  ctx.scale(s, s)
  for (const g of scene.items) {
    if (scene.whole && (ox + g.x * s > w || ox + (g.x + g.data.box[2]) * s < 0))
      continue
    if (time <= g.start && !opt.copybook) break
    ctx.save()
    ctx.translate(g.x, g.y)
    const t = cap((time - g.start) / (g.end - g.start))
    if (opt.copybook || g.still) {
      ctx.save()
      ctx.translate(0, 240)
      ctx.scale(g.data.k, -g.data.k)
      ctx.fillStyle = '#191912'
      ctx.globalAlpha = g.still ? smooth(t) * (1 - fade) : 0.105
      ctx.fill(g.path)
      ctx.restore()
    }
    if (g.entry && t > 0) {
      ctx.globalAlpha = 1 - fade
      show(ctx, g, t, k, opt)
    }
    ctx.restore()
  }
  ctx.restore()
  const tool = pose(scene, active, time, opt)
  if (opt.tool && tool && !fade)
    drawTool(
      ctx,
      { ...tool, x: tool.x / 0.3, y: tool.y / 0.3 },
      ox,
      oy,
      s * 0.3,
      unit,
    )
  return { detail: active, count: active?.index + 1 || 0, tool }
}
