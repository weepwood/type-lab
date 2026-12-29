import fs from 'node:fs'
import { deflateRawSync } from 'node:zlib'

// Independent compressed pages keep the initial parse small, even offline.
export function packStrokes() {
  const dir = 'node_modules/hanzi-writer-data/'
  const pages = {},
    map = {}
  const files = fs
    .readdirSync(dir)
    .filter((x) => x.endsWith('.json') && [...x].length === 6)
    .sort()
  let strokes = 0
  for (const filename of files) {
    const ch = filename.slice(0, -5)
    const entry = fs.readFileSync(dir + filename, 'utf8')
    const data = JSON.parse(entry)
    if (
      !data.strokes.length ||
      data.strokes.length !== data.medians.length ||
      data.medians.some(
        (m) =>
          m.length < 2 || m.every((p) => p[0] === m[0][0] && p[1] === m[0][1]),
      )
    )
      throw new Error('Invalid stroke data ' + ch)
    strokes += data.strokes.length
    const page = ch.codePointAt(0) >> 6
    ;(pages[page] ??= []).push(JSON.stringify(ch) + ':' + entry)
  }
  for (const [page, rows] of Object.entries(pages)) {
    map[page] = deflateRawSync('{' + rows.join(',') + '}', {
      level: 6,
    }).toString('base64')
  }
  console.log('Stroke records:', files.length, 'strokes:', strokes)
  return JSON.stringify(map)
}
