// 首页「源石星图」：中间一簇源石晶体，六个分类做卫星（玻璃球里各封一小块源石）绕着它，
// 选中的分类用曲线扇出到右边的条目列。全是 canvas 现画，不用任何游戏素材。
// 标签和条目是普通 DOM（app.js 生成），这里只负责画、连线和摆位置。
;(function () {
  'use strict'

  // 伪随机：每次打开形状都一样，截图也稳定
  const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647

  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const norm = (p) => { const l = Math.hypot(p[0], p[1], p[2]) || 1; return [p[0] / l, p[1] / l, p[2] / l] }

  /**
   * 源石晶簇：从一块扁平的根上长出一丛歪斜的多棱尖晶。
   * 每根晶体：截面 5～6 边、各边半径不等；身子微微收窄；尖头偏离中轴、分两级斜切，所以不会像铅笔。
   * 返回 { v, faces: [{ idx, glow }], veins: [[a,b]] }；veins 是要发橙光的裂纹棱。
   */
  function druse(rnd, { shards = 13, spread = 1, size = 1, base = true } = {}) {
    const v = []
    const faces = []
    const veins = []
    const add = (p) => { v.push(p); return v.length - 1 }
    const crystal = (root, dir, len, rad) => {
      const d = norm(dir)
      const u = norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]))
      const w = cross(d, u)
      const at = (k, r, a, ox = 0, oy = 0) => [0, 1, 2].map((i) => root[i] + d[i] * k + (u[i] * Math.cos(a) + w[i] * Math.sin(a)) * r + u[i] * ox + w[i] * oy)
      const n = rnd() < 0.5 ? 5 : 6
      const twist = rnd() * 6.283
      const radii = Array.from({ length: n }, () => rad * (0.75 + rnd() * 0.5))
      const angles = Array.from({ length: n }, (_, i) => twist + (i + (rnd() - 0.5) * 0.35) / n * 6.283)
      const shoulder = 0.62 + rnd() * 0.12
      // 尖头偏一点，再分两级：先斜切一圈小面，再收到尖
      const tx = (rnd() - 0.5) * rad * 0.9
      const ty = (rnd() - 0.5) * rad * 0.9
      const bottom = angles.map((a, i) => add(at(-0.05 * len, radii[i] * 1.05, a)))
      const top = angles.map((a, i) => add(at(len * shoulder, radii[i] * 0.86, a)))
      const bevel = angles.map((a, i) => add(at(len * (shoulder + 0.14 + rnd() * 0.06), radii[i] * 0.42, a, tx * 0.5, ty * 0.5)))
      const tip = add(at(len, 0, 0, tx, ty))
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        faces.push({ idx: [bottom[i], bottom[j], top[j], top[i]], glow: 0.12 })
        faces.push({ idx: [top[i], top[j], bevel[j], bevel[i]], glow: 0.04 })
        faces.push({ idx: [bevel[i], bevel[j], tip], glow: 0 })
      }
      // 每根晶体挑一两条竖棱当发光裂纹
      const k = Math.floor(rnd() * n)
      veins.push([bottom[k], top[k]])
      if (rnd() < 0.5) veins.push([top[(k + 2) % n], bevel[(k + 2) % n]])
    }
    // 根：一块压扁的不规则石头，晶体从它上面长出来
    if (base) {
      const ring = []
      const m = 9
      for (let i = 0; i < m; i++) {
        const a = (i / m) * 6.283 + rnd() * 0.3
        const r = 0.5 * size * (0.8 + rnd() * 0.4)
        ring.push(add([Math.cos(a) * r, 0.18 * size + rnd() * 0.08 * size, Math.sin(a) * r]))
      }
      const bot = add([0, 0.42 * size, 0])
      const top = add([0, 0.02 * size, 0])
      for (let i = 0; i < m; i++) {
        const j = (i + 1) % m
        faces.push({ idx: [ring[j], ring[i], bot], glow: 0 })
        faces.push({ idx: [ring[i], ring[j], top], glow: 0.45 })
      }
    }
    // 主晶最高、最粗，往上；其余按黄金角散开，外圈的更斜更短
    for (let s = 0; s < shards; s++) {
      const main = s === 0
      const ring = main ? 0 : (s < 6 ? 0.55 : 1)
      const a = s * 2.399 + rnd() * 0.6
      const tilt = main ? 0.08 : (0.35 + ring * 0.75 + rnd() * 0.2) * spread
      const dir = [Math.sin(tilt) * Math.cos(a), -Math.cos(tilt), Math.sin(tilt) * Math.sin(a)]
      const root = [Math.cos(a) * 0.22 * ring * size, 0.08 * size, Math.sin(a) * 0.22 * ring * size]
      const len = (main ? 1.35 : 1.05 - ring * 0.45 + rnd() * 0.25) * size
      const rad = (main ? 0.24 : 0.16 - ring * 0.05 + rnd() * 0.05) * size
      crystal(root, dir, len, rad)
    }
    // 整体往下挪，让视觉重心落在中间
    for (const p of v) p[1] += 0.35 * size
    return { v, faces, veins }
  }

  // 玻璃球的细网
  function icosphere(subdiv) {
    const t = (1 + Math.sqrt(5)) / 2
    const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm)
    let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
    for (let s = 0; s < subdiv; s++) {
      const cache = new Map()
      const next = []
      const mid = (a, b) => {
        const k = a < b ? `${a}_${b}` : `${b}_${a}`
        if (!cache.has(k)) { v.push(norm([(v[a][0] + v[b][0]) / 2, (v[a][1] + v[b][1]) / 2, (v[a][2] + v[b][2]) / 2])); cache.set(k, v.length - 1) }
        return cache.get(k)
      }
      for (const [a, b, c] of f) { const ab = mid(a, b); const bc = mid(b, c); const ca = mid(c, a); next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]) }
      f = next
    }
    const seen = new Set()
    const e = []
    for (const [a, b, c] of f) for (const [x, y] of [[a, b], [b, c], [c, a]]) { const k = x < y ? `${x}_${y}` : `${y}_${x}`; if (!seen.has(k)) { seen.add(k); e.push([x, y]) } }
    return { v, e }
  }

  const rot = (p, ay, ax) => {
    let [x, y, z] = p
    let c = Math.cos(ay)
    let s = Math.sin(ay);
    [x, z] = [x * c - z * s, x * s + z * c]
    c = Math.cos(ax); s = Math.sin(ax);
    [y, z] = [y * c - z * s, y * s + z * c]
    return [x, y, z]
  }
  const proj = (p, cx, cy, R) => { const k = 3.4 / (3.4 - p[2]); return [cx + p[0] * R * k, cy + p[1] * R * k, p[2]] }
  // 光从左上前方来；屏幕坐标 y 朝下，所以 y 取负
  const LIGHT_DIR = norm([-0.55, -0.7, 0.65])
  const HALF = norm([LIGHT_DIR[0], LIGHT_DIR[1], LIGHT_DIR[2] + 1])

  /**
   * 画一簇源石。heat 0～1 是内火强度，light 是浅色主题。
   * 晶面按远近排序先画背面，每个面按法线算漫反射 + 一点高光，黑曜石那种又黑又亮；
   * 靠根部的面被内火映红；裂纹棱发橙光；正面的棱描一道细亮边。
   */
  function drawDruse(ctx, model, cx, cy, R, ay, ax, heat, light) {
    const P = model.v.map((p) => rot(p, ay, ax))
    const S = P.map((p) => proj(p, cx, cy, R))
    const list = []
    for (const f of model.faces) {
      const a = P[f.idx[0]]
      const n = norm(cross(sub(P[f.idx[1]], a), sub(P[f.idx[2]], a)))
      let z = 0
      for (const i of f.idx) z += P[i][2]
      list.push({ f, n, z: z / f.idx.length })
    }
    list.sort((p, q) => p.z - q.z)
    for (const { f, n, z } of list) {
      const facing = n[2] > 0
      const diff = Math.max(0, dot(n, LIGHT_DIR))
      const spec = Math.pow(Math.max(0, dot(HALF, n)), 24)
      const depth = (z + 1.4) / 2.8
      const hot = f.glow * heat
      const base = (light ? 30 : 14) + diff * (light ? 52 : 46) + depth * 10
      const r = base + 170 * hot + 190 * spec
      const g = base + 2 + 60 * hot + 190 * spec
      const b = base + 10 + 200 * spec
      ctx.fillStyle = `rgba(${Math.min(255, r) | 0},${Math.min(255, g) | 0},${Math.min(255, b) | 0},${facing ? 0.97 : 0.8})`
      ctx.beginPath()
      ctx.moveTo(S[f.idx[0]][0], S[f.idx[0]][1])
      for (let i = 1; i < f.idx.length; i++) ctx.lineTo(S[f.idx[i]][0], S[f.idx[i]][1])
      ctx.closePath()
      ctx.fill()
      if (facing) {
        ctx.strokeStyle = light ? `rgba(255,255,255,${0.1 + diff * 0.25})` : `rgba(210,215,225,${0.1 + diff * 0.35})`
        ctx.lineWidth = 0.7
        ctx.stroke()
      }
    }
    // 裂纹：橙色细线 + 一层宽一点的光
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.lineCap = 'round'
    for (const [a, b] of model.veins) {
      const front = (P[a][2] + P[b][2]) / 2
      if (front < -0.25) continue
      const al = heat * (0.45 + 0.55 * Math.min(1, front + 0.25))
      ctx.strokeStyle = `rgba(255,110,40,${al * 0.35})`
      ctx.lineWidth = 4
      ctx.beginPath(); ctx.moveTo(S[a][0], S[a][1]); ctx.lineTo(S[b][0], S[b][1]); ctx.stroke()
      ctx.strokeStyle = `rgba(255,190,120,${al})`
      ctx.lineWidth = 1.1
      ctx.stroke()
    }
    ctx.restore()
  }

  /**
   * 挂到 box 上。box 里要有 canvas.star-cv、.star-chip（每个分类一个，按 nodes 顺序）、.star-fan .row。
   * nodes: [{ angle }]，sel: 选中第几个。返回 { select(i), redraw(), destroy() }。
   */
  function mount(box, { nodes, sel = 0 }) {
    const cv = box.querySelector('.star-cv')
    const ctx = cv.getContext('2d')
    const chips = [...box.querySelectorAll('.star-chip')]
    const rnd = rng(11)
    const core = druse(rnd, { shards: 13 })
    const minis = nodes.map(() => druse(rnd, { shards: 3 + Math.floor(rnd() * 2), size: 0.55, spread: 0.8, base: false }))
    const glass = icosphere(1)
    const sparks = Array.from({ length: 120 }, () => [rnd() * 6.283, rnd(), rnd(), rnd()])
    const rays = Array.from({ length: 46 }, () => [rnd() * 6.283, 0.55 + rnd() * 0.5, 0.2 + rnd() * 0.8])
    const dust = Array.from({ length: 120 }, () => [rnd(), rnd(), rnd()])
    const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const t0 = performance.now()
    let W = 0
    let H = 0
    let raf = 0
    let alive = true

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      W = cv.clientWidth
      H = cv.clientHeight
      cv.width = Math.round(W * dpr)
      cv.height = Math.round(H * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    // 卫星：玻璃球（高光 + 前半球细网），里面封一小块源石；选中的那颗里面点火、外面一圈橙线
    function satellite(i, x, y, r, t, on, light) {
      const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r)
      if (light) { g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.65, 'rgba(214,218,222,.9)'); g.addColorStop(1, 'rgba(150,156,162,.95)') } else { g.addColorStop(0, 'rgba(70,74,80,.55)'); g.addColorStop(0.7, 'rgba(22,24,27,.85)'); g.addColorStop(1, 'rgba(10,11,13,.95)') }
      ctx.fillStyle = g
      ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill()
      if (on) {
        const e = ctx.createRadialGradient(x, y + r * 0.15, 0, x, y, r * 0.8)
        e.addColorStop(0, 'rgba(255,190,110,.9)'); e.addColorStop(0.35, 'rgba(255,90,31,.45)'); e.addColorStop(1, 'rgba(255,90,31,0)')
        ctx.fillStyle = e; ctx.fill()
      }
      drawDruse(ctx, minis[i], x, y - r * 0.12, r * 0.95, t * 0.4 + i, -0.25, on ? 1 : 0.35, light)
      const P = glass.v.map((p) => rot(p, t * 0.15 + i, 0.4))
      ctx.lineWidth = 0.6
      ctx.strokeStyle = light ? 'rgba(40,44,50,.3)' : 'rgba(220,224,230,.28)'
      ctx.beginPath()
      for (const [a, b] of glass.e) {
        if (P[a][2] + P[b][2] < 0) continue
        ctx.moveTo(x + P[a][0] * r, y + P[a][1] * r); ctx.lineTo(x + P[b][0] * r, y + P[b][1] * r)
      }
      ctx.stroke()
      ctx.strokeStyle = light ? 'rgba(255,255,255,.9)' : 'rgba(255,255,255,.35)'
      ctx.lineWidth = Math.max(1.5, r * 0.08)
      ctx.lineCap = 'round'
      ctx.beginPath(); ctx.arc(x, y, r * 0.8, 3.6, 4.4); ctx.stroke()
      ctx.lineCap = 'butt'
      if (on) { ctx.strokeStyle = 'rgba(255,90,31,.9)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r + 4, 0, 6.283); ctx.stroke() }
    }

    function frame(now) {
      if (!alive) return
      // 玩法页打开时星图被藏起来，尺寸是 0，跳过这一帧
      if (W < 40 || H < 40) { if (!still) raf = requestAnimationFrame(frame); return }
      const t = still ? 4 : (now - t0) / 1000
      const light = document.documentElement.dataset.theme === 'light'
      const compact = W < 720
      ctx.clearRect(0, 0, W, H)
      const fan = box.querySelector('.star-fan')
      const base = box.getBoundingClientRect()
      const fanLeft = fan && !compact ? fan.getBoundingClientRect().left - base.left : W
      // 窄屏：只画核心（画布高度由 CSS 定），卫星交给 CSS 排成格子
      const R = compact ? Math.min(W * 0.3, (H - 10) / 2.95) : Math.max(90, Math.min(fanLeft * 0.18, H * 0.2))
      const cx = compact ? W / 2 : Math.max(R * 2.4, fanLeft * 0.55)
      const cy = compact ? R * 1.45 + 10 : H * 0.52
      const pulse = 0.85 + 0.15 * Math.sin(t * 2.2)

      if (!light) {
        for (const [x, y, s] of dust) { ctx.globalAlpha = 0.15 + 0.35 * s; ctx.fillStyle = '#fff'; ctx.fillRect(x * W, y * H, 1.2, 1.2) }
        ctx.globalAlpha = 1
        const halo = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 2.2)
        halo.addColorStop(0, 'rgba(255,255,255,.34)'); halo.addColorStop(0.35, 'rgba(220,225,235,.12)'); halo.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = halo; ctx.fillRect(0, 0, W, H)
        ctx.lineWidth = 0.8
        for (const [a, l, s] of rays) {
          const r0 = R * (1.2 + ((t * 0.25 * s + l) % 1) * 1.4)
          const r1 = r0 + R * 0.35 * s
          ctx.strokeStyle = `rgba(255,255,255,${0.1 + 0.22 * s})`
          ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.stroke()
        }
      } else {
        // 浅档：凸起的白盘 + 慢慢转的橙红断弧
        const D = R * 1.5
        ctx.save(); ctx.shadowColor = 'rgba(40,46,54,.22)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 18
        ctx.fillStyle = '#F7F8F8'; ctx.beginPath(); ctx.arc(cx, cy, D, 0, 6.283); ctx.fill(); ctx.restore()
        const inner = ctx.createRadialGradient(cx - D * 0.2, cy - D * 0.25, D * 0.2, cx, cy, D * 0.98)
        inner.addColorStop(0, '#FBFBFB'); inner.addColorStop(1, '#C3C8CC')
        ctx.fillStyle = inner; ctx.beginPath(); ctx.arc(cx, cy, D * 0.9, 0, 6.283); ctx.fill()
        ctx.strokeStyle = '#FF4A1C'; ctx.lineCap = 'round'
        for (const [s, l, w] of [[0, 0.55, 5], [1.2, 0.25, 3], [2.1, 0.7, 5], [3.4, 0.18, 3], [4.1, 0.5, 5], [5.3, 0.3, 3]]) {
          ctx.lineWidth = w; ctx.beginPath(); ctx.arc(cx, cy, D * 1.1, s + t * 0.12, s + l + t * 0.12); ctx.stroke()
        }
        ctx.lineCap = 'butt'
      }

      // 卫星位置、连线、线上跑的小胶囊
      const sats = compact ? [] : nodes.map((n, i) => ({ i, on: i === sel, x: cx + Math.cos(n.angle) * R * 2.05, y: cy + Math.sin(n.angle) * R * 1.5, r: R * (i === sel ? 0.32 : 0.24) }))
      for (const s of sats) {
        const mx = (cx + s.x) / 2 + (s.y - cy) * 0.12
        const my = (cy + s.y) / 2 - (s.x - cx) * 0.12
        ctx.strokeStyle = s.on ? 'rgba(255,90,31,.85)' : (light ? 'rgba(30,34,40,.22)' : 'rgba(255,255,255,.28)')
        ctx.lineWidth = s.on ? 1.4 : 1
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.quadraticCurveTo(mx, my, s.x, s.y); ctx.stroke()
        const u = ((t * 0.35 + nodes[s.i].angle) % 1 + 1) % 1
        const iu = 1 - u
        if (u > 0.4) {
          ctx.fillStyle = s.on ? '#FF5A1F' : (light ? '#FF7A4A' : 'rgba(255,255,255,.8)')
          ctx.beginPath()
          ctx.ellipse(iu * iu * cx + 2 * iu * u * mx + u * u * s.x, iu * iu * cy + 2 * iu * u * my + u * u * s.y, 7, 2.6, Math.atan2(s.y - cy, s.x - cx), 0, 6.283)
          ctx.fill()
        }
      }

      // 选中卫星扇出到条目列
      const on = sats.find((s) => s.on)
      if (on && fan) {
        for (const row of fan.querySelectorAll('.row')) {
          const b = row.getBoundingClientRect()
          const ex = b.left - base.left + 1
          const ey = b.top - base.top + b.height / 2
          if (ey < 0 || ey > H) continue
          const hot = row.matches(':hover, :focus-visible')
          ctx.strokeStyle = hot ? 'rgba(255,90,31,.9)' : (light ? 'rgba(30,34,40,.16)' : 'rgba(255,255,255,.2)')
          ctx.lineWidth = hot ? 1.3 : 0.8
          ctx.beginPath(); ctx.moveTo(on.x + on.r, on.y)
          ctx.bezierCurveTo(on.x + (ex - on.x) * 0.55, on.y, on.x + (ex - on.x) * 0.45, ey, ex, ey); ctx.stroke()
        }
      }

      // 源石核心：先在背后点一团内火，再画晶体，最后飘几颗往上走的火星
      const fire = ctx.createRadialGradient(cx, cy + R * 0.35, 0, cx, cy + R * 0.2, R * 1.1)
      fire.addColorStop(0, `rgba(255,220,160,${0.9 * pulse})`); fire.addColorStop(0.2, `rgba(255,130,50,${0.7 * pulse})`); fire.addColorStop(0.55, 'rgba(255,70,20,.22)'); fire.addColorStop(1, 'rgba(255,60,20,0)')
      ctx.save()
      ctx.globalCompositeOperation = light ? 'source-over' : 'lighter'
      if (light) ctx.globalAlpha = 0.6
      ctx.fillStyle = fire; ctx.beginPath(); ctx.arc(cx, cy + R * 0.2, R * 1.1, 0, 6.283); ctx.fill()
      ctx.restore()
      drawDruse(ctx, core, cx, cy, R, t * 0.16, -0.32 + Math.sin(t * 0.2) * 0.06, pulse, light)
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      for (const [a, s, k, ph] of sparks) {
        const life = (t * (0.12 + 0.18 * s) + ph) % 1
        const rr = R * (0.15 + k * 0.9)
        const x = cx + Math.cos(a) * rr * 0.9
        const y = cy + R * 0.55 - life * R * 1.6 + Math.sin(a) * rr * 0.25
        ctx.fillStyle = `rgba(255,${(150 + 80 * s) | 0},80,${Math.sin(life * Math.PI) * (0.35 + 0.6 * s)})`
        ctx.fillRect(x, y, 1.6, 1.6)
      }
      ctx.restore()

      sats.forEach((s) => {
        satellite(s.i, s.x, s.y, s.r, t, s.on, light)
        const el = chips[s.i]
        if (!el) return
        const up = s.y < cy - 10
        // 卡片别压到右边扇出的条目上
        const half = el.offsetWidth / 2
        el.style.left = `${compact ? s.x : Math.min(s.x, fanLeft - half - 10)}px`
        el.style.top = `${up ? s.y - s.r - 12 : s.y + s.r + 12}px`
        el.style.transform = up ? 'translate(-50%,-100%)' : 'translate(-50%,0)'
      })
      if (compact) for (const el of chips) { el.style.left = ''; el.style.top = ''; el.style.transform = '' }
      if (!still) raf = requestAnimationFrame(frame)
    }

    const redraw = () => { if (still) frame(performance.now()) }
    const ro = new ResizeObserver(() => { resize(); redraw() })
    ro.observe(box)
    resize()
    // 鼠标在条目上移动时，静止模式也要重画一下高亮的线
    box.addEventListener('pointerover', redraw)
    raf = requestAnimationFrame(frame)
    return {
      select(i) { sel = i; redraw() },
      redraw,
      destroy() { alive = false; cancelAnimationFrame(raf); ro.disconnect() },
    }
  }

  // 字符串 → 种子，让每个条目都有一块自己的源石
  const seedOf = (text) => { let h = 2166136261; for (const ch of String(text)) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return (Math.abs(h) % 2147483646) + 1 }
  const isLight = () => document.documentElement.dataset.theme === 'light'
  const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  function fit(cv, ctx) {
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = cv.clientWidth
    const h = cv.clientHeight
    cv.width = Math.round(w * dpr)
    cv.height = Math.round(h * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    return [w, h]
  }

  /**
   * 全站星空背景（首页以外）：深档是星尘 + 右上一团源石橙星云 + 慢慢往外飘的细光线；
   * 浅档是极淡的网点 + 两段转得很慢的橙色断弧。画在 position:fixed 的 canvas 上，页面内容是半透明玻璃。
   */
  function mountAmbient(cv) {
    const ctx = cv.getContext('2d')
    const rnd = rng(5)
    const dust = Array.from({ length: 220 }, () => [rnd(), rnd(), rnd()])
    const rays = Array.from({ length: 36 }, () => [rnd() * 6.283, rnd(), 0.2 + rnd() * 0.8])
    const still = reduced()
    const t0 = performance.now()
    let W = 0
    let H = 0
    let raf = 0
    let last = 0
    const frame = (now) => {
      raf = still ? 0 : requestAnimationFrame(frame)
      // 背景不用 60 帧，30 帧够了
      if (!still && now - last < 33) return
      last = now
      if (W < 10 || H < 10) return
      const t = still ? 3 : (now - t0) / 1000
      const light = isLight()
      ctx.clearRect(0, 0, W, H)
      const ox = W * 0.82
      const oy = H * 0.18
      const R = Math.max(W, H) * 0.32
      if (!light) {
        for (const [x, y, s] of dust) {
          ctx.globalAlpha = (0.12 + 0.4 * s) * (0.7 + 0.3 * Math.sin(t * (0.5 + s) + x * 40))
          ctx.fillStyle = '#fff'
          ctx.fillRect(x * W, y * H, s > 0.85 ? 1.6 : 1.1, s > 0.85 ? 1.6 : 1.1)
        }
        ctx.globalAlpha = 1
        const neb = ctx.createRadialGradient(ox, oy, 0, ox, oy, R)
        neb.addColorStop(0, 'rgba(255,120,50,.16)'); neb.addColorStop(0.4, 'rgba(255,90,31,.06)'); neb.addColorStop(1, 'rgba(255,90,31,0)')
        ctx.fillStyle = neb; ctx.fillRect(0, 0, W, H)
        const halo = ctx.createRadialGradient(W * 0.3, H * 0.85, 0, W * 0.3, H * 0.85, R * 1.2)
        halo.addColorStop(0, 'rgba(200,210,230,.05)'); halo.addColorStop(1, 'rgba(200,210,230,0)')
        ctx.fillStyle = halo; ctx.fillRect(0, 0, W, H)
        ctx.lineWidth = 0.7
        for (const [a, l, s] of rays) {
          const r0 = R * (0.25 + ((t * 0.04 * s + l) % 1) * 1.6)
          const r1 = r0 + R * 0.12 * s
          ctx.strokeStyle = `rgba(255,255,255,${0.05 + 0.1 * s})`
          ctx.beginPath(); ctx.moveTo(ox + Math.cos(a) * r0, oy + Math.sin(a) * r0); ctx.lineTo(ox + Math.cos(a) * r1, oy + Math.sin(a) * r1); ctx.stroke()
        }
      } else {
        ctx.fillStyle = 'rgba(20,22,26,.06)'
        for (let x = 12; x < W; x += 22) for (let y = 12; y < H; y += 22) ctx.fillRect(x, y, 1, 1)
        const neb = ctx.createRadialGradient(ox, oy, 0, ox, oy, R)
        neb.addColorStop(0, 'rgba(255,120,60,.10)'); neb.addColorStop(1, 'rgba(255,120,60,0)')
        ctx.fillStyle = neb; ctx.fillRect(0, 0, W, H)
        ctx.strokeStyle = 'rgba(240,74,18,.35)'; ctx.lineCap = 'round'
        for (const [s, l, w, k] of [[0.3, 0.6, 3, 0.55], [2.4, 0.35, 2, 0.55], [4.2, 0.5, 2, 0.75]]) {
          ctx.lineWidth = w; ctx.beginPath(); ctx.arc(ox, oy, R * k, s + t * 0.03, s + l + t * 0.03); ctx.stroke()
        }
        ctx.lineCap = 'butt'
      }
    }
    const ro = new ResizeObserver(() => { [W, H] = fit(cv, ctx); if (still) frame(performance.now()) })
    ro.observe(cv)
    ;[W, H] = fit(cv, ctx)
    raf = requestAnimationFrame(frame)
    return { redraw: () => frame(performance.now() + 1000), destroy() { cancelAnimationFrame(raf); ro.disconnect() } }
  }

  /**
   * 小号星图：一块按 key 生成的源石，外面一圈倾斜轨道上转着 sats 颗玻璃球卫星（前后有遮挡）。
   * 用在详情页标题区和关系图谱中心点。sats=0 只画源石。
   */
  function mountBadge(cv, { key = '', sats = 3, ring = true } = {}) {
    const ctx = cv.getContext('2d')
    const rnd = rng(seedOf(key))
    const core = druse(rnd, { shards: 7 + Math.floor(rnd() * 6), spread: 0.8 + rnd() * 0.4 })
    const orbit = Array.from({ length: sats }, (_, i) => ({ a: (i / Math.max(1, sats)) * 6.283 + rnd() * 0.5, r: 0.07 + rnd() * 0.04 }))
    const spin = 0.12 + rnd() * 0.1
    const tilt = -0.25 - rnd() * 0.2
    const still = reduced()
    const t0 = performance.now()
    let W = 0
    let H = 0
    let raf = 0
    const ball = (x, y, r, light, front) => {
      const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r)
      if (light) { g.addColorStop(0, '#fff'); g.addColorStop(0.65, '#D6DADE'); g.addColorStop(1, '#969CA2') } else { g.addColorStop(0, '#4A4E55'); g.addColorStop(0.7, '#1A1C20'); g.addColorStop(1, '#0B0C0E') }
      ctx.globalAlpha = front ? 1 : 0.55
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill()
      ctx.strokeStyle = light ? 'rgba(255,255,255,.9)' : 'rgba(255,255,255,.35)'
      ctx.lineWidth = Math.max(1, r * 0.12); ctx.lineCap = 'round'
      ctx.beginPath(); ctx.arc(x, y, r * 0.7, 3.6, 4.4); ctx.stroke(); ctx.lineCap = 'butt'
      ctx.globalAlpha = 1
    }
    const frame = (now) => {
      raf = still ? 0 : requestAnimationFrame(frame)
      if (W < 20 || H < 20) return
      const t = still ? 3 : (now - t0) / 1000
      const light = isLight()
      ctx.clearRect(0, 0, W, H)
      const cx = W / 2
      const cy = H / 2
      const R = Math.min(W, H) * 0.3
      const pulse = 0.85 + 0.15 * Math.sin(t * 2.2)
      const fire = ctx.createRadialGradient(cx, cy + R * 0.3, 0, cx, cy + R * 0.2, R * 1.3)
      fire.addColorStop(0, `rgba(255,210,150,${0.85 * pulse})`); fire.addColorStop(0.25, `rgba(255,120,45,${0.55 * pulse})`); fire.addColorStop(1, 'rgba(255,60,20,0)')
      ctx.save(); ctx.globalCompositeOperation = light ? 'source-over' : 'lighter'; if (light) ctx.globalAlpha = 0.55
      ctx.fillStyle = fire; ctx.beginPath(); ctx.arc(cx, cy + R * 0.2, R * 1.3, 0, 6.283); ctx.fill(); ctx.restore()
      // 轨道：一个压扁的椭圆，卫星按 z 分前后两批画
      const pos = orbit.map((o) => {
        const a = o.a + t * spin
        return { x: cx + Math.cos(a) * R * 1.55, y: cy + Math.sin(a) * R * 1.55 * Math.sin(-tilt) + R * 0.15, z: Math.sin(a), r: R * (o.r * 3.2) * (0.85 + 0.15 * Math.sin(a)) }
      })
      if (ring) {
        ctx.strokeStyle = light ? 'rgba(240,74,18,.55)' : 'rgba(255,255,255,.16)'
        ctx.lineWidth = 1
        ctx.beginPath(); ctx.ellipse(cx, cy + R * 0.15, R * 1.55, R * 1.55 * Math.sin(-tilt), 0, 0, 6.283); ctx.stroke()
      }
      for (const p of pos) if (p.z < 0) ball(p.x, p.y, p.r, light, false)
      drawDruse(ctx, core, cx, cy, R, t * 0.2, tilt, pulse, light)
      for (const p of pos) if (p.z >= 0) ball(p.x, p.y, p.r, light, true)
    }
    const ro = new ResizeObserver(() => { [W, H] = fit(cv, ctx); if (still) frame(performance.now()) })
    ro.observe(cv)
    ;[W, H] = fit(cv, ctx)
    raf = requestAnimationFrame(frame)
    return { redraw: () => frame(performance.now()), destroy() { cancelAnimationFrame(raf); ro.disconnect() } }
  }

  window.ArkStar = { mount, mountAmbient, mountBadge }
})()
