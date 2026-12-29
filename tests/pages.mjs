import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import { readFileSync, statSync } from 'node:fs'

const live = process.argv[2]
const base = live ?? 'https://example.test/type-lab/'
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 800 } })
  const errors = [],
    seen = []
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(e.message)
  })
  page.on('request', (r) => {
    if (r.url().startsWith(base))
      seen.push(r.url().slice(base.length) || 'index.html')
  })
  let fail = false
  let delay
  if (!live)
    await page.route('**/*', async (route) => {
      const url = route.request().url()
      if (!url.startsWith(base)) return route.abort()
      const path = url.slice(base.length) || 'index.html'
      if (delay && path.includes('column-')) await delay
      if (fail && path.includes('strokes-')) {
        fail = false
        return route.fulfill({ status: 503 })
      }
      await route.fulfill({ path: 'site/' + path })
    })
  page.setDefaultTimeout(live ? 120000 : 15000)
  const words = page.locator('#words')
  const button = (name) =>
    page.getByRole('button', { name, exact: true }).click()
  const idle = async () => {
    await page.locator('.motionStage canvas').waitFor()
    await page.locator('.resource').waitFor({ state: 'hidden' })
  }
  const count = (prefix) =>
    seen.filter((x) => x.startsWith('data/' + prefix)).length
  assert.equal((await page.goto(base)).status(), 200)
  await idle()
  assert.equal(await words.inputValue(), '永和九年')
  await page.waitForFunction(
    () => +document.querySelector('.transport input').value > 40,
  )
  const stats = await page.evaluate(() => {
    const entries = [
      ...performance.getEntriesByType('navigation'),
      ...performance.getEntriesByType('resource'),
    ]
    return {
      timing: Math.round(performance.now()),
      bytes: entries.reduce((n, r) => n + r.encodedBodySize, 0),
      decoded: entries.reduce((n, r) => n + r.decodedBodySize, 0),
    }
  })
  console.log('Initial navigation:', stats, seen)
  if (!live)
    assert.ok(
      seen.reduce((n, r) => n + statSync('site/' + r).size, 0) < 1000000,
    )
  assert.equal(
    count('font-') + count('strokes-') + count('column-') + count('shenlong-'),
    0,
  )

  await words.fill('天朗气清')
  await idle()
  assert.equal(count('column-'), 1)
  assert.equal(await page.locator('.jumpItem').count(), 4)
  if (!live) {
    // Two successive edits targeting the same column must share one request.
    let release
    delay = new Promise((resolve) => {
      release = resolve
    })
    const started = page.waitForRequest('**/column-2-*.bin')
    await words.fill('蘭')
    await started
    await words.fill('蘭亭')
    await words.fill('永')
    await idle()
    const received = page.waitForResponse('**/column-2-*.bin')
    release()
    await received
    delay = null
    await page.waitForFunction(() =>
      window.lantingData.some((d) => d.ch === '蘭' && !!d.loops),
    )
    assert.equal(count('column-2-'), 1)
    assert.equal(await words.inputValue(), '永')
    assert.equal(await page.locator('.jumpItem').count(), 1)
  }
  await words.fill('永和九年')
  await idle()
  await button('汉字笔顺')
  await idle()
  assert.equal(
    count('strokes-'),
    new Set([...'永和九年'].map((c) => c.codePointAt(0) >> 6)).size,
  )
  assert.equal(count('font-'), 0)
  const loaded = seen.length
  await button('毛笔书法')
  await idle()
  assert.equal(seen.length, loaded)
  if (!live) {
    fail = true
    await words.fill('山')
    await button('重试')
    await idle()
    assert.equal(await page.locator('.jumpItem').count(), 1)
  }
  await button('行书书法')
  await words.fill('兰亭序')
  await idle()
  await page.getByText(/序」帖外字/).waitFor()
  assert.equal(count('font-wei-'), 1)
  assert.equal(count('font-sc-'), 0)
  await words.fill('永和九年')
  await idle()
  const original = page.waitForRequest('**/shenlong-*.jpg')
  await page.locator('.browse').click()
  await page.locator('.facsimile').waitFor()
  await original
  await button('播放全卷')
  await idle()
  assert.equal(await page.locator('.jumpItem').count(), 324)
  assert.equal(count('column-'), 28)
  await button('返回自定义集字')
  await words.fill('Ag')
  await button('逐字绘制')
  await page.locator('#fontSelect').waitFor()
  await idle()
  assert.equal(count('font-serif-'), 1)
  await button('字形解剖')
  await page.selectOption('#fontSelect', 'sans')
  await page.waitForFunction(
    () => document.querySelector('#fontSelect').value === 'sans',
  )
  assert.equal(count('font-sans-'), 1)
  assert.equal(count('font-sc-'), 0)
  await page.locator('#charField').fill('永')
  await page.waitForFunction(
    () => document.querySelector('#fontSelect').value === 'sc',
  )
  assert.equal(count('font-sc-'), 1)
  assert.equal(await page.locator('#charField').inputValue(), '永')
  await button('动态书写')
  await words.fill('永')
  await button('汉字笔顺')
  await idle()
  await button('导出动画')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('button.format').last().click(),
  ])
  const offline = await browser.newPage({ offline: true })
  offline.on('pageerror', (e) => errors.push(e.message))
  await offline.setContent(readFileSync(await download.path(), 'utf8'))
  assert.equal(
    await offline.evaluate(() => window.drawingData.layout.items[0].char),
    '永',
  )
  assert.deepEqual(errors, [])
  console.log('On-demand fonts, strokes, scroll and offline export OK')
} finally {
  await browser.close()
}
