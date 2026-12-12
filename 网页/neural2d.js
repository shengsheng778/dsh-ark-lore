// 没有 WebGL 时的首页（3D 版在 star3d.js，版式和这里一致）：canvas 2D + SVG 画同一套核心、分类和条目网。
// 首页「神经星图」：中间一簇源石当核心，六个分类是封着小源石的玻璃泡，用发光的丝连着核心，背后是一张由真实条目织成的网。
// 三层：总览（核心居中、分类围着它慢慢游）→ 选中分类（核心退到左边、分类排成一列、触须扇出到条目）→ 选中条目（右边滑出详情栏，原地展开，不换页）。
// 版式和交互节奏参考 neural-creator-dashboard（核心 / 模块 / 触须 / 分析栏），代码和画面元素都是这里自己写的，没有用它的素材。
// DOM（分类标签、条目、详情栏）由 app 生成，这里只负责摆位置、画画布和连线。
;(function () {
  'use strict'
  const Star = window.ArkStar
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
  const reduced = () => Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  // 弹簧；帧间隔大（后台标签页、卡顿）时拆成小步走，免得动画慢半拍或者炸开
  const spring = (st, target, dt, k = 62) => { const c = 2 * Math.sqrt(k); const n = Math.max(1, Math.ceil(dt * 30)); const h = dt / n; for (let i = 0; i < n; i++) { st.v += (-k * (st.x - target) - c * st.v) * h; st.x += st.v * h } return st.x }
  const sp = (x) => ({ x, v: 0 })
  const bez = (p0, p1, p2, p3, u) => { const m = 1 - u; return m * m * m * p0 + 3 * m * m * u * p1 + 3 * m * u * u * p2 + u * u * u * p3 }
  const NS = 'http://www.w3.org/2000/svg'
  const svgEl = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs || {}) e.setAttribute(k, attrs[k]); return e }
  const rgbOf = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).join(',')
  const DPR = () => Math.min(2, window.devicePixelRatio || 1)
  const fixed = (cv, w, h) => { const d = DPR(); cv.width = Math.round(w * d); cv.height = Math.round(h * d); const ctx = cv.getContext('2d'); ctx.setTransform(d, 0, 0, d, 0, 0); return ctx }

  const SAT = 160 // 分类玻璃泡的画布边长（CSS px），实际大小靠 transform 缩放
  const ORB = 400 // 核心画布边长

  // 每一层的目标位置。L：当前状态；t：动画时间（秒）
  function targets(L, t) {
    const W = L.w
    const H = L.h
    const narrow = W < 760
    const swim = L.still ? 0 : 1
    const n = L.nodes.length
    const res = { orb: null, sat: [], fan: null, net: null }
    if (L.sel < 0) {
      const s = narrow ? clamp(W * 0.46, 150, 230) : clamp(Math.min(W, H) * 0.42, 230, 380)
      const cx = narrow ? W / 2 : W * 0.52
      const cy = narrow ? H * 0.47 : H * 0.5
      res.orb = { x: cx, y: cy, s }
      const rx = narrow ? W * 0.36 : Math.min(W * 0.35, 520)
      const ry = narrow ? H * 0.22 : Math.min(H * 0.33, 270)
      res.net = { x: cx, y: cy, rx, ry }
      L.nodes.forEach((m, i) => {
        const a = (m.angle + swim * 6 * Math.sin(t * 0.17 + i * 1.7)) * Math.PI / 180
        const r = 1 + swim * 0.04 * Math.sin(t * 0.23 + i)
        res.sat[i] = { x: cx + Math.cos(a) * rx * r, y: cy + Math.sin(a) * ry * r + swim * 8 * Math.sin(t * 0.9 + i * 2.1), s: narrow ? 66 : clamp(W * 0.075, 92, 122), o: 1, lo: 1 }
      })
      return res
    }
    if (narrow) {
      res.orb = { x: 34, y: 58, s: 74 }
      res.net = { x: 34, y: 58, rx: W * 0.3, ry: H * 0.14 }
      L.nodes.forEach((m, i) => {
        const on = i === L.sel
        res.sat[i] = { x: 86 + i * (W - 112) / Math.max(1, n - 1), y: 58 + swim * 3 * Math.sin(t * 0.9 + i * 2), s: on ? 60 : 42, o: on ? 1 : 0.5, lo: 0 }
      })
      const cnt = L.items.length
      const gap = 50
      res.fan = { x: 30, y0: 150, gap, ox: 86 + L.sel * (W - 112) / Math.max(1, n - 1), oy: 88 }
      res.fan.end = res.fan.y0 + Math.max(0, cnt - 1) * gap
      return res
    }
    const ox = Math.max(96, W * 0.07)
    const cy = H * 0.5
    res.orb = { x: ox, y: cy, s: 168 }
    res.net = { x: ox, y: cy, rx: W * 0.16, ry: H * 0.3 }
    const colX = ox + 138
    const gap = Math.min(106, (H - 100) / n)
    const mid = Math.floor((n - 1) / 2)
    const others = L.nodes.map((_, i) => i).filter((i) => i !== L.sel)
    const order = [...others.slice(0, mid), L.sel, ...others.slice(mid)]
    L.nodes.forEach((m, i) => {
      const on = i === L.sel
      const k = order.indexOf(i)
      res.sat[i] = { x: colX + (on ? 14 : 0), y: cy + (k - mid) * gap + swim * 4 * Math.sin(t * 0.9 + i * 2), s: on ? 104 : 62, o: on ? 1 : 0.55, lo: on ? 1 : 0.62 }
    })
    // 条目列：以右边详情栏为基准排在它左边，选不选条目都在同一个位置，详情栏滑进来时触须不跳
    const panelW = clamp(W * 0.32, 380, 460)
    const panelLeft = W - panelW - 24
    const cnt = L.items.length
    const span = Math.min(H - 170, Math.max(0, cnt - 1) * 48)
    const lab = L.lab[L.sel] || { w: 150 }
    const originX = colX + 14 + 52 + 8 + lab.w
    res.fan = { x: clamp(panelLeft - 320, originX + 80, Math.max(originX + 80, panelLeft - 300)), y0: cy - span / 2 - 14, gap: cnt > 1 ? span / (cnt - 1) : 0 }
    res.fan.end = res.fan.y0 + span
    return res
  }

  function mount(box, opts) {
    const nodes = opts.nodes
    const n = nodes.length
    const L = { w: box.clientWidth || 1200, h: box.clientHeight || 760, sel: opts.sel == null ? -1 : opts.sel, note: false, active: '', hover: -1, still: reduced(), nodes, items: [], lab: [], time: 0, t0: performance.now() }
    // 开场只在第一次进首页时放；之后切回来直接就位
    const first = !window.__nxIntroSeen
    window.__nxIntroSeen = true
    if (!first || L.still) L.t0 -= 8000

    const orbEl = box.querySelector('.nx-orb')
    const coreCv = box.querySelector('.nx-core')
    const dustCv = box.querySelector('.nx-dust')
    const netCv = box.querySelector('.nx-net')
    const svg = box.querySelector('.nx-threads')
    const satEls = [...box.querySelectorAll('.nx-sat')]
    const labEls = [...box.querySelectorAll('.nx-label')]
    const pager = () => box.querySelector('.nx-pager')
    const coreCtx = fixed(coreCv, ORB, ORB)
    const dustCtx = fixed(dustCv, ORB * 2.2, ORB * 2.2)
    const satCtx = satEls.map((e) => fixed(e.querySelector('canvas'), SAT, SAT))
    let netCtx = null
    const core = Star.druse(Star.rng(Star.seedOf('terra-core')), { shards: 13, spread: 1 })
    const satModels = nodes.map((m, i) => Star.druse(Star.rng(Star.seedOf(`sat-${m.key}`)), { shards: 5 + (i % 3), spread: 0.9 }))

    // 网：app 给的是条目和连线，这里换成相对核心的位置（角度跟着它所属的分类）
    const rnd = Star.rng(97)
    const net = (opts.net && opts.net.nodes || []).map((p) => ({ ...p, rgb: rgbOf(nodes[p.c].color), ph: rnd() * 6.283 }))
    const netLinks = (opts.net && opts.net.links || []).filter(([a, b]) => net[a] && net[b]).map(([a, b, gold], i) => ({ a: net[a], b: net[b], gold, seed: (i * 7919 % 997) / 997 }))
    const motes = Array.from({ length: 90 }, (_, i) => ({ a: i * 2.39996, v: 0.035 + (i * 37 % 100) / 100 * 0.06, o: (i * 0.618034) % 1, w: (i % 2 ? 1 : -1) * (0.15 + (i % 7) * 0.05), s: 0.7 + (i % 5) * 0.32, b: 0.45 + (i % 3) * 0.25, c: ['236,236,232', '230,207,152', '200,205,210', '255,196,150'][i % 4] }))

    const W0 = L.w
    const H0 = L.h
    const S = {
      orb: { x: sp(W0 * 0.52), y: sp(H0 * 0.5), s: sp(120), o: sp(0) },
      dust: sp(0.3),
      net: { x: sp(W0 * 0.52), y: sp(H0 * 0.5), rx: sp(10), ry: sp(10) },
      sat: nodes.map(() => ({ x: sp(W0 * 0.52), y: sp(H0 * 0.5), s: sp(20), o: sp(0), lo: sp(0) })),
    }

    // 连线层：核心 → 分类（光晕 + 实线 + 往返光点），分类 → 条目（触须）
    svg.replaceChildren()
    const defs = svgEl('defs')
    defs.innerHTML = '<filter id="nx-blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3.2"/></filter>'
      + '<radialGradient id="nx-p-out"><stop offset="0" stop-color="#fffaf0"/><stop offset=".4" stop-color="#ecd39e"/><stop offset="1" stop-color="#ecd39e" stop-opacity="0"/></radialGradient>'
      + '<radialGradient id="nx-p-in"><stop offset="0" stop-color="#ffffff"/><stop offset=".4" stop-color="#ffb48a"/><stop offset="1" stop-color="#ffb48a" stop-opacity="0"/></radialGradient>'
    svg.append(defs)
    const satG = nodes.map((m) => {
      const g = svgEl('g', { style: `color:${m.color}` })
      const glow = svgEl('path', { class: 'nx-th-glow', filter: 'url(#nx-blur)' })
      const line = svgEl('path', { class: 'nx-th-core' })
      g.append(glow, line)
      const pulses = [0, 1, 2].map((k) => { const c = svgEl('circle', { r: k === 2 ? 4.5 : 5.5, fill: `url(#nx-p-${k === 2 ? 'in' : 'out'})` }); g.append(c); return c })
      svg.append(g)
      return { glow, line, pulses }
    })
    const fanG = svgEl('g')
    svg.append(fanG)
    let items = []
    let fanStart = performance.now()

    function measure() {
      L.lab = labEls.map((e) => ({ w: e.offsetWidth, h: e.offsetHeight }))
    }
    function stageName() { return L.sel < 0 ? 'hub' : L.note ? 'note' : 'module' }
    function applyStage() {
      box.dataset.stage = stageName()
      const side = L.sel >= 0
      labEls.forEach((e, i) => { e.classList.toggle('nx-side', side); e.classList.toggle('on', i === L.sel) })
      satEls.forEach((e, i) => e.classList.toggle('on', i === L.sel))
      measure()
    }
    // app 换了条目 DOM 以后调用：给每条配一根触须
    function sync() {
      fanG.replaceChildren()
      items = [...box.querySelectorAll('.nx-item')].map((e) => {
        const g = svgEl('g', { style: `color:${e.style.getPropertyValue('--kc') || '#d8d9d6'}` })
        const path = svgEl('path', { class: 'nx-fan-th' })
        g.append(path)
        const pulses = [0, 1].map((k) => { const c = svgEl('circle', { r: k ? 3.2 : 4.2, fill: `url(#nx-p-${k ? 'in' : 'out'})` }); g.append(c); return c })
        fanG.append(g)
        return { el: e, id: e.dataset.item, st: null, path, pulses }
      })
      L.items = items
      fanStart = performance.now()
    }

    function drawCore(t, heat) {
      const ctx = coreCtx
      ctx.clearRect(0, 0, ORB, ORB)
      const cx = ORB / 2
      const cy = ORB * 0.5
      const R = ORB * 0.3
      const fire = ctx.createRadialGradient(cx, cy + R * 0.35, 0, cx, cy + R * 0.2, R * 1.5)
      fire.addColorStop(0, `rgba(255,214,160,${0.75 * heat})`); fire.addColorStop(0.3, `rgba(255,128,52,${0.4 * heat})`); fire.addColorStop(1, 'rgba(255,70,20,0)')
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = fire
      ctx.beginPath(); ctx.arc(cx, cy + R * 0.2, R * 1.5, 0, 6.283); ctx.fill(); ctx.restore()
      Star.drawDruse(ctx, core, cx, cy, R, t * 0.16, -0.3, heat, false)
    }
    function drawDust(t, intensity) {
      const ctx = dustCtx
      const D = ORB * 2.2
      ctx.clearRect(0, 0, D, D)
      if (L.still || intensity < 0.02) return
      const c = D / 2
      ctx.globalCompositeOperation = 'lighter'
      for (const p of motes) {
        const ph = ((t * p.v + p.o) % 1 + 1) % 1
        const r = 120 + ph * 300
        const a = p.a + ph * p.w
        const x = c + Math.cos(a) * r
        const y = c + Math.sin(a) * r * 0.96
        const al = intensity * Math.pow(Math.max(0, Math.sin(ph * Math.PI)), 1.3) * p.b
        const rad = p.s * 2.6
        const g = ctx.createRadialGradient(x, y, 0, x, y, rad)
        g.addColorStop(0, `rgba(${p.c},${al})`); g.addColorStop(1, `rgba(${p.c},0)`)
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad, 0, 6.283); ctx.fill()
      }
      ctx.globalCompositeOperation = 'source-over'
    }
    // 至纯源石：上长下短的六棱双锥宝石，透亮的橙红色，自己会发光（不是黑色的源石矿）
    const PURE = (() => {
      const v = [[0, -1.25, 0]]
      for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283; v.push([Math.cos(a) * 0.6, -0.32, Math.sin(a) * 0.6]) }
      for (let k = 0; k < 6; k++) { const a = (k + 0.5) / 6 * 6.283; v.push([Math.cos(a) * 0.6, 0.22, Math.sin(a) * 0.6]) }
      v.push([0, 0.95, 0])
      const f = []
      for (let k = 0; k < 6; k++) {
        const j = (k + 1) % 6
        f.push([0, 1 + j, 1 + k], [1 + k, 1 + j, 7 + k], [1 + j, 7 + j, 7 + k], [7 + k, 7 + j, 13])
      }
      return { v, f }
    })()
    const LT = (() => { const l = [-0.45, -0.75, 0.5]; const n = Math.hypot(...l); return l.map((x) => x / n) })()
    function drawPure(ctx, cx, cy, R, ay, glow) {
      const rot = (p) => {
        let [x, y, z] = p
        const c = Math.cos(ay); const s = Math.sin(ay);
        [x, z] = [x * c - z * s, x * s + z * c]
        const ct = Math.cos(0.22); const st = Math.sin(0.22);
        [y, z] = [y * ct - z * st, y * st + z * ct]
        return [x, y, z]
      }
      const P = PURE.v.map(rot)
      const S = P.map(([x, y, z]) => { const k = 3.2 / (3.2 - z); return [cx + x * R * k, cy + y * R * k] })
      // 宝石里面的光：先铺一团，再画晶面，最后在芯上补一点高光
      ctx.save(); ctx.globalCompositeOperation = 'lighter'
      const inner = ctx.createRadialGradient(cx, cy - R * 0.1, 0, cx, cy - R * 0.1, R * 1.1)
      inner.addColorStop(0, `rgba(255,170,90,${0.55 * glow})`); inner.addColorStop(0.5, `rgba(255,90,30,${0.22 * glow})`); inner.addColorStop(1, 'rgba(255,60,20,0)')
      ctx.fillStyle = inner; ctx.beginPath(); ctx.arc(cx, cy - R * 0.1, R * 1.1, 0, 6.283); ctx.fill(); ctx.restore()
      const faces = PURE.f.map((idx) => {
        const [a, b, c] = idx.map((k) => P[k])
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
        const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
        let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
        const l = Math.hypot(...n) || 1
        n = n.map((x) => x / l)
        return { idx, n, z: (a[2] + b[2] + c[2]) / 3 }
      }).sort((p, q) => p.z - q.z)
      ctx.lineJoin = 'round'
      for (const { idx, n } of faces) {
        const front = n[2] > 0
        const d = Math.max(0, n[0] * LT[0] + n[1] * LT[1] + n[2] * LT[2])
        const spec = Math.pow(Math.max(0, n[0] * LT[0] * 0.5 + n[1] * LT[1] * 0.5 + (n[2] + 1) * 0.5 * (LT[2] + 1) * 0.5), 18)
        const r = Math.min(255, 205 + 50 * d + 60 * spec)
        const g = Math.min(255, 62 + 110 * d + 150 * spec)
        const b = Math.min(255, 26 + 50 * d + 170 * spec)
        ctx.fillStyle = `rgba(${r | 0},${g | 0},${b | 0},${front ? 0.86 : 0.45})`
        ctx.beginPath(); ctx.moveTo(S[idx[0]][0], S[idx[0]][1]); ctx.lineTo(S[idx[1]][0], S[idx[1]][1]); ctx.lineTo(S[idx[2]][0], S[idx[2]][1]); ctx.closePath(); ctx.fill()
        if (front) { ctx.strokeStyle = `rgba(255,232,205,${0.25 + d * 0.45})`; ctx.lineWidth = 0.8; ctx.stroke() }
      }
      ctx.save(); ctx.globalCompositeOperation = 'lighter'
      const core = ctx.createRadialGradient(cx - R * 0.12, cy - R * 0.35, 0, cx - R * 0.12, cy - R * 0.35, R * 0.5)
      core.addColorStop(0, `rgba(255,245,225,${0.7 * glow})`); core.addColorStop(1, 'rgba(255,180,120,0)')
      ctx.fillStyle = core; ctx.beginPath(); ctx.arc(cx - R * 0.12, cy - R * 0.35, R * 0.5, 0, 6.283); ctx.fill()
      // 一颗会闪的星芒
      const tw = Math.max(0, Math.sin(ay * 2.3)) * glow
      if (tw > 0.05) {
        const sx = S[0][0] * 0.35 + S[2][0] * 0.65
        const sy = S[0][1] * 0.35 + S[2][1] * 0.65
        ctx.strokeStyle = `rgba(255,255,255,${0.8 * tw})`; ctx.lineWidth = 1; ctx.lineCap = 'round'
        ctx.beginPath(); ctx.moveTo(sx - R * 0.3 * tw, sy); ctx.lineTo(sx + R * 0.3 * tw, sy); ctx.moveTo(sx, sy - R * 0.3 * tw); ctx.lineTo(sx, sy + R * 0.3 * tw); ctx.stroke()
      }
      ctx.restore()
    }
    // 分类：一只玻璃泡，里面封一颗至纯源石；泡的光晕用这一类的颜色
    function drawSat(i, t, on) {
      const ctx = satCtx[i]
      const c = SAT / 2
      const r = SAT * 0.34
      const rgb = rgbOf(nodes[i].color)
      const pulse = 0.82 + 0.18 * Math.sin(t * 1.8 + i * 1.3)
      ctx.clearRect(0, 0, SAT, SAT)
      ctx.save(); ctx.globalCompositeOperation = 'lighter'
      const glow = ctx.createRadialGradient(c, c, r * 0.2, c, c, r * 1.45)
      glow.addColorStop(0, `rgba(${rgb},${(on ? 0.36 : 0.24) * pulse})`); glow.addColorStop(0.55, `rgba(${rgb},${0.09 * pulse})`); glow.addColorStop(1, `rgba(${rgb},0)`)
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(c, c, r * 1.45, 0, 6.283); ctx.fill()
      ctx.restore()
      const glass = ctx.createRadialGradient(c - r * 0.3, c - r * 0.35, r * 0.1, c, c, r)
      glass.addColorStop(0, `rgba(${rgb},.16)`); glass.addColorStop(0.7, `rgba(${rgb},.05)`); glass.addColorStop(0.93, `rgba(${rgb},.14)`); glass.addColorStop(1, `rgba(${rgb},.32)`)
      ctx.fillStyle = glass; ctx.beginPath(); ctx.arc(c, c, r, 0, 6.283); ctx.fill()
      drawPure(ctx, c, c + r * 0.08, r * 0.58, t * 0.6 + i * 1.1, pulse * (on ? 1.15 : 1))
      ctx.strokeStyle = `rgba(${rgb},.45)`; ctx.lineWidth = 1
      ctx.beginPath(); ctx.arc(c, c, r, 0, 6.283); ctx.stroke()
      ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 2; ctx.lineCap = 'round'
      ctx.beginPath(); ctx.arc(c, c, r * 0.8, 3.65, 4.35); ctx.stroke(); ctx.lineCap = 'butt'
      // 三颗绕着泡转的小光点
      ctx.save(); ctx.globalCompositeOperation = 'lighter'
      for (let k = 0; k < 3; k++) {
        const a = t * (0.5 + k * 0.17) + k * 2.1 + i
        const x = c + Math.cos(a) * r * 1.12
        const y = c + Math.sin(a) * r * 0.42
        const g = ctx.createRadialGradient(x, y, 0, x, y, 4)
        g.addColorStop(0, 'rgba(255,236,210,.9)'); g.addColorStop(1, 'rgba(255,200,150,0)')
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 4, 0, 6.283); ctx.fill()
      }
      ctx.restore()
    }
    function drawNet(t, nx, ny, rx, ry, grow, hub) {
      if (!netCtx) return
      const ctx = netCtx
      ctx.clearRect(0, 0, L.w, L.h)
      if (!net.length) return
      const hl = L.hover
      for (const p of net) {
        const prog = L.still ? 1 : clamp((grow - p.d * 0.5 - (p.ph / 6.283) * 0.3) / 0.6, 0, 1)
        const e = 1 - Math.pow(1 - prog, 3)
        const a = (nodes[p.c].angle + p.a) * Math.PI / 180
        const sway = L.still ? 0 : Math.sin(t * 0.5 + p.ph) * 3
        p.x = nx + Math.cos(a) * rx * p.d * e + sway
        p.y = ny + Math.sin(a) * ry * p.d * e + (L.still ? 0 : Math.cos(t * 0.4 + p.ph) * 2.5)
        p.p = prog
      }
      for (const k of netLinks) {
        const p = Math.min(k.a.p, k.b.p)
        if (p <= 0.02) continue
        const on = hl < 0 || (k.a.c === hl && k.b.c === hl)
        const al = (k.gold ? 0.16 : 0.08) * p * (on ? 1 : 0.25) * (hl >= 0 && on ? 2.2 : 1)
        ctx.strokeStyle = k.gold ? `rgba(236,206,146,${al})` : `rgba(205,208,204,${al})`
        ctx.lineWidth = k.gold ? 0.9 : 0.6
        ctx.beginPath(); ctx.moveTo(k.a.x, k.a.y)
        if (k.gold) ctx.quadraticCurveTo((k.a.x + k.b.x) / 2 + (k.b.y - k.a.y) * 0.12, (k.a.y + k.b.y) / 2 - (k.b.x - k.a.x) * 0.12, k.b.x, k.b.y)
        else ctx.lineTo(k.b.x, k.b.y)
        ctx.stroke()
      }
      if (!L.still && grow > 1.2) {
        ctx.globalCompositeOperation = 'lighter'
        for (const k of netLinks) {
          if (!k.gold) continue
          const on = hl < 0 || (k.a.c === hl && k.b.c === hl)
          const u = (t * 0.14 + k.seed) % 1
          const mx = (k.a.x + k.b.x) / 2 + (k.b.y - k.a.y) * 0.12
          const my = (k.a.y + k.b.y) / 2 - (k.b.x - k.a.x) * 0.12
          const x = (1 - u) ** 2 * k.a.x + 2 * (1 - u) * u * mx + u * u * k.b.x
          const y = (1 - u) ** 2 * k.a.y + 2 * (1 - u) * u * my + u * u * k.b.y
          const al = Math.sin(u * Math.PI) * (on ? 0.9 : 0.2)
          const g = ctx.createRadialGradient(x, y, 0, x, y, 6)
          g.addColorStop(0, `rgba(236,206,146,${al})`); g.addColorStop(1, 'rgba(236,206,146,0)')
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 6, 0, 6.283); ctx.fill()
        }
        ctx.globalCompositeOperation = 'source-over'
      }
      ctx.font = '10px "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif'
      for (const p of net) {
        if (p.p <= 0) continue
        const on = hl < 0 || p.c === hl
        const a = p.p * (on ? 1 : 0.22)
        const r = p.r * (hl >= 0 && on ? 1.35 : 1)
        ctx.globalAlpha = a
        ctx.globalCompositeOperation = 'lighter'
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 5)
        g.addColorStop(0, `rgba(${p.rgb},.4)`); g.addColorStop(1, `rgba(${p.rgb},0)`)
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r * 5, 0, 6.283); ctx.fill()
        ctx.globalCompositeOperation = 'source-over'
        const b = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.35, 0, p.x, p.y, r)
        b.addColorStop(0, '#fff'); b.addColorStop(0.45, `rgb(${p.rgb})`); b.addColorStop(1, `rgba(${p.rgb},.65)`)
        ctx.fillStyle = b; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.283); ctx.fill()
        if (hub && L.w >= 760 && p.label && p.p > 0.9 && (hl < 0 ? p.star : on)) {
          ctx.globalAlpha = a * (hl >= 0 ? 0.9 : 0.42)
          ctx.fillStyle = '#e6e7e3'
          ctx.fillText(p.label, p.x + r + 5, p.y + 3.5)
        }
        ctx.globalAlpha = 1
      }
    }

    let raf = 0
    let last = performance.now()
    let alive = true
    const step = (now) => {
      const dt = Math.max(0, Math.min(1, (now - last) / 1000))
      last = Math.max(last, now)
      if (document.hidden) return
      if (!L.still) L.time += dt
      const t = L.time
      const since = (now - L.t0) / 1000
      const T = targets(L, t)
      const hub = L.sel < 0
      const intro = hub && !L.still && since < 3.2
      // 核心
      const ox = spring(S.orb.x, T.orb.x, dt)
      const oy = spring(S.orb.y, T.orb.y, dt)
      const os = spring(S.orb.s, intro && since < 0.15 ? T.orb.s * 0.35 : T.orb.s, dt, 40)
      const oo = spring(S.orb.o, intro && since < 0.1 ? 0 : 1, dt, 30)
      orbEl.style.transform = `translate3d(${ox - os / 2}px,${oy - os / 2}px,0) scale(${os / ORB})`
      orbEl.style.opacity = clamp(oo, 0, 1)
      drawCore(t, 0.85 + 0.15 * Math.sin(t * 2.2))
      drawDust(t, clamp(spring(S.dust, hub ? 0.35 : 1, dt, 18), 0, 1))
      // 背景网
      const nx = spring(S.net.x, T.net.x, dt, 40)
      const ny = spring(S.net.y, T.net.y, dt, 40)
      const nrx = spring(S.net.rx, T.net.rx, dt, 30)
      const nry = spring(S.net.ry, T.net.ry, dt, 30)
      drawNet(t, nx, ny, nrx, nry, L.still ? 9 : since * 0.9 - 0.3, hub)
      // 分类
      const narrow = L.w < 760
      nodes.forEach((m, i) => {
        const j = S.sat[i]
        const tg = T.sat[i]
        const gated = intro && since < 0.9 + i * 0.16
        const x = spring(j.x, gated ? ox : tg.x, dt)
        const y = spring(j.y, gated ? oy : tg.y, dt)
        const s = spring(j.s, gated ? 20 : tg.s, dt)
        const o = spring(j.o, gated ? 0 : tg.o, dt, 40)
        const lo = spring(j.lo, intro && since < 1.8 + i * 0.1 ? 0 : tg.lo, dt, 40)
        j.cur = { x, y, s }
        const se = satEls[i]
        se.style.transform = `translate3d(${x - s / 2}px,${y - s / 2}px,0) scale(${s / SAT})`
        se.style.opacity = clamp(o, 0, 1)
        if (o > 0.03) drawSat(i, t, i === L.sel || i === L.hover)
        const lab = labEls[i]
        const sz = L.lab[i] || { w: 140, h: 70 }
        const lx = hub ? x - sz.w / 2 : x + s * 0.5 + 8
        const ly = hub ? y + s * 0.4 : y - sz.h / 2
        lab.style.transform = `translate3d(${lx}px,${ly}px,0)`
        lab.style.opacity = clamp(lo, 0, 1)
        lab.style.pointerEvents = lo > 0.3 ? '' : 'none'
        j.label = { x: lx, y: ly, w: sz.w, h: sz.h }
        // 核心 → 分类
        const g = satG[i]
        let x1, y1, x2, y2, c1x, c1y, c2x, c2y
        if (hub || narrow) {
          const dx = x - ox
          const dy = y - oy
          const d = Math.hypot(dx, dy) || 1
          const ux = dx / d
          const uy = dy / d
          x1 = ox + ux * os * 0.22; y1 = oy + uy * os * 0.22; x2 = x - ux * s * 0.36; y2 = y - uy * s * 0.36
          const bend = 24 * Math.sin(t * 0.5 + i)
          c1x = x1 + dx * 0.35 - uy * bend; c1y = y1 + dy * 0.35 + ux * bend; c2x = x1 + dx * 0.7 + uy * bend; c2y = y1 + dy * 0.7 - ux * bend
        } else {
          x1 = ox + os * 0.28; y1 = oy; x2 = x - s * 0.36; y2 = y
          const dx = x2 - x1
          c1x = x1 + dx * 0.55; c1y = y1; c2x = x2 - dx * 0.55; c2y = y2
        }
        const d = `M${x1.toFixed(1)},${y1.toFixed(1)} C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`
        g.glow.setAttribute('d', d)
        g.line.setAttribute('d', d)
        const activeT = i === L.sel || i === L.hover
        const vis = clamp(o, 0, 1) * (hub ? 1 : activeT ? 1 : 0.45)
        g.glow.style.opacity = vis * (activeT ? 0.85 : 0.4)
        g.line.style.opacity = vis * 0.9
        g.pulses.forEach((c, k) => {
          const inbound = k === 2
          let u = (t * (inbound ? 0.23 : 0.31) + k * 0.5 + i * 0.17) % 1
          if (inbound) u = 1 - u
          c.setAttribute('cx', bez(x1, c1x, c2x, x2, u).toFixed(1))
          c.setAttribute('cy', bez(y1, c1y, c2y, y2, u).toFixed(1))
          c.style.opacity = L.still ? 0 : vis * Math.sin(u * Math.PI)
        })
      })
      // 选中分类 → 条目：触须一根一根长出去
      const sj = L.sel >= 0 && S.sat[L.sel]
      if (T.fan && sj && sj.label) {
        const ox2 = narrow ? T.fan.ox : sj.label.x + sj.label.w + 6
        const oy2 = narrow ? T.fan.oy : sj.cur.y
        let lastY = T.fan.y0
        let lastO = 0
        items.forEach((it, i) => {
          if (!it.st) it.st = { x: sp(ox2), y: sp(oy2), o: sp(0) }
          const st = it.st
          const ready = L.still || now - fanStart > 160 + i * Math.min(80, 1400 / Math.max(items.length, 1))
          const tx = T.fan.x
          const ty = T.fan.y0 + i * T.fan.gap + (L.still ? 0 : Math.sin(t * 0.8 + i * 0.9) * 2)
          const x = spring(st.x, ready ? tx : ox2, dt, 70)
          const y = spring(st.y, ready ? ty : oy2, dt, 70)
          const o = spring(st.o, ready ? 1 : 0, dt, 50)
          it.el.style.transform = `translate3d(${x.toFixed(1)}px,${(y - 20).toFixed(1)}px,0)`
          it.el.style.opacity = clamp(o, 0, 1)
          it.el.style.pointerEvents = o > 0.5 ? '' : 'none'
          lastY = Math.max(lastY, y)
          lastO = Math.max(lastO, o)
          const dx = x - ox2
          const sway = L.still ? 0 : Math.sin(t * 1.1 + i * 0.7) * 7
          const c1x = narrow ? ox2 : ox2 + dx * 0.5
          const c1y = narrow ? oy2 + (y - oy2) * 0.5 : oy2 + sway
          const c2x = narrow ? x - 20 : x - dx * 0.45
          const c2y = narrow ? y : y - sway * 0.5
          it.path.setAttribute('d', `M${ox2.toFixed(1)},${oy2.toFixed(1)} C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${x.toFixed(1)},${y.toFixed(1)}`)
          const on = L.active === it.id
          it.path.style.opacity = clamp(o, 0, 1) * (L.active ? (on ? 1 : 0.32) : 0.75)
          it.path.style.strokeWidth = on ? 1.8 : 1
          it.pulses.forEach((c, k) => {
            let u = (t * (k ? 0.27 : 0.36) + i * 0.13 + k * 0.5) % 1
            if (k) u = 1 - u
            c.setAttribute('cx', bez(ox2, c1x, c2x, x, u).toFixed(1))
            c.setAttribute('cy', bez(oy2, c1y, c2y, y, u).toFixed(1))
            c.style.opacity = L.still ? 0 : clamp(o, 0, 1) * Math.sin(u * Math.PI) * (L.active && !on ? 0.3 : 1)
          })
        })
        const pg = pager()
        if (pg) {
          pg.style.transform = `translate3d(${T.fan.x - 4}px,${lastY + 30}px,0)`
          pg.style.opacity = clamp(lastO, 0, 1)
        }
      }
    }
    const frame = (now) => {
      if (!alive) return
      raf = requestAnimationFrame(frame)
      try { step(now) } catch (err) { if (!frame.warned) { frame.warned = true; console.error(err) } }
    }
    const resize = () => {
      L.w = box.clientWidth
      L.h = box.clientHeight
      netCtx = fixed(netCv, L.w, L.h)
      measure()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(box)
    resize()
    // 开场时把核心和分类的起点放到真实中心，免得从角落飞进来
    {
      const o = targets(L, 0)
      S.orb.x = sp(o.orb.x); S.orb.y = sp(o.orb.y)
      S.net.x = sp(o.net.x); S.net.y = sp(o.net.y)
      if (!first || L.still) { S.orb.s = sp(o.orb.s); S.orb.o = sp(1); S.net.rx = sp(o.net.rx); S.net.ry = sp(o.net.ry) }
      S.sat.forEach((j, i) => {
        if (!first || L.still) { const s = o.sat[i]; Object.assign(j, { x: sp(s.x), y: sp(s.y), s: sp(s.s), o: sp(s.o), lo: sp(s.lo) }) }
        else { j.x = sp(o.orb.x); j.y = sp(o.orb.y) }
      })
    }
    box.addEventListener('pointerover', (e) => { const h = e.target.closest && e.target.closest('[data-sat]'); L.hover = h && h.dataset.sat !== '-1' ? Number(h.dataset.sat) : -1 })
    box.addEventListener('pointerleave', () => { L.hover = -1 })
    applyStage()
    sync()
    if (L.still) { step(performance.now()); step(performance.now() + 1000) }
    raf = requestAnimationFrame(frame)
    return {
      select(i) { L.sel = i; L.note = false; L.active = ''; applyStage() },
      setNote(on, id) { L.note = Boolean(on); L.active = on ? id || '' : ''; applyStage(); items.forEach((it) => it.el.classList.toggle('on', it.id === L.active)) },
      sync() { sync(); items.forEach((it) => it.el.classList.toggle('on', it.id === L.active)); if (L.still) step(performance.now()) },
      capacity() { return L.w < 760 ? clamp(Math.floor((L.h - 260) / 50) + 1, 5, 10) : clamp(Math.floor((L.h - 170) / 46) + 1, 6, 14) },
      redraw() { step(performance.now()) },
      destroy() { alive = false; cancelAnimationFrame(raf); ro.disconnect() },
    }
  }

  window.ArkNeural = { mount }
})()
