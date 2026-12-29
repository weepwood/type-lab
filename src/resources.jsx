import { useState, useEffect, useRef } from 'react'
import { inflateSync, strFromU8 } from 'fflate'
import { load, hasFont, engine, fonts } from './type'
import { corpus, selectSource } from './scroll'
import { cachePage } from './han-layout'

const web = window.webAssets
const active = new Map()

// Only cache successful results. The font model, corpus and page cache own the bytes.
function request(url, install) {
  if (!active.has(url)) {
    const task = fetch(url, { signal: AbortSignal.timeout(90000) })
      .then((response) => {
        if (!response.ok) throw Error('HTTP ' + response.status)
        return response.arrayBuffer()
      })
      .then((buffer) => install(new Uint8Array(buffer)))
      .finally(() => active.delete(url))
    active.set(url, task)
  }
  return active.get(url)
}
function fetchFont(key) {
  if (hasFont(key)) return Promise.resolve()
  const ready = engine()
  const file = request(web.fonts[key], async (bytes) => {
    await ready
    const data = inflateSync(bytes)
    load(
      key,
      data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
    )
  })
  return Promise.all([ready, file])
}

// A changed selection supersedes a slow request, but can reuse its eventual result.
export function useFontAction() {
  const [status, set] = useState(null)
  const id = useRef(0)
  function cancel() {
    id.current++
    set(null)
  }
  function run(key, apply) {
    cancel()
    if (hasFont(key)) return apply()
    const current = id.current,
      label = fonts[key] || '字体'
    set({ label })
    fetchFont(key).then(
      () => {
        if (id.current !== current) return
        set(null)
        apply()
      },
      () => {
        if (id.current === current) set({ label, retry: () => run(key, apply) })
      },
    )
  }
  return { run, cancel, status }
}

export function pendingPages({ text, face, pins, whole, hand, cursive }) {
  if (!web || !hand) return []
  const pages = new Set()
  const chars = [...text.normalize('NFC').replaceAll('\n', '')]
  if (cursive && face === 'lanting') {
    const counts = new Map()
    const add = (d) => {
      if (d && !d.loops) pages.add('column:' + d.col)
    }
    if (whole) corpus.forEach(add)
    else
      chars.forEach((ch, i) => {
        const n = counts.get(ch) || 0
        counts.set(ch, n + 1)
        add(selectSource(chars, i, n, pins[i]))
      })
  } else if (!cursive) {
    for (const c of chars) {
      const page = c.codePointAt(0) >> 6
      if (web.strokes[page] && !window.strokeFiles[page])
        pages.add('strokes:' + page)
    }
  }
  return [...pages]
}
function download(resource) {
  const [kind, key] = resource.split(':')
  if (kind === 'font') return fetchFont(key)
  if (kind === 'column')
    return request(web.columns[key], (bytes) => {
      const entries = JSON.parse(strFromU8(inflateSync(bytes)))
      for (const item of entries) Object.assign(corpus[item.id], item)
    })
  if (window.strokeFiles[key]) return
  return request(web.strokes[key], (bytes) => {
    // Validate before publishing the compressed page to the synchronous layout engine.
    cachePage(Number(key), bytes)
    window.strokeFiles[key] = bytes
  })
}
export function useDownloads(resources, refresh) {
  const signature = resources.join(',')
  const [failed, setFailed] = useState('')
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!signature) return
    let current = true
    setFailed('')
    Promise.all(signature.split(',').map(download)).then(
      () => {
        if (current) refresh((n) => n + 1)
      },
      () => {
        if (current) setFailed(signature)
      },
    )
    return () => {
      current = false
    }
  }, [signature, attempt, refresh])
  if (!signature) return null
  const [kind, key] = resources[0].split(':')
  const label =
    kind === 'column'
      ? '原帖字形'
      : kind === 'strokes'
        ? '汉字笔顺'
        : fonts[key] || '书法字体'
  return {
    label,
    retry: failed === signature ? () => retry((n) => n + 1) : null,
  }
}
export function Loading({ status, cancel }) {
  const { label, retry } = status
  return (
    <div role="status" className={cancel ? 'toast resource' : 'resource'}>
      {retry ? (
        <>
          {label}加载失败 <button onClick={retry}>重试</button>
        </>
      ) : (
        <>正在加载{label}…</>
      )}
      {cancel && <button onClick={cancel}>取消</button>}
    </div>
  )
}
