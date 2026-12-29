import { scrollTransport } from './full-player'
import { paint, compile } from './trace'
const scene = compile(window.drawingData.layout),
  opt = window.drawingData.settings
const canvas = document.querySelector('canvas'),
  ctx = canvas.getContext('2d')
let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches,
  t = playing ? 0 : 1,
  last = 0
const controls = scene.whole
  ? scrollTransport(
      scene,
      canvas,
      (p, run) => {
        t = p
        playing = run
        last = performance.now()
        draw()
      },
      toggle,
      draw,
    )
  : null
function draw() {
  controls?.update(t, playing)
  const ratio = Math.min(devicePixelRatio || 1, 2)
  const w = Math.round(innerWidth * ratio),
    h = Math.round(canvas.clientHeight * ratio)
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  paint(ctx, scene, opt, t, w, h, Math.max(0.75 * ratio, w / 1180), playing)
}
function frame(now) {
  if (playing) {
    t +=
      (Math.max(0, Math.min(100, now - last)) * (controls?.rate() || 1)) /
      (1000 * opt.seconds)
    if (t >= 1) {
      t = opt.loop ? 0 : 1
      playing = opt.loop
    }
    draw()
  }
  last = now
  requestAnimationFrame(frame)
}
function toggle() {
  if (t >= 1) t = 0
  playing = !playing
  controls?.update(t, playing)
  last = performance.now()
}
canvas.addEventListener('click', toggle)
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && e.target.tagName !== 'BUTTON') {
    e.preventDefault()
    toggle()
  }
})
window.addEventListener('resize', draw)
draw()
last = performance.now()
requestAnimationFrame(frame)
