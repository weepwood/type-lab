import { brushState } from './ink'
const clamp = (x) => Math.min(1, Math.max(0, x))
const smooth = (x) => x * x * (3 - 2 * x)
const mix = (a, b, t) => a + (b - a) * t
function gradient(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1)
  for (const [t, c] of stops) g.addColorStop(t, c)
  return g
}
function wood(ctx) {
  // Warm bamboo core, lacquer collar and two narrow brass bindings.
  ctx.fillStyle = gradient(ctx, 0, -11, 0, 11, [
    [0, '#40210e'],
    [0.06, '#77401a'],
    [0.22, '#c3853b'],
    [0.39, '#d8a862'],
    [0.58, '#a76224'],
    [0.85, '#734116'],
    [1, '#402414'],
  ])
  ctx.fillRect(103, -10.5, 1700, 21)
  for (let i = 0; i < 47; i++) {
    const y = 10.2 * Math.sin(i * 122.31)
    ctx.strokeStyle = i % 3 ? 'rgba(72,38,9,.23)' : 'rgba(252,217,149,.25)'
    ctx.lineWidth = 0.22 + (i % 7) * 0.045
    ctx.beginPath()
    ctx.moveTo(103, y)
    ctx.quadraticCurveTo(
      208 + Math.cos(i) * 100,
      y + Math.cos(i * 4) * 0.98,
      920,
      y - 0.4,
    )
    ctx.stroke()
  }
  const lacquer = gradient(ctx, 0, -12, 0, 12, [
    [0, '#110e0c'],
    [0.29, '#484037'],
    [0.38, '#6e675c'],
    [0.45, '#3b3530'],
    [0.73, '#1a1714'],
    [1, '#080807'],
  ])
  const brass = gradient(ctx, 0, -12, 0, 12, [
    [0, '#624020'],
    [0.32, '#e3bd7a'],
    [0.48, '#a47540'],
    [0.85, '#51311b'],
    [1, '#b5925f'],
  ])
  ctx.fillStyle = lacquer
  ctx.beginPath()
  ctx.roundRect(64, -12.3, 51, 24.6, 2)
  ctx.fill()
  ctx.fillStyle = brass
  for (const [x, w] of [
    [68, 1.6],
    [73, 0.75],
    [105, 0.9],
    [109, 2.3],
  ])
    ctx.fillRect(x, -12.3, w, 24.6)
  ctx.fillStyle = 'rgba(0,0,0,.3)'
  ctx.fillRect(115, -10.6, 1, 21.2)
}
function hairs(ctx, depth, bend, shadow) {
  const foot = 0.65 + depth * 10.6
  const belly = 12.8 + 4.2 * depth
  const line = (v, back = false) => {
    const p0 = [-foot * 0.6, foot * v],
      p1 = [10 - depth * 6, bend * 0.62 + (foot + 6) * v],
      p2 = [37, bend + belly * 1.26 * v],
      p3 = [66, bend * 0.6 + 10.9 * v]
    if (back) ctx.bezierCurveTo(...p2, ...p1, ...p0)
    else ctx.bezierCurveTo(...p1, ...p2, ...p3)
  }
  ctx.beginPath()
  ctx.moveTo(-foot * 0.6, -foot)
  line(-1)
  ctx.lineTo(66, bend * 0.6 + 10.9)
  line(1, true)
  ctx.quadraticCurveTo(-foot * 1.4, 0, -foot * 0.6, -foot)
  ctx.closePath()
  ctx.fillStyle = shadow
    ? '#241c16'
    : gradient(ctx, 0, 0, 67, bend * 0.6, [
        [0, '#090b0a'],
        [0.22, '#161711'],
        [0.42, '#282621'],
        [0.6, '#615644'],
        [0.79, '#b49e7f'],
        [1, '#847057'],
      ])
  ctx.fill()
  if (shadow) return
  ctx.save()
  ctx.clip()
  const gloss = gradient(ctx, 0, -belly + bend * 0.72, 0, belly + bend * 0.72, [
    [0, 'rgba(0,0,0,.48)'],
    [0.29, 'rgba(255,247,207,.19)'],
    [0.5, 'rgba(248,231,213,.03)'],
    [0.86, 'rgba(0,0,0,.42)'],
    [1, 'rgba(0,0,0,.78)'],
  ])
  ctx.fillStyle = gloss
  ctx.fillRect(-20, -50, 110, 100)
  ctx.restore()
  for (let i = 0; i < 98; i++) {
    const v = Math.sin(i * 132.79) * 1.018
    ctx.strokeStyle = i % 4 === 0 ? 'rgba(255,238,195,.17)' : 'rgba(5,4,3,.16)'
    ctx.lineWidth = 0.23 + (i % 6) * 0.054
    ctx.beginPath()
    ctx.moveTo(i % 8, foot * v)
    line(v)
    ctx.stroke()
  }
}
export function pose(scene, active, time, opt) {
  if (active && time < active.start) active = scene.steps[active.index - 1]
  if (!active) return null
  const cur = brushState(active, time, opt)
  const next = scene.steps[active.index + 1]
  const end = next ? next.start : active.done
  const t = clamp((time - active.end) / (end - active.end || 0.01))
  const a = smooth(t),
    height = Math.sin(Math.PI * t)
  const follow = next && t ? brushState(next, next.start, opt) : cur
  const x = mix(cur.x + active.gx, follow.x + (next?.gx ?? active.gx), a)
  const y = mix(
    900 - cur.y + active.gy,
    900 - follow.y + (next?.gy ?? active.gy),
    a,
  )
  const lift = next ? height : t
  const alpha = next ? 1 : 1 - smooth(t)
  return {
    x,
    y,
    depth: cur.depth,
    lift,
    alpha,
    phase: t > 0 ? '提笔' : cur.phase,
    vx: mix(cur.vx, follow.vx, a),
    vy: mix(cur.vy, follow.vy, a),
  }
}
export function drawTool(ctx, state, ox, oy, scale, unit) {
  if (!state || state.alpha <= 0) return
  const { depth, lift, vx, vy } = state
  const z = Math.max(0.45 * unit, Math.min(2.65 * unit, scale * 3.35))
  const x = ox + state.x * scale + lift * 14 * z,
    y = oy + state.y * scale - lift * 35 * z
  const angle = -0.94 - 0.09 * vx + 0.065 * vy + 0.055 * lift
  const bend = (vx * 0.82 - vy * 0.52) * depth * 9.7
  ctx.save()
  ctx.globalAlpha = state.alpha
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(z, z)
  ctx.save()
  ctx.translate(-5 - 11 * lift, 8 + lift * 14)
  // Offset the geometry out of view so that the paper receives only the soft shadow.
  const dx = ctx.canvas.width * 3
  ctx.shadowOffsetX = dx
  ctx.shadowBlur =
    (15 + lift * 17) * Math.hypot(ctx.getTransform().a, ctx.getTransform().b)
  ctx.shadowColor = 'rgba(40,23,8,.21)'
  const m = ctx.getTransform()
  ctx.setTransform(m.a, m.b, m.c, m.d, m.e - dx, m.f)
  ctx.globalAlpha *= 1 - lift * 0.4
  hairs(ctx, depth, bend, true)
  ctx.fillStyle = '#17130e'
  ctx.fillRect(64, -11 + bend * 0.6, 1200, 22)
  ctx.restore()
  hairs(ctx, depth, bend, false)
  ctx.translate(0, bend * 0.6)
  wood(ctx)
  ctx.restore()
}
