// The long-form exported player has its own compact transport.
export function scrollTransport(scene, canvas, seek, toggle, refresh) {
  const style = document.createElement('style')
  style.textContent =
    'body{overflow:hidden;background:#f7f2e5}body canvas{height:calc(100dvh - 72px)}footer{height:72px;display:flex;align-items:center;gap:18px;padding:0 4vw;background:#fcfaf4;border-top:1px solid #e6decb;color:#4c392a;font:14px system-ui}footer .overview{width:auto;background:transparent;border:1px solid #cfc0ae;color:#523628;white-space:nowrap}footer b{font:600 18px serif;letter-spacing:2px}footer input{width:30px;min-width:40px;flex:1;accent-color:#a13824;cursor:pointer}footer button,footer select{background:transparent;border:1px solid #d8c9b3;border-radius:6px;color:inherit;font:inherit;padding:6px 9px;cursor:pointer}footer button{background:#852e20;color:#fff;border:0;width:57px}footer time{font:13px monospace}@media(max-width:710px){footer{gap:8px;font-size:12px;padding:0 10px}footer b,footer time{display:none}footer select{max-width:78px;padding-inline:2px}footer .overview{padding:6px}footer button{width:46px;padding-inline:4px}@media(max-width:410px){footer{padding:0 6px;gap:5px}footer select{max-width:60px}footer select:last-child{max-width:48px}}}'
  document.head.append(style)
  const bar = document.createElement('footer')
  bar.innerHTML =
    '<b>兰亭序</b><button>暂停</button><select aria-label="跳转至原卷列"></select><input aria-label="书写进度" type="range" min="0" max="100000"><time></time><button class="overview">全卷</button><select aria-label="播放速度"><option>0.5×</option><option selected>1×</option><option>1.5×</option><option>2×</option><option>4×</option></select>'
  document.body.append(bar)
  const [button, column, range, time, overview, speed] = Array.from(
    bar.children,
  ).slice(1)
  const starts = scene.items.filter((g, i, a) => !i || a[i - 1].col !== g.col)
  starts.forEach((g, i) =>
    column.add(new Option('第 ' + g.col + ' 列 · ' + g.char, i)),
  )
  const settings = window.drawingData.settings
  function updateView() {
    overview.textContent = settings.overview ? '跟随' : '全卷'
    overview.title = settings.overview ? '跟随当前书写列' : '缩览整幅作品'
  }
  updateView()
  overview.onclick = () => {
    settings.overview = !settings.overview
    updateView()
    refresh()
  }
  button.onclick = toggle
  column.onchange = () => seek(starts[+column.value].start, true)
  range.oninput = () => seek(+range.value / 100000, false)
  const fmt = (s) =>
    Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
  return {
    rate: () => parseFloat(speed.value),
    update(t, playing) {
      const seconds = window.drawingData.settings.seconds
      const label = playing ? '暂停' : t >= 1 ? '重播' : '播放'
      if (button.textContent !== label) button.textContent = label
      range.value = Math.round(t * 100000)
      const stamp = fmt(t * seconds) + ' / ' + fmt(seconds)
      if (time.textContent !== stamp) time.textContent = stamp
      const i = starts.findLastIndex((g) => g.start <= t)
      if (column.selectedIndex !== i) column.selectedIndex = i
    },
  }
}
