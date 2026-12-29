import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import { fileURLToPath } from 'node:url'

const index = new URL('../dist/index.html', import.meta.url)
const scroll = new URL('scroll.html', index)
const browser = await chromium.launch()
try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 1366, height: 800 },
  })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(index.href)
  const button = (name) => page.getByRole('button', { name, exact: true })
  await page.locator('.browse').click()
  await button('播放全卷').click()
  await page.locator('.leaveScroll').waitFor()
  await button('导出动画').click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('button.format').last().click(),
  ])
  await download.saveAs(fileURLToPath(scroll))
  await page.goto(scroll.href)
  const data = await page.evaluate(() => {
    const { layout, settings } = window.drawingData
    return {
      positions: layout.items.length,
      segments: layout.total,
      ordered: layout.items.every(
        ({ entry }, id) =>
          entry.source === id && entry.notation.length === entry.strokes.length,
      ),
      seconds: settings.seconds,
    }
  })
  assert.equal(data.positions, 324)
  assert.equal(data.segments, 2595)
  assert.ok(data.ordered && data.seconds > 0)
  assert.equal(
    await page.locator('footer select').first().locator('option').count(),
    28,
  )
  await page.locator('footer input').press('End')
  await page.locator('.overview').click()
  assert.deepEqual(errors, [])
  console.log('dist/scroll.html', data)
} finally {
  await browser.close()
}
