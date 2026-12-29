// Ink on paper. All variation is spatial and seeded so seeking is frame independent.
const cap = (x) => Math.min(1, Math.max(0, x))
const smooth = (t) => cap(t) ** 2 * (3 - 2 * cap(t))
const bell = (x) => Math.exp(-x * x)
const blend = (a, b, t) => a + (b - a) * t
const rng = (seed) => () => {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
  return seed / 4294967296
}
const random = rng(29711)
const texture = Float32Array.from({ length: 512 * 512 }, () => random() * 2 - 1)
export function noise(x, y) {
  const xi = Math.floor(x),
    yi = Math.floor(y)
  const u = x - xi,
    v = y - yi,
    i = xi & 511,
    j = (xi + 1) & 511,
    k = (yi & 511) << 9,
    l = ((yi + 1) & 511) << 9
  return blend(
    blend(texture[k + i], texture[k + j], u),
    blend(texture[l + i], texture[l + j], u),
    v,
  )
}

let sheet
export function ricePaper(ctx, w, h, unit, enabled) {
  if (!enabled) {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, w + 1, h + 1)
    return
  }
  const pw = ctx.canvas.width,
    ph = ctx.canvas.height
  if (!sheet || pw !== sheet.width || ph !== sheet.height) {
    sheet = document.createElement('canvas')
    sheet.width = pw
    sheet.height = ph
    const paper = sheet.getContext('2d', { alpha: false })
    const data = paper.createImageData(pw, ph),
      rgba = data.data
    const ratio = Math.max(0.8, pw / 1180)
    const rand = rng(13359)
    for (let y = 0; y < ph; y++)
      for (let x = 0; x < pw; x++) {
        const a = x / ratio,
          b = y / ratio,
          at = (y * pw + x) * 4
        const edge = (x / pw - 0.5) ** 2 + (y / ph - 0.5) ** 2
        const grain =
          4.6 * noise(a / 123, b / 123) +
          2.9 * noise(a / 15, b / 15) +
          2 * noise(a / 4, b / 4) +
          9 * (rand() - 0.5) -
          12 * edge
        rgba[at] = 248 + grain
        rgba[at + 1] = 243 + grain
        rgba[at + 2] = 229 + grain
        rgba[at + 3] = 255
      }
    paper.putImageData(data, 0, 0)
    for (let i = 0; i < (pw * ph) / 85; i++) {
      const x = rand() * pw,
        y = rand() * ph,
        angle = rand() * Math.PI * 2,
        len = (1 + rand() ** 4 * 24) * ratio
      paper.lineWidth = (0.24 + rand() * 0.68) * ratio
      paper.strokeStyle =
        rand() > 0.36 ? 'rgba(118,92,47,.085)' : 'rgba(255,255,250,.38)'
      paper.beginPath()
      paper.moveTo(x, y)
      paper.quadraticCurveTo(
        x + 0.5 * len * Math.cos(angle + 0.35),
        y + 0.5 * len * Math.sin(angle + 0.35),
        x + len * Math.cos(angle),
        y + len * Math.sin(angle),
      )
      paper.stroke()
    }
  }
  ctx.save()
  ctx.resetTransform()
  ctx.drawImage(sheet, 0, 0)
  ctx.restore()
}
function position(p, d) {
  const { points, offsets, len } = p
  d = Math.max(0, Math.min(len, d))
  let i = 1
  while (i < points.length - 1 && offsets[i] < d) i++
  const u = (d - offsets[i - 1]) / (offsets[i] - offsets[i - 1] || 1)
  return [
    blend(points[i - 1][0], points[i][0], u),
    blend(points[i - 1][1], points[i][1], u),
  ]
}
function direction(p, d) {
  const a = position(p, d - 28),
    b = position(p, d + 28)
  const n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  return [(b[0] - a[0]) / n, (b[1] - a[1]) / n]
}
// Integrate dwell time along the path. Turns and loaded entry strokes take longer.
// The pressure function is a procedural model, the data only supplies geometry.
export function brushProfile(p) {
  if (p.profile) return p.profile
  const { len } = p,
    n = Math.ceil(len / 3) + 1,
    profile = []
  const [tx, ty] = direction(p, len)
  const prev = direction(p, Math.max(0, len - 100))
  const hook = prev[0] * tx + prev[1] * ty < 0.45 && len > 140
  const sweep = tx < -0.25 || hook || (ty < -0.16 && tx > 0.44 && len > 230)
  const dot = len < 182
  const phase = p.index * 2.63
  let elapsed = 0
  for (let i = 0; i <= n; i++) {
    const u = i / n,
      d = u * len,
      rem = len - d
    const a = direction(p, d - 26),
      b = direction(p, d + 26)
    const turn = cap(1 - a[0] * b[0] - a[1] * b[1])
    const entry = bell((d - 24) / 42),
      end = bell((rem - 42) / 49)
    const taper = smooth(rem / (sweep ? Math.min(108, len * 0.39) : 32))
    let force =
      0.53 +
      0.31 * entry +
      0.23 * turn +
      0.073 * Math.sin(phase + u * 6.4) +
      0.08 * Math.sin(2.8 * u)
    if (dot) force = 0.4 + 0.57 * Math.sin(u * 2.45)
    else if (!sweep) force += 0.32 * end
    else if (tx > 0 || hook) force += 0.23 * bell((rem - 97) / 63)
    force = cap(force * (0.34 + 0.66 * smooth(d / 20)) * (0.17 + 0.83 * taper))
    const dwell =
      1 +
      0.98 * entry +
      1.24 * turn +
      (!sweep ? 0.84 : 0.22) * end +
      0.18 * Math.sin(u * 8 + phase)
    elapsed += i ? dwell : 0
    profile.push({ force, turn, elapsed })
  }
  for (const a of profile) a.elapsed /= elapsed
  return (p.profile = { profile, sweep, dot })
}
export function brushState(p, time, opt) {
  const { profile, sweep, dot } = brushProfile(p)
  const f = cap((time - p.start) / (p.end - p.start))
  const phase = f < 0.12 ? '起笔' : f > 0.84 ? '收笔' : '行笔'
  const t = cap((f - 0.064) / 0.87)
  const target = blend(t, smooth(t), 0.26)
  let i = 1
  while (i < profile.length - 1 && profile[i].elapsed < target) i++
  const frac =
    (target - profile[i - 1].elapsed) /
    (profile[i].elapsed - profile[i - 1].elapsed || 1)
  const u = (i - 1 + frac) / (profile.length - 1)
  const d = u * p.len
  const [vx, vy] = direction(p, d)
  const [x, y] = position(p, d)
  const push = opt.pressure / 100
  const start = cap(f / 0.064),
    end = cap((f - 0.934) / 0.066)
  const back = (1 - start) * -11 + (sweep ? -13 : 13) * smooth(end)
  const depth =
    blend(0.56, blend(profile[i - 1].force, profile[i].force, frac), push) *
    (0.21 + 0.79 * start) *
    (1 - smooth(end))
  const edge = f < 0.064 ? -63 + 63 * start : f > 0.934 ? p.len + 79 * end : d
  return {
    x: x - vx * back + vy * (1 - start) * 9,
    y: y - vy * back - vx * (1 - start) * 9,
    vx,
    vy,
    edge,
    depth,
    phase: profile[i].turn > 0.34 && phase === '行笔' ? '顿笔' : phase,
  }
}

// Two-pass chamfer distance to the original silhouette, used to spread or lift the bristles.
export function distances(alpha, w, h) {
  const field = new Float32Array(w * h)
  for (let i = 0; i < field.length; i++) {
    const a = alpha[i * 4 + 3]
    field[i] = a === 0 || a === 255 ? 4096 : Math.abs(0.5 - a / 255)
  }
  for (let i = w + 1; i < field.length - w - 1; i++) {
    const inside = alpha[i * 4 + 3] >= 128
    field[i] =
      inside !== alpha[(i - 1) * 4 + 3] >= 128 ||
      inside !== alpha[(i - w) * 4 + 3] >= 128
        ? 0.5
        : Math.min(
            field[i],
            field[i - 1] + 1,
            field[i - w] + 1,
            field[i - w - 1] + 1.414,
            field[i - w + 1] + 1.414,
          )
  }
  for (let i = field.length - w - 2; i > w; i--) {
    const inside = alpha[i * 4 + 3] >= 128
    field[i] =
      inside !== alpha[(i + 1) * 4 + 3] >= 128 ||
      inside !== alpha[(i + w) * 4 + 3] >= 128
        ? 0.5
        : Math.min(
            field[i],
            field[i + 1] + 1,
            field[i + w] + 1,
            field[i + w - 1] + 1.414,
            field[i + w + 1] + 1.414,
          )
  }
  return field
}
function makeInk(p, mask, opt) {
  const { w, h, k, x0, y0, when, side } = mask
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k)
  ctx.fill(p.path)
  ctx.resetTransform()
  const img = ctx.getImageData(0, 0, w, h),
    rgba = img.data
  const field = distances(rgba, w, h)
  const { profile } = brushProfile(p)
  const seed = 13.93 * p.index + 3.53 * p.char.codePointAt(0)
  const density = opt.ink / 100,
    pressure = opt.pressure / 100,
    dry = opt.fly / 100
  const loading = 1 - ((0.055 * (p.local - 1)) % 0.23)
  const timing = new Float32Array(w * h)
  const alpha = new Uint8ClampedArray(w * h)
  const nibScale = p.n > 15 ? 0.72 : p.n > 10 ? 0.85 : 1
  for (let j = 0; j < w * h; j++) {
    const at = j * 4
    const inside = rgba[at + 3] >= 128
    const sd = (field[j] * (inside ? 1 : -1)) / k
    if (sd < -23) {
      rgba[at + 3] = 0
      continue
    }
    const x = x0 + (j % w) / k,
      y = y0 + Math.floor(j / w) / k
    const d = when[j],
      lateral = side[j],
      u = cap(d / p.len)
    const f = profile[Math.round(u * (profile.length - 1))]
    const load = blend(0.56, f.force, pressure)
    const grain = noise(x * 0.74, y * 0.74)
    const wash = noise(x / 28 + seed, y / 28)
    const pinch = (load - 0.53) * 28 * nibScale
    const tremor =
      noise(x * 0.09, y * 0.09) * 2.15 +
      noise(x * 0.24, y * 0.24) * 1.5 +
      grain * 1.15
    const border = sd + pinch + 2.25 + wash * 1.9 + tremor
    if (border < -7) {
      rgba[at + 3] = 0
      continue
    }
    const fibre =
      lateral +
      0.9 * noise(d / 48, seed + lateral * 0.06) +
      2.1 * Math.sin(u * 5.7 + seed)
    const hairs =
      0.88 * noise(fibre * 0.54 + seed, d / 101) +
      0.5 * noise(fibre * 0.2, d / 41 + seed) +
      0.32 * noise(fibre * 0.66, d / 17) +
      0.105 * grain
    const depletion =
      0.29 * u + 0.16 * cap(d / 900) + 0.37 * (1 - load) + 0.17 * (1 - density)
    const flow = cap(
      loading - depletion + 0.1 * wash + 0.09 * hairs + 0.13 * f.turn,
    )
    const gaps =
      cap((hairs + dry * 1.02 + 0.77 * depletion - 1.53 + 0.13 * wash) * 3.1) *
      dry
    const opacity = cap(
      0.19 +
        0.71 * density +
        0.26 * (flow - 0.45) +
        0.11 * load +
        0.035 * grain +
        0.043 * wash +
        0.018 * hairs,
    )
    const edge = cap(border * k + 0.5)
    const bloom = cap((border + 6) / 6) * 0.18 * (0.6 + load)
    const contact = cap(edge + bloom * (1 - edge))
    const tint = 11 + Math.round(14 * (1 - flow) + grain * 2)
    rgba[at] = tint
    rgba[at + 1] = tint + 1
    rgba[at + 2] = tint
    alpha[j] = rgba[at + 3] = 255 * contact * opacity * (1 - gaps)
    timing[j] = Math.min(
      p.len + 73,
      Math.max(
        -55,
        d + Math.min(25, lateral * lateral * 0.011) - 8 * load + grain * 1.4,
      ),
    )
  }
  ctx.putImageData(img, 0, 0)
  return { canvas, ctx, img, alpha, timing, x0, y0, k, w, h }
}
const stamps = new WeakMap()
export function wetStroke(ctx, p, opt, state, maskFor) {
  const scale = Math.min(1.22, Math.max(0.085, ctx.getTransform().a * 1.32))
  const key = [scale, opt.ink, opt.pressure, opt.fly].join('/')
  let rec = stamps.get(p)
  if (!rec || rec.key !== key) {
    const mask = maskFor(p, scale, true)
    rec = { key, ...makeInk(p, mask, opt), complete: true }
    stamps.set(p, rec)
  }
  const { w, h, k, x0, y0 } = rec
  if (state || !rec.complete) {
    if (!rec.img) Object.assign(rec, makeInk(p, maskFor(p, scale, true), opt))
    const { img, alpha, timing } = rec,
      rgba = img.data
    for (let i = 0; i < alpha.length; i++) {
      if (!alpha[i]) continue
      const age = state ? state.edge - timing[i] : Infinity
      // The fresh bead of ink darkens the leading edge, then the paper absorbs it.
      rgba[i * 4 + 3] =
        alpha[i] * cap(age * k * 0.65 + 0.5) * (1 + 0.14 * cap(1 - age / 78))
    }
    rec.ctx.putImageData(img, 0, 0)
    rec.complete = !state
  }
  ctx.drawImage(rec.canvas, x0, y0, w / k, h / k)
  if (!state) {
    rec.img = null
    rec.alpha = null
    rec.timing = null
  }
}
