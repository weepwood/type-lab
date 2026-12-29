import { corpus, scrollGlyph, matches } from './scroll'
import { prepareScript, pose, scriptPaint } from './script-paint'
const $ = (id) => document.getElementById(id)
const opt = {
  ink: 91,
  pressure: 78,
  fly: 49,
  rice: true,
  tool: true,
  copybook: true,
}
const img = new Image(),
  canvas = $('art'),
  ctx = canvas.getContext('2d'),
  graph = $('graph'),
  g = graph.getContext('2d')
let id = 0,
  scene,
  d,
  t = 1,
  run = false,
  from = 0,
  to = 1,
  single = -1,
  mode = 0,
  stamp = 0
const cols = $('cols')
for (let col = 1; col <= 28; col++)
  cols.add(
    new Option(
      '第 ' +
        col +
        ' 列 · ' +
        corpus
          .filter((r) => r.col === col)
          .slice(0, 3)
          .map((r) => r.ch)
          .join(''),
      col,
    ),
  )
function list(parent, values, click) {
  const el = $(parent)
  el.replaceChildren()
  values.forEach((s, i) => {
    const b = document.createElement('button')
    b.textContent = s
    b.onclick = () => click(i)
    el.append(b)
  })
}
function mark(el, n) {
  Array.from($(el).children).forEach((x, i) =>
    x.setAttribute('aria-pressed', i === n),
  )
}
const active = (u) => scene.steps.find((p) => u <= p.done) || scene.steps.at(-1)
function select(i) {
  if (!corpus[i]) return
  id = i
  d = corpus[id]
  cols.value = d.col
  run = false
  single = -1
  to = 1
  from = 0
  t = 1
  $('notice').textContent = ''
  const entry = scrollGlyph(d),
    [l, top, w, h] = entry.box
  scene = prepareScript({
    items: [{ entry, char: d.ch, x: -l, y: -top }],
    width: w,
    height: h,
  })
  $('title').textContent = d.ch + '　' + d.col + ' 列 · ' + d.i + ' 位'
  document.querySelector('.num').textContent =
    String(i + 1).padStart(3, 0) + '   /   324'
  $('prev').disabled = !id
  $('next').disabled = id === 323
  const group = corpus.filter((r) => r.col === d.col)
  list(
    'glyphs',
    group.map((r) => r.ch),
    (idx) => select(group[idx].id),
  )
  const at = group.indexOf(d)
  mark('glyphs', at)
  const btn = $('glyphs').children[at]
  $('glyphs').scrollLeft =
    btn.offsetLeft -
    $('glyphs').firstChild.offsetLeft -
    $('glyphs').clientWidth / 2
  list('steps', ['全字', ...scene.steps.map((p) => p.local)], (n) => {
    if (mode === 1) mode = 0
    playPart(n - 1)
  })
  const [pace, weight] = entry.beat
  $('beat').textContent =
    (pace >= 6 ? '稍缓' : pace <= 3 ? '稍疾' : '中速') +
    ' · ' +
    (weight >= 6 ? '偏重' : weight <= 4 ? '偏轻' : '适中')
  $('warning').textContent = [7, 145, 200, 257, 323].includes(id)
    ? '此处墨色密集，部分笔画相互遮盖，交叠次序尤其难以判断。'
    : ''
  crop($('source').getContext('2d'), 180, 180, 0.81)
  draw()
}
function crop(c, w, h, k) {
  const [x, y, dx, dy] = d.rect,
    r = Math.min(w / dx, h / dy) * k
  c.fillStyle = '#e7d9b9'
  c.fillRect(0, 0, w, h)
  c.drawImage(
    img,
    w / 2 - (x + dx / 2) * r,
    h / 2 - (y + dy / 2) * r,
    img.width * r,
    img.height * r,
  )
}
function playPart(i) {
  single = i
  const p = scene.steps[i]
  from = p?.start || 0
  to = p?.end || 1
  t = from
  run = true
  stamp = performance.now()
  draw()
}
function toggle() {
  if (mode === 1) mode = 0
  if (t >= to - 1e-8) t = from
  run = !run
  stamp = performance.now()
  draw()
}
function point(c, x, y, r, color) {
  c.fillStyle = color
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.fill()
}
function draw() {
  const a = active(t),
    state = pose(scene, a, t, opt),
    seconds = scene.seconds
  const desired = Math.round(
    (canvas.width * canvas.clientHeight) / canvas.clientWidth,
  )
  if (desired && desired !== canvas.height) canvas.height = desired
  const { width: w, height: h } = canvas
  if (mode === 2) scriptPaint(ctx, scene, opt, t, w, h, w / 900, false)
  else {
    crop(ctx, w, h, 0.74)
    if (mode === 0) {
      const s = Math.min(w / scene.width, h / scene.height) * 0.74
      const x0 = (w - scene.width * s) / 2,
        y0 = (h - scene.height * s) / 2,
        px = w / canvas.clientWidth
      const X = (u) => x0 + u * s,
        Y = (u) => y0 + u * s
      ctx.save()
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      for (const p of scene.steps) {
        const focus = single === -1 || single === p.index
        if (focus && single < 0 && p.index < scene.steps.length - 1) {
          ctx.setLineDash([px * 3, px * 4])
          ctx.strokeStyle = '#268981'
          ctx.lineWidth = px * 1.45
          ctx.beginPath()
          for (let j = 0; j <= 24; j++) {
            const air = pose(scene, p, p.end + ((p.done - p.end) * j) / 24, opt)
            ctx.lineTo(X(air.x), Y(air.y))
          }
          ctx.stroke()
          ctx.setLineDash([])
        }
        const pts = p.points
        ctx.globalAlpha = focus ? 1 : 0.14
        const path = new Path2D()
        for (const pt of pts) path.lineTo(X(pt.x + p.x), Y(pt.y + p.y))
        ctx.strokeStyle = '#ffebc083'
        ctx.lineWidth = px * 3.7
        ctx.stroke(path)
        ctx.strokeStyle = p.start <= t ? '#d63e21' : '#dbcdb2'
        ctx.lineWidth = px * 1.85
        ctx.stroke(path)
        const x = X(pts[0].x + p.x),
          y = Y(pts[0].y + p.y)
        point(ctx, x, y, px * 3.8, '#fff0cf')
        point(ctx, x, y, px * 2.6, ctx.strokeStyle)
        const tip = pts[Math.floor(pts.length * 0.7)]
        if (pts.length > 4) {
          ctx.save()
          ctx.translate(X(tip.x + p.x), Y(tip.y + p.y))
          ctx.rotate(Math.atan2(tip.vy, tip.vx))
          ctx.scale(px, px)
          ctx.fillStyle = ctx.strokeStyle
          ctx.beginPath()
          ctx.moveTo(5, 0)
          ctx.lineTo(-4, -3.7)
          ctx.lineTo(-4, 3.7)
          ctx.fill()
          ctx.restore()
        }
      }
      ctx.globalAlpha = 1
      if (state && t < 1) {
        point(
          ctx,
          X(state.x),
          Y(state.y),
          px * (6 + state.depth * 5),
          '#fff9eb',
        )
        point(
          ctx,
          X(state.x),
          Y(state.y),
          px * (4 + state.depth * 5),
          state.lift ? '#226a64' : '#b42f18',
        )
      }
      ctx.restore()
    }
  }
  g.clearRect(0, 0, 900, 170)
  for (let y of [15, 85, 155]) {
    g.fillStyle = '#e0dacb'
    g.fillRect(0, y, 900, 2)
  }
  for (const p of scene.steps) {
    const x = p.start * 900
    if (a === p) {
      g.fillStyle = '#ecdcce'
      g.fillRect(x, 0, (p.end - p.start) * 900, 170)
    }
    g.beginPath()
    g.moveTo(x, 155)
    for (let j = 0; j <= 80; j++) {
      const u = p.start + ((p.end - p.start) * j) / 80
      g.lineTo(u * 900, 155 - pose(scene, p, u, opt).depth * 140)
    }
    g.lineTo(p.end * 900, 155)
    g.strokeStyle = '#226a64'
    g.lineWidth = 3.6
    g.stroke()
    g.closePath()
    g.fillStyle = '#24736224'
    g.fill()
  }
  g.fillStyle = '#a03420'
  g.fillRect(Math.min(896, t * 900), 0, 4, 170)
  $('play').textContent = run ? '暂停' : t >= to ? '回放' : '继续'
  $('part').textContent = '第 ' + a.local + ' / ' + scene.steps.length + ' 段'
  $('status').textContent = t >= to ? '收笔' : state.phase
  $('seek').value = 10000 * t
  document.querySelector('time').textContent =
    (t * seconds).toFixed(2) + ' / ' + seconds.toFixed(2) + ' s'
  mark('steps', single + 1)
  mark('modes', mode)
}
function seek(u) {
  run = false
  single = -1
  from = 0
  to = 1
  t = Math.min(1, Math.max(0, u))
  if (mode === 1) mode = 0
  draw()
}
function frame(now) {
  if (run) {
    t = Math.min(
      to,
      t +
        (Math.max(0, Math.min(80, now - stamp)) * Number($('speed').value)) /
          (1000 * scene.seconds),
    )
    if (t >= to) run = false
    draw()
  }
  stamp = now
  requestAnimationFrame(frame)
}
function find() {
  const value = $('query').value.trim(),
    hits = matches(value)
  const hit = /^\d+$/.test(value)
    ? corpus[+value - 1]
    : hits.find((r) => r.id > id) || hits[0]
  if (hit) select(hit.id)
  else $('notice').textContent = '请输入一个帖中字或 1–324 的编号。'
}
img.onload = () => {
  cols.onchange = () => select(corpus.find((r) => r.col === +cols.value).id)
  $('prev').onclick = () => select(id - 1)
  $('next').onclick = () => select(id + 1)
  $('find').onclick = find
  $('query').onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) find()
  }
  $('seek').oninput = (e) => seek(+e.target.value / 10000)
  graph.onclick = (e) => seek(e.offsetX / graph.clientWidth)
  canvas.onclick = $('play').onclick = toggle
  Array.from($('modes').children).forEach(
    (btn, i) =>
      (btn.onclick = () => {
        mode = i
        run = false
        if (mode === 2) playPart(single)
        else draw()
      }),
  )
  window.addEventListener('keydown', (e) => {
    if (e.target.matches('input,select')) return
    if (e.code === 'ArrowRight') select(id + 1)
    if (e.code === 'ArrowLeft') select(id - 1)
    if (e.code === 'Space') {
      e.preventDefault()
      toggle()
    }
  })
  select(0)
  new ResizeObserver(draw).observe(canvas)
  requestAnimationFrame(frame)
}
img.src = 'data:image/jpeg;base64,' + window.scrollImage
