/*
 * 首页全景星图（WebGL / three.js 版）。美术规格见 .claude/skills/ark-lore-art-direction/SKILL.md。
 * 这是源码；网页里内嵌的是打包后的 网页/star3d.js。改完重新打包：
 *   npm i --no-save three@0.187.0 esbuild && node 脚本/build-star3d.mjs
 * 打包产物挂到 window.ArkStar3D = { supported(), mount(box, opts) }。
 * 浏览器建不出 WebGL2 时 supported() 返回 false，网页那边换成 2D 编号网格。
 *
 * 场景：中间一簇黑曜石源石（三块柔光板的自建环境反射 + 橙色裂纹溢光 + 内火点光），
 * 六颗真玻璃卫星（透射折射，里面封一小块源石），一条极淡的轨道实线，源石到卫星的弧线（选中那条有光点在跑），
 * 远处是按色温上色的星空、一条斜穿的星河带和三团星云。
 * 后期：辉光 →（只在聚焦时）景深 → 暗角和颗粒 → 输出。
 * 标签是 DOM：■ 编号 + 中英名 + 等宽数字，一条 45° 折线引线从球边连过去，会躲源石、躲遮挡、躲出界、躲重叠。
 *
 * 录动效：网址带 ?clock=manual 时时钟不走，window.__arkStep(ms) 推一帧并同步画完，
 * 画完 window.__arkFrameDone = true；第一帧画完 window.__arkReady = true。
 */
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { Line2 } from 'three/addons/lines/Line2.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineGeometry } from 'three/addons/lines/LineGeometry.js'

const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
const easeOut = (u) => 1 - Math.pow(1 - u, 3)
const clamp01 = (x) => Math.max(0, Math.min(1, x))
const easeInOut = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2)
const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

// 所有动画读同一个时钟。?clock=manual 时由 __arkStep 推着走
const MANUAL = typeof location !== 'undefined' && /[?&]clock=manual\b/.test(location.search)
let manualNow = 1000
const clock = () => (MANUAL ? manualNow : performance.now())

const BG = 0x06070a
const ACCENT = new THREE.Color('#FF5A1F')
const ACCENT_HOT = new THREE.Color('#FF8A4C')
const ICE_SOFT = new THREE.Color('#BFD3FF')
const ORBIT = 5.6
const TILT = 0.38 // 轨道面倾斜约 22°
const SAT_R = 0.5
const CORE_K = 1.15 // 总览时源石的放大倍数：画面主角，约占画面高度三成

// 上一次的镜头，换页重建场景时从这里接着飞，不会每次都从头推镜
let lastRig = null
let played = false

function supported() {
  try {
    const c = document.createElement('canvas')
    return Boolean(window.WebGL2RenderingContext && c.getContext('webgl2'))
  } catch (_) {
    return false
  }
}

// ---------- 环境反射：三块柔光板（左上冷白长条、右后冷蓝竖条、下方暖橙），高光是长条柔边 ----------
function makeEnv(renderer) {
  const s = new THREE.Scene()
  const panel = (color, intensity, w, h, pos) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }))
    m.position.set(...pos)
    m.lookAt(0, 0, 0)
    s.add(m)
  }
  panel('#DCE6FF', 2.5, 9, 1.4, [-4, 6, 4])
  panel('#7FA8FF', 1.5, 3, 8, [5, 1, -5])
  panel('#FF6A2A', 2.0, 4, 1, [0, -3, 2])
  const gen = new THREE.PMREMGenerator(renderer)
  const tex = gen.fromScene(s, 0.04).texture
  s.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose() })
  return { tex, gen }
}

// ---------- 几何：一根晶柱 = 不规则六棱柱 + 偏心尖顶，非索引几何算出来就是平面法线 ----------
function shardGeometry(rnd, h, r) {
  const sides = 5 + Math.floor(rnd() * 2)
  const ring = (y, rr, jit) => Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2 + (rnd() - 0.5) * 0.25
    const k = rr * (1 + (rnd() - 0.5) * jit)
    return new THREE.Vector3(Math.cos(a) * k, y, Math.sin(a) * k)
  })
  const b = ring(0, r, 0.3)
  const m = ring(h * (0.62 + rnd() * 0.16), r * (0.86 + rnd() * 0.1), 0.25)
  const tip = new THREE.Vector3((rnd() - 0.5) * r * 0.6, h, (rnd() - 0.5) * r * 0.6)
  const pos = []
  const tri = (a, c, d) => pos.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z)
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides
    tri(b[i], m[i], b[j]); tri(b[j], m[i], m[j])
    tri(m[i], tip, m[j])
    tri(b[j], new THREE.Vector3(0, 0, 0), b[i])
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

const obsidian = (extra = {}) => new THREE.MeshPhysicalMaterial({
  color: '#15161B',
  metalness: 0.1,
  roughness: 0.22,
  clearcoat: 1,
  clearcoatRoughness: 0.08,
  ior: 1.6,
  envMapIntensity: 1.6,
  flatShading: true,
  ...extra,
})

// 一簇源石：count 根晶柱从一个点往外斜着长，带底座岩石；veins 比例的晶柱棱上发橙光（toneMapped:false，只让 bloom 抓它）
function cluster(rnd, { count = 13, size = 1, veins = 0.4, base = true, glow = 4, mat = obsidian() } = {}) {
  const group = new THREE.Group()
  const veinMat = new THREE.LineBasicMaterial({ color: ACCENT.clone().multiplyScalar(glow), transparent: true, opacity: 0.95, toneMapped: false })
  const up = new THREE.Vector3(0, 1, 0)
  const solids = []
  for (let i = 0; i < count; i++) {
    const main = i === 0
    const h = (main ? 2.5 : 0.8 + rnd() * 1.5) * size
    const r = (main ? 0.36 : 0.14 + rnd() * 0.18) * size
    const geo = shardGeometry(rnd, h, r)
    const mesh = new THREE.Mesh(geo, mat)
    const tilt = main ? 0.06 : 0.35 + rnd() * 0.8
    const az = rnd() * Math.PI * 2
    const dir = new THREE.Vector3(Math.sin(tilt) * Math.cos(az), Math.cos(tilt), Math.sin(tilt) * Math.sin(az))
    mesh.quaternion.setFromUnitVectors(up, dir)
    mesh.position.set(Math.cos(az) * 0.12 * size * (main ? 0 : 1), 0, Math.sin(az) * 0.12 * size * (main ? 0 : 1))
    group.add(mesh)
    solids.push(mesh)
    if (main || rnd() < veins) {
      const lines = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), veinMat)
      lines.quaternion.copy(mesh.quaternion)
      lines.position.copy(mesh.position)
      lines.scale.setScalar(1.002)
      group.add(lines)
    }
  }
  if (base) {
    const rock = new THREE.IcosahedronGeometry(0.85 * size, 1)
    const p = rock.attributes.position
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (1 + (rnd() - 0.5) * 0.25), p.getY(i), p.getZ(i) * (1 + (rnd() - 0.5) * 0.25))
    rock.computeVertexNormals()
    // 根部扁石：同一种黑曜石，粗糙一点，被内火映红
    const rockMesh = new THREE.Mesh(rock, obsidian({ roughness: 0.5, clearcoat: 0.4, emissive: new THREE.Color('#FF4A14'), emissiveIntensity: 0.08 }))
    rockMesh.scale.set(1.25, 0.32, 1.25)
    rockMesh.position.y = -0.12 * size
    group.add(rockMesh)
    solids.push(rockMesh)
  }
  group.userData.veinMat = veinMat
  group.userData.glow = glow
  group.userData.solids = solids
  return group
}

// 至纯源石：卫星玻璃球里封的那块。不是黑曜石，是通透发亮的橙金色晶体——
// 一颗拉长的不规则八面双锥当主晶，旁边两颗小的；面是平的（flatShading），棱上一圈金白细光，晶体自己发光
function gemGeometry(rnd, h, r) {
  const sides = 6 + Math.floor(rnd() * 3)
  const waist = h * (0.56 + rnd() * 0.1)
  const ring = Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2 + (rnd() - 0.5) * 0.3
    const k = r * (1 + (rnd() - 0.5) * 0.3)
    return new THREE.Vector3(Math.cos(a) * k, waist + (rnd() - 0.5) * h * 0.06, Math.sin(a) * k)
  })
  const top = new THREE.Vector3((rnd() - 0.5) * r * 0.3, h, (rnd() - 0.5) * r * 0.3)
  const bot = new THREE.Vector3((rnd() - 0.5) * r * 0.2, 0, (rnd() - 0.5) * r * 0.2)
  const pos = []
  const tri = (a, c, d) => pos.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z)
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides
    tri(ring[i], top, ring[j])
    tri(ring[j], bot, ring[i])
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  g.translate(0, -h * 0.5, 0)
  return g
}
function pureGem(rnd, size) {
  const group = new THREE.Group()
  const mat = new THREE.MeshPhysicalMaterial({
    color: '#FFB46A', emissive: new THREE.Color('#FF7A2E'), emissiveIntensity: 2.2, roughness: 0.14, metalness: 0,
    clearcoat: 1, clearcoatRoughness: 0.05, ior: 1.7, envMapIntensity: 2.2, flatShading: true,
  })
  const veinMat = new THREE.LineBasicMaterial({ color: new THREE.Color('#FFD08A').multiplyScalar(1.6), transparent: true, opacity: 0.95, toneMapped: false })
  // 不能开 transparent：透射玻璃只把不透明物体画进折射图，开了就会在球里变成一团黑
  const specs = [[1, 0, 0, 0, 0], [0.42, 0.55, -0.12, 0.6, 0.5], [0.34, -0.5, -0.18, -0.5, -0.6]]
  for (const [k, x, y, tz, tx] of specs) {
    const geo = gemGeometry(rnd, 1.25 * size * k, 0.32 * size * k)
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(x * size, y * size, 0)
    mesh.rotation.set(tx, 0, tz)
    const lines = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), veinMat)
    lines.position.copy(mesh.position)
    lines.rotation.copy(mesh.rotation)
    lines.scale.setScalar(1.003)
    group.add(mesh, lines)
  }
  // 晶体中心一团热光，让它从里往外亮
  // 精灵是透明物体，不进透射图：关掉深度测试、最后画，直接叠在玻璃前面，像光从玻璃里透出来
  const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture([255, 186, 110], 4), blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, opacity: 0.55, fog: false }))
  core.renderOrder = 20
  core.scale.setScalar(size * 3.4)
  group.add(core)
  group.userData.veinMat = veinMat
  group.userData.mat = mat
  group.userData.coreGlow = core
  return group
}

// 软光点贴图：指数衰减 exp(-k·r²)，边缘看不出界线，不会变成一块圆盘
function glowTexture(rgb = [255, 140, 70], k = 6) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  const img = g.createImageData(128, 128)
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const r = Math.hypot(x - 63.5, y - 63.5) / 64
      const a = r < 1 ? Math.exp(-k * r * r) * (1 - r * r) : 0
      const i = (y * 128 + x) * 4
      img.data[i] = rgb[0]; img.data[i + 1] = rgb[1]; img.data[i + 2] = rgb[2]; img.data[i + 3] = Math.round(a * 255)
    }
  }
  g.putImageData(img, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
function nebulaTexture(rnd, rgb) {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')
  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 26; i++) {
    const x = 128 + (rnd() - 0.5) * 140
    const y = 128 + (rnd() - 0.5) * 90
    const r = 30 + rnd() * 70
    const grad = g.createRadialGradient(x, y, 0, x, y, r)
    grad.addColorStop(0, `rgba(${rgb},${0.05 + rnd() * 0.07})`)
    grad.addColorStop(1, `rgba(${rgb},0)`)
    g.fillStyle = grad
    g.fillRect(0, 0, 256, 256)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// 星点着色器：每颗星自己的大小（像素）和颜色，圆形软边；tw=1 的星星闪 ±25%。
// delay：入场时按离源石远近分层亮起（uReveal 是入场后的秒数）。atten=1 时近大远小（火星用）
function starMaterial(pixelRatio, { bright = 1, atten = 0 } = {}) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPR: { value: pixelRatio }, uBright: { value: bright }, uAtten: { value: atten }, uAlpha: { value: 1 }, uReveal: { value: 99 } },
    vertexShader: `
      attribute float size; attribute vec3 tint; attribute float tw; attribute float delay;
      varying vec3 vColor; varying float vTw;
      uniform float uTime; uniform float uPR; uniform float uAtten; uniform float uReveal;
      void main() {
        vColor = tint;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float ph = fract(position.x * 0.37 + position.z * 0.11) * 6.2831;
        vTw = (1.0 + tw * 0.25 * sin(uTime * (0.7 + fract(position.y * 0.23) * 1.4) + ph)) * clamp((uReveal - delay) / 0.4, 0.0, 1.0);
        float px = mix(size, size * 60.0 / -mv.z, uAtten);
        gl_PointSize = clamp(px, 0.0, 3.0) * uPR;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vColor; varying float vTw; uniform float uBright; uniform float uAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = pow(smoothstep(0.5, 0.0, d), 1.6);
        gl_FragColor = vec4(vColor * a * uBright * vTw * uAlpha, a * uAlpha);
      }`,
  })
}
function pointCloud(list, mat) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap((s) => s.p), 3))
  g.setAttribute('tint', new THREE.Float32BufferAttribute(list.flatMap((s) => s.c), 3))
  g.setAttribute('size', new THREE.Float32BufferAttribute(list.map((s) => s.s), 1))
  g.setAttribute('tw', new THREE.Float32BufferAttribute(list.map((s) => s.tw || 0), 1))
  g.setAttribute('delay', new THREE.Float32BufferAttribute(list.map((s) => s.delay || 0), 1))
  const pts = new THREE.Points(g, mat)
  pts.frustumCulled = false
  return pts
}
// 色温：冷白 60%、纯白 25%、暖 15%
const TEMPS = [[0.81, 0.88, 1.0], [1, 1, 1], [1.0, 0.76, 0.6]]
const pickTemp = (rnd) => { const x = rnd(); return TEMPS[x < 0.6 ? 0 : x < 0.85 ? 1 : 2] }
const gauss = (rnd) => (rnd() + rnd() + rnd() - 1.5) / 1.5

// 光源中心 + 暗角 + 颗粒：背景跟着源石的屏幕位置提亮一团（不是死黑），四角压暗，颗粒每帧换种子
const VIGNETTE = {
  uniforms: { tDiffuse: { value: null }, uSeed: { value: 0 }, uGrain: { value: 0.035 }, uDark: { value: 1.1 }, uCenter: { value: new THREE.Vector2(0.62, 0.47) }, uAspect: { value: 1.6 }, uLift: { value: new THREE.Vector3(0.006, 0.0068, 0.0098) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uSeed; uniform float uGrain; uniform float uDark; uniform vec2 uCenter; uniform float uAspect; uniform vec3 uLift; varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = (vUv - uCenter) * vec2(uAspect, 1.0);
      float f = exp(-dot(d, d) / (0.6 * 0.6) * 1.8);
      c.rgb += uLift * f;
      vec2 uv = (vUv - 0.5) * vec2(1.0, 0.9);
      c.rgb *= clamp(1.0 - dot(uv, uv) * uDark * 1.6, 0.0, 1.0);
      float n = fract(sin(dot(vUv * vec2(1123.1, 817.7) + uSeed * 91.0, vec2(12.9898, 78.233))) * 43758.5453);
      c.rgb += (n - 0.5) * uGrain;
      gl_FragColor = c;
    }`,
}

// 临界阻尼弹簧：刚度 k，阻尼 2√k，dt 上限 1/30s；中途改目标会平滑改道
// 背景条目网络（参考那种「从中心蔓延开的整张网」）：每个条目一个点、每条关系一根线。
// delay 决定入场时从源石往外一层层亮起；cat 是所属分类，悬停某颗卫星时它那一簇提亮
const NET_VERT_HEAD = `
  attribute vec3 tint; attribute float delay; attribute float cat;
  uniform float uReveal; uniform float uHot; uniform float uAlpha; uniform float uPR;
  varying vec3 vColor; varying float vA;
  float reveal() { return clamp((uReveal - delay) / 0.6, 0.0, 1.0); }
  float hot() { return uHot < -0.5 ? 1.0 : (abs(cat - uHot) < 0.5 ? 2.6 : 0.45); }
`
function netPointMaterial(pixelRatio) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uReveal: { value: 99 }, uHot: { value: -1 }, uAlpha: { value: 1 }, uPR: { value: pixelRatio }, uTime: { value: 0 } },
    vertexShader: NET_VERT_HEAD + `
      attribute float size; uniform float uTime;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float r = reveal();
        vColor = tint;
        vA = r * uAlpha * hot() * (0.8 + 0.2 * sin(uTime * 1.3 + position.x * 3.1 + position.z * 1.7));
        gl_PointSize = clamp(size * 52.0 / -mv.z * (0.6 + 0.4 * r), 0.0, 7.0) * uPR;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vColor; varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float core = smoothstep(0.22, 0.0, d);
        float halo = pow(smoothstep(0.5, 0.0, d), 2.2) * 0.45;
        float a = (core + halo) * vA;
        gl_FragColor = vec4(vColor * a, a);
      }`,
  })
}
function netLineMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uReveal: { value: 99 }, uHot: { value: -1 }, uAlpha: { value: 1 }, uPR: { value: 1 } },
    vertexShader: NET_VERT_HEAD + `
      void main() {
        vColor = tint;
        vA = reveal() * uAlpha * hot();
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: 'varying vec3 vColor; varying float vA; void main(){ gl_FragColor = vec4(vColor * vA, vA); }',
  })
}

function spring(x, v, target, k, dt) {
  const c = 2 * Math.sqrt(k)
  const a = -k * (x - target) - c * v
  v += a * dt
  return [x + v * dt, v]
}
class Spring3 {
  constructor(p) { this.p = p.clone(); this.v = new THREE.Vector3() }
  step(target, k, dt) {
    for (const ax of ['x', 'y', 'z']) [this.p[ax], this.v[ax]] = spring(this.p[ax], this.v[ax], target[ax], k, dt)
    return this.p
  }
  snap(target) { this.p.copy(target); this.v.set(0, 0, 0) }
}
class Spring1 {
  constructor(x) { this.x = x; this.v = 0 }
  step(target, k, dt) { [this.x, this.v] = spring(this.x, this.v, target, k, dt); return this.x }
  snap(t) { this.x = t; this.v = 0 }
}

/**
 * box 里要有 canvas.star-cv 和 .star-fan（条目列，.row 是一条）。
 * nodes: [{ key, label, en, count, sub }]；sel: -1 是总览；onPick(i) 点到卫星时调用。
 * 返回 { select(i), redraw(), destroy() }。
 *
 * 两个层级：
 *   总览：源石在画面 (62%, 53%)，六颗卫星在倾斜轨道上，标签在卫星下方，镜头慢慢自转。
 *   聚焦：源石缩到 40% 退到左边当远光；六颗卫星在它右边列成竖排，选中的在正中、大 40%；
 *         选中卫星的标签右边伸出一束曲线，一根根长到右侧清单的每一行。
 * 层级切换时源石、卫星、标签都走临界阻尼弹簧（k=62），镜头不动。
 */
function mount(box, { nodes, sel = -1, onPick } = {}) {
  const cv = box.querySelector('.star-cv')
  const still = reduced()
  // 档位：高 = 桌面细指针宽屏；中 = 手机平板。跑不动再往下降，只降不升
  const fine = window.matchMedia && window.matchMedia('(pointer: fine)').matches
  let tier = fine && window.innerWidth >= 1024 ? 2 : 1
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: MANUAL })
  let pr = Math.min(window.devicePixelRatio || 1, tier === 2 ? 1.75 : 1.25)
  renderer.setPixelRatio(pr)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.0
  renderer.outputColorSpace = THREE.SRGBColorSpace

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(BG)
  scene.fog = new THREE.FogExp2(BG, 0.04)
  const env = makeEnv(renderer)
  scene.environment = env.tex
  scene.environmentIntensity = 0.6

  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 200)
  const rnd = rng(11)

  // 灯：左上前冷白主光、右后冷蓝轮廓光；内火点光挂在源石上跟着走。不开阴影
  const key = new THREE.DirectionalLight('#DCE6FF', 3.0)
  key.position.set(-4, 6, 5)
  const rim = new THREE.DirectionalLight('#7FA8FF', 2.0)
  rim.position.set(3, 2, -6)
  scene.add(key, rim)

  // ---------- 核心源石（连同内火、光晕、火星一起放在 coreRig 里，聚焦时整组退到左边） ----------
  const coreRig = new THREE.Group()
  scene.add(coreRig)
  const core = cluster(rnd, { count: 14, size: 1, veins: 0.45, glow: 3 })
  core.position.y = -0.55
  coreRig.add(core)
  const fire = new THREE.PointLight('#FF6A2A', 6, 4, 2)
  fire.position.set(0, 0.15, 0)
  coreRig.add(fire)
  // 内火（13.2）：壳里一团发光体，光只从晶体缝隙和棱边透出来。2~4 个热点在里面慢慢游走，内核点光跟着最亮的那团走
  const hotGeo = new THREE.SphereGeometry(0.09, 16, 12)
  const hots = Array.from({ length: 3 }, (_, k) => {
    const m = new THREE.Mesh(hotGeo, new THREE.MeshBasicMaterial({ color: ACCENT.clone().multiplyScalar(4), toneMapped: false, fog: false }))
    m.scale.setScalar(k === 0 ? 1.4 : 0.9)
    coreRig.add(m)
    const p = new THREE.Vector3((rnd() - 0.5) * 0.3, 0.1 + rnd() * 0.9, (rnd() - 0.5) * 0.3)
    m.position.copy(p)
    return { m, from: p.clone(), to: p.clone(), t0: 0, dur: 1 }
  })
  const pickHot = () => new THREE.Vector3((rnd() - 0.5) * 0.36, -0.15 + rnd() * 1.1, (rnd() - 0.5) * 0.36)
  // 每根晶柱的棱各自一份材质，放电时只窜亮其中几根
  const veins = []
  core.traverse((o) => { if (o.isLineSegments) { o.material = o.material.clone(); veins.push({ mat: o.material, t: -1e9, up: 90, down: 400, amp: 2.5 }) } })
  let nextDis = 0
  // 呼吸光晕：内层源石橙、外层冷蓝，直径约晶簇 2.2 倍，指数衰减，5.5s ±8%
  const haloIn = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture([255, 150, 80], 5), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.12, fog: false }))
  const haloOut = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture([160, 175, 205], 3.5), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.06, fog: false }))
  haloIn.scale.setScalar(5.6)
  haloOut.scale.setScalar(8.5)
  haloIn.position.y = haloOut.position.y = 0.3
  haloIn.renderOrder = haloOut.renderOrder = -1
  // 银灰雾光：源石背后一大团很软的冷灰光，把画面中心整片托亮（参考里那种「中心发雾」的空气感），只用中性灰，不加色
  const haloMist = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture([196, 202, 214], 2.4), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.1, fog: false }))
  haloMist.scale.setScalar(13)
  haloMist.position.y = 0.3
  haloMist.renderOrder = -2
  coreRig.add(haloMist, haloOut, haloIn)
  // 火星：平时从根部往上飘；入场时先往四周迸发 2.2s
  const SPARKS = 100
  const sparkData = Array.from({ length: SPARKS }, () => {
    const u = rnd() * 2 - 1
    const a = rnd() * Math.PI * 2
    const k = Math.sqrt(1 - u * u)
    return { a, s: rnd(), k: rnd(), ph: rnd(), dir: new THREE.Vector3(Math.cos(a) * k, u * 0.7 + 0.3, Math.sin(a) * k).normalize(), sp: 1.5 + rnd() * 3 }
  })
  const sparkGeo = new THREE.BufferGeometry()
  sparkGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(SPARKS * 3), 3))
  sparkGeo.setAttribute('tint', new THREE.Float32BufferAttribute(sparkData.flatMap(({ s }) => [2.4, 0.9 + s * 0.6, 0.35]), 3))
  sparkGeo.setAttribute('size', new THREE.Float32BufferAttribute(sparkData.map(({ s }) => 1.5 + s), 1))
  sparkGeo.setAttribute('tw', new THREE.Float32BufferAttribute(new Float32Array(SPARKS), 1))
  sparkGeo.setAttribute('delay', new THREE.Float32BufferAttribute(new Float32Array(SPARKS), 1))
  const sparkMat = starMaterial(pr, { atten: 1 })
  const sparks = new THREE.Points(sparkGeo, sparkMat)
  sparks.frustumCulled = false
  coreRig.add(sparks)
  // 掉落金粉（13.5）：源石边缘偏下 30 颗金色细粉往外往下飘落，寿命 2~3s
  // 外加一圈往外散的光尘：从源石边缘出发，慢慢飘远、亮起再熄掉（寿命 6~14s），金、银两色
  const DUST = 120
  const dustData = Array.from({ length: DUST }, (_, i) => {
    const u = rnd() * 2 - 1
    const a = rnd() * Math.PI * 2
    const k = Math.sqrt(1 - u * u)
    return { a, r: 0.7 + rnd() * 0.5, life: i < 30 ? 2 + rnd() : 6 + rnd() * 8, ph: rnd(), v: 0.15 + rnd() * 0.25, out: i >= 30, dir: new THREE.Vector3(Math.cos(a) * k, u * 0.75, Math.sin(a) * k), gold: rnd() < 0.45 }
  })
  const dustGeo = new THREE.BufferGeometry()
  dustGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(DUST * 3), 3))
  dustGeo.setAttribute('tint', new THREE.Float32BufferAttribute(dustData.flatMap((d) => (!d.out || d.gold ? [1.6, 1.15, 0.45] : [1.1, 1.15, 1.3])), 3))
  dustGeo.setAttribute('size', new THREE.Float32BufferAttribute(dustData.map(() => 1.2), 1))
  dustGeo.setAttribute('tw', new THREE.Float32BufferAttribute(dustData.map(() => 1), 1))
  dustGeo.setAttribute('delay', new THREE.Float32BufferAttribute(new Float32Array(DUST), 1))
  const dustMat = starMaterial(pr, { atten: 1 })
  const dust = new THREE.Points(dustGeo, dustMat)
  dust.frustumCulled = false
  coreRig.add(dust)
  // 出生时的径向速度线（13.4）：60 根细长亮线从中心射出，0.5s 内拉长、淡掉
  const RAYS = 60
  const rayDirs = Array.from({ length: RAYS }, () => {
    const u = rnd() * 2 - 1
    const a = rnd() * Math.PI * 2
    const k = Math.sqrt(1 - u * u)
    return { d: new THREE.Vector3(Math.cos(a) * k, u, Math.sin(a) * k), sp: 6 + rnd() * 8, len: 0.6 + rnd() * 1.4 }
  })
  const rayGeo = new THREE.BufferGeometry()
  rayGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(RAYS * 6), 3))
  rayGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(RAYS * 6), 3))
  const rayLines = new THREE.LineSegments(rayGeo, new THREE.LineBasicMaterial({ vertexColors: true, toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))
  rayLines.frustumCulled = false
  rayLines.visible = false
  coreRig.add(rayLines)

  // ---------- 卫星：真玻璃球 + 里面一小块源石 + 朝向镜头的细环 ----------
  const N = nodes.length
  const satAng = nodes.map((_, i) => -Math.PI / 2 + (i / N) * Math.PI * 2 + 0.35)
  const satPos = satAng.map((a) => new THREE.Vector3(Math.cos(a) * ORBIT, Math.sin(a) * ORBIT * Math.sin(TILT), Math.sin(a) * ORBIT * Math.cos(TILT)))
  const glassGeo = new THREE.SphereGeometry(SAT_R, 64, 32)
  const ringGeo = new THREE.RingGeometry(SAT_R * 1.24, SAT_R * 1.25, 128)
  const glassMat = () => new THREE.MeshPhysicalMaterial({
    transmission: 1,
    thickness: 0.35,
    ior: 1.45,
    roughness: 0.06,
    // 清漆层会把主光反成一个圆亮点，再被辉光放大成一块圆盘：关掉，反光只留环境柔光板那几条
    clearcoat: 0,
    specularIntensity: 0.15,
    attenuationColor: new THREE.Color('#DDE8FF'),
    attenuationDistance: 7,
    dispersion: 1.0,
    envMapIntensity: 0.6,
  })
  const rimMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: { uColor: { value: new THREE.Color('#BFD3FF') }, uAmt: { value: 0.32 } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uColor; uniform float uAmt; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0), 2.6); gl_FragColor = vec4(uColor * f * uAmt, f * uAmt); }',
  })
  const sats = nodes.map((n, i) => {
    const g = new THREE.Group()
    g.position.copy(satPos[i])
    const glass = new THREE.Mesh(glassGeo, glassMat())
    glass.userData.sat = i
    const inner = pureGem(rng(40 + i * 7), SAT_R * 0.75)
    const innerMat = inner.userData.mat
    const light = new THREE.PointLight('#FF6A2A', 0, 1.6, 2)
    light.position.y = -0.05
    // 菲涅耳边光：真显卡上纯黑底前的透射玻璃只剩外环，球体看不出来；给球边一圈掠射角才亮的冷光，像玻璃的轮廓反光
    const rimMesh = new THREE.Mesh(glassGeo, rimMat)
    rimMesh.scale.setScalar(1.004)
    g.add(rimMesh)
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: ICE_SOFT.clone(), transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false, fog: false }))
    // 卫星自己的一圈冷白柔光：让它在暗底上是「活的发光体」，不是一颗黑球；呼吸相位各不相同
    const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture([190, 206, 236], 3.2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.14, fog: false }))
    aura.scale.setScalar(SAT_R * 5.5)
    aura.renderOrder = -1
    g.add(aura, inner, light, glass)
    scene.add(g)
    scene.add(ring)
    const ph = [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28, rnd() * 6.28]
    return { g, glass, inner, innerMat, light, ring, aura, on: 0, hover: 0, pulse: -1, ph, pos: new Spring3(satPos[i]), size: new Spring1(1), fade: new Spring1(1), base: new THREE.Vector3(), tagIn: 0, release: 0 }
  })

  // 卫星出场的水平光束（13.4）：穿过源石的一道横光，0.6s 内淡掉
  const beamGeo = new LineGeometry()
  beamGeo.setPositions([-1, 0, 0, 1, 0, 0])
  const beam = new Line2(beamGeo, new LineMaterial({ color: new THREE.Color(1.6, 1.1, 0.8), linewidth: 2, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }))
  beam.frustumCulled = false
  scene.add(beam)

  // ---------- 轨道实线 ----------
  const orbitPts = []
  for (let k = 0; k <= 256; k++) {
    const a = (k / 256) * Math.PI * 2
    orbitPts.push(new THREE.Vector3(Math.cos(a) * ORBIT, Math.sin(a) * ORBIT * Math.sin(TILT), Math.sin(a) * ORBIT * Math.cos(TILT)))
  }
  const orbit = new THREE.Line(new THREE.BufferGeometry().setFromPoints(orbitPts), new THREE.LineBasicMaterial({ color: ICE_SOFT, transparent: true, opacity: 0.12, depthWrite: false }))
  scene.add(orbit)

  // ---------- 背景条目网络：每个分类的条目在自己那颗卫星外侧散成一簇，簇内连最近的两三个，
  // 跨簇按真实关系连（事件→涉及的人和势力、干员→所属势力）。入场时从源石往外一层层亮；聚焦层降到约 22% ----------
  const NET_TINT = [[0.95, 0.9, 0.82], [0.74, 0.84, 1.0], [0.86, 0.88, 0.92], [1.0, 0.78, 0.55], [0.7, 0.8, 1.0], [1.0, 0.62, 0.4]]
  const netPts = []
  const netIdx = new Map()
  const nameIdx = new Map()
  nodes.forEach((n, ci) => {
    const rows = (n.rows || []).slice(0, tier === 2 ? 110 : 60)
    const nr = rng(300 + ci * 17)
    const base = satAng[ci]
    const tint = NET_TINT[ci % NET_TINT.length]
    rows.forEach((row, k) => {
      const a = base + gauss(nr) * 0.26
      const rr = ORBIT * (1.02 + Math.abs(gauss(nr)) * 0.38)
      const y = gauss(nr) * 0.7 + Math.sin(a) * rr * Math.sin(TILT)
      const p = new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr * Math.cos(TILT))
      const big = k < 6 ? 2.2 : 1.1 + nr() * 0.9
      const pt = { p, ci, c: tint.map((x) => x * (0.8 + nr() * 0.5)), s: big, delay: 1.0 + p.length() * 0.12 + nr() * 0.35 }
      if (row.id) netIdx.set(row.id, netPts.length)
      if (row.name) nameIdx.set(row.name, netPts.length)
      netPts.push(pt)
    })
  })
  const edges = []
  const seen = new Set()
  const addEdge = (i, j) => {
    if (i === j || i == null || j == null) return
    const key = i < j ? `${i}-${j}` : `${j}-${i}`
    if (seen.has(key)) return
    seen.add(key)
    edges.push([i, j])
  }
  // 簇内：每点连最近的 2 个
  for (let i = 0; i < netPts.length; i++) {
    const best = []
    for (let j = 0; j < netPts.length; j++) {
      if (j === i || netPts[j].ci !== netPts[i].ci) continue
      const d = netPts[i].p.distanceToSquared(netPts[j].p)
      best.push([d, j])
    }
    best.sort((x, y) => x[0] - y[0])
    // 只连够近的：远的不牵线，免得变成整屏的「神经网络」（13.6 不学）
    for (const [d, j] of best.slice(0, 2)) if (d < (ORBIT * 0.22) ** 2) addEdge(i, j)
  }
  // 跨簇：真实关系，限量免得糊成一团
  // 只连离得不远的（相邻两簇之间），长线会横穿源石糊成一束
  let cross = 0
  const near = (i, j) => netPts[i].p.distanceTo(netPts[j].p) < ORBIT * 0.7
  nodes.forEach((n) => (n.rows || []).forEach((row) => {
    if (cross > 24) return
    const i = netIdx.get(row.id)
    if (i == null) return
    for (const id of row.entities || []) { const j = netIdx.get(id); if (j != null && near(i, j)) { addEdge(i, j); cross++ } }
    if (row.faction) { const j = nameIdx.get(row.faction); if (j != null && near(i, j)) { addEdge(i, j); cross++ } }
  }))
  const netGroup = new THREE.Group()
  scene.add(netGroup)
  const netGeo = new THREE.BufferGeometry()
  netGeo.setAttribute('position', new THREE.Float32BufferAttribute(netPts.flatMap((q) => [q.p.x, q.p.y, q.p.z]), 3))
  netGeo.setAttribute('tint', new THREE.Float32BufferAttribute(netPts.flatMap((q) => q.c), 3))
  netGeo.setAttribute('size', new THREE.Float32BufferAttribute(netPts.map((q) => q.s), 1))
  netGeo.setAttribute('delay', new THREE.Float32BufferAttribute(netPts.map((q) => q.delay), 1))
  netGeo.setAttribute('cat', new THREE.Float32BufferAttribute(netPts.map((q) => q.ci), 1))
  const netPointMat = netPointMaterial(pr)
  const netPoints = new THREE.Points(netGeo, netPointMat)
  netPoints.frustumCulled = false
  const lgPos = []
  const lgTint = []
  const lgDelay = []
  const lgCat = []
  for (const [i, j] of edges) {
    const A = netPts[i]
    const B = netPts[j]
    const same = A.ci === B.ci
    const k = same ? 0.11 : 0.05
    lgPos.push(A.p.x, A.p.y, A.p.z, B.p.x, B.p.y, B.p.z)
    lgTint.push(...A.c.map((x) => x * k), ...B.c.map((x) => x * k))
    lgDelay.push(A.delay + 0.2, B.delay + 0.2)
    lgCat.push(A.ci, same ? B.ci : A.ci)
  }
  const netLineGeo = new THREE.BufferGeometry()
  netLineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lgPos, 3))
  netLineGeo.setAttribute('tint', new THREE.Float32BufferAttribute(lgTint, 3))
  netLineGeo.setAttribute('delay', new THREE.Float32BufferAttribute(lgDelay, 1))
  netLineGeo.setAttribute('cat', new THREE.Float32BufferAttribute(lgCat, 1))
  const netLineMat = netLineMaterial()
  const netLines = new THREE.LineSegments(netLineGeo, netLineMat)
  netLines.frustumCulled = false
  netGroup.add(netLines, netPoints)
  // 网上跑的光点：挑一部分连线，金色往外、冷白往回，透明度 sin(u·π)
  const NP = Math.min(edges.length, tier === 2 ? 70 : 36)
  const pulseEdges = Array.from({ length: NP }, (_, k) => ({ e: edges[Math.floor(rnd() * edges.length)], sp: 0.18 + rnd() * 0.3, ph: rnd(), back: k % 3 === 2 }))
  const pulseGeo = new THREE.BufferGeometry()
  pulseGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NP * 3), 3))
  pulseGeo.setAttribute('tint', new THREE.Float32BufferAttribute(pulseEdges.flatMap((q) => (q.back ? [1.5, 1.6, 1.9] : [2.4, 1.6, 0.7])), 3))
  pulseGeo.setAttribute('size', new THREE.Float32BufferAttribute(new Float32Array(NP), 1))
  pulseGeo.setAttribute('delay', new THREE.Float32BufferAttribute(new Float32Array(NP).fill(2.4), 1))
  pulseGeo.setAttribute('cat', new THREE.Float32BufferAttribute(pulseEdges.map((q) => netPts[q.e[0]].ci), 1))
  const pulseMat = netPointMaterial(pr)
  const netPulses = new THREE.Points(pulseGeo, pulseMat)
  netPulses.frustumCulled = false
  netGroup.add(netPulses)

  // ---------- 源石到卫星的弧：两层（底层 5px 光晕只给 bloom 抓 + 上层 1px 芯线），每条弧上两个往返光点 ----------
  const SEG = 40
  const arcs = sats.map(() => {
    const glowGeo = new LineGeometry()
    const coreGeo = new LineGeometry()
    const zeros = new Array((SEG + 1) * 3).fill(0)
    glowGeo.setPositions(zeros)
    coreGeo.setPositions(zeros)
    const glow = new Line2(glowGeo, new LineMaterial({ color: ICE_SOFT.clone(), linewidth: 5, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }))
    const line = new Line2(coreGeo, new LineMaterial({ color: ICE_SOFT.clone(), linewidth: 1, transparent: true, opacity: 0.06, depthWrite: false, toneMapped: false }))
    glow.frustumCulled = line.frustumCulled = false
    scene.add(glow, line)
    return { glow, line, curve: new THREE.QuadraticBezierCurve3(new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()) }
  })
  const runners = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }), N * 2)
  runners.frustumCulled = false
  scene.add(runners)
  const pts = Array.from({ length: SEG + 1 }, () => new THREE.Vector3())
  const flat = new Float32Array(SEG * 6)
  function writeLine(l2, alongPts) {
    // LineGeometry 是成对线段：[p0,p1, p1,p2, ...]；原地改数组，不重建缓冲
    for (let k = 0; k < SEG; k++) {
      const a = alongPts[k]
      const b = alongPts[k + 1]
      flat.set([a.x, a.y, a.z, b.x, b.y, b.z], k * 6)
    }
    const attr = l2.geometry.attributes.instanceStart
    attr.data.array.set(flat)
    attr.data.needsUpdate = true
  }

  // ---------- 远景：星空、星河带、星云 ----------
  const viewDir = new THREE.Vector3(Math.cos(0.62) * Math.cos(0.9), Math.sin(0.62), Math.cos(0.62) * Math.sin(0.9)).negate()
  const layerOf = (x, y, z) => { // 入场时按离源石（画面中心方向）远近分层，每层 0.3s
    const d = new THREE.Vector3(x, y, z).normalize().dot(viewDir)
    return 0.5 + Math.min(4, Math.floor((1 - d) * 2.2)) * 0.3
  }
  const stars = []
  const nStars = tier === 2 ? 4000 : 2000
  for (let i = 0; i < nStars; i++) {
    const u = rnd() * 2 - 1
    const a = rnd() * Math.PI * 2
    const r = 90 + rnd() * 20
    const k = Math.sqrt(1 - u * u)
    const big = rnd()
    const p = [Math.cos(a) * k * r, u * r, Math.sin(a) * k * r]
    stars.push({ p, c: pickTemp(rnd).map((x) => x * (0.4 + rnd() * 0.8)), s: big > 0.97 ? 2.2 : big > 0.85 ? 1.6 : 1.0 + rnd() * 0.3, tw: rnd() < 0.2 ? 1 : 0, delay: layerOf(...p) })
  }
  // 星河：沿一条倾斜约 30° 的大圆分布，中间密两边稀，亮度只有背景星的一半，偏冰蓝
  const bandN = new THREE.Vector3(0.35, 1, -0.5).normalize()
  const bandU = new THREE.Vector3(1, 0, 0).cross(bandN).normalize()
  const bandV = bandN.clone().cross(bandU)
  const nBand = tier === 2 ? 16000 : 8000
  for (let i = 0; i < nBand; i++) {
    const a = rnd() * Math.PI * 2
    const off = gauss(rnd) * 0.1 * (0.6 + 0.4 * Math.sin(a * 2 + 1))
    const r = 95 + rnd() * 10
    const dir = bandU.clone().multiplyScalar(Math.cos(a)).add(bandV.clone().multiplyScalar(Math.sin(a))).add(bandN.clone().multiplyScalar(off)).normalize()
    const c = rnd() < 0.25 ? [1.0, 0.78, 0.62] : [0.75, 0.83, 1.0]
    const dim = 0.25 + rnd() * 0.35
    stars.push({ p: [dir.x * r, dir.y * r, dir.z * r], c: c.map((x) => x * dim), s: 1.0 + rnd() * 0.4, delay: layerOf(dir.x, dir.y, dir.z) })
  }
  const starMat = starMaterial(pr, { bright: 1.4 })
  const sky = pointCloud(stars, starMat)
  scene.add(sky)
  // 星云三团，全放在地平线以上：镜头是往下俯看的，地平线以下的方向正好在源石背后，放那儿会糊成一片红
  const nebulae = [[new THREE.Vector3(-70, 45, -55), 60, '110,150,230', 0.12], [new THREE.Vector3(65, 42, 45), 50, '255,110,50', 0.12], [new THREE.Vector3(20, 80, -30), 55, '130,160,230', 0.08]]
  const nebMats = []
  for (const [p, size, rgb, op] of nebulae) {
    const m = new THREE.SpriteMaterial({ map: nebulaTexture(rnd, rgb), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: op, fog: false })
    m.userData.base = op
    nebMats.push(m)
    const s = new THREE.Sprite(m)
    s.position.copy(p)
    s.scale.setScalar(size)
    scene.add(s)
  }

  // ---------- 标签（DOM）：■ 编号、中英名、等宽数字、副标；一层 SVG 画引线和条目曲线 ----------
  const tagLayer = document.createElement('div')
  tagLayer.className = 'star-tags'
  box.appendChild(tagLayer)
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('class', 'star-link')
  svg.innerHTML = nodes.map(() => '<path class="lead" d=""/>').join('') + '<g class="fan"></g>'
  // 引线层垫在标签下面，线穿过标签时被文字的描边压住
  box.insertBefore(svg, tagLayer)
  // 镜头光斑（13.5）：几个很淡的圆形光斑，随镜头微微视差漂移
  const flares = document.createElement('div')
  flares.className = 'star-flares'
  flares.setAttribute('aria-hidden', 'true')
  const flareSpec = [[0.71, 0.36, 46, 'w', 0.07], [0.48, 0.62, 28, 'g', 0.09], [0.83, 0.71, 60, 'w', 0.04], [0.57, 0.22, 22, 'g', 0.06], [0.35, 0.78, 36, 'w', 0.05]]
  flares.innerHTML = flareSpec.map(([, , d, c, o]) => `<i class="${c}" style="width:${d}px;height:${d}px;opacity:${o}"></i>`).join('')
  box.insertBefore(flares, svg)
  const flareEls = [...flares.children]
  const leads = [...svg.querySelectorAll('path.lead')]
  const fanG = svg.querySelector('g.fan')
  const pad2 = (n) => String(n).padStart(2, '0')
  const tags = nodes.map((n, i) => {
    const el = document.createElement('button')
    el.type = 'button'
    el.className = 'sat-tag off'
    el.dataset.sat = String(i)
    el.innerHTML = `<span class="no"><i></i>${pad2(i + 1)} / ${pad2(N)}</span>`
      + `<span class="nm"><b>${esc(n.label)}</b><em>${esc(n.en)}</em></span>`
      + `<span class="ct">${esc(Number(n.count).toLocaleString('en-US'))}</span>`
      + `<span class="sb">${esc(n.sub)}</span>`
    tagLayer.appendChild(el)
    return { el, w: 0, h: 0, occluded: false, anchor: new Spring3(new THREE.Vector3()), seeded: false }
  })
  let hoverSat = -1
  const onTagOver = (ev) => {
    const t = ev.target.closest && ev.target.closest('.sat-tag')
    hoverSat = t ? Number(t.dataset.sat) : -1
    touch()
  }
  const onTagOut = () => { hoverSat = -1; touch() }
  tagLayer.addEventListener('pointerover', onTagOver)
  tagLayer.addEventListener('pointerleave', onTagOut)

  // 条目曲线：选中后从标签右边一根根长出来，末端是右侧清单的每一行
  let fan = [] // { row, path, start }
  let focusT0 = -1e9
  function buildFan(now) {
    fanG.innerHTML = ''
    const rows = sel >= 0 ? [...box.querySelectorAll('.star-fan .row')] : []
    const gap = rows.length ? Math.min(90, 1800 / rows.length) : 0
    fan = rows.map((row, j) => {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      path.setAttribute('pathLength', '1')
      fanG.appendChild(path)
      // 每根曲线上两个光点：一个往条目跑（暖），一个往回跑（冷）
      const dots = [0, 1].map((k) => {
        const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
        c.setAttribute('class', k ? 'pulse back' : 'pulse')
        c.setAttribute('r', k ? '1.8' : '2.2')
        fanG.appendChild(c)
        return c
      })
      return { row, path, dots, start: 500 + j * gap, ph: (j * 0.137) % 1 }
    })
    focusT0 = now
  }
  const onRowHover = () => { if (still || MANUAL) render() }
  box.addEventListener('pointerover', onRowHover)

  // ---------- 后期：渲染 → 辉光 →（聚焦时）景深 → 光源中心、暗角、颗粒 → 输出 ----------
  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.45, 0.9)
  composer.addPass(bloom)
  const bokeh = new BokehPass(scene, camera, { focus: 16, aperture: 0.0006, maxblur: 0.008 })
  bokeh.enabled = false
  composer.addPass(bokeh)
  const vignette = new ShaderPass(VIGNETTE)
  composer.addPass(vignette)
  composer.addPass(new OutputPass())
  let allowBokeh = tier === 2

  // 中档：玻璃改假玻璃（不透射），省掉额外的透射渲染
  function cheapGlass() {
    for (const s of sats) {
      Object.assign(s.glass.material, { transmission: 0, transparent: true, opacity: 0.25, envMapIntensity: 0.9, dispersion: 0 })
      s.glass.material.needsUpdate = true
    }
  }
  if (tier < 2) cheapGlass()

  // ---------- 镜头：围着 target 的球坐标；off 是画面横向偏移（像素，正数让场景往左挪）。层级切换时镜头不动 ----------
  const fresh = !lastRig
  const rig = lastRig ? { ...lastRig, target: lastRig.target.clone() } : { target: new THREE.Vector3(0, 0.15, 0), dist: 17, az: 0.9, el: 0.62, off: 0, fov: 35, zoom: 1 }
  if (!(rig.zoom > 0)) rig.zoom = 1
  // 实际用的缩放：总览跟着 rig.zoom 走，聚焦层回到 1（0.35s 左右收拢，不跳）
  let zoomNow = sel >= 0 ? 1 : rig.zoom
  let W = 0
  let H = 0
  const compact = () => W < 720
  function camPos(r) {
    const c = Math.cos(r.el)
    return new THREE.Vector3(r.target.x + r.dist * c * Math.cos(r.az), r.target.y + r.dist * Math.sin(r.el), r.target.z + r.dist * c * Math.sin(r.az))
  }
  function applyRig() {
    // zoom：总览里滚轮/双指缩放的倍数（只乘在距离上，聚焦层按 1 算，层级切换镜头不动）
    rig.dist = (compact() ? 20 : 17) * zoomNow
    rig.off = compact() ? 0 : -W * 0.12
    camera.position.copy(camPos(rig))
    camera.lookAt(rig.target)
    if (camera.fov !== rig.fov) { camera.fov = rig.fov; camera.updateProjectionMatrix() }
    if (W && H) camera.setViewOffset(W, H, rig.off, 0, W, H)
    camera.updateMatrixWorld()
  }
  // 屏幕坐标（像素）→ 离镜头 depth 远的那个世界坐标点
  const fwd = new THREE.Vector3()
  const rayDir = new THREE.Vector3()
  function worldAt(sx, sy, depth, out) {
    rayDir.set((sx / W) * 2 - 1, -(sy / H) * 2 + 1, 0.5).unproject(camera).sub(camera.position).normalize()
    camera.getWorldDirection(fwd)
    return out.copy(camera.position).addScaledVector(rayDir, depth / rayDir.dot(fwd))
  }

  const doResize = () => {
    W = cv.clientWidth
    H = cv.clientHeight
    if (W < 40 || H < 40) return
    renderer.setSize(W, H, false)
    composer.setPixelRatio(pr)
    composer.setSize(W, H)
    // 辉光用半分辨率（中档 1/4）
    const k = tier === 2 ? 0.5 : 0.25
    bloom.setSize(Math.round(W * pr * k), Math.round(H * pr * k))
    camera.aspect = W / H
    camera.updateProjectionMatrix()
    for (const a of arcs) { a.glow.material.resolution.set(W, H); a.line.material.resolution.set(W, H) }
    vignette.uniforms.uAspect.value = W / H
    for (const tg of tags) tg.w = 0
  }
  let resizeTimer = 0
  const resize = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { doResize(); if (still || MANUAL) render() }, 100) }

  // ---------- 交互：拖动环视（带惯性）、点卫星 ----------
  const ray = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  let down = null
  let spin = 0
  let tilt = 0
  let hoverGlass = -1
  let transT = -1e9
  let flashT = -1e9
  let lastTouch = -1e9
  function touch() { lastTouch = clock() }
  const pickAt = (ev) => {
    const b = cv.getBoundingClientRect()
    ndc.set(((ev.clientX - b.left) / b.width) * 2 - 1, -((ev.clientY - b.top) / b.height) * 2 + 1)
    ray.setFromCamera(ndc, camera)
    const hits = ray.intersectObjects([...sats.map((s) => s.glass), ...core.userData.solids], false)
    if (!hits[0]) return null
    return hits[0].object.userData.sat !== undefined ? hits[0].object.userData : { core: true }
  }
  // 双指：记下每根手指，两根时按间距缩放
  const fingers = new Map()
  let pinch = 0
  const ZOOM_MIN = 0.72
  const ZOOM_MAX = 1.6
  function zoomBy(k) {
    if (sel >= 0) return false
    const z = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, rig.zoom * k))
    if (z === rig.zoom) return false
    rig.zoom = z
    touch()
    if (still || MANUAL) render()
    return true
  }
  const gap = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y) }
  const onDown = (ev) => {
    if (ev.pointerType === 'touch') fingers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })
    if (fingers.size === 2) { pinch = gap(); if (down) down.moved = 99; return }
    down = { x: ev.clientX, y: ev.clientY, moved: 0 }; spin = 0; tilt = 0; cv.setPointerCapture(ev.pointerId); touch()
  }
  const onMove = (ev) => {
    if (fingers.has(ev.pointerId)) fingers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })
    if (fingers.size === 2) {
      const g = gap()
      if (pinch > 0 && g > 0) zoomBy(pinch / g)
      pinch = g
      spin = 0
      tilt = 0
      return
    }
    if (!down) {
      const hit = pickAt(ev)
      cv.style.cursor = hit ? 'pointer' : sel >= 0 ? 'default' : 'grab'
      const g = hit && hit.sat !== undefined ? hit.sat : -1
      if (g !== hoverGlass) {
        hoverGlass = g
        if (g >= 0) touch()
        if (still) render()
      }
      return
    }
    const dx = ev.clientX - down.x
    const dy = ev.clientY - down.y
    down.moved += Math.abs(dx) + Math.abs(dy)
    down.x = ev.clientX
    down.y = ev.clientY
    // 聚焦层不转镜头：卫星列队是按屏幕排的
    if (down.moved < 4 || sel >= 0) return
    cv.style.cursor = 'grabbing'
    spin = dx * 0.005
    tilt = dy * 0.004
    rig.az += spin
    rig.el = Math.max(-0.1, Math.min(1.1, rig.el + tilt))
    touch()
    if (still) render()
  }
  const onUp = (ev) => {
    fingers.delete(ev.pointerId)
    if (fingers.size < 2) pinch = 0
    if (down && down.moved < 4) {
      const hit = pickAt(ev)
      if (hit && hit.sat !== undefined && onPick) onPick(hit.sat)
      // 点源石：内火先亮一倍（0.4s），聚焦层里再退回总览
      else if (hit && hit.core) { flashT = clock(); if (sel >= 0 && onPick) onPick(sel) }
      spin = 0
      tilt = 0
    }
    down = null
    cv.style.cursor = sel >= 0 ? 'default' : 'grab'
    touch()
  }
  const onLeave = () => { hoverGlass = -1 }
  cv.addEventListener('pointerdown', onDown)
  cv.addEventListener('pointermove', onMove)
  cv.addEventListener('pointerup', onUp)
  cv.addEventListener('pointercancel', onUp)
  cv.addEventListener('pointerleave', onLeave)
  // 滚轮/触控板捏合：只在总览层接管（聚焦层照常滚页面）
  cv.addEventListener('wheel', (ev) => {
    if (sel >= 0) return
    const dy = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY
    if (zoomBy(Math.exp(dy * (ev.ctrlKey ? 0.01 : 0.0015)))) ev.preventDefault()
  }, { passive: false })
  // 标签是 button[data-sat]，点击由网页那边统一处理（app.js 里 #detail 的点击）
  cv.style.cursor = 'grab'
  cv.style.touchAction = 'pan-y'

  // ---------- 布局目标 ----------
  const coreSpring = new Spring3(new THREE.Vector3())
  const coreSize = new Spring1(1)
  const focusAmt = new Spring1(sel >= 0 ? 1 : 0)
  const tmp = new THREE.Vector3()
  const tmp2 = new THREE.Vector3()
  // 聚焦层的屏幕排布：源石 (10.5%, 50%)；卫星竖排在 (30%, …)，选中的在正中
  function focusLayout() {
    if (compact()) {
      const order = sats.map((_, i) => i)
      return { core: [W * 0.12, H * 0.22], sat: (i) => [W * (0.3 + (order.indexOf(i) / (N - 1)) * 0.62), H * 0.68] }
    }
    const others = sats.map((_, i) => i).filter((i) => i !== sel)
    const mid = Math.floor(N / 2)
    const slot = (i) => (i === sel ? mid : others.indexOf(i) < mid ? others.indexOf(i) : others.indexOf(i) + 1)
    // 右边要留给条目列和详情栏，源石和卫星列整体往左收
    const step = Math.min(H * 0.13, (H - 160) / N)
    const cx = Math.max(150, W * 0.105)
    return { core: [cx, H * 0.5], sat: (i) => [cx + Math.max(150, W * 0.115), H * 0.5 + (slot(i) - mid) * step] }
  }

  // ---------- 每帧 ----------
  const t0 = clock()
  let last = t0
  let entry = null // 入场（源石生长）开始的时间
  let raf = 0
  let alive = true
  let visible = true
  let frames = 0
  let avg = 16
  let tierSince = t0
  let lastOcc = -1e9
  const center = new THREE.Vector2(0.62, 0.47)
  // 转场（13.3/13.4）：切层、出生、点源石时，画面先失焦提亮像雾涌进来，光晕和辉光短暂冲高再回落
  const fog = (u) => (u < 0 ? 0 : u < 0.15 ? u / 0.15 : u < 0.4 ? 1 : Math.max(0, 1 - (u - 0.4) / 0.5))
  const over = (u) => (u < 0 ? 0 : u < 0.2 ? easeOut(u / 0.2) : Math.max(0, 1 - easeOut((u - 0.2) / 0.85)))
  const occRay = new THREE.Raycaster()
  const beamPt = new THREE.Vector3()
  const m4 = new THREE.Matrix4()
  const qI = new THREE.Quaternion()
  const sc = new THREE.Vector3()
  const tmpC = new THREE.Color()

  function render(now = clock()) {
    if (W < 40 || H < 40) return
    const rawDt = Math.max(0, (now - last) / 1000)
    last = now
    const dt = Math.min(1 / 30, rawDt)
    const t = still ? 6 : (now - t0) / 1000
    const eT = entry === null || still ? 99 : (now - entry) / 1000
    const fireIn = entry === null || still ? 1 : clamp01(eT / 0.6)

    // 镜头：只在总览层自转。悬停卫星/标签、拖动中、侧栏打开时停；停手 4s 后 1s 渐入
    if (!still && sel < 0) {
      const sideOpen = document.body.classList.contains('side-open')
      if (down || hoverSat >= 0 || hoverGlass >= 0 || sideOpen) touch()
      const ramp = clamp01((now - lastTouch - 4000) / 1000)
      if (!down && (Math.abs(spin) > 1e-4 || Math.abs(tilt) > 1e-4)) {
        rig.az += spin
        rig.el = Math.max(-0.1, Math.min(1.1, rig.el + tilt))
        const damp = Math.pow(0.92, rawDt * 60)
        spin *= damp
        tilt *= damp
      }
      rig.az += Math.min(0.1, rawDt) * 0.03 * ramp
    }
    const zGoal = sel >= 0 ? 1 : rig.zoom
    zoomNow = still ? zGoal : zoomNow + (zGoal - zoomNow) * (1 - Math.exp(-rawDt * 10))
    if (Math.abs(zGoal - zoomNow) < 1e-4) zoomNow = zGoal
    applyRig()

    // ---- 层级布局（弹簧） ----
    // 重排 0.3~0.4s 到位：临界阻尼 k≈180
    const K = 180
    const f = still ? (focusAmt.snap(sel >= 0 ? 1 : 0), focusAmt.x) : focusAmt.step(sel >= 0 ? 1 : 0, K * 0.6, dt)
    const depth = camera.position.distanceTo(rig.target)
    const lay = sel >= 0 ? focusLayout() : null
    // 源石：总览在原点；聚焦时缩到 40% 退到左边
    const coreGoal = lay ? worldAt(lay.core[0], lay.core[1], depth * 1.15, tmp) : tmp.set(0, 0, 0)
    // 入场：源石从 35% 弹起（前 0.15s 很快）
    const coreGoalSize = (lay ? 0.52 : CORE_K) * (eT < 0.15 ? 0.35 + 0.65 * (eT / 0.15) : 1)
    if (still) { coreSpring.snap(coreGoal); coreSize.snap(coreGoalSize) } else { coreSpring.step(coreGoal, K, dt); coreSize.step(coreGoalSize, eT < 1 ? 160 : 40, dt) }
    coreRig.position.copy(coreSpring.p)
    coreRig.scale.setScalar(Math.max(0.05, coreSize.x))
    core.rotation.y = t * 0.05
    // 呼吸：内火 2.8s ±15%，光晕 5.5s ±8%
    const breath = 1 + (still ? 0.03 : 0.06) * Math.sin((t / 2.8) * Math.PI * 2)
    const tf = still ? 0 : fog((now - transT) / 1000)
    const to = still ? 0 : Math.max(over((now - transT) / 1000), entry === null ? 0 : over(eT - 0.05))
    // 点源石：内火 0.4s 内亮一倍再回落
    const click = still ? 0 : (() => { const u = (now - flashT) / 400; return u < 0 || u > 1 ? 0 : Math.sin(u * Math.PI) })()
    // 不规则放电：每 0.6~2.5s 随机窜亮一到三根棱（60~120ms 冲上，300~500ms 衰减）
    if (!still && now >= nextDis) {
      const n = rnd() < 0.25 ? 2 + Math.floor(rnd() * 2) : 1
      for (let k = 0; k < n; k++) {
        const v = veins[Math.floor(rnd() * veins.length)]
        Object.assign(v, { t: now + k * (60 + rnd() * 90), up: 60 + rnd() * 60, down: 300 + rnd() * 200, amp: 2 + rnd() })
      }
      nextDis = now + 600 + rnd() * 1900
    }
    let dis = 0
    for (const v of veins) {
      const u = now - v.t
      const e = u < 0 ? 0 : u < v.up ? u / v.up : Math.max(0, 1 - (u - v.up) / v.down)
      v.e = e
      dis = Math.max(dis, e)
    }
    // 热点游走：每个 1.5~3s 换一次方向
    for (const h of hots) {
      if (still) break
      const u = (now - h.t0) / h.dur
      if (u >= 1) { h.from.copy(h.m.position); h.to.copy(pickHot()); h.t0 = now; h.dur = 1500 + rnd() * 1500 }
      h.m.position.lerpVectors(h.from, h.to, easeInOut(clamp01(u)))
    }
    fire.position.copy(hots[0].m.position)
    const haloB = 1 + (still ? 0 : 0.08) * Math.sin((t / 5.5) * Math.PI * 2)
    const back = 1 - 0.15 * f // 聚焦时源石缩小退到左边，但仍是画面里最亮的光源
    const surge = breath * (1 + click) * (1 + 0.6 * dis)
    fire.intensity = 6 * surge * fireIn * back
    for (const v of veins) v.mat.color.copy(ACCENT).multiplyScalar(core.userData.glow * 0.45 * breath * (1 + click) * (1 + (v.amp - 1) * (v.e || 0)) * (0.25 + 0.75 * fireIn) * back)
    hots.forEach((h, k) => h.m.material.color.copy(ACCENT_HOT).multiplyScalar((k === 0 ? 2.6 : 1.8) * surge * fireIn * back))
    haloIn.scale.setScalar(5.6 * haloB * (1 + 0.45 * f))
    haloOut.scale.setScalar(8.5 * haloB * (1 + 0.45 * f))
    // 聚焦层源石缩到 0.52，光晕按比例提亮，让它在左边仍是一团发光的源头（参考 s14）
    haloIn.material.opacity = Math.min(0.35, 0.12 * fireIn * (1 + 1.6 * f) * (1 + 1.3 * to))
    haloOut.material.opacity = 0.06 * fireIn * (1 + 1.8 * f) * (1 + 1.3 * to)
    haloMist.scale.setScalar(12 * haloB * (1 + 0.3 * f))
    haloMist.material.opacity = 0.15 * fireIn * (1 + 0.4 * f) * (1 + 0.8 * to)
    bloom.strength = 0.55 * (1 + 1.2 * to)
    renderer.toneMappingExposure = 1 + 0.4 * tf
    // 火星：入场 2.2s 往四周迸发，之后平时往上飘
    const sp = sparkGeo.attributes.position
    sparks.visible = !still && tier > 0
    if (sparks.visible) {
      const burst = clamp01(eT / 2.2)
      sparkData.forEach(({ a, s, k, ph, dir, sp: v }, j) => {
        const life = (t * (0.25 + 0.2 * s) + ph) % 1
        const rr = 0.2 + k * 1.1
        let x = Math.cos(a + t * 0.1) * rr
        let y = -0.4 + life * 2.6
        let z = Math.sin(a + t * 0.1) * rr
        if (burst < 1) {
          const d = easeOut(burst) * v
          const m = 1 - burst
          x = x * burst + dir.x * d * m
          y = y * burst + (dir.y * d + 0.3) * m
          z = z * burst + dir.z * d * m
        }
        sp.setXYZ(j, x, y, z)
      })
      sp.needsUpdate = true
      sparkMat.uniforms.uAlpha.value = fireIn
    }
    dust.visible = sparks.visible
    if (dust.visible) {
      const dp = dustGeo.attributes.position
      const ds = dustGeo.attributes.size
      dustData.forEach((d, j) => {
        const life = ((t / d.life) + d.ph) % 1
        if (d.out) {
          const r = 1.0 + life * 3.6
          dp.setXYZ(j, d.dir.x * r, 0.3 + d.dir.y * r, d.dir.z * r)
          ds.setX(j, 2.4 * Math.pow(Math.sin(life * Math.PI), 1.3))
        } else {
          const r = d.r + life * d.v * 3
          dp.setXYZ(j, Math.cos(d.a) * r, -0.3 - life * life * 1.6, Math.sin(d.a) * r)
        }
      })
      dp.needsUpdate = true
      ds.needsUpdate = true
      dustMat.uniforms.uAlpha.value = fireIn * 0.8
      dustMat.uniforms.uTime.value = t
    }
    rayLines.visible = !still && eT < 0.6
    if (rayLines.visible) {
      const rp = rayGeo.attributes.position
      const rc = rayGeo.attributes.color
      const u = eT / 0.5
      const fade = clamp01(1 - u)
      rayDirs.forEach(({ d, sp: v, len }, j) => {
        const head = 0.3 + easeOut(clamp01(u)) * v * 0.5
        const tail = Math.max(0.3, head - len * (0.4 + u))
        rp.setXYZ(j * 2, d.x * tail, d.y * tail + 0.3, d.z * tail)
        rp.setXYZ(j * 2 + 1, d.x * head, d.y * head + 0.3, d.z * head)
        rc.setXYZ(j * 2, 0, 0, 0)
        rc.setXYZ(j * 2 + 1, 2.4 * fade, 1.7 * fade, 1.1 * fade)
      })
      rp.needsUpdate = true
      rc.needsUpdate = true
    }

    // 卫星：总览在轨道上；聚焦时列队。入场时从源石中心依次飞出（间隔 0.17s）
    sats.forEach((s, i) => {
      const want = i === sel ? 1 : 0
      s.on += (want - s.on) * (still ? 1 : Math.min(1, dt * 6))
      const hv = i === hoverSat || i === hoverGlass ? 1 : 0
      s.hover += (hv - s.hover) * (still ? 1 : Math.min(1, dt * 11))
      const released = eT >= 0.15 + i * 0.17
      if (released && !s.release) s.release = now
      if (lay) worldAt(...lay.sat(i), depth, s.base)
      else s.base.copy(satPos[i])
      // 出场：先沿穿过源石的水平光束往左右飞，0.45s 后再去自己的位置
      let goal = released ? s.base : coreSpring.p
      if (released && entry !== null && now - s.release < 450) {
        camera.getWorldDirection(fwd)
        tmp2.crossVectors(fwd, camera.up).normalize()
        const side = Math.sign(tmp2.dot(satPos[i])) || 1
        goal = beamPt.copy(coreSpring.p).addScaledVector(tmp2, side * ORBIT * (0.6 + 0.08 * i))
      }
      if (still) s.pos.snap(goal); else s.pos.step(goal, K, dt)
      const sizeGoal = (released ? 1 : 0.05) * (lay ? (i === sel ? 1.1 : 0.6) : 1) * (1 + 0.08 * s.hover)
      const fadeGoal = lay && i !== sel ? 0.6 : 1
      if (still) { s.size.snap(sizeGoal); s.fade.snap(fadeGoal) } else { s.size.step(sizeGoal, 40, dt); s.fade.step(fadeGoal, 40, dt) }
      // 微动：位置 ±0.04、轴倾 ±4°，各自相位
      const drift = still ? 0 : 0.04
      s.g.position.copy(s.pos.p)
      s.g.position.x += Math.sin(t * 0.5 + s.ph[0]) * drift
      s.g.position.y += Math.sin(t * 0.37 + s.ph[1]) * drift
      s.g.position.z += Math.sin(t * 0.43 + s.ph[2]) * drift
      s.g.scale.setScalar(Math.max(0.01, s.size.x))
      s.inner.rotation.set(Math.sin(t * 0.3 + s.ph[3]) * (still ? 0 : 0.12), t * 0.35 + i, Math.sin(t * 0.21 + s.ph[2]) * (still ? 0 : 0.1))
      s.inner.scale.setScalar(0.75 + 0.25 * s.fade.x)
      s.light.intensity = 1.2 + 2.5 * s.on
      s.innerMat.emissiveIntensity = (2.0 + 0.6 * s.hover + 1.2 * s.on) * breath
      s.inner.userData.coreGlow.material.opacity = (0.42 + 0.18 * s.hover + 0.3 * s.on) * (0.55 + 0.45 * s.fade.x) * breath * (released ? 1 : 0)
      s.aura.material.opacity = (0.12 + 0.05 * Math.sin(t * 0.9 + s.ph[1] * 3) + 0.12 * s.hover + 0.1 * s.on) * s.fade.x * (released ? 1 : 0)
      s.aura.material.color.copy(ICE_SOFT).lerp(ACCENT_HOT, 0.35 * s.on)
      s.inner.userData.veinMat.color.set('#FFD08A').multiplyScalar((1.3 + 1.2 * s.on + 0.5 * s.hover) * breath * s.fade.x)
      // 细环朝向镜头；选中换橙，点一下外扩一次
      s.ring.position.copy(s.g.position)
      s.ring.quaternion.copy(camera.quaternion)
      let ringScale = s.size.x
      let ringOp = (0.3 + 0.6 * s.on) * s.fade.x
      if (s.pulse >= 0) {
        const p = (now - s.pulse) / 400
        if (p >= 1 || still) s.pulse = -1
        else { const e = easeOut(p); ringScale *= 1 + 0.4 * e; ringOp *= 1 - e }
      }
      s.ring.scale.setScalar(Math.max(0.01, ringScale))
      s.ring.material.color.copy(ICE_SOFT).lerp(ACCENT, s.on)
      s.ring.material.opacity = ringOp * (released ? 1 : 0)
      s.tagIn = s.release ? clamp01((now - s.release - 700) / 400) : 0
      if (still || entry === null) s.tagIn = 1

      // 弧：源石顶 → 卫星，中点往上拱；两层 + 往返光点
      const a = arcs[i]
      const from = tmp2.copy(coreRig.position)
      from.y += 0.25 * coreRig.scale.y
      a.curve.v0.copy(from)
      a.curve.v2.copy(s.g.position)
      a.curve.v1.copy(from).add(s.g.position).multiplyScalar(0.5)
      a.curve.v1.y += 0.9 * (1 - f) + 0.3
      // 神经丝式的轻微摆动：中点左右晃 ±0.35，周期十几秒
      if (!still) { a.curve.v1.x += Math.sin(t * 0.5 + i) * 0.35; a.curve.v1.z += Math.cos(t * 0.43 + i * 1.7) * 0.35 }
      for (let k = 0; k <= SEG; k++) a.curve.getPoint(k / SEG, pts[k])
      writeLine(a.line, pts)
      writeLine(a.glow, pts)
      const vis = released ? 1 : 0
      a.line.material.color.copy(ICE_SOFT).lerp(ACCENT.clone().multiplyScalar(1.6), s.on)
      a.line.material.opacity = (0.3 + 0.1 * f + 0.5 * s.on + 0.25 * s.hover) * vis * s.fade.x
      a.glow.material.color.copy(ICE_SOFT).lerp(ACCENT, s.on)
      a.glow.material.opacity = (0.05 + 0.02 * f + 0.1 * s.on + 0.06 * s.hover) * vis * s.fade.x
      // 光点：源石→卫星 0.31 周/秒，卫星→源石 0.23 周/秒，透明度 sin(u·π)
      for (let r = 0; r < 2; r++) {
        const u = still ? 0.5 : r === 0 ? (t * 0.31 + i * 0.13) % 1 : 1 - ((t * 0.23 + i * 0.29) % 1)
        a.curve.getPoint(u, tmp)
        const bright = Math.sin(u * Math.PI) * vis * (0.55 + 0.45 * Math.max(s.on, s.hover)) * s.fade.x * (still ? 0 : 1)
        sc.setScalar(1.1 + 0.6 * s.on)
        m4.compose(tmp, qI, sc)
        runners.setMatrixAt(i * 2 + r, m4)
        runners.setColorAt(i * 2 + r, tmpC.copy(ACCENT).lerp(ICE_SOFT, 1 - s.on).multiplyScalar(3 * bright))
      }
    })
    runners.instanceMatrix.needsUpdate = true
    if (runners.instanceColor) runners.instanceColor.needsUpdate = true
    orbit.material.opacity = 0.12 * (1 - f) * clamp01(eT / 1.2)
    // 水平光束：第一颗卫星放出时亮，0.6s 内淡掉
    const bu = eT - 0.15
    beam.material.opacity = still || entry === null || bu < 0 ? 0 : Math.max(0, 1 - bu / 0.6) * 0.8
    if (beam.material.opacity > 0) {
      camera.getWorldDirection(fwd)
      tmp2.crossVectors(fwd, camera.up).normalize()
      const a0 = tmp.copy(coreSpring.p).addScaledVector(tmp2, -ORBIT * 1.1)
      const a1 = beamPt.copy(coreSpring.p).addScaledVector(tmp2, ORBIT * 1.1)
      const arr = beam.geometry.attributes.instanceStart.data
      arr.array.set([a0.x, a0.y + 0.3, a0.z, a1.x, a1.y + 0.3, a1.z])
      arr.needsUpdate = true
    }
    // 背景网络：入场按离源石远近亮起；悬停卫星时它那一簇提亮；聚焦时整张网退到约 10%
    const hotCat = sel >= 0 ? sel : hoverSat >= 0 ? hoverSat : hoverGlass
    const netA = (1 - 0.9 * f)
    for (const m of [netPointMat, netLineMat, pulseMat]) {
      m.uniforms.uReveal.value = eT
      m.uniforms.uAlpha.value = netA
      m.uniforms.uHot.value = hotCat
    }
    netPointMat.uniforms.uTime.value = t
    netPulses.visible = !still
    if (netPulses.visible) {
      const pp = pulseGeo.attributes.position
      const ps = pulseGeo.attributes.size
      pulseEdges.forEach((q, j) => {
        let u = (t * q.sp + q.ph) % 1
        if (q.back) u = 1 - u
        const A = netPts[q.e[0]].p
        const B = netPts[q.e[1]].p
        pp.setXYZ(j, A.x + (B.x - A.x) * u, A.y + (B.y - A.y) * u, A.z + (B.z - A.z) * u)
        ps.setX(j, 2.6 * Math.sin(u * Math.PI))
      })
      pp.needsUpdate = true
      ps.needsUpdate = true
    }

    // 光斑：随镜头方位微微视差漂移
    flareEls.forEach((el, k) => {
      const [fx, fy] = flareSpec[k]
      const px = (fx + Math.sin(rig.az * 1.3 + k) * 0.015 * (k + 1)) * W
      const py = (fy + Math.cos(rig.az * 1.1 + k * 2) * 0.01 * (k + 1)) * H
      el.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px)`
    })
    flares.style.opacity = String((1 - 0.6 * f) * fireIn)

    // 聚焦降噪：星河、星云统一降到约 25%
    starMat.uniforms.uTime.value = t
    starMat.uniforms.uAlpha.value = 1 - 0.75 * f
    starMat.uniforms.uReveal.value = eT
    for (const m of nebMats) m.opacity = m.userData.base * (1 - 0.75 * f)
    // 光源中心跟着源石的屏幕位置走（约 1s 缓动）
    tmp.copy(coreRig.position).project(camera)
    const kc = still ? 1 : 1 - Math.exp(-rawDt * 3)
    center.x += ((tmp.x * 0.5 + 0.5) - center.x) * kc
    center.y += ((tmp.y * 0.5 + 0.5) - center.y) * kc
    vignette.uniforms.uCenter.value.copy(center)
    vignette.uniforms.uLift.value.set(0.04, 0.042, 0.048).multiplyScalar(fireIn * (1 - 0.15 * f) * (1 + 0.8 * to))
    vignette.uniforms.uSeed.value = still ? 0.37 : (now % 10000) / 1000
    // 景深：只在聚焦层开，对焦到选中卫星
    // 景深：总览也留一点浅景深（对焦源石，光圈 1/3）；聚焦层对焦选中卫星；转场开头整层失焦
    bokeh.enabled = (allowBokeh || tf > 0.01) && !compact()
    if (bokeh.enabled) {
      bokeh.uniforms.focus.value = camera.position.distanceTo(sel >= 0 ? sats[sel].g.position : coreRig.position)
      bokeh.uniforms.aperture.value = (allowBokeh ? (sel >= 0 ? 0.0006 : 0.0002) : 0) + 0.004 * tf
      bokeh.uniforms.maxblur.value = 0.008 + 0.012 * tf
    }

    composer.render()
    layoutTags(now, dt)
    drawFan(now)
    if (!window.__arkReady) window.__arkReady = true
  }

  // ---------- 标签布局 ----------
  // 总览：标签在卫星下方，引线从球边 45° 斜出 26px 再水平 16px；放不下依次换方向；被源石挡、离边 < 24px、和更近的重叠就藏。
  // 聚焦：只留选中那颗，放在它右边。文字锚在不带漂移的位置上（弹簧跟随），漂移由引线吸收，字不抖
  const proj = new THREE.Vector3()
  function screenOf(v) {
    proj.copy(v).project(camera)
    return { x: (proj.x * 0.5 + 0.5) * W, y: (-proj.y * 0.5 + 0.5) * H, z: proj.z }
  }
  function layoutTags(now, dt) {
    if (compact()) {
      for (const tg of tags) tg.el.classList.add('off')
      for (const p of leads) p.setAttribute('d', '')
      return
    }
    if (now - lastOcc > 100 || still || MANUAL) {
      lastOcc = now
      const solids = core.userData.solids
      sats.forEach((s, i) => {
        s.g.getWorldPosition(tmp)
        const d = tmp.distanceTo(camera.position)
        occRay.set(camera.position, tmp.clone().sub(camera.position).normalize())
        occRay.far = d - SAT_R * 0.5
        tags[i].occluded = occRay.intersectObjects(solids, false).length > 0
      })
    }
    const coreS = screenOf(coreRig.position)
    const cTop = screenOf(tmp.copy(coreRig.position).setY(coreRig.position.y + 2.1 * coreRig.scale.y))
    const coreH = Math.abs(coreS.y - cTop.y)
    const placed = [{ left: coreS.x - coreH * 0.55, right: coreS.x + coreH * 0.55, top: cTop.y - 6, bottom: coreS.y + coreH * 0.5 }]
    const hero = sel < 0 && box.querySelector('.star-hero')
    if (hero) {
      const hb = hero.getBoundingClientRect()
      const cb = cv.getBoundingClientRect()
      placed.push({ left: hb.left - cb.left - 12, right: hb.right - cb.left + 12, top: hb.top - cb.top - 12, bottom: hb.bottom - cb.top + 12 })
    }
    const fpx = (H / 2) / Math.tan((camera.fov * Math.PI) / 360)
    const order = tags.map((tg, i) => {
      // 文字锚点：不带漂移的弹簧位置
      if (!tg.seeded || still) { tg.anchor.snap(sats[i].pos.p); tg.seeded = true } else tg.anchor.step(sats[i].pos.p, 120, dt)
      const d = tg.anchor.p.distanceTo(camera.position)
      return { tg, i, d, s: screenOf(tg.anchor.p), real: screenOf(sats[i].g.position), rpx: (SAT_R * sats[i].size.x / d) * fpx }
    }).sort((a, b) => a.d - b.d)
    const balls = order.map(({ i, s, rpx }) => ({ i, left: s.x - rpx * 1.25, right: s.x + rpx * 1.25, top: s.y - rpx * 1.25, bottom: s.y + rpx * 1.25 }))
    for (const { tg, i, d, s, real, rpx } of order) {
      let off = (sel >= 0 && i !== sel) || (sel < 0 && tg.occluded) || s.z > 1 || sats[i].tagIn <= 0
      if (!tg.w) { tg.w = tg.el.offsetWidth; tg.h = tg.el.offsetHeight }
      const pref = sel >= 0 ? 1 : s.x < coreS.x ? -1 : 1
      const hit = (r) => (p) => !(r.right < p.left || r.left > p.right || r.bottom < p.top || r.top > p.bottom)
      const cands = sel >= 0 ? [[1, -1], [1, 1]] : [[pref, 1], [-pref, 1], [pref, -1], [-pref, -1]]
      let best = null
      for (const [dir, vd] of cands) {
        const run = 26
        const x0 = s.x + dir * rpx * Math.SQRT1_2
        const y0 = s.y + vd * rpx * Math.SQRT1_2
        const x1 = x0 + dir * run
        const y1 = y0 + vd * run
        const x2 = x1 + dir * 16
        const bx = dir < 0 ? x2 - 6 - tg.w : x2 + 6
        const by = vd > 0 ? y1 - 7 : y1 - 7
        const r = { left: bx - 6, right: bx + tg.w + 6, top: by - 6, bottom: by + tg.h + 6 }
        const c = { dir, vd, x1, y1, x2, bx, by, r }
        if (!best) best = c
        const out = r.left < 24 || r.right > W - 24 || r.top < 24 || r.bottom > H - 24
        if (i === sel ? !out : !out && !placed.some(hit(r)) && !balls.some((bb) => bb.i !== i && hit(r)(bb))) { best = c; best.ok = true; break }
      }
      if (!best.ok && i !== sel) off = true
      const { dir, vd, x1, y1, x2, bx, by, r } = best
      // 引线起点在真实（带漂移）的球边上
      const sx0 = real.x + dir * rpx * Math.SQRT1_2
      const sy0 = real.y + vd * rpx * Math.SQRT1_2
      if (!off) placed.push(r)
      tg.el.classList.toggle('off', off)
      tg.el.classList.toggle('on', i === sel)
      tg.el.classList.toggle('left', dir < 0)
      tg.el.classList.toggle('hover', i === hoverSat || i === hoverGlass)
      tg.el.style.transform = `translate(${bx.toFixed(1)}px,${by.toFixed(1)}px)`
      tg.el.style.setProperty('--depth', String((Math.max(0.72, Math.min(1, 1.4 - d / 25)) * sats[i].tagIn).toFixed(2)))
      tg.box = r
      leads[i].setAttribute('d', off ? '' : `M${sx0.toFixed(1)},${sy0.toFixed(1)}L${x1.toFixed(1)},${y1.toFixed(1)}L${x2.toFixed(1)},${y1.toFixed(1)}`)
      leads[i].classList.toggle('on', i === sel)
    }
  }

  // 条目曲线：从选中标签右边出发的三次贝塞尔，一根根长出来（间隔 min(90ms, 1.8s/条数)，每根 400ms）；
  // 悬停一行时那根加粗 1.8 倍、其他降到 35%
  function drawFan(now) {
    if (!fan.length || sel < 0 || compact()) { if (fanG.firstChild) fanG.innerHTML = ''; return }
    const tg = tags[sel]
    if (!tg.box || tg.el.classList.contains('off')) return
    const bx = box.getBoundingClientRect()
    const cb = cv.getBoundingClientRect()
    const x0 = tg.box.right + 10 + cb.left - bx.left
    const y0 = tg.box.top + 26 + cb.top - bx.top
    const hover = fan.findIndex((it) => it.row.matches(':hover, :focus-visible'))
    const picked = fan.findIndex((it) => it.row.classList.contains('on'))
    const hot = hover >= 0 ? hover : picked
    const t = still ? 0 : (now - focusT0) / 1000
    fan.forEach((it, j) => {
      const rb = it.row.getBoundingClientRect()
      const ex = rb.left - bx.left - 6
      const ey = rb.top - bx.top + rb.height / 2
      const mx = (ex - x0) * 0.5
      it.path.setAttribute('d', `M${x0.toFixed(1)},${y0.toFixed(1)} C${(x0 + mx).toFixed(1)},${y0.toFixed(1)} ${(ex - mx).toFixed(1)},${ey.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}`)
      const grow = still ? 1 : easeOut(clamp01((now - focusT0 - it.start) / 400))
      it.path.style.strokeDashoffset = String(1 - grow)
      it.path.classList.toggle('hot', j === hot)
      it.path.classList.toggle('on', j === picked)
      it.path.classList.toggle('dim', hot >= 0 && j !== hot)
      const ctl = [x0, y0, x0 + mx, y0, ex - mx, ey, ex, ey]
      it.dots.forEach((c, k) => {
        let u = (t * (k ? 0.27 : 0.36) + it.ph + k * 0.5) % 1
        if (k) u = 1 - u
        const m = 1 - u
        const bx2 = m * m * m * ctl[0] + 3 * m * m * u * ctl[2] + 3 * m * u * u * ctl[4] + u * u * u * ctl[6]
        const by2 = m * m * m * ctl[1] + 3 * m * m * u * ctl[3] + 3 * m * u * u * ctl[5] + u * u * u * ctl[7]
        c.setAttribute('cx', bx2.toFixed(1))
        c.setAttribute('cy', by2.toFixed(1))
        const dim = hot >= 0 && j !== hot ? 0.3 : 1
        c.style.opacity = still || grow < 1 ? '0' : (Math.sin(u * Math.PI) * dim).toFixed(2)
      })
    })
  }

  // 只降不升：高档 2s 平均帧时 > 22ms（< 45fps）降中档；中档 > 33ms 降低档
  function downgrade(now, spent) {
    avg = avg * 0.95 + spent * 0.05
    if (now - tierSince < 2000) return
    if (tier === 2 && avg > 22) {
      tier = 1
      allowBokeh = false
      pr = Math.min(pr, 1.25)
      renderer.setPixelRatio(pr)
      cheapGlass()
      doResize()
      tierSince = now
    } else if (tier === 1 && avg > 33) {
      tier = 0
      bloom.enabled = false
      tierSince = now
    }
  }

  let skip = false
  function loop(now) {
    if (!alive) return
    raf = requestAnimationFrame(loop)
    if (!visible || document.hidden) return
    // 侧栏打开时降到 30fps
    if (document.body.classList.contains('side-open') && (skip = !skip)) return
    const spent = now - last
    render(now)
    if (++frames > 20) downgrade(now, spent)
  }
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
  io.observe(box)
  const ro = new ResizeObserver(resize)
  ro.observe(box)

  doResize()
  applyRig()
  // 第一次打开首页：源石生长入场；之后换页回来直接就位
  if (fresh && sel < 0 && !played && !still) entry = clock()
  played = true
  {
    // 弹簧初值：入场时卫星都在源石里；否则直接在目标上
    const now = clock()
    const lay = sel >= 0 ? focusLayout() : null
    const depth = camera.position.distanceTo(rig.target)
    if (lay) coreSpring.snap(worldAt(lay.core[0], lay.core[1], depth * 1.15, tmp))
    coreSize.snap(entry !== null ? 0.35 * CORE_K : lay ? 0.45 : CORE_K)
    sats.forEach((s, i) => {
      if (entry !== null) { s.pos.snap(coreSpring.p); s.size.snap(0.05) } else {
        if (lay) worldAt(...lay.sat(i), depth, s.base); else s.base.copy(satPos[i])
        s.pos.snap(s.base)
        s.size.snap(lay ? (i === sel ? 1.1 : 0.6) : 1)
        s.fade.snap(lay && i !== sel ? 0.6 : 1)
        s.release = now - 5000
      }
    })
    if (sel >= 0) { buildFan(now - 5000) }
  }
  if (MANUAL) {
    window.__arkScene = scene
    window.__arkStep = (ms = 1000 / 30) => {
      manualNow += ms
      window.__arkFrameDone = false
      // 网页里的 CSS 动画和过渡也跟着同一个手动时钟走，录出来才对得上
      if (document.getAnimations) {
        for (const an of document.getAnimations()) {
          if (!an.__ark) { an.__ark = true; an.pause(); an.currentTime = 0 } else an.currentTime = (an.currentTime || 0) + ms
        }
      }
      if (alive) render(clock())
      window.__arkFrameDone = true
    }
    render(clock())
  } else if (still) render()
  else raf = requestAnimationFrame(loop)

  return {
    select(i) {
      if (i >= 0) sats[i].pulse = clock()
      if (i !== sel) transT = clock()
      sel = i
      buildFan(clock())
      touch()
      if (still || MANUAL) render()
    },
    redraw() { if (still || MANUAL) render() },
    destroy() {
      alive = false
      cancelAnimationFrame(raf)
      clearTimeout(resizeTimer)
      lastRig = { ...rig, target: rig.target.clone() }
      ro.disconnect()
      io.disconnect()
      box.removeEventListener('pointerover', onRowHover)
      tagLayer.remove()
      svg.remove()
      flares.remove()
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose()
        if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose() }
      })
      env.tex.dispose()
      env.gen.dispose()
      composer.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

window.ArkStar3D = { supported, mount }
