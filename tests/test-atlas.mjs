import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const b = await chromium.launch()
try {
  const p = await b.newPage({
    offline: true,
    viewport: { width: 1300, height: 850 },
  })
  const errors = []
  p.on('pageerror', (e) => {
    console.error(e.message)
    errors.push(e.message)
  })
  await p.goto(new URL('../dist/atlas.html', import.meta.url).href)
  await p.locator('#steps button').first().waitFor({ timeout: 4000 })
  await p.screenshot({ path: 'test-results/first8.png' })
  const count = await p.evaluate(() => {
    let steps = 0
    for (let i = 0; i < 324; i++) {
      if (i) document.querySelector('#next').click()
      if (parseInt(document.querySelector('.num').textContent) !== i + 1)
        throw Error(i)
      const n = document.querySelector('#steps').children.length - 1
      if (!n || document.querySelector('time').textContent.includes('NaN'))
        throw Error(i)
      steps += n
    }
    return steps
  })
  assert.equal(count, 2595)
  console.log('324 positions', count)
  await p.screenshot({ path: 'test-results/last8.png' })
  await p.locator('#query').fill('之')
  await p.locator('#find').click()
  assert.match(await p.locator('#title').textContent(), /之/)
  await p.locator('#steps button').nth(2).click()
  await p.waitForTimeout(350)
  await p.screenshot({ path: 'test-results/zhi8.png' })
  await p.locator('#modes button').last().click()
  await p.waitForTimeout(180)
  await p.screenshot({ path: 'test-results/ink8.png' })
  await p.setViewportSize({ width: 360, height: 765 })
  await p.locator('#cols').selectOption('22')
  await p.screenshot({ path: 'test-results/mobile8.png', fullPage: true })
  assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
} finally {
  await b.close()
}
