import { packStrokes } from './tools/pack-strokes.js'
import { build } from 'esbuild'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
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
const files = Object.fromEntries(
  fonts.map((p) => [p.split('.')[0], b64('assets/' + p)]),
)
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
const js = (
  await build({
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
).outputFiles[0].text
execFileSync(process.execPath, [
  'node_modules/@tailwindcss/cli/dist/index.mjs',
  '-i',
  'src/style.css',
  '-o',
  'web.css',
  '--minify',
])
const handwriting = packStrokes()
const arphic = read('node_modules/hanzi-writer-data/ARPHICPL.TXT')
const html =
  '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>字体解剖室 · Type Lab</title><style>' +
  read('web.css') +
  '</style></head><body><div id="root"><div class="boot">正在载入字体…</div></div><script id="credits" type="text/plain">' +
  '笔顺数据 · Hanzi Writer Data 2.0.1 · Make Me a Hanzi · Arphic Public License (见下方)\n' +
  read('assets/shenlong.txt') +
  '\n' +
  licenses +
  '\n\n' +
  arphic +
  '</script><script>window.typeFiles=' +
  JSON.stringify(files) +
  ';window.scrollImage="' +
  b64('assets/shenlong.jpg') +
  '";window.lantingData=' +
  read('assets/lanting.json') +
  ';window.scriptLicenses=' +
  JSON.stringify({
    lanting: read('assets/shenlong.txt') + '\n' + read('assets/wei.txt'),
    wei: read('assets/wei.txt'),
    liu: read('assets/liu.txt'),
  }) +
  ';window.strokeFiles=' +
  handwriting +
  ';window.strokeLicense=' +
  JSON.stringify(arphic) +
  '</script><script type="module">' +
  js.replace(/<\/script/gi, '<\\/script') +
  '</script></body></html>'
fs.mkdirSync('dist', { recursive: true })
fs.writeFileSync('dist/index.html', html)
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
        read('assets/lanting.json'),
    )
    .replace('/*CODE*/', () => atlas.replace(/<\/script/gi, '<\\/script')),
)
