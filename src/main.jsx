import { createRoot } from 'react-dom/client'
import { useState, useRef, useEffect, useMemo, useLayoutEffect } from 'react'
import {
  IconContext,
  PlayCircle,
  BezierCurve,
  ArrowsOutLineHorizontal,
  TextAa,
  Question,
  DownloadSimple,
  ArrowCounterClockwise,
  CaretDown,
  CaretLeft,
  CaretRight,
  UploadSimple,
  GridNine,
  PaintBucket,
  BoundingBox,
  Path,
  Ruler,
  X,
  Info,
} from '@phosphor-icons/react'
import { Loading, useFontAction } from './resources'
import { load, fonts, clamp, code, engine, hasFont } from './type'
import { Stage, dataFor } from './Stage'
import { Animator } from './Animator'
import { defaults } from './compose'
const tabs = [
  ['字形解剖', BezierCurve],
  ['字距实验', ArrowsOutLineHorizontal],
  ['字重对比', TextAa],
  ['动态书写', PlayCircle],
]
const layersList = [
  ['fill', '字形填充', PaintBucket],
  ['curve', '贝塞尔曲线', BezierCurve],
  ['points', '锚点与控制柄', BoundingBox],
  ['skeleton', '字形骨架', Path],
  ['guides', '辅助线', Ruler],
]
const initial = [0, 1, 2].map((i) => ({
  fill: true,
  curve: !i,
  points: !i,
  skeleton: false,
  guides: true,
}))
const lower = 'abcdefghijklmnopqrstuvwxyz',
  upper = lower.toUpperCase(),
  digits = '0123456789',
  punct = '&@$%?!#()[]{}<>+-=.,:;/~*'
const chinese =
  '永字体解剖室春风明月山水日木田口人心书墨美学设计汉语天地大小中国龙雨林火花光城爱我你他时年生平安和未来之道'
const common = [
  'AV',
  'To',
  'WA',
  'VA',
  'Yo',
  'Te',
  'LT',
  'Ta',
  'Wo',
  'Ty',
  'AW',
  'Fo',
  'LA',
  'AT',
  'PA',
  'LY',
  'FA',
  'Ve',
  'We',
  'Tr',
  'rt',
  'fi',
  'oo',
  'gg',
  'ff',
  'xy',
  'ab',
  '00',
  '12',
]
function charset(m) {
  const ordered =
    m.key === 'sc'
      ? chinese + lower + upper + digits + punct
      : lower + upper + digits + punct + chinese
  return Array.from(new Set(ordered)).filter(m.has)
}
function samples(m, single, pair) {
  const chars = charset(m)
  if (!chars.length) {
    const cps = m.face.collectUnicodes?.() || []
    for (const cp of cps) {
      if (cp > 32 && cp <= 0x10ffff) chars.push(String.fromCodePoint(cp))
      if (chars.length > 60) break
    }
  }
  if (!chars.length) throw Error('字体中未找到可显示的字符')
  return {
    single: m.has(single) ? single : chars[0],
    pair: [...pair].every(m.has) ? pair : chars[0] + (chars[1] || chars[0]),
  }
}
function Toggle({ on, change, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={on}
      onClick={change}
      className={'switch ' + (on ? 'enabled' : '')}
    >
      <i />
    </button>
  )
}
function Slider({ label, min, max, value, onChange, unit }) {
  const pct = max === min ? 0 : ((value - min) / (max - min)) * 100
  const fixed = max === min
  return (
    <div className="range">
      <div className="flex items-center justify-between">
        <label>{label}</label>
        <output>
          {value > 0 && unit ? '+' : ''}
          {value}
          {unit || ''}
        </output>
      </div>
      <input
        aria-label={label}
        type="range"
        value={value}
        min={min}
        max={max}
        disabled={fixed}
        onChange={(e) => onChange(+e.target.value)}
        style={{ '--pct': pct + '%' }}
      />
      <div className="ticks flex justify-between">
        {fixed ? (
          '固定字重'
        ) : (
          <>
            <span>{min}</span>
            <span>{Math.round((max + min) / 2)}</span>
            <span>{max}</span>
          </>
        )}
      </div>
    </div>
  )
}
function GlyphInput({ value, paired, apply, model }) {
  const [tmp, input] = useState(value),
    edit = useRef(false)
  useEffect(() => input(value), [value, model])
  function commit(v, end) {
    const n = paired ? 2 : 1,
      list = [...v.replace(/\s/g, '')].slice(-n)
    input(list.join(''))
    if (list.length === n) {
      const ok = apply(list.join(''))
      if (!ok) input(value)
    } else if (end) input(value)
  }
  return (
    <div className="field">
      <label htmlFor="charField">{paired ? '字符组合' : '观察字符'}</label>
      <div className="box char">
        <input
          id="charField"
          value={tmp}
          aria-label={paired ? '字符组合' : '观察字符'}
          onFocus={(e) => e.currentTarget.select()}
          onCompositionStart={() => (edit.current = true)}
          onCompositionEnd={(e) => {
            edit.current = false
            commit(e.target.value, false)
          }}
          onChange={(e) =>
            edit.current || e.nativeEvent.isComposing
              ? input(e.target.value)
              : commit(e.target.value, false)
          }
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !edit.current) e.currentTarget.blur()
          }}
          onBlur={() => commit(tmp, true)}
        />
        <span>{[...value].map(code).join(' ')}</span>
      </div>
    </div>
  )
}
function Strip({ items, selected, choose, model, weight, all }) {
  const box = useRef(),
    [count, amount] = useState(12)
  useLayoutEffect(() => {
    let ro = new ResizeObserver(([{ contentRect: r }]) =>
      amount(
        Math.max(1, Math.floor((r.width + 8) / (r.width < 440 ? 46 : 57))),
      ),
    )
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [])
  const idx = items.indexOf(selected)
  const start = clamp(
    idx - Math.floor((count - 1) / 2),
    0,
    Math.max(items.length - count, 0),
  )
  const next = (d) => choose(items[(idx + d + items.length) % items.length])
  return (
    <div
      className="strip flex items-center"
      style={{ '--glyph': model.family, '--wght': weight }}
    >
      <button
        className="gridBtn"
        title="打开字符表"
        aria-label="打开字符表"
        onClick={all}
      >
        <GridNine size={21} />
      </button>
      <i />
      <button className="step" title="上一个" onClick={() => next(-1)}>
        <CaretLeft />
      </button>
      <div className="letters flex flex-1 min-w-0 justify-center" ref={box}>
        {items.slice(start, start + count).map((t) => (
          <button
            key={t}
            className={
              (t === selected ? 'current ' : '') +
              ([...t].length > 1 ? 'double' : '')
            }
            onClick={() => choose(t)}
          >
            {t}
          </button>
        ))}
      </div>
      <button className="step" title="下一个" onClick={() => next(1)}>
        <CaretRight />
      </button>
    </div>
  )
}
function Modal({ title, close, children }) {
  const d = useRef()
  useLayoutEffect(() => {
    d.current.showModal()
  }, [])
  return (
    <dialog
      ref={d}
      onCancel={close}
      onClick={(e) => {
        if (e.target === d.current) close()
      }}
    >
      <article>
        <div className="modalhead flex justify-between items-center">
          <h2>{title}</h2>
          <button onClick={close} aria-label="关闭">
            <X />
          </button>
        </div>
        {children}
      </article>
    </dialog>
  )
}
function Guide({ credits, demo }) {
  return (
    <div className="guide">
      <div className="examples">
        {['g 的曲线', '永的骨架', 'AV 字距', '字重变化'].map((t, i) => (
          <button key={t} onClick={() => demo(i)}>
            {t}
          </button>
        ))}
      </div>
      <p>
        <strong>动态书写</strong>
        　输入一段文字即可重播。「行书书法」默认从《兰亭序》神龙本集字。点「原卷选字」可对照同字异形，或按卷上位置观看全卷回放。帖外字会标出补字来源。其他字库沿书法字体的原始字形分段着墨，支持横排、从右至左的竖排和导入本地书法字体。示例字已按字形标注笔势，其他汉字根据字形骨架估算，分段不代表原作者笔顺。「毛笔书法」按楷体笔顺模拟起笔、行笔、提按与收锋。可调节墨色和飞白，画布下方会同步指示笔势与压力。「汉字笔顺」可高亮当前笔画。点「上一笔」「下一笔」逐笔查看，或在字符栏中点选汉字跳转。这两种模式使用独立的笔画数据，未收录的汉字和其他字符以整字淡入。另两种绘制模式沿字体轮廓前进，可自选字体和字重。拖动进度条暂停并定位，单击画布播放或暂停。导出可选择
        MP4 或可独立播放的网页。
      </p>
      <p>
        <strong>字形解剖</strong>
        　输入一个字符，或从下方字符表选取。方形锚点落在轮廓上，圆形控制点决定曲线的弯曲方向。悬停或轻触可读出字体坐标。选择箭头工具后，拖动圆点可临时改变曲线。点击「还原曲线」或更换字形、字重即可还原。导出会保留当前变形。
      </p>
      <p>
        二次贝塞尔曲线的每一段有一个控制点，三次曲线的每一段有两个。锚点数量包含字体渲染时补出的隐含点。
      </p>
      <p>
        关闭填充可以看清轮廓。骨架由填充区域细化估算，开启后会淡化填充。尖角、交叉处和细笔画可能出现分叉。
      </p>
      <p>
        <strong>字距实验</strong>
        　输入两个字符。切换自动字偶距，观察字体对组合的修正。手动字距的单位是千分之一
        em。橙色标尺显示两个字形外接框的水平间隔，负值表示外接框重叠。
      </p>
      <p>
        <strong>字重对比</strong>
        　两端使用字体的最小和最大字重，滑块控制中间样本。静态字体只有一个字重。
      </p>
      <p>
        <strong>辅助线</strong>　从上到下依次为大写高度、小写 x
        高度、基线和下行线。竖线标示排版边界。坐标与字形数据使用字体单位，原点位于字形起点与基线的交点。
      </p>
      <p>
        <strong>快捷操作</strong>　← → 切换字符，滚轮缩放，按住空格拖动画布，0
        恢复视图，Esc 退出专注模式。可导入本地 TTF、OTF，字体仅在本页使用。
      </p>
      <button className="credit" onClick={credits}>
        字体与开源许可
      </button>
    </div>
  )
}
function App() {
  const [key, setKey] = useState('serif'),
    [local, setLocal] = useState({})
  const [weight, setWeight] = useState(500),
    [c, setC] = useState('g'),
    [pair, setPair] = useState('AV')
  const [options, setOptions] = useState(defaults)
  const [mode, tab] = useState(3),
    [manual, adjust] = useState(0),
    [kern, toggleKern] = useState(true)
  const [levels, setLevels] = useState(initial),
    [focus, setFocus] = useState(false),
    [resetID, reset] = useState(0)
  const [popup, open] = useState(''),
    [notice, say] = useState('')
  const timer = useRef(),
    file = useRef(),
    svgRef = useRef()
  const action = useFontAction()
  const animated = mode === 3,
    model = !animated || !options.hand ? load(key) : null,
    paired = mode === 1,
    layers = levels[mode],
    selected = paired ? pair : c
  function notify(msg) {
    say(msg)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => say(''), 2600)
  }
  function fontChange(k, s = c, p = pair) {
    if (!hasFont(k)) return action.run(k, () => fontChange(k, s, p))
    action.cancel()
    say('')
    const m = load(k),
      a = samples(m, s, p)
    setKey(k)
    setC(a.single)
    setPair(a.pair)
    setWeight(clamp(weight, m.min, m.max))
  }
  function choose(t) {
    action.cancel()
    if (!t) return false
    say('')
    if (![...t].every(model.has)) {
      if (!hasFont('sc')) {
        action.run('sc', () => choose(t))
        return true
      }
      if ([...t].every(load('sc').has)) {
        fontChange('sc', paired ? c : t, paired ? t : pair)
        notify('已切换至支持该字符的 Noto Sans SC')
      } else {
        notify('当前字体缺少这个字符，请换一种字体')
        return false
      }
    } else if (paired) setPair(t)
    else setC(t)
    if (paired) {
      adjust(0)
      reset((v) => v + 1)
    }
    return true
  }
  const pool = useMemo(() => {
    if (animated) return []
    const a = charset(model)
    let items = paired
      ? [
          ...common,
          ...(model.has('字')
            ? ['字体', '永恒', '设计', '山水', '中文', '日月']
            : []),
        ].filter((v) => [...v].every(model.has))
      : a
    if (!items.includes(selected)) items = [selected, ...items]
    return [...new Set(items)]
  }, [animated, model, selected, paired])
  const data = useMemo(
    () => animated ? null : dataFor(model, weight, c, pair),
    [animated, model, weight, c, pair],
  )
  function demo(i) {
    const target = i === 1 ? 'sc' : 'serif'
    if (!hasFont(target)) {
      open('')
      return action.run(target, () => demo(i))
    }
    restore()
    if (i === 1) {
      setKey('sc')
      setC('永')
      setLevels([
        { ...initial[0], curve: false, points: false, skeleton: true },
        ...initial.slice(1),
      ])
    }
    tab([0, 0, 1, 2][i])
    open('')
  }
  function restore() {
    action.cancel()
    say('')
    setOptions(defaults)
    setWeight(500)
    setC('g')
    setPair('AV')
    setKey('serif')
    adjust(0)
    toggleKern(true)
    setLevels(initial)
    reset((v) => v + 1)
  }
  useEffect(() => {
    const press = (e) => {
      if (
        popup ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)
      )
        return
      if (e.key === 'Escape') setFocus(false)
      if (animated) return
      if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault()
        choose(
          pool[
            (pool.indexOf(selected) +
              (e.key === 'ArrowLeft' ? -1 : 1) +
              pool.length) %
              pool.length
          ],
        )
      }
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  })
  async function upload(e) {
    const f = e.target.files[0]
    e.target.value = ''
    if (!f) return
    try {
      if (f.size > 64 * 1024 * 1024 || !/\.(ttf|otf)$/i.test(f.name))
        throw Error()
      await engine()
      const k = 'user' + Date.now(),
        m = load(k, await f.arrayBuffer())
      fontChange(k)
      setLocal((prev) => ({ ...prev, [k]: m.name }))
      notify('已载入本地字体')
    } catch {
      notify('无法读取字体，请选择 64 MB 以内的 TTF 或 OTF 文件')
    }
  }
  function exportSVG() {
    if (
      !layers.points &&
      !layers.curve &&
      !layers.fill &&
      !layers.skeleton &&
      !layers.guides
    ) {
      notify('请先打开一个图层')
      return
    }
    const svg = svgRef.current.cloneNode(true)
    svg.removeAttribute('style')
    svg.querySelectorAll('[style]').forEach((el) => el.removeAttribute('style'))
    svg
      .querySelectorAll('circle[fill=transparent]')
      .forEach((el) => el.remove())
    const url = URL.createObjectURL(
      new Blob([new XMLSerializer().serializeToString(svg)], {
        type: 'image/svg+xml;charset=utf-8',
      }),
    )
    const a = document.createElement('a')
    a.href = url
    a.download =
      'TypeLab-' + [...selected].map(code).join('-') + '-' + weight + '.svg'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 20000)
    notify('已导出当前视图 · SVG')
  }
  const g = data?.g
  const types = g?.commands.map((cmd) => cmd.type) ?? []
  const kind = types.includes('C')
    ? '三次贝塞尔'
    : types.includes('Q')
      ? '二次贝塞尔'
      : '直线轮廓'
  const applied =
    !animated && (kern ? data.kern : 0) + Math.round((manual * model.up) / 1000)
  const stats = animated
    ? []
    : paired
      ? [
          ['内置字偶距', data.kern],
          ['合计调整', applied],
          ['组合宽度', data.raw.width + applied],
          ['每 em 单位', model.up],
        ]
      : [
          ['锚点', g.nodes.length],
          ['控制点', g.controls.length],
          ['轮廓', g.contours],
          ['前进宽度', g.advance],
        ]
  const changeLayer = (k) => {
    let updated = { ...layers, [k]: !layers[k] }
    setLevels(levels.map((v, i) => (i === mode ? updated : v)))
  }
  const fontField = model && (
    <div className="field">
      <label htmlFor="fontSelect">字体</label>
      <div className="flex gap-2">
        <div className="box fontbox flex flex-1 min-w-0 items-center">
          <b style={{ fontFamily: model.family, fontWeight: weight }}>Aa</b>
          <select
            id="fontSelect"
            value={key}
            onChange={(e) => fontChange(e.target.value)}
          >
            {Object.entries({ ...fonts, ...local }).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <CaretDown size={15} />
        </div>
        <input
          ref={file}
          type="file"
          hidden
          accept=".ttf,.otf"
          onChange={upload}
        />
        <button
          className="box upload"
          title="导入本地字体（TTF / OTF）"
          aria-label="导入本地字体"
          onClick={() => file.current.click()}
        >
          <UploadSimple />
        </button>
      </div>
    </div>
  )
  return (
    <IconContext.Provider value={{ size: 19, weight: 'regular' }}>
      <main className={focus ? 'focus' : ''}>
        <header className="flex items-center justify-between">
          <div className="brand flex items-center">
            <svg
              width="36"
              height="36"
              viewBox="0 0 36 36"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M4 28C4 4 32 4 32 28M4 9H32"
                stroke="currentColor"
                strokeWidth="2.35"
              />
              <g fill="currentColor">
                <circle cx="4" cy="9" r="2.5" />
                <circle cx="32" cy="9" r="2.5" />
                <path d="M1 24h7v7H1zM28 24h7v7h-7z" />
              </g>
              <path
                fill="#fff"
                stroke="currentColor"
                strokeWidth="2.4"
                d="M15 6h6v6h-6z"
              />
            </svg>
            <h1>字体解剖室</h1>
          </div>
          <nav className="flex items-stretch">
            {tabs.map(([t, I], i) => (
              <button
                key={i}
                aria-pressed={mode === i}
                className={mode === i ? 'active' : ''}
                onClick={() => {
                  const go = () => {
                    tab(i)
                    say('')
                  }
                  if (i === 3 && options.hand) {
                    action.cancel()
                    go()
                  } else action.run(key, go)
                }}
              >
                <I size={20} weight={mode === i ? 'bold' : 'regular'} />
                {t}
              </button>
            ))}
          </nav>
          <div className="actions flex items-center">
            <button
              className="help"
              aria-label="使用指南"
              title="使用指南"
              onClick={() => open('guide')}
            >
              <Question size={20} />
              <span>使用指南</span>
            </button>
            <button
              className="export"
              aria-label={animated ? '导出动画' : '导出 SVG'}
              onClick={animated ? () => open('export') : exportSVG}
            >
              <DownloadSimple size={17} weight="bold" />
              {animated ? '导出动画' : '导出 SVG'}
            </button>
          </div>
        </header>
        {animated ? (
          <Animator
            {...{
              model,
              weight,
              setWeight,
              resetID,
              options,
              setOptions,
              focus,
              setFocus,
              popup,
              open,
              Modal,
              Toggle,
              Slider,
              fontField,
              requestFont: (fn) => action.run(key, fn),
              cancelFont: action.cancel,
              restore,
              notify,
            }}
          />
        ) : (
          <section
            className={'workspace grid min-h-0 ' + (paired ? 'paired' : '')}
          >
            <div className="left grid min-w-0 min-h-0">
              <Stage
                {...{
                  model,
                  data,
                  mode,
                  c,
                  weight,
                  layers,
                  manual,
                  kern,
                  focus,
                  setFocus,
                  resetID,
                  svgRef,
                }}
              />
              <Strip
                {...{ items: pool, selected, choose, model, weight }}
                all={() => open('grid')}
              />
            </div>
            <aside>
              <section className="settings">
                <div className="sectTitle flex items-center justify-between">
                  <h2>{paired ? '字距设置' : '字形设置'}</h2>
                  <button
                    className="reset"
                    onClick={() => action.run('serif', restore)}
                  >
                    <ArrowCounterClockwise size={16} />
                    重置
                  </button>
                </div>
                {fontField}
                <GlyphInput
                  value={selected}
                  paired={paired}
                  apply={choose}
                  model={model}
                />
                <Slider
                  label="字重"
                  min={model.min}
                  max={model.max}
                  value={weight}
                  onChange={setWeight}
                />
                {paired && (
                  <>
                    <Slider
                      label="手动字距"
                      min={-250}
                      max={250}
                      value={manual}
                      onChange={adjust}
                      unit="‰"
                    />
                    <div className="layer">
                      <ArrowsOutLineHorizontal />
                      自动字偶距
                      <Toggle
                        on={kern}
                        label="自动字偶距"
                        change={() => toggleKern(!kern)}
                      />
                    </div>
                  </>
                )}
              </section>
              <section className="display">
                <h2>显示图层</h2>
                {layersList.map(([k, t, I]) => (
                  <div
                    key={k}
                    className="layer"
                    onClick={(e) => {
                      if (!e.target.closest('button')) changeLayer(k)
                    }}
                  >
                    <I />
                    {t}
                    {k === 'skeleton' && (
                      <span title="根据字形轮廓估算的中心线">
                        <Info size={15} />
                      </span>
                    )}
                    <Toggle
                      on={layers[k]}
                      label={t}
                      change={() => changeLayer(k)}
                    />
                  </div>
                ))}
              </section>
              <section className="stats">
                <h2 className="flex items-center justify-between">
                  {paired ? '字距数据' : '字形数据'}
                  {!paired && <small>{kind}</small>}
                </h2>
                <div className="metrics grid grid-cols-2">
                  {stats.map(([t, v]) => (
                    <div key={t}>
                      <span>{t}</span>
                      <strong>{v}</strong>
                    </div>
                  ))}
                </div>
              </section>
            </aside>
          </section>
        )}
      </main>
      {popup && popup !== 'export' && (
        <Modal
          title={
            {
              guide: '使用指南',
              credits: '字体与开源许可',
              grid: paired ? '字偶组合' : '字符表',
            }[popup]
          }
          close={() => open('')}
        >
          {popup === 'guide' ? (
            <Guide demo={demo} credits={() => open('credits')} />
          ) : popup === 'credits' ? (
            <pre>{document.getElementById('credits').textContent}</pre>
          ) : (
            <div
              className="picker grid"
              style={{ fontFamily: model.family, fontWeight: weight }}
            >
              {pool.map((t) => (
                <button
                  className={t === selected ? 'current' : ''}
                  key={t}
                  onClick={() => {
                    choose(t)
                    open('')
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </Modal>
      )}
      {action.status && (
        <Loading status={action.status} cancel={action.cancel} />
      )}
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
    </IconContext.Provider>
  )
}
createRoot(document.getElementById('root')).render(<App />)
