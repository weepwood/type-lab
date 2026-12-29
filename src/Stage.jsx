import { useMemo, useState, useEffect, useRef, useLayoutEffect } from 'react'
import {
  Cursor,
  HandPalm,
  Minus,
  Plus,
  CornersOut,
  CornersIn,
  FrameCorners,
  ArrowCounterClockwise,
} from '@phosphor-icons/react'
import { clamp, centerline, metrics, inspect, shape, bend } from './type'
const accent = '#ed542d',
  ink = '#232322'
export function dataFor(model, weight, c, pair) {
  const font = model.fontAt(weight)
  const g = inspect(font, c),
    auto = shape(font, pair, true),
    raw = shape(font, pair, false)
  return { g, auto, raw, lines: metrics(font), kern: auto.width - raw.width }
}
function Tool({ title, active, children, ...props }) {
  return (
    <button
      type="button"
      className={'tool ' + (active ? 'on' : '')}
      title={title}
      aria-label={title}
      {...props}
    >
      {children}
    </button>
  )
}
function Guides({ ys, edges, width, show, small }) {
  if (!show) return null
  return (
    <g
      fontSize={small ? 10 : 11.5}
      fontFamily="labmono,monospace"
      fill="#898984"
    >
      {edges.map((x, i) => (
        <line
          key={i}
          x1={x}
          x2={x}
          y1="-5000"
          y2="5000"
          stroke="#c7c6bf"
          strokeDasharray="4 5"
        />
      ))}
      {ys.map(([y, val], i) => (
        <g key={i}>
          <line
            x1="0"
            x2={width}
            y1={y}
            y2={y}
            stroke={i === 2 ? '#969690' : '#bebeb7'}
            strokeDasharray={i === 2 ? '' : '5 5'}
          />
          <text
            x={small ? 12 : 26}
            y={i === 0 ? y + 17 : y - 8}
            fill={i === 2 ? '#565651' : undefined}
          >
            {
              (small
                ? ['Cap', 'x', 'Base', 'Desc']
                : ['Cap height', 'x-height', 'Baseline', 'Descender'])[i]
            }
          </text>
          <text
            x={width - (small ? 12 : 26)}
            y={i === 0 ? y + 17 : y - 8}
            textAnchor="end"
          >
            {val}
          </text>
          {edges.map((x, j) => (
            <path key={j} d={`M${x - 4} ${y}h8m-4 -4v8`} stroke="#93948c" />
          ))}
        </g>
      ))}
    </g>
  )
}
function Glyph({
  g,
  x,
  y,
  s,
  layers,
  interactive,
  hover,
  setHover,
  onBend,
  group,
}) {
  const { fill, curve, points, skeleton } = layers
  const bone = useMemo(() => (skeleton ? centerline(g) : ''), [g, skeleton])
  const marker = (a, control, i) => {
    const id = group + (control ? 'c' : 'a') + i,
      hot = hover?.id === id
    const left = x + a[0] * s,
      top = y - a[1] * s
    const label = { left, top, id, control, x: a[0], y: a[1] }
    return (
      <g
        key={id}
        transform={`translate(${left},${top})`}
        style={{
          cursor: interactive
            ? control && onBend
              ? 'move'
              : 'pointer'
            : 'inherit',
        }}
        data-handle={control ? i : undefined}
        onPointerDown={(e) => {
          if (interactive && control && onBend) onBend(e, i)
        }}
        onPointerEnter={() => interactive && setHover(label)}
        onPointerLeave={() => setHover(null)}
        onClick={() => interactive && setHover(label)}
      >
        {hot && <circle r="10" fill="#ee512e" fillOpacity=".24" />}
        {control ? (
          <circle r={hot ? 4 : 3} fill={accent} />
        ) : (
          <rect
            x="-3.25"
            y="-3.25"
            rx=".45"
            width="6.5"
            height="6.5"
            strokeWidth="1.55"
            stroke={accent}
            fill={hot ? accent : '#fffdf9'}
          />
        )}
        <circle r="5.6" fill="transparent" />
      </g>
    )
  }
  return (
    <>
      <g transform={`translate(${x},${y}) scale(${s},${-s})`}>
        <path
          d={g.d}
          vectorEffect="non-scaling-stroke"
          fill={fill ? (skeleton ? '#d7d6d0' : ink) : 'none'}
          stroke={curve ? accent : 'none'}
          strokeWidth={curve ? 1.45 : 1.2}
          strokeLinejoin="round"
        />
        {skeleton && (
          <path
            d={bone}
            vectorEffect="non-scaling-stroke"
            fill="none"
            stroke="#df481f"
            strokeWidth="2.3"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}
      </g>
      {points && (
        <>
          <path
            d={g.links
              .map(
                ([a, b]) =>
                  `M${x + a[0] * s} ${y - a[1] * s}L${x + b[0] * s} ${y - b[1] * s}`,
              )
              .join('')}
            stroke={accent}
            strokeWidth="1"
            fill="none"
          />
          {g.controls.map((a, i) => marker(a, true, i))}
          {g.nodes.map((a, i) => marker(a, false, i))}
        </>
      )}
    </>
  )
}
export function Stage({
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
}) {
  const div = useRef(),
    drag = useRef()
  const [[w, h], size] = useState([0, 0]),
    [hover, setHover] = useState(null)
  const [view, pose] = useState({ z: 1, x: 0, y: 0 }),
    [hand, setHand] = useState(false),
    [space, hold] = useState(false)
  const [edit, setEdit] = useState(null)
  const [pos, move] = useState(null)
  function fit() {
    pose({ z: 1, x: 0, y: 0 })
    setHover(null)
  }
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([{ contentRect: r }]) =>
      size([r.width, r.height]),
    )
    ro.observe(div.current)
    return () => ro.disconnect()
  }, [])
  useLayoutEffect(() => {
    fit()
    setHand(false)
  }, [model, c, mode, resetID])
  useLayoutEffect(() => {
    setEdit(null)
    setHover(null)
    drag.current = null
  }, [data.g, mode, resetID])
  useEffect(() => {
    const kd = (e) => {
      if (
        /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) ||
        (e.target.closest?.('button') && e.key === ' ') ||
        document.querySelector('dialog[open]')
      )
        return
      if (e.key === ' ') {
        hold(true)
        e.preventDefault()
      }
      if (e.key === '0') fit()
      if (e.key === '+' || e.key === '=') zoom(1.2)
      if (e.key === '-') zoom(1 / 1.2)
    }
    const ku = (e) => {
      if (e.key === ' ' || e.type === 'blur') hold(false)
    }
    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    window.addEventListener('blur', ku)
    const node = div.current
    const wheel = (e) => {
      if (e.target.closest('button')) return
      e.preventDefault()
      const box = node.getBoundingClientRect()
      zoom(
        Math.exp(-clamp(e.deltaY, -140, 140) * 0.0017),
        e.clientX - box.left - box.width / 2,
        e.clientY - box.top - box.height / 2,
      )
    }
    node.addEventListener('wheel', wheel, { passive: false })
    return () => {
      window.removeEventListener('keydown', kd)
      window.removeEventListener('keyup', ku)
      window.removeEventListener('blur', ku)
      node.removeEventListener('wheel', wheel)
    }
  }, [])
  function zoom(f, dx = 0, dy = 0) {
    setHover(null)
    pose((v) => {
      const z = clamp(v.z * f, 0.25, 8)
      return {
        z,
        x: dx + ((v.x - dx) * z) / v.z,
        y: dy + ((v.y - dy) * z) / v.z,
      }
    })
  }
  const weights = useMemo(() => {
    if (mode !== 2) return []
    const { min, max } = model
    let values =
      min === max ? [min] : [min, Math.round((min + max) / 200) * 100, max]
    if (values.length > 1) values[1] = weight
    return values.map((w) => ({ w, g: inspect(model.fontAt(w), c) }))
  }, [mode, model, c, weight])
  const { lines, auto, raw } = data,
    g = edit || data.g
  const small = w < 600,
    up = model.up,
    moving = hand || space
  const paired = mode === 1,
    compare = mode === 2
  const unit = kern ? auto : raw,
    extra = (manual * up) / 1000
  const run = unit.list.map((a, i) => ({
    ...a,
    dx: a.offset + (i ? extra : 0),
  }))
  const visible = paired ? run : compare ? weights.map((t) => t.g) : [g]
  const top = Math.max(
      lines[0],
      ...visible.map((a) => a.top + (a.dy || 0)),
      0.66 * up,
    ),
    bottom = Math.min(
      lines[3],
      ...visible.map((a) => a.bottom + (a.dy || 0)),
      -0.21 * up,
    )
  const row = small && compare && h > w
  const margin = small ? 25 : 60
  const number = weights.length
  const widest = compare
    ? Math.max(...weights.map((t) => t.g.width), 0.55 * up)
    : paired
      ? Math.max(raw.width, 0.8 * up)
      : Math.max(g.width, g.advance, 0.58 * up)
  const cellW = (w - 2 * margin) / (compare && !row ? number : 1)
  const cellH = (h - (small ? 113 : 139)) / (row ? number : 1)
  const scale = Math.min(
    (cellH - (compare ? 28 : 0)) / (top - bottom),
    cellW / (widest * (compare ? 1.25 : paired ? 1.17 : 1.12)),
  )
  const s = Math.max(0.01, scale) * view.z,
    cx = w / 2 + view.x,
    cy = h / 2 + view.y + (small ? 10 : 12)
  const baseline = cy + ((top + bottom) / 2) * s
  const start = cx - (paired ? (unit.width + extra) / 2 : g.x + g.width / 2) * s
  const ys = lines.map((v) => [baseline - v * s, v])
  const edges = paired
    ? [
        start,
        ...run.slice(1).map((a) => start + (a.origin + extra) * s),
        start + (unit.width + extra) * s,
      ]
    : [start, start + g.advance * s]
  const pass = {
    layers,
    interactive: !moving,
    hover,
    setHover,
    s,
    group: 'single',
  }
  function onBend(e, i) {
    if (e.button !== 0) return
    e.stopPropagation()
    drag.current = { point: i, g, l: e.clientX, t: e.clientY }
    svgRef.current.setPointerCapture(e.pointerId)
  }
  function pointer(e) {
    const r = div.current.getBoundingClientRect()
    move({
      x: Math.round((e.clientX - r.left - start) / s),
      y: Math.round((baseline - e.clientY + r.top) / s),
    })
    if (drag.current) {
      const d = drag.current
      if (d.point != null) {
        const a = d.g.controls[d.point]
        const x = Math.round(a[0] + (e.clientX - d.l) / s),
          y = Math.round(a[1] - (e.clientY - d.t) / s)
        setEdit(bend(d.g, d.point, x, y))
        setHover({
          left: start + x * s,
          top: baseline - y * s,
          x,
          y,
          control: true,
          id: 'singlec' + d.point,
        })
        return
      }
      pose({ z: d.z, x: d.x + e.clientX - d.l, y: d.y + e.clientY - d.t })
    }
  }
  return (
    <div
      className="stage relative min-w-0 overflow-hidden"
      ref={div}
      style={{ backgroundPosition: view.x + 'px ' + view.y + 'px' }}
    >
      <svg
        ref={svgRef}
        className="drawing"
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${w} ${h}`}
        width={w}
        height={h}
        style={{ cursor: moving ? 'grab' : 'default' }}
        onPointerDown={(e) => {
          if (!moving && e.button !== 1 && e.pointerType !== 'touch') return
          drag.current = { ...view, l: e.clientX, t: e.clientY }
          e.currentTarget.setPointerCapture(e.pointerId)
          setHover(null)
        }}
        onPointerMove={pointer}
        onPointerUp={() => {
          if (drag.current?.point != null) setHover(null)
          drag.current = null
        }}
        onPointerCancel={() => (drag.current = null)}
        onPointerLeave={() => {
          move(null)
          setHover(null)
        }}
      >
        {!compare && (
          <Guides {...{ ys, edges, width: w, small, show: layers.guides }} />
        )}
        {mode === 0 && (
          <Glyph {...pass} g={g} onBend={onBend} x={start} y={baseline} />
        )}
        {paired && (
          <>
            {run.map((a, i) => (
              <Glyph
                {...pass}
                key={i}
                group={i}
                g={a}
                x={start + a.dx * s}
                y={baseline - a.dy * s}
              />
            ))}
            {layers.guides &&
              run.length === 2 &&
              (() => {
                const left = start + (run[0].dx + run[0].x + run[0].width) * s,
                  right = start + (run[1].dx + run[1].x) * s
                const by =
                  baseline +
                  Math.max(
                    up * 0.075,
                    -Math.min(...run.map((r) => r.bottom)) + 0.055 * up,
                  ) *
                    s
                return (
                  <g stroke={accent} strokeWidth="1.4">
                    <path d={`M${left} ${by - 6}v12m0 -6H${right}m0 -6v12`} />
                    <text
                      x={(left + right) / 2}
                      y={by + 21}
                      stroke="none"
                      fill="#d34925"
                      fontFamily="labmono,monospace"
                      fontSize="12"
                      textAnchor="middle"
                    >
                      {Math.round((right - left) / s)} units
                    </text>
                  </g>
                )
              })()}
          </>
        )}
        {compare &&
          weights.map(({ g: a, w: val }, i) => {
            const cc = cx + (row ? 0 : i - (number - 1) / 2) * cellW * view.z
            const y =
              cy +
              (row ? i - (number - 1) / 2 : 0) * cellH * view.z +
              ((top + bottom) * s) / 2 -
              14
            const chosen = i === 1 || number === 1
            return (
              <g key={i}>
                {layers.guides && (
                  <path
                    d={`M${cc - cellW * 0.46 * view.z} ${y}h${cellW * 0.92 * view.z}`}
                    stroke="#bdbcb5"
                  />
                )}
                <Glyph
                  {...pass}
                  group={i}
                  g={a}
                  x={cc - (a.x + a.width / 2) * s}
                  y={y}
                />
                <text
                  x={cc}
                  y={y - bottom * s + 20}
                  textAnchor="middle"
                  fontFamily="labmono,monospace"
                  fontSize="14"
                  fill={chosen ? accent : ink}
                >
                  {val}
                </text>
              </g>
            )
          })}
      </svg>
      {!layers.curve && !layers.fill && !layers.points && !layers.skeleton && (
        <div className="nothing">字形已隐藏，请打开字形图层</div>
      )}
      <div className="bar tools flex items-center">
        <Tool title="选择工具" active={!hand} onClick={() => setHand(false)}>
          <Cursor weight={!hand ? 'fill' : 'regular'} />
        </Tool>
        <Tool
          title="平移画布（空格）"
          active={hand}
          onClick={() => setHand(true)}
        >
          <HandPalm />
        </Tool>
      </div>
      <div className="bar zoom flex items-center">
        <Tool
          title="缩小"
          disabled={view.z <= 0.25}
          onClick={() => zoom(1 / 1.2)}
        >
          <Minus size={16} />
        </Tool>
        <button className="percentage" onClick={fit} title="恢复 100%">
          {Math.round(view.z * 100)}%
        </button>
        <Tool title="放大" disabled={view.z >= 8} onClick={() => zoom(1.2)}>
          <Plus size={16} />
        </Tool>
        <i />
        <Tool title="适应画布（0）" onClick={fit}>
          <FrameCorners />
        </Tool>
        <i />
        <Tool
          title={focus ? '退出专注模式' : '专注模式'}
          onClick={() => setFocus(!focus)}
        >
          {focus ? <CornersIn /> : <CornersOut />}
        </Tool>
      </div>
      {edit && (
        <button
          className="revert"
          onClick={() => {
            setEdit(null)
            setHover(null)
          }}
        >
          <ArrowCounterClockwise size={15} />
          还原曲线
        </button>
      )}
      <div className="legend flex items-center">
        {layers.points && (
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
        {layers.curve && (
          <span>
            <b className="line" />
            贝塞尔曲线
          </span>
        )}
        {layers.skeleton && <span>骨架估算</span>}
      </div>
      {!compare && (
        <div className="coords">
          X <em>{pos?.x ?? '—'}</em> Y <em>{pos?.y ?? '—'}</em>
        </div>
      )}
      {hover && layers.points && (
        <div
          className="pointLabel"
          style={{
            left: clamp(hover.left + 14, 6, w - 172),
            top: Math.max(5, hover.top - 41),
          }}
        >
          {hover.control ? (mode === 0 ? '拖动控制点' : '控制点') : '锚点'}
          {+hover.x.toFixed(1)}, {+hover.y.toFixed(1)}
        </div>
      )}
    </div>
  )
}
