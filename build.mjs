import { webAssets } from './tools/pages.js'
import { packStrokes } from './tools/pack-strokes.js'
import { build } from 'esbuild'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { basename } from 'node:path'
const online = process.argv.includes('--pages')
const read = (p) => fs.readFileSync(p, 'utf8'),
  b64 = (p) => fs.readFileSync(p).toString('base64')
const fonts = [
  'PlayfairDisplay.ttf',
  'serif.otf',
  'sans.ttf',
  'Fraunces.ttf',
  'mono.ttf',
  'sc.ttf',
  'wei.ttf',
  'liu.ttf',
]
const files = online
  ? {}
  : Object.fromEntries(fonts.map((p) => [p.split('.')[0], b64('assets/' + p)]))
const licenses = [
  'LICENSE',
  ...fonts.map((f) => 'assets/' + f.split('.')[0] + '.txt'),
  'assets/hb.txt',
  'assets/unicode.txt',
  ...[
    'harfbuzzjs',
    'mp4-muxer',
    'fflate',
    '@phosphor-icons/react',
    'react',
    'react-dom',
    'scheduler',
    'tailwindcss',
  ].map((k) => 'node_modules/' + k + '/LICENSE'),
]
  .map((k) => k + '\n' + read(k))
  .join('\n\n')
const player = (
  await build({
    entryPoints: ['src/player.js'],
    bundle: true,
    write: false,
    minify: true,
    target: 'es2022',
  })
).outputFiles[0].text
const app = await build({
  splitting: online,
  metafile: online,
  outdir: 'site',
  entryNames: 'app-[hash]',
  chunkNames: 'data/chunk-[hash]',
  entryPoints: ['src/main.jsx'],
  bundle: true,
  minify: true,
  write: false,
  format: 'esm',
  target: 'es2022',
  jsx: 'automatic',
  external: ['module'],
  define: {
    PLAYER_SOURCE: JSON.stringify(player),
    'process.env.NODE_ENV': '"production"',
  },
  plugins: [
    {
      name: 'embed-wasm',
      setup(b) {
        b.onLoad({ filter: /harfbuzzjs.*index\.mjs$/ }, ({ path }) => ({
          contents: read(path).replace(
            'await createHarfBuzz()',
            'await createHarfBuzz({wasmBinary:Uint8Array.from(atob("' +
              b64('node_modules/harfbuzzjs/dist/harfbuzz.wasm') +
              '"), c=>c.charCodeAt(0))})',
          ),
        }))
      },
    },
  ],
})
execFileSync(process.execPath, [
  'node_modules/@tailwindcss/cli/dist/index.mjs',
  '-i',
  'src/style.css',
  '-o',
  'web.css',
  '--minify',
])
const handwriting = packStrokes()
const web = online ? await webAssets(fonts, handwriting) : null
const arphic = read('node_modules/hanzi-writer-data/ARPHICPL.TXT')
// Preload only static imports. The font engine remains behind a dynamic import.
const entry =
  online &&
  Object.keys(app.metafile.outputs).find(
    (path) => app.metafile.outputs[path].entryPoint === 'src/main.jsx',
  )
const hints = online
  ? [
      entry,
      ...app.metafile.outputs[entry].imports
        .filter((i) => i.kind === 'import-statement' && !i.external)
        .map((i) => i.path),
    ]
      .map(
        (path) =>
          '<link rel="modulepreload" href="./' +
          path.slice('site/'.length) +
          '">',
      )
      .join('')
  : ''
const html =
  '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>字体解剖室 · Type Lab</title>' +
  hints +
  '<style>' +
  read('web.css') +
  '</style></head><body><div id="root"><div class="boot">正在打开字体解剖室…</div></div><script id="credits" type="text/plain">' +
  '笔顺数据 · Hanzi Writer Data 2.0.1 · Make Me a Hanzi · Arphic Public License (见下方)\n' +
  read('assets/shenlong.txt') +
  '\n' +
  licenses +
  '\n\n' +
  arphic +
  '</script><script>window.typeFiles=' +
  JSON.stringify(files) +
  ';window.scrollImage="' +
  (online ? '' : b64('assets/shenlong.jpg')) +
  '";window.webAssets=' +
  JSON.stringify(web?.files ?? null) +
  ';window.lantingData=' +
  (online ? JSON.stringify(web.corpus) : read('assets/lanting.json')) +
  ';window.penData=' +
  (online ? 'null' : read('assets/pen.json')) +
  ';window.scriptLicenses=' +
  JSON.stringify({
    lanting: read('assets/shenlong.txt') + '\n' + read('assets/wei.txt'),
    wei: read('assets/wei.txt'),
    liu: read('assets/liu.txt'),
  }) +
  ';window.strokeFiles=' +
  (online ? '{}' : handwriting) +
  ';window.strokeLicense=' +
  JSON.stringify(arphic) +
  '</script>'
if (online) {
  for (const file of app.outputFiles) fs.writeFileSync(file.path, file.contents)
  fs.writeFileSync(
    'site/index.html',
    html +
      '<script type="module" src="./' +
      basename(entry) +
      '"></script></body></html>',
  )
  for (const page of ['atlas', 'scroll'])
    fs.copyFileSync('dist/' + page + '.html', 'site/' + page + '.html')
} else {
  fs.mkdirSync('dist', { recursive: true })
  fs.writeFileSync(
    'dist/index.html',
    html +
      '<script type="module">' +
      app.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') +
      '</script></body></html>',
  )
  const atlas = (
    await build({
      entryPoints: ['src/atlas.js'],
      bundle: true,
      write: false,
      minify: true,
      target: 'es2022',
    })
  ).outputFiles[0].text
  fs.writeFileSync(
    'dist/atlas.html',
    read('src/atlas.html')
      .replace(
        '/*DATA*/',
        () =>
          'window.scrollImage="' +
          b64('assets/shenlong.jpg') +
          '";window.lantingData=' +
          read('assets/lanting.json') +
          ';window.penData=' +
          read('assets/pen.json'),
      )
      .replace('/*CODE*/', () => atlas.replace(/<\/script/gi, '<\\/script')),
  )
}
