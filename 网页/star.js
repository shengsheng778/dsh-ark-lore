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
   * 首页全景星图：真 3D 场景（透视、景深排序），镜头可以拖动环视。
   * 中心源石，六个分类卫星在一条倾斜轨道上；sel>=0 时镜头飞到那颗卫星跟前，
   * 它的条目变成一圈小玻璃球绕着它转，并连线到右边展开的条目列。
   * box 里要有 canvas.star-cv、.star-chip（按 nodes 顺序）、.star-fan .row。
   * 返回 { select(i)，-1 回到总览, redraw(), destroy() }。onPick(i) 在画布上点到卫星时调用。
   */
  function mount(box, { nodes, sel = -1, onPick } = {}) {
    const cv = box.querySelector('.star-cv')
    const ctx = cv.getContext('2d')
    const chips = [...box.querySelectorAll('.star-chip')]
    const rnd = rng(11)
    const core = druse(rnd, { shards: 13 })
    const minis = nodes.map(() => druse(rnd, { shards: 3 + Math.floor(rnd() * 2), size: 0.55, spread: 0.8, base: false }))
    const glass = icosphere(1)
    const sparks = Array.from({ length: 120 }, () => [rnd() * 6.283, rnd(), rnd(), rnd()])
    // 全景星空：撒在半径 60 的球面上，镜头转它也跟着转
    const sky = Array.from({ length: 1100 }, () => {
      const u = rnd() * 2 - 1
      const a = rnd() * 6.283
      const r = Math.sqrt(1 - u * u)
      return [Math.cos(a) * r * 60, u * 60, Math.sin(a) * r * 60, rnd()]
    })
    const nebulae = [[[38, -22, -34], 30, [255, 110, 40]], [[-46, -8, 24], 34, [150, 170, 210]], [[10, 30, 50], 26, [255, 80, 30]]]
    const ORBIT = 3.5
    const TILT = 0.32
    const N = nodes.length
    const satAng = nodes.map((_, i) => -Math.PI / 2 + (i / N) * Math.PI * 2)
    const satPos = satAng.map((a) => [Math.cos(a) * ORBIT, Math.sin(a) * ORBIT * Math.sin(TILT), Math.sin(a) * ORBIT * Math.cos(TILT)])
    const still = reduced()
    const t0 = performance.now()
    let W = 0
    let H = 0
    let raf = 0
    let alive = true
    let last = performance.now()
    // 镜头：cam 是当前，goal 是要去的；每帧按指数缓动靠过去
    const cam = { yaw: 0.5, pitch: -0.36, dist: 11, tx: 0, ty: 0, tz: 0, ox: 0, oy: 0 }
    const goal = { ...cam }
    let F = 600
    let shot = []
    let orbs = []

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      W = cv.clientWidth
      H = cv.clientHeight
      cv.width = Math.round(W * dpr)
      cv.height = Math.round(H * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const wrap = (a, near) => a + Math.round((near - a) / 6.283) * 6.283

    function aim(snap) {
      const compact = W < 720
      const fan = box.querySelector('.star-fan')
      const fanLeft = fan && !compact ? fan.getBoundingClientRect().left - box.getBoundingClientRect().left : W
      if (sel >= 0) {
        const p = satPos[sel]
        // 看点稍微往源石那边让一点（高度让得多些），轨道前后的卫星都能把源石留在画面里
        goal.tx = p[0] * 0.92; goal.ty = p[1] * 0.45; goal.tz = p[2] * 0.92
        goal.dist = 6.2
        // 转到卫星外侧看它，稍偏一点让源石露在身后
        goal.yaw = wrap(Math.PI / 2 - satAng[sel] - 0.6, cam.yaw)
        goal.pitch = -0.16
        goal.ox = compact ? W / 2 : Math.max(W * 0.3, fanLeft * 0.55)
        goal.oy = compact ? H * 0.5 : H * 0.5
      } else {
        goal.tx = 0; goal.ty = 0; goal.tz = 0
        goal.dist = compact ? 12.5 : 11
        goal.ox = compact ? W / 2 : W * 0.6
        goal.oy = compact ? H * 0.5 : H * 0.5
      }
      if (snap || still) Object.assign(cam, goal)
    }

    // 世界坐标 → 屏幕：[x, y, 深度, 缩放]
    function P(p) {
      let x = p[0] - cam.tx
      let y = p[1] - cam.ty
      let z = p[2] - cam.tz
      let c = Math.cos(cam.yaw)
      let s = Math.sin(cam.yaw);
      [x, z] = [x * c - z * s, x * s + z * c]
      c = Math.cos(cam.pitch); s = Math.sin(cam.pitch);
      [y, z] = [y * c - z * s, y * s + z * c]
      const d = cam.dist - z
      if (d < 0.3) return null
      const k = F / d
      return [cam.ox + x * k, cam.oy + y * k, d, k]
    }
    function poly(pts, close) {
      let open = false
      ctx.beginPath()
      for (const p of pts) {
        const q = P(p)
        if (!q) { open = false; continue }
        if (open) ctx.lineTo(q[0], q[1]); else { ctx.moveTo(q[0], q[1]); open = true }
      }
      if (close && open) { const q = P(pts[0]); if (q) ctx.lineTo(q[0], q[1]) }
      ctx.stroke()
    }
    // 两点之间往上拱一点的 3D 弧线
    const arc = (a, b, lift, n = 18) => Array.from({ length: n + 1 }, (_, j) => {
      const u = j / n
      const h = Math.sin(u * Math.PI) * lift
      return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - h, a[2] + (b[2] - a[2]) * u]
    })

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
      drawDruse(ctx, minis[i], x, y - r * 0.12, r * 0.95, t * 0.4 + i + cam.yaw, cam.pitch, on ? 1 : 0.35, light)
      const Q = glass.v.map((p) => rot(p, t * 0.15 + i + cam.yaw, cam.pitch))
      ctx.lineWidth = 0.6
      ctx.strokeStyle = light ? 'rgba(40,44,50,.3)' : 'rgba(220,224,230,.28)'
      ctx.beginPath()
      for (const [a, b] of glass.e) {
        if (Q[a][2] + Q[b][2] < 0) continue
        ctx.moveTo(x + Q[a][0] * r, y + Q[a][1] * r); ctx.lineTo(x + Q[b][0] * r, y + Q[b][1] * r)
      }
      ctx.stroke()
      ctx.strokeStyle = light ? 'rgba(255,255,255,.9)' : 'rgba(255,255,255,.35)'
      ctx.lineWidth = Math.max(1.5, r * 0.08)
      ctx.lineCap = 'round'
      ctx.beginPath(); ctx.arc(x, y, r * 0.8, 3.6, 4.4); ctx.stroke()
      ctx.lineCap = 'butt'
      if (on) { ctx.strokeStyle = 'rgba(255,90,31,.9)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r + 4, 0, 6.283); ctx.stroke() }
    }
    function orb(x, y, r, hot, light) {
      const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r)
      if (light) { g.addColorStop(0, '#fff'); g.addColorStop(0.7, '#D3D7DB'); g.addColorStop(1, '#8F959B') } else { g.addColorStop(0, '#5A5E66'); g.addColorStop(0.7, '#1C1E22'); g.addColorStop(1, '#0A0B0D') }
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.fill()
      ctx.fillStyle = hot ? '#FF5A1F' : 'rgba(255,120,60,.75)'
      ctx.beginPath(); ctx.arc(x, y + r * 0.1, r * (hot ? 0.45 : 0.28), 0, 6.283); ctx.fill()
      if (hot) { ctx.strokeStyle = 'rgba(255,90,31,.9)'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(x, y, r + 3, 0, 6.283); ctx.stroke() }
    }

    function frame(now) {
      if (!alive) return
      if (!still) raf = requestAnimationFrame(frame)
      // 玩法页打开时星图被藏起来，尺寸是 0，跳过这一帧
      if (W < 40 || H < 40) return
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      const t = still ? 4 : (now - t0) / 1000
      const light = isLight()
      const compact = W < 720
      F = Math.min(W * (compact ? 1.15 : 0.95), H * 1.25)
      aim(false)
      // 鼠标停在分类卡片上时先不转，方便点
      if (!still && !dragging && !box.querySelector('.star-chip:hover')) goal.yaw += dt * (sel >= 0 ? 0.03 : 0.05)
      const e = still ? 1 : 1 - Math.exp(-dt * 2.6)
      for (const key of ['tx', 'ty', 'tz', 'dist', 'yaw', 'pitch', 'ox', 'oy']) cam[key] += (goal[key] - cam[key]) * e
      ctx.clearRect(0, 0, W, H)

      // 全景星空和星云
      if (!light) {
        const bg = ctx.createRadialGradient(cam.ox, cam.oy, 0, cam.ox, cam.oy, Math.max(W, H) * 0.8)
        bg.addColorStop(0, '#15171B'); bg.addColorStop(1, '#07080A')
        ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H)
      }
      ctx.save()
      ctx.globalCompositeOperation = light ? 'source-over' : 'lighter'
      for (const [p, size, c] of nebulae) {
        const q = P(p)
        if (!q) continue
        const r = size * q[3]
        const g = ctx.createRadialGradient(q[0], q[1], 0, q[0], q[1], r)
        const a = light ? 0.1 : 0.16
        g.addColorStop(0, `rgba(${c},${a})`); g.addColorStop(0.45, `rgba(${c},${a * 0.35})`); g.addColorStop(1, `rgba(${c},0)`)
        ctx.fillStyle = g; ctx.fillRect(q[0] - r, q[1] - r, r * 2, r * 2)
      }
      ctx.restore()
      ctx.fillStyle = light ? '#3A3F46' : '#fff'
      for (const [x, y, z, s] of sky) {
        const q = P([x, y, z])
        if (!q || q[0] < 0 || q[0] > W || q[1] < 0 || q[1] > H) continue
        ctx.globalAlpha = (light ? 0.1 + 0.2 * s : 0.15 + 0.55 * s) * (0.75 + 0.25 * Math.sin(t * (0.6 + s) + x))
        const z2 = s > 0.92 ? 2 : s > 0.6 ? 1.4 : 1
        ctx.fillRect(q[0], q[1], z2, z2)
      }
      ctx.globalAlpha = 1

      // 底下一张极坐标网，给出地平面，空间感靠它
      ctx.lineWidth = 0.8
      for (let k = 1; k <= 5; k++) {
        const rr = k * 1.6
        ctx.strokeStyle = light ? `rgba(30,34,40,${0.12 - k * 0.015})` : `rgba(255,255,255,${0.09 - k * 0.012})`
        poly(Array.from({ length: 72 }, (_, j) => [Math.cos(j / 72 * 6.283) * rr, 2.2, Math.sin(j / 72 * 6.283) * rr]), true)
      }
      ctx.strokeStyle = light ? 'rgba(30,34,40,.06)' : 'rgba(255,255,255,.05)'
      for (let j = 0; j < 12; j++) { const a = j / 12 * 6.283; poly([[Math.cos(a) * 1.6, 2.2, Math.sin(a) * 1.6], [Math.cos(a) * 8, 2.2, Math.sin(a) * 8]]) }

      // 卫星轨道
      ctx.setLineDash([3, 5])
      ctx.strokeStyle = light ? 'rgba(240,74,18,.35)' : 'rgba(255,255,255,.22)'
      ctx.lineWidth = 1
      poly(Array.from({ length: 96 }, (_, j) => { const a = j / 96 * 6.283; return [Math.cos(a) * ORBIT, Math.sin(a) * ORBIT * Math.sin(TILT), Math.sin(a) * ORBIT * Math.cos(TILT)] }), true)
      ctx.setLineDash([])

      // 收集要画的东西，按深度从远到近画
      const items = []
      const cq = P([0, 0, 0])
      if (cq) items.push({ d: cq[2], draw: () => drawCore(cq, t, light) })
      shot = []
      satPos.forEach((p, i) => {
        const q = P(p)
        const on = i === sel
        // 源石到卫星的弧线 + 线上跑的光点
        ctx.strokeStyle = on ? 'rgba(255,90,31,.85)' : (light ? 'rgba(30,34,40,.2)' : 'rgba(255,255,255,.22)')
        ctx.lineWidth = on ? 1.4 : 1
        const path = arc([0, 0, 0], p, 0.6)
        poly(path)
        const u = ((t * 0.3 + i / N) % 1 + 1) % 1
        const m = P(path[Math.round(u * (path.length - 1))])
        if (m && u > 0.2) {
          ctx.fillStyle = on ? '#FF5A1F' : (light ? '#FF7A4A' : 'rgba(255,255,255,.85)')
          ctx.beginPath(); ctx.arc(m[0], m[1], Math.max(1.4, 0.05 * m[3]), 0, 6.283); ctx.fill()
        }
        if (!q) return
        const r = (on ? 0.5 : 0.4) * q[3]
        shot.push({ i, x: q[0], y: q[1], r, d: q[2] })
        items.push({ d: q[2], draw: () => satellite(i, q[0], q[1], r, t, on, light) })
      })

      // 选中卫星：条目变成一圈小球绕着它
      orbs = []
      const fan = box.querySelector('.star-fan')
      const rows = sel >= 0 && fan ? [...fan.querySelectorAll('.row')] : []
      if (rows.length) {
        const c = satPos[sel]
        const K = rows.length
        // 这一圈对着镜头摆（略往前倾），不管从哪个角度看都是一个椭圆环，不会压成一条线
        const back = (v) => {
          let [x, y, z] = v
          let cs = Math.cos(-cam.pitch)
          let sn = Math.sin(-cam.pitch);
          [y, z] = [y * cs - z * sn, y * sn + z * cs]
          cs = Math.cos(-cam.yaw); sn = Math.sin(-cam.yaw);
          [x, z] = [x * cs - z * sn, x * sn + z * cs]
          return [x, y, z]
        }
        const right = back([1, 0, 0])
        const up = back([0, 1, 0])
        const fwd = back([0, 0, 1])
        rows.forEach((row, j) => {
          const b = j / K * 6.283 + t * 0.12
          const cb = Math.cos(b)
          const sb = Math.sin(b)
          const p = [0, 1, 2].map((k) => c[k] + right[k] * cb * 1.45 + up[k] * sb * 0.95 + fwd[k] * sb * 0.7)
          const q = P(p)
          if (!q) return
          const hot = row.matches(':hover, :focus-visible')
          ctx.strokeStyle = hot ? 'rgba(255,90,31,.9)' : (light ? 'rgba(30,34,40,.18)' : 'rgba(255,255,255,.18)')
          ctx.lineWidth = hot ? 1.2 : 0.8
          poly([c, p])
          const r = Math.max(3, 0.1 * q[3])
          orbs.push({ row, x: q[0], y: q[1], r, hot })
          items.push({ d: q[2], draw: () => orb(q[0], q[1], r, hot, light) })
        })
      }
      items.sort((a, b) => b.d - a.d)
      for (const it of items) it.draw()

      // 小球连到右边条目列
      if (orbs.length && !compact) {
        const base = box.getBoundingClientRect()
        for (const o of orbs) {
          const rb = o.row.getBoundingClientRect()
          const ex = rb.left - base.left + 1
          const ey = rb.top - base.top + rb.height / 2
          if (ey < 0 || ey > H) continue
          ctx.strokeStyle = o.hot ? 'rgba(255,90,31,.9)' : (light ? 'rgba(30,34,40,.12)' : 'rgba(255,255,255,.12)')
          ctx.lineWidth = o.hot ? 1.3 : 0.7
          ctx.beginPath(); ctx.moveTo(o.x, o.y)
          ctx.bezierCurveTo(o.x + (ex - o.x) * 0.5, o.y, o.x + (ex - o.x) * 0.5, ey, ex, ey); ctx.stroke()
        }
      }

      // 分类卡片跟着卫星走，远的淡一点
      if (!compact) {
        const fanEl = box.querySelector('.star-fan')
        const edge = sel >= 0 && fanEl ? fanEl.getBoundingClientRect().left - box.getBoundingClientRect().left - 30 : W
        for (const s of shot) {
          const el = chips[s.i]
          if (!el) continue
          el.style.left = `${s.x}px`
          el.style.top = `${s.y + s.r + 10}px`
          el.style.transform = 'translate(-50%,0)'
          const far = Math.min(1, Math.max(0, (s.d - cam.dist + 3) / 6))
          // 飞到某颗卫星时，别的卡片退成半透明；跑到条目列底下的直接藏掉
          const hidden = sel >= 0 && s.i !== sel && s.x + el.offsetWidth / 2 > edge
          el.style.opacity = hidden ? '0' : String((sel >= 0 && s.i !== sel ? 0.4 : 1) * (1 - far * 0.45))
          el.style.pointerEvents = hidden ? 'none' : ''
          el.style.zIndex = String(3 + Math.round(30 - s.d))
        }
      } else for (const el of chips) { el.style.left = ''; el.style.top = ''; el.style.transform = ''; el.style.opacity = ''; el.style.zIndex = '' }
    }

    function drawCore(q, t, light) {
      const [cx, cy, , k] = q
      const R = 1.25 * k
      const pulse = 0.85 + 0.15 * Math.sin(t * 2.2)
      const fire = ctx.createRadialGradient(cx, cy + R * 0.35, 0, cx, cy + R * 0.2, R * 1.2)
      fire.addColorStop(0, `rgba(255,220,160,${0.9 * pulse})`); fire.addColorStop(0.2, `rgba(255,130,50,${0.7 * pulse})`); fire.addColorStop(0.55, 'rgba(255,70,20,.22)'); fire.addColorStop(1, 'rgba(255,60,20,0)')
      ctx.save()
      ctx.globalCompositeOperation = light ? 'source-over' : 'lighter'
      if (light) ctx.globalAlpha = 0.6
      ctx.fillStyle = fire; ctx.beginPath(); ctx.arc(cx, cy + R * 0.2, R * 1.2, 0, 6.283); ctx.fill()
      ctx.restore()
      drawDruse(ctx, core, cx, cy, R, t * 0.16 + cam.yaw, cam.pitch + Math.sin(t * 0.2) * 0.04, pulse, light)
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      for (const [a, s, kk, ph] of sparks) {
        const life = (t * (0.12 + 0.18 * s) + ph) % 1
        const rr = R * (0.15 + kk * 0.9)
        const x = cx + Math.cos(a) * rr * 0.9
        const y = cy + R * 0.55 - life * R * 1.6 + Math.sin(a) * rr * 0.25
        ctx.fillStyle = `rgba(255,${(150 + 80 * s) | 0},80,${Math.sin(life * Math.PI) * (0.35 + 0.6 * s)})`
        ctx.fillRect(x, y, 1.6, 1.6)
      }
      ctx.restore()
    }

    // 拖动环视；没怎么动就当点击，点到卫星飞过去、点到小球打开那一条
    let dragging = false
    let down = null
    const onDown = (ev) => {
      down = { x: ev.clientX, y: ev.clientY, moved: 0 }
      cv.setPointerCapture(ev.pointerId)
    }
    const onMove = (ev) => {
      if (!down) {
        const b = cv.getBoundingClientRect()
        const x = ev.clientX - b.left
        const y = ev.clientY - b.top
        const hit = shot.some((s) => Math.hypot(s.x - x, s.y - y) < s.r + 6) || orbs.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + 6)
        cv.style.cursor = hit ? 'pointer' : 'grab'
        return
      }
      const dx = ev.clientX - down.x
      const dy = ev.clientY - down.y
      down.moved += Math.abs(dx) + Math.abs(dy)
      down.x = ev.clientX; down.y = ev.clientY
      if (down.moved < 4) return
      dragging = true
      cv.style.cursor = 'grabbing'
      goal.yaw += dx * 0.006
      cam.yaw += dx * 0.006
      goal.pitch = Math.max(-1.1, Math.min(0.12, goal.pitch + dy * 0.004))
      cam.pitch = goal.pitch
      if (still) frame(performance.now())
    }
    const onUp = (ev) => {
      if (down && down.moved < 4) {
        const b = cv.getBoundingClientRect()
        const x = ev.clientX - b.left
        const y = ev.clientY - b.top
        const o = orbs.find((it) => Math.hypot(it.x - x, it.y - y) < it.r + 6)
        if (o) location.hash = o.row.getAttribute('href').slice(1)
        else {
          const s = shot.slice().sort((a, b2) => a.d - b2.d).find((it) => Math.hypot(it.x - x, it.y - y) < it.r + 6)
          if (s && onPick) onPick(s.i)
        }
      }
      down = null
      dragging = false
      cv.style.cursor = 'grab'
    }
    cv.addEventListener('pointerdown', onDown)
    cv.addEventListener('pointermove', onMove)
    cv.addEventListener('pointerup', onUp)
    cv.addEventListener('pointercancel', onUp)
    cv.style.cursor = 'grab'
    cv.style.touchAction = 'pan-y'

    const redraw = () => { if (still) frame(performance.now()) }
    const ro = new ResizeObserver(() => { resize(); aim(true); redraw() })
    ro.observe(box)
    resize()
    aim(true)
    // 鼠标在条目上移动时，静止模式也要重画一下高亮的线
    box.addEventListener('pointerover', redraw)
    raf = requestAnimationFrame(frame)
    return {
      select(i) { sel = i; aim(false); redraw() },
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

  window.ArkStar = { mount, mountAmbient, mountBadge, druse, drawDruse, rng, seedOf }
})()
