import { useState, useMemo, useRef, useEffect, useLayoutEffect } from 'react'
import {
  Play,
  Pause,
  ArrowCounterClockwise,
  Repeat,
  CornersOut,
  CornersIn,
  PaintBucket,
  BoundingBox,
  Ruler,
  Selection,
  DownloadSimple,
  FilmStrip,
  FileHtml,
  SkipBack,
  SkipForward,
  PenNib,
  PaintBrush,
  UploadSimple,
  GridFour,
} from '@phosphor-icons/react'
import { load, engine, FontNeeded } from './type'
import { Loading, pendingPages, useDownloads } from './resources'
import { Browse, Fragment, ScrollPicker } from './ScrollPicker'
import { corpus, matches } from './scroll'
import { scriptLayout } from './script-layout'
import { handwritingLayout } from './han-layout'
import { paint, compile } from './trace'
import { compose, defaults } from './compose'
import { saveVideo, savePlayer } from './motion-export'
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const layers = [
  ['points', '锚点与控制柄', BoundingBox],
  ['fill', '完成后填充', PaintBucket],
  ['ghost', '字形底稿', Selection],
  ['guides', '网格与辅助线', Ruler],
]
const brushLayers = [
  ['tool', '显示毛笔', PaintBrush],
  ['rice', '宣纸纹理', Selection],
  ['copybook', '临摹底稿', GridFour],
]

const handLayers = [
  ['pen', '笔尖位置', PenNib],
  ['highlight', '高亮当前笔画', PaintBrush],
  ['paperGhost', '字形底稿', Selection],
  ['squares', '米字格', GridFour],
]
function stamp(t) {
  const n = Math.round(t * 10)
  return (
    String(Math.floor(n / 600)).padStart(2, '0') +
    ':' +
    ((n % 600) / 10).toFixed(1).padStart(4, '0')
  )
}
function TraceCanvas({ scene, settings, blocked, focus, setFocus, control }) {
  const canvas = useRef(),
    scrub = useRef(),
    clock = useRef(),
    status = useRef(),
    kind = useRef()
  const readout = useRef(),
    time = useRef(0),
    redraw = useRef(() => {}),
    [running, run] = useState(!reduced())
  const count = scene.items.length
  const {
    parallel,
    seconds,
    loop,
    text,
    hand,
    brush,
    cursive,
    face,
    vertical,
    whole,
    pins,
  } = settings
  useLayoutEffect(() => {
    time.current = reduced() ? 1 : 0
    run(!reduced())
  }, [text, parallel, hand, brush, cursive, face, vertical, whole, pins])
  useLayoutEffect(() => {
    const el = canvas.current,
      ctx = el.getContext('2d', { alpha: false })
    let w, h, r
    const draw = () => {
      if (!w || !h) return
      const p = time.current
      ctx.setTransform(r, 0, 0, r, 0, 0)
      const {
        detail,
        count: started,
        tool,
      } = paint(
        ctx,
        scene,
        settings,
        p,
        w,
        h,
        Math.min(1.5, Math.max(0.75, w / 1080)),
        running,
      )
      if (readout.current) {
        readout.current.hidden = !tool || !tool.alpha
        if (tool) {
          readout.current.querySelector('span').textContent = tool.phase
          readout.current.style.setProperty(
            '--force',
            Math.round(tool.depth * 100) + '%',
          )
        }
      }
      const title =
        p >= 0.915
          ? '绘制完成'
          : !running
            ? '已暂停'
            : parallel
              ? '同步绘制'
              : '正在绘制'
      if (hand) {
        if (
          control.buttons &&
          detail &&
          control.active !== detail.index - detail.local + 1
        ) {
          control.active = detail.index - detail.local + 1
          const group = control.buttons
          group.querySelector('[aria-current]')?.removeAttribute('aria-current')
          const current = group.querySelector(
            '[data-start="' + control.active + '"]',
          )
          if (current) {
            current.setAttribute('aria-current', 'true')
            const pos = current.getBoundingClientRect(),
              box = group.getBoundingClientRect()
            if (pos.right > box.right || pos.left < box.left)
              group.scrollLeft += pos.left - box.left
          }
        }
        status.current.textContent = !count
          ? '等待输入'
          : time.current >= (scene.whole ? 0.993 : 0.935)
            ? '书写完成'
            : (!running ? '已暂停' : '正在书写') +
              (detail
                ? '　' +
                  detail.char +
                  ' · 第 ' +
                  detail.local +
                  ' / ' +
                  detail.n +
                  (cursive ? ' 段' : ' 笔')
                : '')
        kind.current.textContent = detail
          ? '第 ' +
            (time.current === 0 ? 0 : detail.index + 1) +
            ' / ' +
            scene.total +
            (cursive ? ' 段' : ' 笔')
          : ''
      } else {
        status.current.textContent = count
          ? title +
            '   ' +
            (parallel
              ? count + ' 个字形'
              : Math.min(count, Math.max(1, started))
                  .toString()
                  .padStart(2, '0') +
                ' / ' +
                count.toString().padStart(2, '0'))
          : '等待输入'
        kind.current.textContent = detail
          ? ['', '直线', '二次贝塞尔', '三次贝塞尔'][detail.degree] +
            '   t = ' +
            detail.t.toFixed(2)
          : ''
      }
      scrub.current.setAttribute(
        'aria-valuetext',
        (p * seconds).toFixed(2) + ' 秒',
      )
      scrub.current.value = Math.round(p * 10000)
      scrub.current.style.setProperty('--played', p * 100 + '%')
      clock.current.textContent = stamp(p * seconds)
    }
    const resize = () => {
      const box = el.getBoundingClientRect()
      w = box.width
      h = box.height
      r = Math.min(2, devicePixelRatio || 1)
      el.width = Math.round(w * r)
      el.height = Math.round(h * r)
      draw()
    }
    redraw.current = draw
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(el)
    return () => ro.disconnect()
  }, [scene, settings, running])
  useEffect(() => {
    if (!running || blocked || !count) return
    let last = performance.now(),
      id
    const frame = (now) => {
      time.current += Math.min(100, Math.max(0, now - last)) / (1000 * seconds)
      last = now
      if (time.current >= 1) {
        if (loop) time.current %= 1
        else {
          time.current = 1
          run(false)
          redraw.current()
          return
        }
      }
      redraw.current()
      id = requestAnimationFrame(frame)
    }
    id = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(id)
  }, [scene, running, blocked, loop, seconds])
  function restart() {
    time.current = 0
    redraw.current()
    run(true)
  }
  function play() {
    if (time.current >= 1) restart()
    else run(!running)
  }
  function seek(p) {
    run(false)
    time.current = Math.max(0, Math.min(1, p))
    redraw.current()
  }
  useEffect(() => {
    function key(e) {
      if (
        e.target === scrub.current &&
        ['ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        e.preventDefault()
        seek(time.current + (e.key === 'ArrowLeft' ? -1 : 1) / seconds / 30)
        return
      }
      if (
        blocked ||
        !count ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)
      )
        return
      if (e.code === 'Space' && !e.target.closest('button')) {
        e.preventDefault()
        play()
      }
      if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault()
        seek(time.current + (e.key === 'ArrowLeft' ? -1 : 1) / seconds / 30)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function step(direction) {
    const list = scene.steps
    const t = Math.min(time.current, list.at(-1)?.done ?? 1)
    const i =
      direction > 0
        ? list.filter((a) => a.done <= t + 1e-8).length
        : list.filter((a) => a.done < t - 1e-8).length - 1
    seek(i < 0 ? 0 : (list[i]?.done ?? 1))
  }
  useLayoutEffect(() => {
    control.current = (index) => {
      const a = scene.steps?.[index]
      if (!a) return
      time.current = a.start + 1e-7
      redraw.current()
      run(true)
    }
  }, [scene])
  const label = running && count ? '暂停' : '播放'
  return (
    <div className="left grid min-w-0 min-h-0">
      <div className="motionStage relative min-w-0 overflow-hidden">
        <canvas
          ref={canvas}
          aria-label={
            cursive
              ? '行书书法动画'
              : brush
                ? '毛笔书法动画'
                : hand
                  ? '汉字笔顺书写动画'
                  : '贝塞尔曲线绘制动画'
          }
          onClick={() => count && play()}
        />
        <div className={'renderState ' + (running && count ? 'live' : '')}>
          <i />
          <span ref={status} />
        </div>
        <div className="bar zoom flex items-center">
          <button
            className="tool"
            title={focus ? '退出专注模式' : '专注模式'}
            aria-label={focus ? '退出专注模式' : '专注模式'}
            onClick={() => setFocus(!focus)}
          >
            {focus ? <CornersIn /> : <CornersOut />}
          </button>
        </div>
        {!count && <div className="nothing">输入文字，开始绘制</div>}
        {hand ? (
          <div className="strokeSteps">
            <button disabled={!scene.total} onClick={() => step(-1)}>
              <SkipBack size={15} weight="fill" />
              {cursive ? '上一段' : '上一笔'}
            </button>
            <button disabled={!scene.total} onClick={() => step(1)}>
              {cursive ? '下一段' : '下一笔'}
              <SkipForward size={15} weight="fill" />
            </button>
          </div>
        ) : (
          <div className="legend flex items-center">
            {settings.points && (
              <>
                <span>
                  <b />
                  锚点
                </span>
                <span>
                  <b className="dot" />
                  控制点
                </span>
              </>
            )}
            <span>
              <b className="nib" />
              绘制点
            </span>
          </div>
        )}
        {brush && (
          <div className="pressureGauge" ref={readout}>
            <span /> <i />
          </div>
        )}
        <div className="traceKind" ref={kind} />
      </div>
      <div className="transport">
        <button
          className="play"
          title={label}
          aria-label={label}
          disabled={!count}
          onClick={play}
        >
          {running && count ? (
            <Pause weight="fill" size={20} />
          ) : (
            <Play weight="fill" size={20} />
          )}
        </button>
        <button
          className="transportBtn"
          title="从头播放"
          aria-label="从头播放"
          disabled={!count}
          onClick={restart}
        >
          <ArrowCounterClockwise size={21} />
        </button>
        <span ref={clock}>00:00.0</span>
        <input
          ref={scrub}
          aria-label="动画进度"
          type="range"
          min="0"
          max="10000"
          step="1"
          defaultValue="0"
          disabled={!count}
          onInput={(e) => seek(+e.currentTarget.value / 10000)}
        />
        <span>{stamp(seconds)}</span>
        <button
          className="transportBtn"
          title={loop ? '关闭循环' : '开启循环'}
          aria-label="循环播放"
          aria-pressed={loop}
          onClick={() => settings.update({ loop: !loop })}
        >
          <Repeat size={22} />
        </button>
      </div>
    </div>
  )
}
function ExportPanel({ scene, layout, settings, close, Modal, notify }) {
  const [progress, set] = useState(null),
    [error, show] = useState(false)
  const control = useRef()
  useEffect(() => () => control.current?.abort(), [])
  async function start() {
    const controller = (control.current = new AbortController())
    set(0)
    try {
      await saveVideo(scene, settings, set, controller.signal)
      if (!controller.signal.aborted) {
        close()
        notify('已生成 MP4 视频')
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        show(true)
        set(null)
      }
    }
  }
  return (
    <Modal title="导出动画" close={close}>
      {progress !== null ? (
        <div className="encode">
          <p>正在生成视频　{progress}%</p>
          <progress value={progress} max="100" />
          <button onClick={close}>取消导出</button>
        </div>
      ) : (
        <>
          <p className="exportInfo">
            将导出完整的 {settings.seconds} 秒动画，保留当前图层与字形。
            {scene.whole
              ? '全卷视频编码耗时较长，独立动画网页可以直接回放和跳转。'
              : ''}
          </p>
          {(!window.VideoEncoder || error) && (
            <p className="fallback">
              当前浏览器无法编码 MP4。可以导出离线网页，或在新版 Edge、Chrome
              中重试。
            </p>
          )}
          <button
            className="format"
            disabled={!window.VideoEncoder || error}
            onClick={start}
          >
            <FilmStrip size={26} />
            <span>
              MP4 视频<small>1920 × 1080　·　30 帧 / 秒　·　单次播放</small>
            </span>
            <DownloadSimple />
          </button>
          <button
            className="format"
            onClick={() => {
              savePlayer(layout, settings)
              close()
              notify('已导出独立动画网页')
            }}
          >
            <FileHtml size={26} />
            <span>
              独立动画网页<small>离线播放　·　单击暂停　·　保留循环设置</small>
            </span>
            <DownloadSimple />
          </button>
        </>
      )}
    </Modal>
  )
}
export function Animator({
  options,
  setOptions,
  model,
  weight,
  setWeight,
  resetID,
  focus,
  setFocus,
  popup,
  open,
  Modal,
  Toggle,
  Slider,
  fontField,
  requestFont,
  cancelFont,
  restore,
  notify,
}) {
  const update = (patch) => setOptions((v) => ({ ...v, ...patch }))
  const { text, tracking, seconds, parallel, hand, speed, brush, cursive } =
    options
  const control = useRef()
  const { face, vertical, pins, whole } = options
  const source = cursive && face === 'lanting'
  const [picker, setPicker] = useState(null)
  const hide = () => setPicker(null)
  function choose(rows) {
    update({
      vertical: rows.length > 1 || vertical,
      whole: false,
      text: rows.map((d) => d.ch).join(''),
      pins: Object.fromEntries(rows.map((d, i) => [i, d.id])),
    })
    hide()
  }
  function append(d) {
    update({
      whole: false,
      text: text + d.ch,
      pins: {
        ...pins,
        [[...text.normalize('NFC').replaceAll('\n', '')].length]: d.id,
      },
    })
    hide()
  }
  function replace(g, d) {
    update({ whole: false, pins: { ...pins, [g.pos]: d.id } })
    hide()
  }
  const pick = useRef()
  const [local, setLocal] = useState(null)
  async function importScript(ev) {
    const f = ev.target.files[0]
    ev.target.value = ''
    if (!f) return
    try {
      if (f.size > 64 * 1024 * 1024 || !/\.(ttf|otf)$/i.test(f.name))
        throw Error()
      await engine()
      const key = 'script' + Date.now(),
        m = load(key, await f.arrayBuffer())
      setLocal({ key, name: m.name })
      update({ face: key, whole: false })
      notify('已载入本地书法字体')
    } catch {
      notify('请选择 64 MB 以内的 TTF 或 OTF 字体')
    }
  }
  const modes = ['逐字绘制', '同步绘制', '汉字笔顺', '毛笔书法', '行书书法']
  const [draft, input] = useState(text),
    composing = useRef(false)
  useEffect(() => {
    if (!composing.current) input(text)
  }, [text])
  function commit(v, reset = false) {
    const safe = Array.from(v).slice(0, 80).join('')
    input(safe)
    const before = [...text.normalize('NFC').replaceAll('\n', '')],
      after = [...safe.normalize('NFC').replaceAll('\n', '')]
    let start = 0,
      end = 0
    while (
      start < Math.min(before.length, after.length) &&
      before[start] === after[start]
    )
      start++
    while (
      end < Math.min(before.length, after.length) - start &&
      before.at(-end - 1) === after.at(-end - 1)
    )
      end++
    const kept = {}
    if (!reset)
      for (const [i, id] of Object.entries(pins)) {
        if (+i < start) kept[i] = id
        else if (+i >= before.length - end)
          kept[+i + after.length - before.length] = id
      }
    update({ text: safe, pins: kept, whole: false })
  }
  const [version, refresh] = useState(0)
  const prepared = useMemo(() => {
    const pages = pendingPages(options)
    if (pages.length) return { pages }
    try {
      return {
        pages: [],
        layout: cursive
          ? scriptLayout(text, tracking, face, vertical, pins, whole)
          : hand
            ? { ...handwritingLayout(text, tracking), brush }
            : compose(text, model, weight, tracking),
      }
    } catch (e) {
      if (e instanceof FontNeeded) return { pages: ['font:' + e.key] }
      throw e
    }
  }, [
    version,
    text,
    model,
    weight,
    tracking,
    hand,
    brush,
    cursive,
    face,
    vertical,
    pins,
    whole,
  ])
  const loading = useDownloads(prepared.pages, refresh)
  const layout = prepared.layout ?? { items: [] }
  const scene = useMemo(
    () =>
      loading ? { items: [], seconds: 0, chars: 0, total: 0 } : compile(layout),
    [prepared],
  )
  const duration = cursive
    ? Math.max(2, Math.round((scene.seconds / speed) * 10) / 10)
    : hand
      ? Math.max(
          2,
          Math.round(
            ((scene.total * (brush ? 0.87 : 0.53) +
              (scene.items.length - scene.chars) * 0.24 +
              scene.chars * 0.22 +
              0.45) /
              speed) *
              10,
          ) / 10,
        )
      : seconds
  const resolved = useMemo(
    () => ({ ...options, seconds: duration }),
    [options, duration],
  )
  const config = useMemo(() => ({ ...resolved, update }), [resolved])
  const close = () => open('')
  return (
    <>
      <section
        className={
          'workspace animated grid min-h-0' +
          (hand ? ' handwriting' : '') +
          (brush ? ' calligraphy' : '')
        }
      >
        {loading ? (
          <Loading status={loading} />
        ) : (
          <TraceCanvas
            control={control}
            key={resetID}
            {...{
              scene,
              settings: config,
              blocked: !!popup || !!picker,
              focus,
              setFocus,
            }}
          />
        )}
        <aside>
          <section className="motionSettings">
            <div className="sectTitle flex items-center justify-between">
              <h2>文字设置</h2>
              <button
                className="reset"
                onClick={() => {
                  input(defaults.text)
                  restore()
                }}
              >
                <ArrowCounterClockwise size={16} />
                重置
              </button>
            </div>
            <div className="modes">
              {modes.map((title, i) => (
                <button
                  key={title}
                  aria-pressed={
                    hand ? i === (cursive ? 4 : brush ? 3 : 2) : i === +parallel
                  }
                  onClick={() => {
                    const chooseMode = () =>
                      update({
                        whole: false,
                        hand: i >= 2,
                        brush: i >= 3,
                        cursive: i === 4,
                        parallel: i === 1,
                      })
                    if (i < 2) requestFont(chooseMode)
                    else {
                      cancelFont()
                      chooseMode()
                    }
                  }}
                >
                  {title}
                </button>
              ))}
            </div>
            {cursive && (
              <div className="scriptBar">
                <select
                  aria-label="书法字形"
                  value={face}
                  onChange={(e) =>
                    update({ face: e.target.value, whole: false })
                  }
                >
                  <option value="lanting">兰亭序 · 神龙本</option>
                  <option value="wei">钟齐志莽行书</option>
                  <option value="liu">钟齐流江毛笔草体</option>
                  {local && <option value={local.key}>{local.name}</option>}
                  {!local &&
                    face !== 'lanting' &&
                    face !== 'wei' &&
                    face !== 'liu' && (
                      <option value={face}>{load(face).name}</option>
                    )}
                </select>
                <input
                  ref={pick}
                  hidden
                  type="file"
                  accept=".ttf,.otf"
                  onChange={importScript}
                />
                <button
                  title="导入本地书法字体（TTF / OTF）"
                  aria-label="导入书法字体"
                  onClick={() => pick.current.click()}
                >
                  <UploadSimple size={17} />
                </button>
                <div>
                  {['横排', '竖排'].map((t, i) => (
                    <button
                      key={t}
                      aria-pressed={(whole || vertical) === !!i}
                      onClick={() => update({ vertical: !!i, whole: false })}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {source && (
              <Browse
                whole={whole}
                onClick={() =>
                  setPicker({
                    g: layout.items.find((g) => g.entry?.source != null),
                  })
                }
              />
            )}
            {source && whole ? (
              <>
                <button
                  className="leaveScroll"
                  onClick={() => update({ whole: false })}
                >
                  返回自定义集字
                </button>
                <button
                  className="overviewToggle"
                  onClick={() => update({ overview: !options.overview })}
                >
                  {options.overview ? '跟随当前列' : '缩览全卷'}
                </button>
                <p className="scrollMsg">
                  原卷布局 · 从右向左逐列书写。按下方字卡可跳转。
                </p>
              </>
            ) : (
              <div className="field words">
                <label htmlFor="words">
                  绘制文字 <span>{[...draft].length} / 80</span>
                </label>
                <textarea
                  id="words"
                  placeholder="输入文字，支持换行"
                  rows="2"
                  value={draft}
                  onCompositionStart={() => (composing.current = true)}
                  onCompositionEnd={(e) => {
                    composing.current = false
                    commit(e.target.value)
                  }}
                  onChange={(e) =>
                    composing.current || e.nativeEvent.isComposing
                      ? input(e.target.value)
                      : commit(e.target.value)
                  }
                />
                <div className="quick">
                  {(source
                    ? ['永和九年', '天朗气清', '惠风和畅', '之之之']
                    : cursive
                      ? ['山水', '春风', '清风明月', '行云流水']
                      : brush
                        ? ['永', '山水', '清风', '上善若水']
                        : hand
                          ? ['永', '春风', '中国', '山高水长']
                          : ['Ag', 'Bézier', '春风', '你好 Type']
                  ).map((t) => (
                    <button
                      key={t}
                      aria-pressed={text === t}
                      onClick={() => {
                        commit(t, true)
                      }}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                {hand && layout.missing && (
                  <small role="status">
                    「{layout.missing}」
                    {cursive
                      ? '书法字体缺字，使用备用字形淡入'
                      : '暂无笔顺，按整字淡入'}
                  </small>
                )}
                {hand && layout.unknown && (
                  <small role="status">
                    无法显示「{layout.unknown}」，已跳过
                  </small>
                )}
                {hand && layout.still && (
                  <small>字母、数字及标点等按整字淡入</small>
                )}
                {!hand && !!layout.missing && (
                  <small role="status">
                    字体缺少「{layout.missing}」，请换用支持的字体
                  </small>
                )}
                {layout.substitute && (
                  <small>缺少的字形已用 Noto Sans SC 补齐</small>
                )}
                {source && layout.borrowed && (
                  <small role="status">
                    「{layout.borrowed}」帖外字 · 志莽行书补字
                  </small>
                )}
              </div>
            )}
            {hand ? (
              <div className="jumpArea">
                <div className="jumpCaption">
                  <label>按字跳转</label>
                  <span>
                    {source
                      ? '原帖 ' +
                        layout.items.filter((g) => g.entry?.source != null)
                          .length +
                        ' 字 · '
                      : cursive && scene.chars > 0
                        ? layout.items.some((g) => g.entry && !g.entry.manual)
                          ? layout.items.some((g) => g.entry?.manual)
                            ? '标注与估算 · '
                            : '骨架估算 · '
                          : '手工标注 · '
                        : ''}
                    {!source && scene.chars + ' 字 · '}
                    {scene.total} {cursive ? '段' : '笔'}
                  </span>
                </div>
                <div
                  className="jumpButtons"
                  ref={(node) => {
                    control.buttons = node
                    control.active = null
                  }}
                >
                  {layout.items
                    .filter((g) => g.entry)
                    .map((g) => (
                      <div className="jumpItem" key={g.first}>
                        <button
                          key={g.first}
                          data-start={g.first}
                          onClick={() => control.current(g.first)}
                          title={'从「' + g.char + '」起笔'}
                        >
                          {source && g.entry.source != null ? (
                            <Fragment d={corpus[g.entry.source]} preview />
                          ) : cursive ? (
                            <span
                              className="glyphSample"
                              style={{
                                fontFamily: 'lab' + (source ? 'wei' : face),
                              }}
                            >
                              {g.char}
                            </span>
                          ) : (
                            g.char
                          )}
                          <small>
                            {source
                              ? g.char + (g.entry.source == null ? ' · 补' : '')
                              : g.entry.strokes.length +
                                (cursive ? ' 段' : ' 笔')}
                          </small>
                        </button>
                        {source && !whole && g.entry.source != null && (
                          <button
                            className="openShape"
                            aria-label={'查看' + g.char + '原帖字形'}
                            onClick={() => setPicker({ g })}
                          >
                            {matches(g.char).length > 1 ? '换形' : '原字'}
                          </button>
                        )}
                      </div>
                    ))}
                  {!loading && !scene.total && (
                    <small>
                      {cursive ? '输入汉字查看笔势' : '输入汉字查看笔顺'}
                    </small>
                  )}
                </div>
              </div>
            ) : (
              <>
                {fontField}
                <Slider
                  label="字重"
                  min={model.min}
                  max={model.max}
                  value={weight}
                  onChange={setWeight}
                />
              </>
            )}
            {!whole && (
              <Slider
                label="字距"
                min={-100}
                max={300}
                value={tracking}
                onChange={(tracking) => update({ tracking })}
                unit="‰"
              />
            )}
          </section>
          <section className="motionSettings">
            <h2>{brush ? '笔墨设置' : hand ? '书写设置' : '绘制动画'}</h2>
            {brush && (
              <div className="brushOptions">
                <div className="palettes">
                  {[
                    ['浓墨', 82, 100, 14],
                    ['淡墨', 65, 49, 24],
                    ['枯笔', 92, 78, 94],
                  ].map(([name, p, m, d]) => (
                    <button
                      key={name}
                      aria-pressed={
                        options.ink === m &&
                        options.fly === d &&
                        options.pressure === p
                      }
                      onClick={() => update({ ink: m, pressure: p, fly: d })}
                    >
                      <i />
                      {name}
                    </button>
                  ))}
                </div>
                {[
                  ['pressure', '提按幅度'],
                  ['ink', '墨色浓度'],
                  ['fly', '飞白程度'],
                ].map(([key, label]) => (
                  <div className="range inkRow" key={key}>
                    <label htmlFor={key}>{label}</label>
                    <input
                      type="range"
                      id={key}
                      min={key === 'ink' ? 15 : 0}
                      max="100"
                      value={options[key]}
                      style={{
                        '--pct':
                          (key === 'ink'
                            ? ((options.ink - 15) / 85) * 100
                            : options[key]) + '%',
                      }}
                      onChange={(e) => update({ [key]: +e.target.value })}
                    />
                    <output>{options[key]}%</output>
                  </div>
                ))}
              </div>
            )}
            {hand ? (
              <div className="range duration">
                <div className="flex items-center justify-between">
                  <label htmlFor="speed">书写速度</label>
                  <output>{speed} ×</output>
                </div>
                <input
                  id="speed"
                  type="range"
                  min="0.5"
                  max="2"
                  step="0.25"
                  value={speed}
                  style={{ '--pct': ((speed - 0.5) / 1.5) * 100 + '%' }}
                  onChange={(e) => update({ speed: +e.target.value })}
                />
              </div>
            ) : (
              <div className="range duration">
                <div className="flex items-center justify-between">
                  <label htmlFor="duration">动画时长</label>
                  <output>{seconds} s</output>
                </div>
                <input
                  type="range"
                  min="2"
                  max="30"
                  id="duration"
                  value={seconds}
                  style={{ '--pct': ((seconds - 2) / 28) * 100 + '%' }}
                  onChange={(e) => update({ seconds: +e.target.value })}
                />
              </div>
            )}
            {(brush ? brushLayers : hand ? handLayers : layers).map(
              ([k, t, I]) => (
                <div
                  key={k}
                  className="layer"
                  onClick={(e) => {
                    if (!e.target.closest('button'))
                      update({ [k]: !options[k] })
                  }}
                >
                  <I />
                  {cursive && k === 'copybook' ? '原字底稿' : t}
                  <Toggle
                    label={cursive && k === 'copybook' ? '原字底稿' : t}
                    on={options[k]}
                    change={() => update({ [k]: !options[k] })}
                  />
                </div>
              ),
            )}
            {hand && (
              <div className="strokeInfo">
                {cursive ? (
                  <>
                    {source
                      ? '神龙本 · 传唐冯承素摹'
                      : face === 'wei'
                        ? 'Zhi Mang Xing · SIL OFL 1.1'
                        : face === 'liu'
                          ? 'Liu Jian Mao Cao · SIL OFL 1.1'
                          : '本地书法字体'}
                    <br />
                    {face === 'lanting'
                      ? '原帖逐字标注 · 运笔为推演。'
                      : '原字轮廓 · 分段演绎，非实录笔顺。'}
                  </>
                ) : (
                  <>
                    楷体笔顺 · Hanzi Writer Data
                    <br />© 1999 Arphic Technology Co., Ltd.
                    <br />
                    可依许可再分发，无担保。
                  </>
                )}
                <button onClick={() => open('credits')}>查看许可</button>
              </div>
            )}
          </section>
        </aside>
      </section>
      {picker && (
        <ScrollPicker
          Modal={Modal}
          initial={whole ? null : picker.g}
          full={[...text].length >= 80}
          close={hide}
          playAll={() => {
            update({ whole: true })
            hide()
          }}
          {...{ choose, append, replace }}
        />
      )}
      {popup === 'export' &&
        (scene.items.length ? (
          <ExportPanel
            {...{ layout, scene, settings: resolved, Modal, close, notify }}
          />
        ) : (
          <Modal title="导出动画" close={close}>
            <p>
              {loading
                ? '请等待所需资源加载完成后再导出。'
                : '请先输入一段可以显示的文字。'}
            </p>
          </Modal>
        ))}
    </>
  )
}
