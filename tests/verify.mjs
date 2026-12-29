import { chromium, webkit, firefox } from 'playwright'
import { strict as assert } from 'node:assert'
import { existsSync, readFileSync } from 'node:fs'
// Supply bytes directly to each offline browser, including WebKit on Windows.
const fontFile = (name) => ({
  name,
  mimeType: 'font/ttf',
  buffer: readFileSync(new URL('../assets/' + name, import.meta.url)),
})
const url = new URL(process.env.APP || '../dist/index.html', import.meta.url)
  .href
for (const browser of [chromium, webkit, firefox]) {
  const options = {}
  if (browser !== chromium && !existsSync(browser.executablePath())) continue
  const b = await browser.launch(options)
  try {
    const p = await b.newPage({
      viewport: { width: 1366, height: 768 },
      offline: true,
    })
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 150))
    })
    p.on('request', (r) => {
      if (!r.url().startsWith('file:') && !r.url().startsWith('blob:'))
        errors.push(r.url().slice(0, 90))
    })
    p.setDefaultTimeout(15000)
    await p.goto(url)
    const btn = (name) => p.getByRole('button', { name, exact: true }).click()
    const sw = (name) => p.getByRole('switch', { name }).click()
    const field = p.locator('#charField'),
      drawing = p.locator('.drawing'),
      paths = p.locator('.drawing path[vector-effect]')
    const outline = () => paths.first().getAttribute('d')
    const words = p.locator('#words'),
      clock = p.locator('.transport input')
    await words.waitFor()
    assert.equal(await words.inputValue(), '永和九年')
    const frame = () => p.locator('canvas').evaluate((el) => el.toDataURL())
    await p.waitForFunction(
      () => +document.querySelector('.transport input').value > 90,
    )
    await btn('暂停')
    const seek = async (t) => {
      await clock.evaluate((el, t) => {
        el.value = t
        el.dispatchEvent(new Event('input', { bubbles: true }))
      }, t)
      await p.waitForTimeout(80)
    }
    assert.ok(await p.getByText(/原帖 4 字/).isVisible())
    await seek(9000)
    await words.fill('之之之之')
    await seek(9900)
    const beforeChoice = await frame()
    assert.equal(
      new Set(
        await p
          .locator('.jumpItem svg')
          .evaluateAll((svg) => svg.map((s) => s.getAttribute('viewBox'))),
      ).size,
      4,
    )
    await p.locator('.openShape').first().click()
    assert.equal(await p.locator('.variants button').count(), 20)
    assert.equal(await p.locator('.facsimile rect').count(), 324)
    await p.locator('.variants button').nth(5).click()
    await btn('换用此字形')
    await seek(9900)
    assert.ok(beforeChoice !== (await frame()), 'alternate form')
    await words.fill('兰亭序')
    await seek(4300)
    assert.ok(await p.getByText('「序」帖外字 · 志莽行书补字').isVisible())
    await p.locator('.browse').click()
    await p.locator('.facsimile rect').nth(0).click()
    await btn('写这一列')
    assert.equal(await words.inputValue(), '永和九年歲在癸丑暮春之初會')
    await p.locator('.browse').click()
    await btn('播放全卷')
    await p.locator('.leaveScroll').waitFor({ timeout: 25000 })
    assert.equal(await p.locator('.jumpItem').count(), 324)
    await seek(3000)
    const beginning = await frame()
    await seek(9900)
    assert.ok(beginning !== (await frame()), 'whole scroll')
    const follow = await frame()
    await btn('缩览全卷')
    assert.ok(follow !== (await frame()))
    await btn('跟随当前列')
    assert.ok(follow === (await frame()))
    await btn('返回自定义集字')
    await btn('横排')
    await p.locator('.scriptBar select').selectOption('wei')
    await words.fill('行云流水')
    assert.ok(await p.getByText('手工标注 · 4 字 · 12 段').isVisible())
    assert.ok(
      await p
        .getByRole('button', { name: '行书书法', pressed: true })
        .isVisible(),
    )
    await seek(4550)
    const runningMid = await frame()
    await seek(9900)
    const runningFull = await frame()
    await seek(4550)
    assert.ok(runningMid === (await frame()), 'cursive seek')
    await seek(9900)
    // Keep the regular stroke lookup out of the running-script renderer.
    await p.evaluate(() => {
      window.backupStrokes = window.strokeFiles
      window.strokeFiles = new Proxy(
        {},
        {
          get() {
            throw Error('Unexpected regular script lookup')
          },
        },
      )
    })
    await btn('竖排')
    await seek(9900)
    assert.ok((await frame()) !== runningFull, 'vertical composition')
    await btn('横排')
    const style = p.locator('select[aria-label="书法字形"]')
    await style.selectOption('liu')
    await seek(9900)
    assert.ok((await frame()) !== runningFull, 'calligraphic source')
    await style.selectOption('wei')
    await seek(9900)
    assert.ok((await frame()) === runningFull, 'lossless switch')
    await words.fill('清风明月\\n翰墨飘香，ABC')
    await seek(2300)
    const inkFrame = await frame()
    await sw('原字底稿')
    assert.ok(inkFrame !== (await frame()))
    await sw('原字底稿')
    await p.locator('.scriptBar input').setInputFiles(fontFile('wei.ttf'))
    await p.waitForFunction(() =>
      document.querySelector('.scriptBar select').value.startsWith('script'),
    )
    await words.fill('随心所欲')
    await seek(7100)
    assert.ok((await p.locator('.traceKind').textContent()).endsWith('段'))
    await style.selectOption('wei')
    await words.fill('春风')
    await seek(0)
    await btn('下一段')
    assert.equal(await p.locator('.traceKind').textContent(), '第 1 / 11 段')
    await p.locator('[data-start="8"]').click()
    await p.waitForFunction(() =>
      document.querySelector('.renderState').textContent.includes('风'),
    )
    await words.fill('永'.repeat(80))
    await seek(9700)
    assert.ok(
      (await p.locator('.traceKind').textContent()).endsWith('/ 240 段'),
    )
    await p.evaluate(() => {
      window.strokeFiles = window.backupStrokes
    })
    await btn('重置')
    await btn('毛笔书法')
    await words.fill('山水')
    assert.ok(await p.getByText('2 字 · 7 笔').isVisible())
    await seek(3600)
    const brushMid = await frame()
    await seek(9900)
    const completeInk = await frame()
    assert.notEqual(brushMid === completeInk, true)
    await seek(3600)
    assert.ok((await frame()) === brushMid, 'Brush seeking')
    await sw('显示毛笔')
    assert.ok((await frame()) !== brushMid, 'Switch off brush')
    await sw('显示毛笔')
    await words.fill('永')
    await seek(9900)
    await btn('浓墨')
    const rich = await frame()
    await btn('淡墨')
    const pale = await frame()
    await btn('枯笔')
    const dry = await frame()
    assert.ok(new Set([rich, pale, dry]).size === 3)
    for (const name of ['ink', 'pressure', 'fly']) {
      const before = await frame()
      await p.locator('#' + name).press('Home')
      assert.ok((await frame()) !== before, 'ink control ' + name)
    }
    await sw('临摹底稿')
    await sw('宣纸纹理')
    await seek(0)
    await btn('下一笔')
    assert.equal(await p.locator('.traceKind').textContent(), '第 1 / 5 笔')
    await words.fill('清风\n水月')
    await seek(4200)
    assert.ok((await p.locator('.traceKind').textContent()).endsWith('/ 23 笔'))
    await p.setViewportSize({ width: 320, height: 658 })
    await p.waitForTimeout(190)
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      'brush overflow',
    )
    await p.setViewportSize({ width: 1366, height: 768 })
    await btn('重置')
    await btn('汉字笔顺')
    await words.fill('春风')
    assert.ok(await p.getByText('2 字 · 13 笔').isVisible())
    const counter = () => p.locator('.traceKind').textContent()
    await words.fill('永')
    await seek(0)
    const empty = await frame()
    await btn('下一笔')
    assert.equal(await counter(), '第 1 / 5 笔')
    const firstInk = await frame()
    assert.ok(firstInk !== empty)
    await btn('下一笔')
    assert.equal(await counter(), '第 2 / 5 笔')
    assert.ok(firstInk !== (await frame()))
    await btn('上一笔')
    assert.ok(firstInk === (await frame()))
    await words.fill('中国')
    await p.locator('[data-start="4"]').click()
    await p.waitForFunction(() =>
      document.querySelector('.renderState').textContent.includes('国'),
    )
    assert.ok((await counter()).endsWith('/ 12 笔'))
    await words.fill('十')
    await sw('米字格')
    await sw('字形底稿')
    await sw('高亮当前笔画')
    await sw('笔尖位置')
    await seek(0)
    await btn('下一笔')
    const bounds = () =>
      p.locator('canvas').evaluate((c) => {
        let a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data,
          left = c.width,
          right = 0,
          top = c.height,
          bottom = 0
        for (let i = 0; i < a.length; i += 4)
          if (a[i] < 80) {
            const x = (i / 4) % c.width,
              y = Math.floor(i / 4 / c.width)
            left = Math.min(left, x)
            right = Math.max(right, x)
            top = Math.min(top, y)
            bottom = Math.max(bottom, y)
          }
        return [right - left, bottom - top, left, right]
      })
    const [horizontal, lineHeight] = await bounds()
    assert.ok(
      horizontal > lineHeight * 3 && horizontal > 50,
      '十 should start with a horizontal stroke',
    )
    await btn('下一笔')
    assert.ok(
      (await bounds())[1] > lineHeight * 3,
      '十 should finish with vertical stroke',
    )
    await words.fill('一')
    await seek(3700)
    const [, , left, partial] = await bounds()
    await seek(9900)
    const [, , finalLeft, right] = await bounds()
    assert.ok(
      Math.abs(left - finalLeft) < 4 && right > partial + 20,
      '一 should be written left to right',
    )
    await words.fill('字體解剖室，A1\n春风')
    await seek(4400)
    await p.locator('#speed').press('End')
    assert.equal(await p.locator('#speed').inputValue(), '2')
    assert.equal(await clock.inputValue(), '4400')
    await words.fill('永'.repeat(80))
    await seek(8100)
    assert.ok((await counter()).endsWith('/ 400 笔'))
    await btn('重置')
    await words.fill('山高水长')
    await seek(4700)
    for (const [width, height] of [
      [320, 658],
      [390, 844],
      [840, 800],
      [900, 700],
      [1366, 768],
    ]) {
      await p.setViewportSize({ width, height })
      await p.waitForTimeout(95)
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        'handwriting overflow ' + width,
      )
    }
    await btn('同步绘制')
    await words.fill('Ag')
    await btn('暂停')
    await seek(4200)
    const mid = await frame()
    await seek(9800)
    assert.ok(mid !== (await frame()), 'changing progress must change pixels')
    await seek(4200)
    assert.ok(mid === (await frame()), 'seeking should be deterministic')
    await sw('锚点与控制柄')
    assert.ok(mid !== (await frame()))
    await sw('锚点与控制柄')
    await words.fill('你好 Type\n春风')
    await btn('逐字绘制')
    await seek(3100)
    assert.ok(
      await p
        .locator('.renderState')
        .innerText()
        .then((t) => t.includes('08')),
    )
    await btn('循环播放')
    await seek(9980)
    await btn('播放')
    await p.waitForFunction(
      () => document.querySelector('.transport input').value === '10000',
    )
    await btn('从头播放')
    await p.waitForFunction(
      () => +document.querySelector('.transport input').value < 5000,
    )
    await p.selectOption('#fontSelect', 'PlayfairDisplay')
    await btn('专注模式')
    await p.keyboard.press('Escape')
    await words.fill('')
    assert.ok(await p.getByText('输入文字，开始绘制').isVisible())
    await words.fill('春风 Bézier')
    await seek(5600)
    for (const [width, height] of [
      [320, 658],
      [390, 844],
      [840, 800],
      [900, 700],
      [1280, 720],
    ]) {
      await p.setViewportSize({ width, height })
      await p.waitForTimeout(110)
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        'animation overflow ' + width,
      )
    }
    await p.setViewportSize({ width: 1366, height: 768 })
    if (browser === chromium) {
      await btn('导出动画')
      const [player] = await Promise.all([
        p.waitForEvent('download'),
        p.getByText('独立动画网页', { exact: false }).click(),
      ])
      const tmp = await player.path()
      const test = await b.newPage({ offline: true })
      test.on('pageerror', (e) => errors.push(e.message))
      await test.setContent(readFileSync(tmp, 'utf8'))
      const img = await test.locator('canvas').evaluate((el) => el.toDataURL())
      await test.waitForTimeout(500)
      assert.ok(
        img !== (await test.locator('canvas').evaluate((el) => el.toDataURL())),
        'exported player must animate',
      )
      await test.close()
      await p.locator('#duration').press('Home')
      if (
        await p.evaluate(
          () =>
            !!window.VideoEncoder &&
            VideoEncoder.isConfigSupported({
              codec: 'avc1.420028',
              width: 1920,
              height: 1080,
              framerate: 30,
              bitrate: 10000000,
            }).then((x) => x.supported),
        )
      ) {
        await btn('导出动画')
        const [video] = await Promise.all([
          p.waitForEvent('download', { timeout: 30000 }),
          p.getByText('MP4 视频', { exact: false }).last().click(),
        ])
        const bytes = readFileSync(await video.path())
        assert.equal(bytes.toString('ascii', 4, 8), 'ftyp')
        assert.ok(bytes.length > 20000)
      }
    }
    await btn('重置')

    await btn('字形解剖')
    await field.waitFor()
    await p.waitForFunction(
      () =>
        document.querySelector('.drawing').getBoundingClientRect().width > 0,
    )
    await p.evaluate(() => document.fonts.ready)
    console.log(
      browser.name(),
      (await p.evaluate(() => Math.round(performance.now()))) + 'ms',
      errors,
    )
    assert.equal(await field.inputValue(), 'g')
    const src = await outline()
    const a = await p.locator('[data-handle="0"]').first().boundingBox()
    await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
    await p.mouse.down()
    await p.mouse.move(a.x + 68, a.y + 40, { steps: 6 })
    await p.mouse.up()
    await p.locator('.revert').waitFor()
    assert.ok((await outline()) !== src, 'bend')
    await btn('还原曲线')
    assert.equal(await outline(), src)
    await btn('放大')
    await btn('平移画布（空格）')
    await p.waitForTimeout(200)
    const before = await paths.first().boundingBox()
    await p.mouse.move(180, 180)
    await p.mouse.down()
    await p.mouse.move(230, 220)
    await p.mouse.up()
    await p.waitForTimeout(200)
    assert.ok(
      Math.abs((await paths.first().boundingBox()).x - before.x - 50) < 1,
    )
    await btn('适应画布（0）')
    await btn('选择工具')
    await btn('字距实验')
    const metrics = () => p.locator('.metrics strong').allTextContents()
    assert.ok(+(await metrics())[0] < 0)
    await sw('自动字偶距')
    assert.equal((await metrics())[1], '0')
    await p.locator('input[type=range]').last().press('End')
    assert.equal((await metrics())[1], '250')
    await field.fill('To')
    assert.equal((await metrics())[1], '0')
    await btn('字重对比')
    assert.equal(await paths.count(), 3)
    const first = await outline(),
      last = await paths.last().getAttribute('d')
    assert.notEqual(first, last)
    await p.locator('input[type=range]').first().press('End')
    assert.equal(await paths.nth(1).getAttribute('d'), last)
    await btn('字形解剖')
    for (const k of [
      'PlayfairDisplay',
      'serif',
      'sans',
      'Fraunces',
      'mono',
      'sc',
    ]) {
      await p.selectOption('#fontSelect', k)
      assert.ok((await outline()).length > 15)
    }
    await btn('重置')
    await field.fill('永')
    assert.equal(await p.locator('#fontSelect').inputValue(), 'sc')
    await sw('字形骨架')
    assert.ok((await paths.nth(1).getAttribute('d')).length > 100)
    await sw('锚点与控制柄')
    await sw('贝塞尔曲线')
    await btn('专注模式')
    await p.keyboard.press('Escape')
    await btn('打开字符表')
    await p.locator('.picker button').filter({ hasText: /^字$/ }).click()
    assert.equal(await field.inputValue(), '字')
    await btn('使用指南')
    await p.keyboard.press('Escape')
    await p.locator('input[type=file]').setInputFiles(fontFile('mono.ttf'))
    await p.waitForFunction(() =>
      document.querySelector('#fontSelect').value.startsWith('user'),
    )
    await btn('重置')
    await btn('使用指南')
    await btn('永的骨架')
    assert.equal(await field.inputValue(), '永')
    assert.ok((await paths.nth(1).getAttribute('d')).length > 100)
    await btn('使用指南')
    await btn('g 的曲线')
    assert.equal(await field.inputValue(), 'g')
    if (browser === chromium) {
      const [down] = await Promise.all([
        p.waitForEvent('download'),
        btn('导出 SVG'),
      ])
      const file = readFileSync(await down.path(), 'utf8')
      assert.ok(file.includes(src))
      assert.ok(
        await p.evaluate(
          (s) =>
            !new DOMParser()
              .parseFromString(s, 'image/svg+xml')
              .querySelector('parsererror'),
          file,
        ),
      )
    }
    for (const [width, height] of [
      [320, 658],
      [390, 844],
      [767, 1024],
      [900, 700],
      [1260, 720],
      [1440, 900],
    ]) {
      await p.setViewportSize({ width, height })
      await p.waitForTimeout(100)
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        'overflow ' + width,
      )
      assert.ok((await drawing.boundingBox()).height > 300)
    }
    console.log(browser.name(), errors)
    assert.equal(errors.length, 0)
  } finally {
    await b.close()
  }
}
