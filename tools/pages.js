import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { deflateRawSync } from 'node:zlib'
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

// Only the web build is split. The atlas and player remain independently usable.
export async function webAssets(fontNames, packed) {
  fs.mkdirSync('site/data', { recursive: true })
  function asset(name, data, ext = 'bin') {
    const hash = createHash('sha256').update(data).digest('hex').slice(0, 12)
    const url = 'data/' + name + '-' + hash + '.' + ext
    fs.writeFileSync('site/' + url, data)
    return url
  }
  const compress = (data) => deflateRawSync(data, { level: 9 })
  const fonts = {},
    strokes = {},
    columns = {}
  for (const file of fontNames) {
    const key = file.split('.')[0]
    fonts[key] = asset(
      'font-' + key,
      compress(fs.readFileSync('assets/' + file)),
    )
  }
  for (const [page, data] of Object.entries(JSON.parse(packed)))
    strokes[page] = asset('strokes-' + page, Buffer.from(data, 'base64'))

  const read = (name) => JSON.parse(fs.readFileSync('assets/' + name + '.json'))
  const glyphs = read('lanting'),
    pen = read('pen')
  // Preserve the source index for context-sensitive matching and variant selection.
  const corpus = glyphs.map(({ ch, col, i, rect }, id) =>
    id < 4 ? { ...glyphs[id], pen: pen[id] } : { ch, col, i, rect },
  )
  for (const col of new Set(glyphs.map((d) => d.col))) {
    const rows = glyphs.flatMap(({ loops, density, col: c }, id) =>
      c === col && id >= 4 ? [{ id, loops, density, pen: pen[id] }] : [],
    )
    columns[col] = asset('column-' + col, compress(JSON.stringify(rows)))
  }

  // Use a thumbnail for the tiny controls, and the original scan in the picker.
  const original = asset(
    'shenlong',
    fs.readFileSync('assets/shenlong.jpg'),
    'jpg',
  )
  const browser = await chromium.launch()
  let preview
  try {
    const p = await browser.newPage({ offline: true })
    await p.goto(pathToFileURL(resolve('assets/shenlong.jpg')).href)
    const jpeg = await p.evaluate(async () => {
      const img = document.images[0]
      await img.decode()
      const c = document.createElement('canvas')
      c.width = 1440
      c.height = Math.round((c.width * img.naturalHeight) / img.naturalWidth)
      const ctx = c.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, 0, 0, c.width, c.height)
      return c.toDataURL('image/jpeg', 0.77).split(',')[1]
    })
    preview = asset('preview', Buffer.from(jpeg, 'base64'), 'jpg')
  } finally {
    await browser.close()
  }
  return { corpus, files: { fonts, strokes, columns, preview, original } }
}
