import { useState, useRef, useLayoutEffect } from 'react'
import { corpus, matches } from './scroll'
import { CaretRight } from '@phosphor-icons/react'
const url =
  window.webAssets?.original ??
  URL.createObjectURL(
    new Blob(
      [Uint8Array.from(atob(window.scrollImage), (c) => c.charCodeAt(0))],
      { type: 'image/jpeg' },
    ),
  )
export function Fragment({ d, pad = 6, preview = false }) {
  const [x, y, w, h] = d.rect
  const z = Math.max(w, h) + pad * 2
  return (
    <svg
      className="leaf"
      viewBox={[x + w / 2 - z / 2, y + h / 2 - z / 2, z, z].join(' ')}
      aria-label={d.ch + ' · 第' + d.col + '列第' + d.i + '字'}
    >
      <image
        href={preview ? (window.webAssets?.preview ?? url) : url}
        width="3629"
        height="1190"
      />
    </svg>
  )
}
export function Browse({ onClick, whole }) {
  return (
    <button className="browse" onClick={onClick}>
      <span
        style={{
          backgroundImage: 'url(' + (window.webAssets?.preview ?? url) + ')',
        }}
      />
      <strong>
        兰亭序 <small>神龙本</small>
        <em>{whole ? '全卷回放中' : '原卷选字 · 异体对照'}</em>
      </strong>
      <CaretRight size={17} />
    </button>
  )
}
export function ScrollPicker({
  initial,
  close,
  choose,
  append,
  playAll,
  replace,
  Modal,
  full,
}) {
  const [id, set] = useState(initial?.entry.source ?? 0),
    d = corpus[id]
  const group = matches(d.ch)
  const view = useRef()
  useLayoutEffect(() => {
    const el = view.current
    const [x, y, w, h] = d.rect
    const at = ((x + w / 2) / 3629) * el.scrollWidth
    if (at < el.scrollLeft + 50 || at > el.scrollLeft + el.clientWidth - 50)
      el.scrollLeft = at - el.clientWidth * 0.65
  }, [id])
  return (
    <Modal title="兰亭序 · 神龙本" close={close}>
      <div className="scrollPicker">
        <div className="scrollTools">
          <span>从右向左读卷，点选墨迹查看单字</span>
          <button onClick={playAll}>播放全卷</button>
        </div>
        <div className="facsimile" ref={view}>
          <svg viewBox="0 0 3629 1190" style={{ aspectRatio: '3629/1190' }}>
            <image href={url} width="3629" height="1190" />
            {corpus.map((a, i) => {
              const [x, y, w, h] = a.rect
              return (
                <rect
                  key={i}
                  x={x - 3}
                  y={y - 3}
                  width={w + 6}
                  height={h + 6}
                  rx={4}
                  className={i === id ? 'here' : ''}
                  onClick={() => set(i)}
                >
                  <title>
                    {a.ch} · 第 {a.col} 列第 {a.i} 字
                  </title>
                </rect>
              )
            })}
          </svg>
        </div>
        <div className="inspectInk">
          <Fragment d={d} pad={13} />
          <div>
            <div className="chosen">
              <strong>{d.ch}</strong> 第 {d.col} 列 · 第 {d.i} 字{' '}
              <span>{group.length} 种写法</span>
            </div>
            <div className="variants">
              {group.map((v) => (
                <button
                  key={v.id}
                  aria-pressed={id === v.id}
                  aria-label={v.ch + ' 第' + v.col + '列第' + v.i + '字'}
                  onClick={() => set(v.id)}
                >
                  <Fragment d={v} />
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="scrollActions">
          <button onClick={() => choose([d])}>单字回放</button>
          <button onClick={() => choose(corpus.filter((a) => a.col === d.col))}>
            写这一列
          </button>
          <button disabled={full} onClick={() => append(d)}>
            追加到末尾
          </button>
          {initial &&
            group.length > 1 &&
            group.some((v) => v.id === initial.entry.source) && (
              <button className="confirm" onClick={() => replace(initial, d)}>
                换用此字形
              </button>
            )}
        </div>
        <p>
          传唐冯承素摹本 · 28 列 · 324
          个字位。纸面墨迹取自扫描图，运笔次序与速度为推断。原卷有覆写和涂改，残留墨迹按图保留。{' '}
          <a
            href="https://commons.wikimedia.org/wiki/File:LantingXu_Shenglongben.jpg"
            target="_blank"
            rel="noreferrer"
          >
            图源
          </a>
        </p>
      </div>
    </Modal>
  )
}
