import { Muxer, ArrayBufferTarget } from 'mp4-muxer'
import { paint } from './trace'
function save(blob, extension, hand) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download =
    (hand === 'flow'
      ? 'TypeLab-Xingshu.'
      : hand === 'brush'
        ? 'TypeLab-Brush.'
        : hand
          ? 'TypeLab-Hanzi.'
          : 'TypeLab-Bezier.') + extension
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
export function savePlayer(layout, settings) {
  const { text, pins, ...publicSettings } = settings
  const payload = JSON.stringify({ layout, settings: publicSettings }).replace(
    /</g,
    '\\u003c',
  )
  const page =
    '<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>贝塞尔动态书写</title><style>body{margin:0;background:#f8f8f5}canvas{display:block;width:100vw;height:100dvh;cursor:pointer}</style><canvas aria-label="单击或按空格播放与暂停"></canvas><script>window.drawingData=' +
    payload +
    (layout.hand
      ? ';window.strokeLicense=' +
        JSON.stringify(
          layout.cursive
            ? window.scriptLicenses[layout.face] || 'Local outline'
            : window.strokeLicense,
        ).replace(/</g, '\\u003c')
      : '') +
    ';' +
    PLAYER_SOURCE +
    '<\/script></html>'
  save(
    new Blob(
      [
        page.replace(
          '贝塞尔动态书写',
          layout.cursive
            ? layout.face === 'lanting'
              ? '兰亭序 · 神龙本'
              : '行书书法'
            : layout.brush
              ? '毛笔书法'
              : layout.hand
                ? '汉字笔顺'
                : '贝塞尔动态书写',
        ),
      ],
      { type: 'text/html;charset=utf-8' },
    ),
    'html',
    layout.cursive ? 'flow' : layout.brush ? 'brush' : layout.hand,
  )
}
export async function saveVideo(scene, settings, progress, signal) {
  const width = 1920,
    height = 1080,
    fps = 30,
    n = Math.round(settings.seconds * fps)
  const config = {
    codec: 'avc1.420028',
    width,
    height,
    bitrate: scene.whole ? 2500000 : 10000000,
    framerate: fps,
    latencyMode: 'quality',
  }
  if (
    !window.VideoEncoder ||
    !(await VideoEncoder.isConfigSupported(config)).supported
  )
    throw Error('codec')
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width, height, frameRate: fps },
    fastStart: 'in-memory',
  })
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })
  let error
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      try {
        muxer.addVideoChunk(chunk, meta)
      } catch (e) {
        error = e
      }
    },
    error: (e) => {
      error = e
    },
  })
  const pause = () => new Promise((r) => setTimeout(r, 5))
  try {
    encoder.configure(config)
    for (let i = 0; i < n; i++) {
      while (encoder.encodeQueueSize > 5 && !error && !signal.aborted)
        await pause()
      if (signal.aborted) return
      if (error) throw error
      paint(ctx, scene, settings, i / (n - 1), width, height, width / 1180)
      const frame = new VideoFrame(canvas, {
        timestamp: Math.round((i * 1e6) / fps),
        duration:
          Math.round(((i + 1) * 1e6) / fps) - Math.round((i * 1e6) / fps),
      })
      try {
        encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 })
      } finally {
        frame.close()
      }
      if (i % 6 === 0) {
        progress(Math.floor((i / n) * 100))
        await pause()
      }
    }
    await encoder.flush()
    if (signal.aborted) return
    if (error) throw error
    muxer.finalize()
    save(
      new Blob([muxer.target.buffer], { type: 'video/mp4' }),
      'mp4',
      scene.cursive ? 'flow' : scene.brush ? 'brush' : scene.hand,
    )
  } finally {
    if (encoder.state !== 'closed') encoder.close()
  }
}
