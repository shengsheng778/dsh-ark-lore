/*
 * 首页「神经星图」的 WebGL / three.js 版。美术规格见 .claude/skills/ark-lore-art-direction/SKILL.md。
 * 这是源码；网页里内嵌的是打包后的 网页/star3d.js。改完重新打包：
 *   npm i --no-save three@0.187.0 esbuild && node 脚本/build-star3d.mjs
 * 打包产物挂到 window.ArkStar3D = { supported(), mount(box, opts) }，接口和 2D 备用版 window.ArkNeural 一样。
 * 浏览器建不出 WebGL2 时 supported() 返回 false，网页那边换成 2D 画布版（网页/neural2d.js），版式相同。
 *
 * 构图照首页版式定稿（深灰底、毛玻璃卡片、香槟金点缀）：
 *   总览：中间一簇黑源石（橙色裂纹、底下一团橙光），六个分类是玻璃泡、里面封着发光的至纯源石，
 *         泡摆在源石外的一圈倾斜椭圆上（上远下近，是真的有纵深），背后是一张由真实条目织成的立体光点网。
 *   选中分类：源石退到左边，分类排成一列，选中的那颗变大；右边扇出条目，点条目右侧滑出详情栏。
 * 卡片、条目、详情栏都是 app 生成的 DOM，这里每帧把它们摆到 3D 物体投影出来的位置上。
 * 总览里可以拖动转整个场景（松手几秒后慢慢回正）、滚轮或双指缩放；选中分类后视角固定。
 *
 * 录动效：网址带 ?clock=manual 时时钟不走，window.__arkStep(ms) 推一帧并同步画完，
 * 画完 window.__arkFrameDone = true；第一帧画完 window.__arkReady = true。
 */
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'

const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const reduced = () => Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)

// 所有动画读同一个时钟。?clock=manual 时由 __arkStep 推着走
const MANUAL = typeof location !== 'undefined' && /[?&]clock=manual\b/.test(location.search)
let manualNow = 1000
const clock = () => (MANUAL ? manualNow : performance.now())

const BG = '#0b0c0c'
const ACCENT = new THREE.Color('#FF5A1F')
let played = false // 开场只在第一次进首页时放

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
    color: '#FF9A50', emissive: new THREE.Color('#FF6420'), emissiveIntensity: 2.2, roughness: 0.14, metalness: 0,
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

// ---------- 新场景用的着色器 ----------
// 背景：深灰底 + 跟着源石走的一团灰雾 + 四角压暗 + 细颗粒（对应版式里那层径向灰光）
const HAZE = {
  uniforms: {
    tDiffuse: { value: null }, uSeed: { value: 0 }, uGrain: { value: 0.022 }, uCenter: { value: new THREE.Vector2(0.52, 0.5) },
    uAspect: { value: 1.6 }, uLift: { value: new THREE.Vector3(0.016, 0.0165, 0.016) }, uSpread: { value: 0.55 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uSeed; uniform float uGrain; uniform vec2 uCenter; uniform float uAspect; uniform vec3 uLift; uniform float uSpread; varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = (vUv - uCenter) * vec2(uAspect * 0.62, 1.0);
      c.rgb += uLift * exp(-dot(d, d) / (uSpread * uSpread) * 2.2);
      vec2 v = (vUv - 0.5) * vec2(1.0, 0.92);
      c.rgb *= clamp(1.0 - dot(v, v) * 1.25, 0.0, 1.0);
      float n = fract(sin(dot(vUv * vec2(1123.1, 817.7) + uSeed * 91.0, vec2(12.9898, 78.233))) * 43758.5453);
      c.rgb += (n - 0.5) * uGrain * 0.12;
      gl_FragColor = c;
    }`,
}

// 条目网的光点：实心小圆 + 中心一点白 + 一圈同色柔光。size 是圆的半径（CSS 像素）
// cat 是所属分类：悬停某个分类时那一簇亮、变大，其余压暗
function dotMaterial(pr) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uReveal: { value: 99 }, uHot: { value: -1 }, uAlpha: { value: 1 }, uPR: { value: pr }, uTime: { value: 0 } },
    vertexShader: `
      attribute vec3 tint; attribute float delay; attribute float cat; attribute float size;
      uniform float uReveal; uniform float uHot; uniform float uAlpha; uniform float uPR; uniform float uTime;
      varying vec3 vColor; varying float vA;
      void main() {
        float r = clamp((uReveal - delay) / 0.6, 0.0, 1.0);
        float on = uHot < -0.5 ? 1.0 : (abs(cat - uHot) < 0.5 ? 1.0 : 0.0);
        float k = uHot < -0.5 ? 1.0 : mix(0.22, 1.35, on);
        vColor = tint;
        vA = r * uAlpha * (uHot < -0.5 ? 1.0 : mix(0.22, 1.0, on));
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size * 7.0 * k * (0.5 + 0.5 * r) * (16.0 / -mv.z) * uPR;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vColor; varying float vA;
      void main() {
        float q = length(gl_PointCoord - 0.5) * 7.0;
        float body = smoothstep(1.05, 0.8, q);
        float hi = smoothstep(0.75, 0.0, length(gl_PointCoord - 0.5 + vec2(0.05, 0.05)) * 7.0);
        float glow = exp(-q * q * 0.18) * 0.32;
        vec3 col = mix(vColor * 0.75, vec3(1.0), hi * 0.8) * body + vColor * glow;
        float a = max(body, glow) * vA;
        gl_FragColor = vec4(col * vA, a);
      }`,
  })
}
// 网里的线：tint 里已经乘好了亮度（金线亮一点、灰线淡一点）
function strandMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uReveal: { value: 99 }, uHot: { value: -1 }, uAlpha: { value: 1 } },
    vertexShader: `
      attribute vec3 tint; attribute float delay; attribute float cat;
      uniform float uReveal; uniform float uHot; uniform float uAlpha;
      varying vec3 vColor;
      void main() {
        float r = clamp((uReveal - delay) / 0.6, 0.0, 1.0);
        float k = uHot < -0.5 ? 1.0 : (abs(cat - uHot) < 0.5 ? 2.2 : 0.25);
        vColor = tint * r * uAlpha * k;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: 'varying vec3 vColor; void main(){ gl_FragColor = vec4(vColor, 1.0); }',
  })
}
// 会动的小光点（连线上跑的光、源石周围飘的光尘）：位置和亮度每帧在 CPU 上算
function sparkMaterial(pr) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uPR: { value: pr } },
    vertexShader: `
      attribute vec3 tint; attribute float amp; attribute float size; uniform float uPR;
      varying vec3 vColor; varying float vA;
      void main() {
        vColor = tint; vA = amp;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size * (16.0 / -mv.z) * uPR;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vColor; varying float vA;
      void main() {
        float q = length(gl_PointCoord - 0.5) * 2.0;
        float a = exp(-q * q * 4.5) * (1.0 - q * q) * vA;
        if (q > 1.0) discard;
        gl_FragColor = vec4(mix(vColor, vec3(1.0), exp(-q * q * 30.0) * 0.7) * a, a);
      }`,
  })
}
function sparks(count, pr) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3))
  g.setAttribute('tint', new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3))
  g.setAttribute('amp', new THREE.Float32BufferAttribute(new Float32Array(count), 1))
  g.setAttribute('size', new THREE.Float32BufferAttribute(new Float32Array(count).fill(10), 1))
  const p = new THREE.Points(g, sparkMaterial(pr))
  p.frustumCulled = false
  return p
}
// 玻璃泡的边：掠射角才亮的一圈分类色（菲涅耳），让泡在暗底上有轮廓
function rimMaterial(color) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uColor: { value: new THREE.Color(color) }, uAmt: { value: 0.6 } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uColor; uniform float uAmt; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0), 2.4); gl_FragColor = vec4(uColor * f * uAmt, f * uAmt); }',
  })
}

// 源石到分类的丝：一条始终朝着镜头的窄带，中间一根亮芯、两边柔光（一整条网格，不会在接缝处叠出亮点）
function ribbonMaterial(color) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uColor: { value: new THREE.Color(color) }, uAlpha: { value: 0 }, uGlow: { value: 0.3 } },
    vertexShader: 'attribute float side; varying float vS; void main(){ vS = side; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uColor; uniform float uAlpha; uniform float uGlow; varying float vS; void main(){ float d = abs(vS); float core = smoothstep(0.22, 0.06, d); float glow = exp(-d * d * 5.0) * uGlow; vec3 c = uColor * glow + mix(uColor, vec3(1.0), 0.12) * core * 0.6; gl_FragColor = vec4(c * uAlpha, (core + glow) * uAlpha); }',
  })
}
function ribbon(seg, color) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((seg + 1) * 6), 3))
  g.setAttribute('side', new THREE.Float32BufferAttribute(Array.from({ length: (seg + 1) * 2 }, (_, i) => (i % 2 ? 1 : -1)), 1))
  const idx = []
  for (let k = 0; k < seg; k++) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
  g.setIndex(idx)
  const m = new THREE.Mesh(g, ribbonMaterial(color))
  m.frustumCulled = false
  return m
}

const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const NS = 'http://www.w3.org/2000/svg'
const svgEl = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs || {}) e.setAttribute(k, attrs[k]); return e }
const bez = (a, b, c, d, u) => { const m = 1 - u; return m * m * m * a + 3 * m * m * u * b + 3 * m * u * u * c + u * u * u * d }
// 屏幕空间的临界阻尼弹簧（像素）；帧间隔大时拆成小步，免得卡顿后炸开
const sp = (x) => ({ x, v: 0 })
const SAT_BOX = 160 // .nx-sat 按钮的 CSS 边长，实际大小靠 scale

/**
 * 每一层的目标位置（CSS 像素）。L：当前状态；t：秒。
 * orb：源石中心和尺寸 s（晶体约高 0.5s）；sat[i]：玻璃泡中心、尺寸 s（泡半径 0.34s）、透明度、卡片透明度、纵深 z（-1 远 … 1 近）；
 * net：条目网的中心和半径；fan：条目列。
 */
// 总览时六颗原石不排成规整的一圈：每颗自己偏一点角度、远近不一样、前后也错开（z>0 在前、更大）
const SCATTER = {
  person: { da: 12, k: 0.8, z: -0.55 },
  event: { da: -8, k: 1.08, z: 0.75 },
  concept: { da: 12, k: 0.72, z: -0.35 },
  faction: { da: 6, k: 0.8, z: 0.45 },
  meme: { da: 12, k: 0.76, z: -0.85 },
  story: { da: -6, k: 0.95, z: 0.25 },
}
function plan(L, t) {
  const W = L.w
  const H = L.h
  const narrow = W < 760
  const swim = L.still ? 0 : 1
  const n = L.nodes.length
  const out = { orb: null, sat: [], fan: null, net: null }
  if (L.sel < 0) {
    const s = narrow ? clamp(W * 0.46, 150, 230) : clamp(Math.min(W, H) * 0.42, 230, 380)
    const cx = narrow ? W / 2 : W * 0.52
    const cy = narrow ? H * 0.47 : H * 0.5
    const rx = narrow ? W * 0.36 : Math.min(W * 0.35, 520)
    const ry = narrow ? H * 0.22 : Math.min(H * 0.33, 270)
    out.orb = { x: cx, y: cy, s }
    out.net = { rx, ry }
    L.nodes.forEach((m, i) => {
      const sc = SCATTER[m.key] || { da: 0, k: 1, z: 0 }
      const a = (m.angle + sc.da + swim * 6 * Math.sin(t * 0.17 + i * 1.7)) * Math.PI / 180
      const k = sc.k * (1 + swim * 0.04 * Math.sin(t * 0.23 + i))
      const base = narrow ? 66 : clamp(W * 0.075, 92, 122)
      out.sat[i] = { x: cx + Math.cos(a) * rx * k, y: Math.min(H * 0.66, cy + Math.sin(a) * ry * k) + swim * 8 * Math.sin(t * 0.9 + i * 2.1), s: base * (1 + 0.16 * sc.z), o: 1, lo: 1, z: clamp(Math.sin(a) * 0.5 + sc.z * 0.8, -1, 1) }
    })
    return out
  }
  if (narrow) {
    out.orb = { x: 34, y: 58, s: 74 }
    out.net = { rx: W * 0.3, ry: H * 0.14 }
    const step = (W - 112) / Math.max(1, n - 1)
    L.nodes.forEach((m, i) => {
      const on = i === L.sel
      out.sat[i] = { x: 86 + i * step, y: 58 + swim * 3 * Math.sin(t * 0.9 + i * 2), s: on ? 60 : 42, o: on ? 1 : 0.5, lo: 0, z: 0 }
    })
    out.fan = { x: 30, y0: 150, gap: 50, ox: 86 + L.sel * step, oy: 88 }
    return out
  }
  const ox = Math.max(96, W * 0.07)
  const cy = H * 0.5
  out.orb = { x: ox, y: cy, s: 168 }
  out.net = { rx: W * 0.16, ry: H * 0.3 }
  // 分类列：选中的排在正中、往右挪一点、放大；其余按原来顺序排在上下
  const colX = ox + 138
  const gap = Math.min(106, (H - 100) / n)
  const mid = Math.floor((n - 1) / 2)
  const rest = L.nodes.map((_, i) => i).filter((i) => i !== L.sel)
  const order = [...rest.slice(0, mid), L.sel, ...rest.slice(mid)]
  L.nodes.forEach((m, i) => {
    const on = i === L.sel
    out.sat[i] = { x: colX + (on ? 14 : 0), y: cy + (order.indexOf(i) - mid) * gap + swim * 4 * Math.sin(t * 0.9 + i * 2), s: on ? 104 : 62, o: on ? 1 : 0.55, lo: on ? 1 : 0.62, z: 0 }
  })
  // 条目列以右边详情栏为基准排在它左边：开不开详情都在同一处，栏滑进来时触须不跳
  const panelW = clamp(W * 0.32, 380, 460)
  const panelLeft = W - panelW - 24
  const cnt = L.items.length
  const span = Math.min(H - 170, Math.max(0, cnt - 1) * 48)
  const lab = L.lab[L.sel] || { w: 150 }
  const from = colX + 14 + 52 + 8 + lab.w
  out.fan = { x: clamp(panelLeft - 320, from + 80, Math.max(from + 80, panelLeft - 300)), y0: cy - span / 2 - 14, gap: cnt > 1 ? span / (cnt - 1) : 0 }
  return out
}

/**
 * box 是 app 生成的 section.nx：里面有 .nx-threads（SVG）、.nx-sat（分类的点击区）、.nx-label（分类卡片）、
 * #star-fan 里的 .nx-item 和 .nx-pager、#nx-panel 详情栏。opts：{ nodes, sel, net: { nodes, links } }。
 * 返回 { select(i), setNote(on, id), sync(), capacity(), redraw(), destroy() }，和 2D 版一样。
 */
function mount(box, opts) {
  const nodes = opts.nodes
  const n = nodes.length
  const still = reduced()
  const L = { w: box.clientWidth || 1200, h: box.clientHeight || 760, sel: opts.sel == null ? -1 : opts.sel, note: false, active: '', hover: -1, still, nodes, items: [], lab: [] }
  const first = !played && !still && L.sel < 0
  played = true

  const cv = document.createElement('canvas')
  cv.className = 'nx-gl'
  cv.setAttribute('aria-hidden', 'true')
  box.prepend(cv)
  const tagLayer = document.createElement('div')
  tagLayer.className = 'nx-tags'
  tagLayer.setAttribute('aria-hidden', 'true')
  cv.after(tagLayer)
  const svg = box.querySelector('.nx-threads')
  const satEls = [...box.querySelectorAll('.nx-sat')]
  const labEls = [...box.querySelectorAll('.nx-label')]

  // 档位：高 = 桌面细指针宽屏（真玻璃透射）；中 = 手机平板（假玻璃）。跑不动再往下降，只降不升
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
  const env = makeEnv(renderer)
  scene.environment = env.tex
  scene.environmentIntensity = 0.55
  // 镜头固定在正前方；转动是整个场景（rig）绕源石转，缩放是 rig 整体放大，所以版式的像素坐标始终对得上
  const FOV = 30
  const CAM_Z = 16
  const camera = new THREE.PerspectiveCamera(FOV, L.w / L.h, 0.1, 100)
  camera.position.set(0, 0, CAM_Z)
  const key = new THREE.DirectionalLight('#E6ECF5', 2.4)
  key.position.set(-4, 6, 6)
  const rim = new THREE.DirectionalLight('#C9CED6', 1.2)
  rim.position.set(4, 1, -6)
  scene.add(key, rim)

  const rig = new THREE.Group()
  scene.add(rig)

  // ---------- 源石：黑曜石晶簇，棱上橙色裂纹，下面托一团橙光，外面一层银灰雾 ----------
  const coreRig = new THREE.Group()
  rig.add(coreRig)
  const core = cluster(rng(11), { count: 14, size: 1, veins: 0.45, glow: 3 })
  core.position.y = -1.05
  coreRig.add(core)
  const fire = new THREE.PointLight('#FF6A2A', 5, 4, 2)
  fire.position.set(0, -0.6, 0.4)
  coreRig.add(fire)
  const glowSprite = (rgb, k, opacity, order = -1) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(rgb, k), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity }))
    s.renderOrder = order
    return s
  }
  const ember = glowSprite([255, 128, 52], 3.2, 0.5)
  ember.position.set(0, -0.55, -0.4)
  ember.scale.setScalar(4.2)
  const emberHot = glowSprite([255, 214, 160], 5, 0.35)
  emberHot.position.set(0, -0.75, 0.2)
  emberHot.scale.setScalar(1.6)
  const mist = glowSprite([196, 197, 193], 2.1, 0.13, -2)
  mist.scale.setScalar(8.5)
  coreRig.add(mist, ember, emberHot)
  const veins = []
  core.traverse((o) => { if (o.isLineSegments) veins.push(o.material) })

  // 源石周围飘的光尘：从源石边上往外慢慢飘远，亮起再熄掉；金、银、暖白几种颜色
  const MOTES = 90
  const motes = Array.from({ length: MOTES }, (_, i) => ({ a: i * 2.39996, v: 0.035 + ((i * 37) % 100) / 100 * 0.06, o: (i * 0.618034) % 1, w: (i % 2 ? 1 : -1) * (0.15 + (i % 7) * 0.05), z: ((i * 0.381966) % 1 - 0.5) * 1.6, s: 0.7 + (i % 5) * 0.32, b: 0.45 + (i % 3) * 0.25, c: [[236, 236, 232], [230, 207, 152], [200, 205, 210], [255, 196, 150]][i % 4].map((x) => x / 255) }))
  const dust = sparks(MOTES, pr)
  motes.forEach((m, i) => { dust.geometry.attributes.tint.setXYZ(i, ...m.c); dust.geometry.attributes.size.setX(i, m.s * 9) })
  rig.add(dust)

  // ---------- 分类：玻璃泡（分类色的边和光晕）+ 里面一颗至纯源石 + 三颗绕着转的小光点 ----------
  const glassGeo = new THREE.SphereGeometry(1, 48, 24)
  const arcGeo = new THREE.RingGeometry(0.76, 0.81, 24, 1, 1.94, 0.7)
  const glassMat = (color) => new THREE.MeshPhysicalMaterial({
    transmission: 1, thickness: 0.6, ior: 1.4, roughness: 0.05, clearcoat: 0, specularIntensity: 0.25,
    attenuationColor: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.35), attenuationDistance: 2.6, envMapIntensity: 0.7,
  })
  const sats = nodes.map((m, i) => {
    const color = m.color || '#d8d9d6'
    const rgb = rgbOf(color)
    const g = new THREE.Group()
    const glass = new THREE.Mesh(glassGeo, glassMat(color))
    const rimMesh = new THREE.Mesh(glassGeo, rimMaterial(color))
    rimMesh.scale.setScalar(1.005)
    const gem = pureGem(rng(40 + i * 7), 0.92)
    gem.position.y = -0.06
    gem.userData.coreGlow.scale.setScalar(2.3)
    // 玻璃里一层淡淡的分类色（光从泡里透出来），和泡外的光晕
    const fill = glowSprite(rgb, 1.6, 0.1, 19)
    fill.material.depthTest = false
    fill.scale.setScalar(2.1)
    const aura = glowSprite(rgb, 2.4, 0.3)
    aura.scale.setScalar(4.4)
    // 左上一道白色高光弧（玻璃的反光），始终朝着镜头
    const arc = new THREE.Mesh(arcGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1), transparent: true, opacity: 0.7, depthWrite: false, toneMapped: false }))
    arc.position.z = 0.0
    arc.renderOrder = 21
    arc.material.depthTest = false
    // 三颗小光点在泡外一圈倾斜的轨道上转，转到泡后面会被挡住
    const orbit = new THREE.Group()
    orbit.rotation.x = 1.18
    const dots = [0, 1, 2].map(() => { const d = glowSprite([255, 236, 210], 3.5, 0.9, 2); d.scale.setScalar(0.32); orbit.add(d); return d })
    g.add(aura, gem, glass, rimMesh, fill, arc, orbit)
    rig.add(g)
    return { g, glass, rimMesh, gem, fill, aura, arc, orbit, dots, color, local: new THREE.Vector3(), r: 0.5, scr: { x: 0, y: 0, s: 0 }, st: null }
  })
  function cheapGlass() {
    for (const s of sats) {
      Object.assign(s.glass.material, { transmission: 0, transparent: true, opacity: 0.18, envMapIntensity: 0.9 })
      s.glass.material.needsUpdate = true
    }
  }
  if (tier < 2) cheapGlass()

  // ---------- 源石到分类的丝（分类色的窄带），每根丝上三颗来回跑的光 ----------
  const SEG = 40
  const curvePts = Array.from({ length: SEG + 1 }, () => new THREE.Vector3())
  const threads = sats.map((s) => {
    const mesh = ribbon(SEG, s.color)
    rig.add(mesh)
    return { mesh, p: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] }
  })
  const runners = sparks(n * 3, pr)
  rig.add(runners)
  for (let i = 0; i < n * 3; i++) {
    const inbound = i % 3 === 2
    runners.geometry.attributes.tint.setXYZ(i, ...(inbound ? [1, 0.7, 0.54] : [0.93, 0.83, 0.62]))
    runners.geometry.attributes.size.setX(i, inbound ? 20 : 24)
  }
  const viewLocal = new THREE.Vector3()
  const tan = new THREE.Vector3()
  const side = new THREE.Vector3()
  // 把 curvePts 写成一条朝着镜头、半宽 hw 的带子
  function writeRibbon(mesh, hw) {
    const pos = mesh.geometry.attributes.position
    for (let k = 0; k <= SEG; k++) {
      tan.subVectors(curvePts[Math.min(SEG, k + 1)], curvePts[Math.max(0, k - 1)])
      side.crossVectors(tan, viewLocal).normalize().multiplyScalar(hw)
      const c = curvePts[k]
      pos.setXYZ(k * 2, c.x - side.x, c.y - side.y, c.z - side.z)
      pos.setXYZ(k * 2 + 1, c.x + side.x, c.y + side.y, c.z + side.z)
    }
    pos.needsUpdate = true
  }

  // ---------- 条目网：每个条目一个光点，位置跟着它所属分类的方向往外散；同场事件连金色弧线，所属关系连灰线 ----------
  // 坐标是单位空间（x、y 是相对网半径的比例，z 是纵深），整组按当前网的半径缩放
  const netNodes = (opts.net && opts.net.nodes) || []
  const netLinks = ((opts.net && opts.net.links) || []).filter(([a, b]) => netNodes[a] && netNodes[b])
  const net = new THREE.Group()
  rig.add(net)
  const nr = rng(97)
  const gz = () => (nr() + nr() + nr() - 1.5) / 1.5
  const P = netNodes.map((p) => {
    const a = ((nodes[p.c] ? nodes[p.c].angle : 0) + p.a) * Math.PI / 180
    const ph = nr() * 6.283
    return { ...p, x: Math.cos(a) * p.d, y: -Math.sin(a) * p.d, z: gz() * 0.55 + Math.sin(a) * 0.25, ph, delay: p.d * 0.5 + (ph / 6.283) * 0.3, rgb: rgbOf((nodes[p.c] && nodes[p.c].color) || '#d8d9d6').map((x) => x / 255) }
  })
  const dotMat = dotMaterial(pr)
  {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(P.flatMap((p) => [p.x, p.y, p.z]), 3))
    g.setAttribute('tint', new THREE.Float32BufferAttribute(P.flatMap((p) => p.rgb), 3))
    g.setAttribute('delay', new THREE.Float32BufferAttribute(P.map((p) => p.delay), 1))
    g.setAttribute('cat', new THREE.Float32BufferAttribute(P.map((p) => p.c), 1))
    g.setAttribute('size', new THREE.Float32BufferAttribute(P.map((p) => p.r), 1))
    const pts = new THREE.Points(g, dotMat)
    pts.frustumCulled = false
    net.add(pts)
  }
  const strandMat = strandMaterial()
  const goldArcs = []
  {
    const pos = []
    const tint = []
    const delay = []
    const cat = []
    const GOLD = [236 / 255, 206 / 255, 146 / 255]
    const GRAY = [205 / 255, 208 / 255, 204 / 255]
    for (const [ia, ib, gold] of netLinks) {
      const a = P[ia]
      const b = P[ib]
      const c = a.c === b.c ? a.c : -9
      const d = Math.max(a.delay, b.delay)
      const col = (gold ? GOLD : GRAY).map((x) => x * (gold ? 0.07 : 0.032))
      if (!gold) {
        pos.push(a.x, a.y, a.z, b.x, b.y, b.z)
        for (let k = 0; k < 2; k++) { tint.push(...col); delay.push(d); cat.push(c) }
        continue
      }
      // 金线：在两点连线的中垂方向弯一点，再往镜头方向拱起一点
      const mid = new THREE.Vector3((a.x + b.x) / 2 + (a.y - b.y) * 0.12, (a.y + b.y) / 2 - (b.x - a.x) * 0.12, (a.z + b.z) / 2 + 0.12)
      const q = new THREE.QuadraticBezierCurve3(new THREE.Vector3(a.x, a.y, a.z), mid, new THREE.Vector3(b.x, b.y, b.z))
      goldArcs.push({ q, c, seed: (goldArcs.length * 7919 % 997) / 997, delay: d })
      const pts = q.getPoints(10)
      for (let k = 0; k < 10; k++) {
        pos.push(pts[k].x, pts[k].y, pts[k].z, pts[k + 1].x, pts[k + 1].y, pts[k + 1].z)
        for (let j = 0; j < 2; j++) { tint.push(...col); delay.push(d); cat.push(c) }
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 3))
    g.setAttribute('delay', new THREE.Float32BufferAttribute(delay, 1))
    g.setAttribute('cat', new THREE.Float32BufferAttribute(cat, 1))
    const lines = new THREE.LineSegments(g, strandMat)
    lines.frustumCulled = false
    net.add(lines)
  }
  const goldRun = sparks(goldArcs.length, pr)
  goldArcs.forEach((k, i) => { goldRun.geometry.attributes.tint.setXYZ(i, 0.93, 0.81, 0.57); goldRun.geometry.attributes.size.setX(i, 14) })
  net.add(goldRun)
  // 网上的名字（DOM）：总览里每类前两个常驻，悬停某个分类时换成那一类带名字的
  const tags = P.map((p, i) => {
    if (!p.label) return null
    const el = document.createElement('span')
    el.textContent = p.label
    tagLayer.append(el)
    return { el, i, shown: -1 }
  }).filter(Boolean)

  // ---------- 后期：渲染 → 辉光 → 背景灰雾、暗角、颗粒 → 输出 ----------
  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.5, 0.88)
  composer.addPass(bloom)
  const haze = new ShaderPass(HAZE)
  composer.addPass(haze)
  composer.addPass(new OutputPass())

  // ---------- 屏幕像素 ↔ 世界坐标 ----------
  const tanH = Math.tan((FOV / 2) * Math.PI / 180)
  const pxAt = (z) => (2 * (CAM_Z - z) * tanH) / L.h // 离镜头 CAM_Z - z 处，一个 CSS 像素有多长
  const toWorld = (x, y, z, out) => { const k = pxAt(z); return out.set((x - L.w / 2) * k, -(y - L.h / 2) * k, z) }
  const proj = new THREE.Vector3()
  const toScreen = (v) => { proj.copy(v).project(camera); return { x: (proj.x + 1) / 2 * L.w, y: (1 - proj.y) / 2 * L.h, z: v.z } }

  // ---------- 动画状态（像素空间的弹簧，和 2D 版一套节奏） ----------
  const S = {
    orb: { x: sp(L.w * 0.52), y: sp(L.h * 0.5), s: sp(120), o: sp(0) },
    net: { rx: sp(10), ry: sp(10), a: sp(0) },
    dust: sp(0.3),
    sat: nodes.map(() => ({ x: sp(L.w * 0.52), y: sp(L.h * 0.5), s: sp(20), o: sp(0), lo: sp(0), z: sp(0) })),
    hub: sp(L.sel < 0 ? 1 : 0),
  }
  let t0 = clock()
  if (!first) t0 -= 8000
  let lastT = clock()
  let time = 0
  let items = []
  let fanStart = clock()

  // 条目列的触须（SVG，连着 DOM 卡片和条目，留在 2D 层）
  svg.replaceChildren()
  const defs = svgEl('defs')
  defs.innerHTML = '<radialGradient id="nx3-p-out"><stop offset="0" stop-color="#fffaf0"/><stop offset=".4" stop-color="#ecd39e"/><stop offset="1" stop-color="#ecd39e" stop-opacity="0"/></radialGradient>'
    + '<radialGradient id="nx3-p-in"><stop offset="0" stop-color="#ffffff"/><stop offset=".4" stop-color="#ffb48a"/><stop offset="1" stop-color="#ffb48a" stop-opacity="0"/></radialGradient>'
  svg.append(defs)
  const fanG = svgEl('g')
  svg.append(fanG)

  function measure() { L.lab = labEls.map((e) => ({ w: e.offsetWidth, h: e.offsetHeight })) }
  function applyStage() {
    box.dataset.stage = L.sel < 0 ? 'hub' : L.note ? 'note' : 'module'
    labEls.forEach((e, i) => { e.classList.toggle('nx-side', L.sel >= 0); e.classList.toggle('on', i === L.sel) })
    satEls.forEach((e, i) => e.classList.toggle('on', i === L.sel))
    measure()
  }
  function sync() {
    fanG.replaceChildren()
    items = [...box.querySelectorAll('.nx-item')].map((e) => {
      const g = svgEl('g', { style: `color:${e.style.getPropertyValue('--kc') || '#d8d9d6'}` })
      const path = svgEl('path', { class: 'nx-fan-th' })
      g.append(path)
      const pulses = [0, 1].map((k) => { const c = svgEl('circle', { r: k ? 3.2 : 4.2, fill: `url(#nx3-p-${k ? 'in' : 'out'})` }); g.append(c); return c })
      fanG.append(g)
      return { el: e, id: e.dataset.item, st: null, path, pulses }
    })
    L.items = items
    fanStart = clock()
  }

  // ---------- 拖动转场景、滚轮 / 双指缩放（只在总览） ----------
  const view = { yaw: 0, pitch: 0, vy: 0, vp: 0, zoom: 1, zoomNow: 1, lastTouch: -1e9, drag: null }
  const ZOOM_MIN = 0.72
  const ZOOM_MAX = 1.6
  const fingers = new Map()
  let pinch = 0
  const onScene = (e) => e.target === cv || e.target === box || e.target === tagLayer
  const gap = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y) }
  function zoomBy(k) {
    if (L.sel >= 0) return
    view.zoom = clamp(view.zoom * k, ZOOM_MIN, ZOOM_MAX)
    view.lastTouch = clock()
  }
  const onDown = (e) => {
    if (!onScene(e) || L.sel >= 0) return
    if (e.pointerType === 'touch') fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (fingers.size === 2) { pinch = gap(); view.drag = null; return }
    view.drag = { x: e.clientX, y: e.clientY, id: e.pointerId }
    view.vy = view.vp = 0
    view.lastTouch = clock()
    try { box.setPointerCapture(e.pointerId) } catch (_) { /* 有的浏览器在合成事件上会拒绝 */ }
    box.classList.add('dragging')
  }
  const onMove = (e) => {
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (fingers.size === 2) { const g = gap(); if (pinch > 0 && g > 0) zoomBy(g / pinch); pinch = g; return }
    const d = view.drag
    if (!d || d.id !== e.pointerId || L.sel >= 0) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    d.x = e.clientX
    d.y = e.clientY
    view.vy = dx * 0.006
    view.vp = dy * 0.004
    view.yaw += view.vy
    view.pitch = clamp(view.pitch + view.vp, -0.6, 0.6)
    view.lastTouch = clock()
  }
  const onUp = (e) => {
    fingers.delete(e.pointerId)
    if (fingers.size < 2) pinch = 0
    if (view.drag && view.drag.id === e.pointerId) view.drag = null
    box.classList.remove('dragging')
  }
  const onWheel = (e) => {
    if (L.sel >= 0 || !onScene(e)) return
    e.preventDefault()
    zoomBy(Math.exp(-e.deltaY * 0.0012))
  }
  const onOver = (e) => { const h = e.target.closest && e.target.closest('[data-sat]'); L.hover = h && h.dataset.sat !== '-1' ? Number(h.dataset.sat) : -1 }
  const onLeave = () => { L.hover = -1 }
  box.addEventListener('pointerdown', onDown)
  box.addEventListener('pointermove', onMove)
  box.addEventListener('pointerup', onUp)
  box.addEventListener('pointercancel', onUp)
  box.addEventListener('wheel', onWheel, { passive: false })
  box.addEventListener('pointerover', onOver)
  box.addEventListener('pointerleave', onLeave)

  // ---------- 每一帧 ----------
  const follow = (s, target, dt, k = 62) => {
    if (still) { s.x = target; s.v = 0; return target }
    const c = 2 * Math.sqrt(k)
    const steps = Math.max(1, Math.ceil(dt * 60))
    const h = dt / steps
    for (let i = 0; i < steps; i++) { s.v += (-k * (s.x - target) - c * s.v) * h; s.x += s.v * h }
    return s.x
  }
  const tmp = new THREE.Vector3()
  const tmp2 = new THREE.Vector3()
  const corePos = new THREE.Vector3()
  const inv = new THREE.Quaternion()
  const perp = new THREE.Vector3()
  const dir = new THREE.Vector3()
  const ZFRONT = new THREE.Vector3(0, 0, 1)
  let alive = true
  let raf = 0
  let visible = true
  let perf = { n: 0, sum: 0 }

  function frame(now) {
    const dt = clamp((now - lastT) / 1000, 0, 0.25)
    lastT = Math.max(lastT, now)
    if (!still) time += dt
    const t = time
    const since = (now - t0) / 1000
    const T = plan(L, t)
    const hubMode = L.sel < 0
    const intro = hubMode && !still && since < 3.2
    const narrow = L.w < 760
    const hub = follow(S.hub, hubMode ? 1 : 0, dt, 30)

    // 视角：松手后惯性慢慢停；总览里闲置 4.5 秒、或进了分类，就慢慢转回正面
    if (!view.drag) {
      view.yaw += view.vy; view.pitch = clamp(view.pitch + view.vp, -0.6, 0.6)
      const f = Math.exp(-dt * 4)
      view.vy *= f; view.vp *= f
      if (!hubMode || now - view.lastTouch > 4500) {
        const home = Math.round(view.yaw / (Math.PI * 2)) * Math.PI * 2
        const k = 1 - Math.exp(-dt * (hubMode ? 1.2 : 4))
        view.yaw += (home - view.yaw) * k
        view.pitch += (0 - view.pitch) * k
      }
    }
    if (!hubMode) view.zoom = 1
    view.zoomNow += (view.zoom - view.zoomNow) * (1 - Math.exp(-dt * 10))
    const sway = still ? 0 : hub
    rig.rotation.set(view.pitch + sway * 0.035 * Math.sin(t * 0.09), view.yaw + sway * 0.07 * Math.sin(t * 0.12), 0, 'YXZ')
    rig.scale.setScalar(view.zoomNow)

    // 源石
    const ox = follow(S.orb.x, T.orb.x, dt)
    const oy = follow(S.orb.y, T.orb.y, dt)
    const os = follow(S.orb.s, intro && since < 0.15 ? T.orb.s * 0.35 : T.orb.s, dt, 40)
    const oo = clamp(follow(S.orb.o, intro && since < 0.1 ? 0 : 1, dt, 30), 0, 1)
    const px0 = pxAt(0)
    toWorld(ox, oy, 0, corePos)
    rig.position.copy(corePos)
    const coreK = (os * 0.5 * px0) / 2.6
    coreRig.scale.setScalar(coreK * Math.max(0.001, oo))
    core.rotation.y = still ? 0.6 : t * 0.16
    const heat = 0.85 + 0.15 * Math.sin(t * 2.2)
    for (const m of veins) m.opacity = 0.7 + 0.3 * heat
    ember.material.opacity = 0.5 * heat * oo
    emberHot.material.opacity = 0.32 * heat * oo
    mist.material.opacity = (0.11 + 0.03 * Math.sin(t * 1.14)) * oo * (1 + 0.4 * (1 - hub))
    fire.intensity = 4 + 2 * heat

    // 光尘：总览里淡、进了分类亮一些
    const dI = clamp(follow(S.dust, hubMode ? 0.35 : 1, dt, 18), 0, 1)
    {
      const pos = dust.geometry.attributes.position
      const amp = dust.geometry.attributes.amp
      for (let i = 0; i < MOTES; i++) {
        const m = motes[i]
        const ph = ((t * m.v + m.o) % 1 + 1) % 1
        const r = (0.3 + ph * 0.75) * os * px0
        const a = m.a + ph * m.w
        pos.setXYZ(i, Math.cos(a) * r, -Math.sin(a) * r * 0.96, m.z * r * 0.5)
        amp.setX(i, still ? 0 : dI * Math.pow(Math.max(0, Math.sin(ph * Math.PI)), 1.3) * m.b * oo)
      }
      pos.needsUpdate = true
      amp.needsUpdate = true
    }

    // 条目网
    const nrx = follow(S.net.rx, T.net.rx, dt, 30)
    const nry = follow(S.net.ry, T.net.ry, dt, 30)
    net.scale.set(nrx * px0, nry * px0, nry * px0 * 0.9)
    net.position.set(still ? 0 : Math.sin(t * 0.5) * 2 * px0, still ? 0 : Math.cos(t * 0.4) * 2 * px0, 0)
    const grow = still ? 9 : since * 0.9 - 0.3
    const netA = follow(S.net.a, hubMode ? 1 : 0.26, dt, 20)
    dotMat.uniforms.uReveal.value = grow
    dotMat.uniforms.uAlpha.value = netA
    dotMat.uniforms.uHot.value = L.hover
    dotMat.uniforms.uTime.value = t
    strandMat.uniforms.uReveal.value = grow
    strandMat.uniforms.uAlpha.value = netA
    strandMat.uniforms.uHot.value = L.hover
    {
      const pos = goldRun.geometry.attributes.position
      const amp = goldRun.geometry.attributes.amp
      goldArcs.forEach((k, i) => {
        const u = (t * 0.14 + k.seed) % 1
        k.q.getPoint(u, tmp)
        pos.setXYZ(i, tmp.x, tmp.y, tmp.z)
        const on = L.hover < 0 || k.c === L.hover
        amp.setX(i, still || grow < 1.2 ? 0 : Math.sin(u * Math.PI) * (on ? 0.85 : 0.18) * netA * clamp((grow - k.delay) / 0.6, 0, 1))
      })
      pos.needsUpdate = true
      amp.needsUpdate = true
    }

    // 分类：先在像素空间算出位置和大小，再放到 3D 里（总览时上远下近）
    const zDepth = nry * px0 * 0.9
    nodes.forEach((m, i) => {
      const s = sats[i]
      const j = S.sat[i]
      const tg = T.sat[i]
      const gated = intro && since < 0.9 + i * 0.16
      const x = follow(j.x, gated ? ox : tg.x, dt)
      const y = follow(j.y, gated ? oy : tg.y, dt)
      const sz = follow(j.s, gated ? 20 : tg.s, dt)
      const o = clamp(follow(j.o, gated ? 0 : tg.o, dt, 40), 0, 1)
      j.lo.x = follow(j.lo, intro && since < 1.8 + i * 0.1 ? 0 : tg.lo, dt, 40)
      const zz = follow(j.z, tg.z, dt, 40) * zDepth
      toWorld(x, y, zz, tmp)
      s.local.copy(tmp).sub(corePos)
      s.local.z = zz
      s.r = sz * 0.34 * pxAt(zz)
      s.g.position.copy(s.local)
      s.g.scale.setScalar(Math.max(0.001, s.r))
      s.g.visible = o > 0.02
      const on = i === L.sel || i === L.hover
      const pulse = still ? 1 : 0.82 + 0.18 * Math.sin(t * 1.8 + i * 1.3)
      s.gem.userData.mat.emissiveIntensity = 1.0 * pulse * (on ? 1.15 : 1) * (0.4 + 0.6 * o)
      s.gem.userData.coreGlow.material.opacity = 0.2 * pulse * o
      s.gem.rotation.y = still ? i : t * 0.6 + i * 1.1
      s.aura.material.opacity = (on ? 0.3 : 0.18) * pulse * o
      s.fill.material.opacity = 0.1 * o
      s.rimMesh.material.uniforms.uAmt.value = (on ? 0.85 : 0.6) * o
      s.arc.material.opacity = 0.7 * o
      s.orbit.rotation.y = t * 0.2 + i
      s.dots.forEach((d, k) => {
        const a = t * (0.5 + k * 0.17) + k * 2.1 + i
        d.position.set(Math.cos(a) * 1.15, Math.sin(a) * 1.15, 0)
        d.material.opacity = 0.85 * o
      })
      s.o = o
    })
    // 高光弧要正对镜头：抵消 rig 的旋转
    inv.copy(rig.quaternion).invert()
    for (const s of sats) s.arc.quaternion.copy(inv)
    viewLocal.set(0, 0, 1).applyQuaternion(inv)
    rig.updateMatrixWorld(true)

    // 分类的点击区和卡片跟着 3D 投影走
    const dockEl = box.querySelector('.nx-dock')
    const boxTop = dockEl ? box.getBoundingClientRect().top : 0
    const dockY = dockEl ? dockEl.getBoundingClientRect().top - boxTop : L.h
    const dockTop = () => dockY
    sats.forEach((s, i) => {
      s.g.getWorldPosition(tmp)
      const sc = toScreen(tmp)
      const pScale = view.zoomNow * s.r / pxAt(tmp.z)
      const S2 = (2 * pScale) / 0.68 // 版式里的「尺寸」：泡半径是它的 0.34
      s.scr = { x: sc.x, y: sc.y, s: S2 }
      const se = satEls[i]
      if (se) {
        se.style.transform = `translate3d(${(sc.x - S2 / 2).toFixed(1)}px,${(sc.y - S2 / 2).toFixed(1)}px,0) scale(${(S2 / SAT_BOX).toFixed(4)})`
        se.style.opacity = s.o > 0.05 ? '1' : '0'
        se.style.pointerEvents = s.o > 0.3 ? '' : 'none'
      }
      const lab = labEls[i]
      if (!lab) return
      const lz = L.lab[i] || { w: 140, h: 70 }
      const lo = clamp(S.sat[i].lo.x, 0, 1)
      let lx = hubMode ? sc.x - lz.w / 2 : sc.x + S2 * 0.5 + 8
      let ly = hubMode ? sc.y + S2 * 0.4 : sc.y - lz.h / 2
      if (hubMode) {
        // 卡片别压到底下的搜索栏，也别出画；放不下就翻到原石上方
        const floor = dockTop() - lz.h - 10
        if (ly > floor) {
          // 下面放不下：挪到原石侧边（右边放不下就放左边）
          lx = sc.x + S2 * 0.42 + 6
          if (lx + lz.w > L.w - 8) lx = sc.x - S2 * 0.42 - 6 - lz.w
          ly = Math.min(floor, sc.y - lz.h / 2)
        }
        lx = clamp(lx, 8, L.w - lz.w - 8)
        ly = Math.max(8, ly)
        // 和前面已经放好的卡片撞了就往上下让开
        for (let k = 0; k < i; k++) {
          const o = sats[k].label
          if (!o || !o.hub) continue
          if (lx < o.x + o.w + 6 && lx + lz.w + 6 > o.x && ly < o.y + o.h + 6 && ly + lz.h + 6 > o.y) {
            const up = o.y - lz.h - 6
            const down = o.y + o.h + 6
            ly = down <= floor ? down : up
          }
        }
      }
      lab.style.transform = `translate3d(${lx.toFixed(1)}px,${ly.toFixed(1)}px,0)`
      lab.style.opacity = lo
      lab.style.pointerEvents = lo > 0.3 ? '' : 'none'
      s.label = { x: lx, y: ly, w: lz.w, h: lz.h, hub: hubMode }
    })

    // 源石 → 分类的丝（rig 坐标里算，转场景时跟着一起转）
    const coreR = os * px0
    sats.forEach((s, i) => {
      const th = threads[i]
      const [p1, c1, c2, p2] = th.p
      if (hubMode || narrow) {
        dir.copy(s.local).normalize()
        perp.crossVectors(dir, ZFRONT).normalize()
        p1.copy(dir).multiplyScalar(coreR * 0.22)
        p2.copy(s.local).addScaledVector(dir, -s.r * 1.06)
        const bend = (still ? 0 : 24 * Math.sin(t * 0.5 + i)) * px0
        tmp2.subVectors(p2, p1)
        c1.copy(p1).addScaledVector(tmp2, 0.35).addScaledVector(perp, bend)
        c2.copy(p1).addScaledVector(tmp2, 0.7).addScaledVector(perp, -bend)
        c1.z += tmp2.length() * 0.12
        c2.z += tmp2.length() * 0.08
      } else {
        p1.set(coreR * 0.28, 0, 0)
        p2.copy(s.local).add(tmp2.set(-s.r * 1.06, 0, 0))
        const dx = p2.x - p1.x
        c1.set(p1.x + dx * 0.55, p1.y, p1.z)
        c2.set(p2.x - dx * 0.55, p2.y, p2.z)
      }
      for (let k = 0; k <= SEG; k++) {
        const u = k / SEG
        curvePts[k].set(bez(p1.x, c1.x, c2.x, p2.x, u), bez(p1.y, c1.y, c2.y, p2.y, u), bez(p1.z, c1.z, c2.z, p2.z, u))
      }
      writeRibbon(th.mesh, 6 * px0)
      const active = i === L.sel || i === L.hover
      const vis = s.o * (hubMode ? 1 : active ? 1 : 0.45) * oo
      th.mesh.material.uniforms.uAlpha.value = vis * 0.9
      th.mesh.material.uniforms.uGlow.value = active ? 0.5 : 0.25
      const pos = runners.geometry.attributes.position
      const amp = runners.geometry.attributes.amp
      for (let k = 0; k < 3; k++) {
        const inbound = k === 2
        let u = (t * (inbound ? 0.23 : 0.31) + k * 0.5 + i * 0.17) % 1
        if (inbound) u = 1 - u
        pos.setXYZ(i * 3 + k, bez(p1.x, c1.x, c2.x, p2.x, u), bez(p1.y, c1.y, c2.y, p2.y, u), bez(p1.z, c1.z, c2.z, p2.z, u))
        amp.setX(i * 3 + k, still ? 0 : vis * Math.sin(u * Math.PI))
      }
      pos.needsUpdate = true
      amp.needsUpdate = true
    })

    // 网上的名字
    const showTags = hubMode && !narrow && netA > 0.5
    for (const tg of tags) {
      const p = P[tg.i]
      const rev = clamp((grow - p.delay) / 0.6, 0, 1)
      const hl = L.hover
      const want = showTags && rev > 0.9 && (hl < 0 ? p.star : p.c === hl)
      const a = want ? (hl >= 0 ? 0.9 : 0.42) : 0
      if (a !== tg.shown) { tg.el.style.opacity = a; tg.shown = a }
      if (!want) continue
      tmp.set(p.x, p.y, p.z).applyMatrix4(net.matrixWorld)
      const sc = toScreen(tmp)
      tg.el.style.transform = `translate3d(${(sc.x + p.r + 6).toFixed(1)}px,${(sc.y - 6).toFixed(1)}px,0)`
    }

    // 选中分类 → 条目：触须一根根长出去（SVG）
    const selS = L.sel >= 0 && sats[L.sel]
    if (T.fan && selS && selS.label) {
      const fx = narrow ? T.fan.ox : selS.label.x + selS.label.w + 6
      const fy = narrow ? T.fan.oy : selS.scr.y
      let lastY = T.fan.y0
      let lastO = 0
      items.forEach((it, i) => {
        if (!it.st) it.st = { x: sp(fx), y: sp(fy), o: sp(0) }
        const st = it.st
        const ready = still || now - fanStart > 160 + i * Math.min(80, 1400 / Math.max(items.length, 1))
        const tx = T.fan.x
        const ty = T.fan.y0 + i * T.fan.gap + (still ? 0 : Math.sin(t * 0.8 + i * 0.9) * 2)
        const x = follow(st.x, ready ? tx : fx, dt, 70)
        const y = follow(st.y, ready ? ty : fy, dt, 70)
        const o = clamp(follow(st.o, ready ? 1 : 0, dt, 50), 0, 1)
        it.el.style.transform = `translate3d(${x.toFixed(1)}px,${(y - 20).toFixed(1)}px,0)`
        it.el.style.opacity = o
        it.el.style.pointerEvents = o > 0.5 ? '' : 'none'
        lastY = Math.max(lastY, y)
        lastO = Math.max(lastO, o)
        const dx = x - fx
        const wob = still ? 0 : Math.sin(t * 1.1 + i * 0.7) * 7
        const a1x = narrow ? fx : fx + dx * 0.5
        const a1y = narrow ? fy + (y - fy) * 0.5 : fy + wob
        const a2x = narrow ? x - 20 : x - dx * 0.45
        const a2y = narrow ? y : y - wob * 0.5
        it.path.setAttribute('d', `M${fx.toFixed(1)},${fy.toFixed(1)} C${a1x.toFixed(1)},${a1y.toFixed(1)} ${a2x.toFixed(1)},${a2y.toFixed(1)} ${x.toFixed(1)},${y.toFixed(1)}`)
        const on = L.active === it.id
        it.path.style.opacity = o * (L.active ? (on ? 1 : 0.32) : 0.75)
        it.path.style.strokeWidth = on ? 1.8 : 1
        it.pulses.forEach((c, k) => {
          let u = (t * (k ? 0.27 : 0.36) + i * 0.13 + k * 0.5) % 1
          if (k) u = 1 - u
          c.setAttribute('cx', bez(fx, a1x, a2x, x, u).toFixed(1))
          c.setAttribute('cy', bez(fy, a1y, a2y, y, u).toFixed(1))
          c.style.opacity = still ? 0 : o * Math.sin(u * Math.PI) * (L.active && !on ? 0.3 : 1)
        })
      })
      const pg = box.querySelector('.nx-pager')
      if (pg) {
        pg.style.transform = `translate3d(${(T.fan.x - 4).toFixed(1)}px,${(lastY + 30).toFixed(1)}px,0)`
        pg.style.opacity = lastO
      }
    }

    // 背景灰雾跟着源石走
    haze.uniforms.uCenter.value.set(ox / L.w, 1 - oy / L.h)
    haze.uniforms.uSpread.value = hubMode ? 0.55 : 0.42
    haze.uniforms.uSeed.value = (now % 10000) / 10000
    composer.render()
  }

  // ---------- 尺寸、循环、降档 ----------
  function resize() {
    L.w = box.clientWidth
    L.h = box.clientHeight
    if (L.w < 40 || L.h < 40) return
    renderer.setSize(L.w, L.h, false)
    composer.setPixelRatio(pr)
    composer.setSize(L.w, L.h)
    const k = tier === 2 ? 0.5 : 0.25
    bloom.setSize(Math.round(L.w * pr * k), Math.round(L.h * pr * k))
    camera.aspect = L.w / L.h
    camera.updateProjectionMatrix()
    haze.uniforms.uAspect.value = L.w / L.h
    measure()
  }
  function downgrade(spent) {
    perf.n++
    perf.sum += spent
    if (perf.n < 40) return
    const avg = perf.sum / perf.n
    perf = { n: 0, sum: 0 }
    if (avg < 34) return
    if (pr > 1) { pr = 1; renderer.setPixelRatio(pr); resize(); return }
    if (tier === 2) { tier = 1; cheapGlass(); resize() }
  }
  const loop = () => {
    if (!alive) return
    raf = requestAnimationFrame(loop)
    if (!visible || document.hidden) { lastT = clock(); return }
    const a = performance.now()
    try { frame(clock()) } catch (err) { if (!loop.warned) { loop.warned = true; console.error(err) } }
    downgrade(performance.now() - a)
  }
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
  io.observe(box)
  const ro = new ResizeObserver(() => { resize(); if (MANUAL) frame(clock()) })
  ro.observe(box)

  resize()
  // 开场：源石和分类从真实中心出发；不是第一次进首页就直接就位
  {
    const o = plan(L, 0)
    S.orb.x = sp(o.orb.x); S.orb.y = sp(o.orb.y)
    if (!first) { S.orb.s = sp(o.orb.s); S.orb.o = sp(1); S.net.rx = sp(o.net.rx); S.net.ry = sp(o.net.ry); S.net.a = sp(L.sel < 0 ? 1 : 0.26) }
    S.sat.forEach((j, i) => {
      const s = o.sat[i]
      if (!first) Object.assign(j, { x: sp(s.x), y: sp(s.y), s: sp(s.s), o: sp(s.o), lo: sp(s.lo), z: sp(s.z) })
      else { j.x = sp(o.orb.x); j.y = sp(o.orb.y) }
    })
  }
  applyStage()
  sync()
  if (MANUAL) {
    window.__arkStep = (ms = 1000 / 30) => {
      manualNow += ms
      window.__arkFrameDone = false
      // 网页里的 CSS 动画和过渡也跟着同一个手动时钟走，录出来才对得上
      if (document.getAnimations) {
        for (const an of document.getAnimations()) {
          if (!an.__ark) { an.__ark = true; an.pause(); an.currentTime = 0 } else an.currentTime = (an.currentTime || 0) + ms
        }
      }
      if (alive) frame(clock())
      window.__arkFrameDone = true
    }
    frame(clock())
  } else {
    frame(clock())
    raf = requestAnimationFrame(loop)
  }
  window.__arkReady = true

  return {
    select(i) { L.sel = i; L.note = false; L.active = ''; applyStage() },
    setNote(on, id) { L.note = Boolean(on); L.active = on ? id || '' : ''; applyStage(); items.forEach((it) => it.el.classList.toggle('on', it.id === L.active)) },
    sync() { sync(); items.forEach((it) => it.el.classList.toggle('on', it.id === L.active)) },
    capacity() { return L.w < 760 ? clamp(Math.floor((L.h - 260) / 50) + 1, 5, 10) : clamp(Math.floor((L.h - 170) / 46) + 1, 6, 14) },
    redraw() { if (MANUAL) frame(clock()) },
    destroy() {
      alive = false
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      box.removeEventListener('pointerdown', onDown)
      box.removeEventListener('pointermove', onMove)
      box.removeEventListener('pointerup', onUp)
      box.removeEventListener('pointercancel', onUp)
      box.removeEventListener('wheel', onWheel)
      box.removeEventListener('pointerover', onOver)
      box.removeEventListener('pointerleave', onLeave)
      tagLayer.remove()
      cv.remove()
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

// ---------- 关系图谱：3D 关系网 ----------
// 中心人物最大，一圈最多 8 个直接关系，每个直接关系再往外伸一两条二级关系（细蓝线）。
// 有头像时节点是圆形头像（DOM：细金边、微微发光）；没头像（没网、加载失败或超时）就用发光的源石星点，中心是一小簇黑源石。关系名沿连线写。
// 点某个人：不重开，所有节点从当前位置平滑挪到新布局，被点的人移到中心再展开它的关系；旧中心留在分支上或淡出。
// opts.getEgo(id) → { center:{id,label,kind}, first:[{id,label,kind,rel}], second:[{id,label,kind,parent,rel}] }
// opts.avatarOf(node) → 图片地址或空；只在关系网打开时按需请求，6 秒没加载好就当没有。opts.onPick(id) 由外面决定要不要 focus。
// 头像站的成败记录（整页共用）：连着失败 3 次又一次没成过的站，后面就不再试
const avatarHosts = new Map()
const avatarHost = (url) => { try { return new URL(url).host } catch { return '' } }
function avatarHostMark(url, ok) {
  const h = avatarHost(url)
  const r = avatarHosts.get(h) || { ok: 0, bad: 0 }
  if (ok) r.ok++
  else r.bad++
  avatarHosts.set(h, r)
}
function avatarHostDead(url) {
  const r = avatarHosts.get(avatarHost(url))
  return Boolean(r && !r.ok && r.bad >= 3)
}

function mountGraph(box, opts) {
  const { getEgo, colorOf = () => '#e2e5e8', avatarOf = () => '' } = opts
  const W0 = () => Math.max(1, box.clientWidth)
  const H0 = () => Math.max(1, box.clientHeight)
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setSize(W0(), H0(), false)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.domElement.className = 'nx-g3-cv'
  box.appendChild(renderer.domElement)
  const layer = document.createElement('div')
  layer.className = 'nx-g3-tags'
  box.appendChild(layer)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(BG)
  const camera = new THREE.PerspectiveCamera(36, W0() / H0(), 0.1, 200)
  const rig = new THREE.Group()
  rig.rotation.order = 'YXZ'
  scene.add(rig)
  const rnd = rng(7)
  // 背景尘点 + 中心一团暖光
  const dp = []
  for (let i = 0; i < 320; i++) { const v = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(6 + rnd() * 10); dp.push(v.x, v.y, v.z) }
  const dg = new THREE.BufferGeometry()
  dg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3))
  rig.add(new THREE.Points(dg, new THREE.PointsMaterial({ size: 0.05, color: '#cfd3d8', transparent: true, opacity: 0.45, depthWrite: false })))
  const ember = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture([255, 190, 120], 5), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.35 }))
  ember.scale.setScalar(4.5)
  scene.add(ember)
  const core = cluster(rnd, { count: 9, size: 0.55, glow: 3 })
  rig.add(core)
  const keyLight = new THREE.PointLight('#FF7A3A', 30, 12, 2)
  rig.add(keyLight)
  scene.add(new THREE.AmbientLight('#ffffff', 0.35))
  scene.environment = makeEnv(renderer)
  const glowTex = glowTexture([255, 255, 255], 5)

  // 连线：一条动态 LineSegments，每帧按节点当前位置重写
  const MAXE = 400
  const lpos = new Float32Array(MAXE * 6)
  const lcol = new Float32Array(MAXE * 6)
  const lg = new THREE.BufferGeometry()
  lg.setAttribute('position', new THREE.BufferAttribute(lpos, 3))
  lg.setAttribute('color', new THREE.BufferAttribute(lcol, 3))
  rig.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })))
  const GOLD = new THREE.Color('#ecc98f')
  const BLUE = new THREE.Color('#6f9fd8')

  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.4, 0.8))
  composer.addPass(new OutputPass())
  const resize = () => { renderer.setSize(W0(), H0(), false); composer.setSize(W0(), H0()); camera.aspect = W0() / H0(); camera.updateProjectionMatrix() }
  resize()
  const ro = window.ResizeObserver ? new ResizeObserver(resize) : null
  if (ro) ro.observe(box)

  // 节点：id → { el, p(当前), t(目标), o, to, role }
  const nodes = new Map()
  let edges = []
  let centerId = ''
  function nodeFor(n) {
    let m = nodes.get(n.id)
    if (!m) {
      const el = document.createElement('button')
      el.type = 'button'
      el.className = 'nx-av'
      el.dataset.g3node = n.id
      el.style.setProperty('--kc', colorOf(n.kind))
      el.innerHTML = '<span class="ring"></span><em></em>'
      el.querySelector('em').textContent = n.label
      layer.appendChild(el)
      // 没头像时的样子：发光的源石星点
      const c = new THREE.Color(colorOf(n.kind))
      const g = new THREE.Group()
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.4, roughness: 0.3, metalness: 0.1, flatShading: true, transparent: true }))
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.3 }))
      halo.scale.setScalar(1.3)
      g.add(gem, halo)
      rig.add(g)
      m = { id: n.id, el, g, gem, halo, img: false, p: new THREE.Vector3(), t: new THREE.Vector3(), o: 0, to: 0, role: '', spin: rnd() * 6 }
      const got = avatarOf(n)
      const urls = (Array.isArray(got) ? got : [got]).filter(Boolean)
      // 按顺序试，一个取不到（出错、超时、空图）就换下一个；某个站连着失败、一次也没成过，后面的节点就跳过它
      const tryAt = (k) => {
        while (k < urls.length && avatarHostDead(urls[k])) k++
        if (k >= urls.length || nodes.get(n.id) !== m) return
        const url = urls[k]
        const img = new Image()
        img.alt = ''
        img.referrerPolicy = 'no-referrer'
        let done = false
        const fail = () => { if (done) return; done = true; clearTimeout(give); avatarHostMark(url, false); img.onload = img.onerror = null; tryAt(k + 1) }
        const give = setTimeout(fail, 4500)
        img.onload = () => {
          if (done) return
          if (!img.naturalWidth) return fail()
          done = true
          clearTimeout(give)
          avatarHostMark(url, true)
          el.querySelector('.ring').appendChild(img); el.classList.add('has-img'); m.img = true
        }
        img.onerror = fail
        img.src = url
      }
      nodes.set(n.id, m)
      if (urls.length) tryAt(0)
    }
    return m
  }
  const edgeTags = []
  let many = false
  let hoverId = ''
  function focus(id) {
    const ego = getEgo(id)
    if (!ego) return false
    centerId = id
    for (const m of nodes.values()) { m.to = 0; m.role = '' }
    const c = nodeFor(ego.center)
    // 镜头移过去：坐标整体平移到以新中心为原点，再用 shift 把画面先留在原处，之后 shift 归零，看起来就是镜头滑到它身上
    const off = c.p.clone()
    for (const m of nodes.values()) m.p.sub(off)
    view.shift.copy(off).negate()
    c.t.set(0, 0, 0); c.to = 1; c.role = 'center'
    // 新中心原来在哪，新布局就整体从那个方向「长」出来：还不在图上的节点从中心位置起步
    const fresh = (m) => { if (m.o < 0.02) m.p.copy(c.p) }
    // 全部直接关系都上图，按阵营成簇：每簇占一段扇面（人多的簇扇面宽），离中心远近、前后高度各不相同，
    // 整体铺在一个略有起伏的平面上，正面看得清；簇里的人按葵花籽排列挤在一起
    const first = ego.first
    const groups = []
    for (const n of first) { const k = n.group || n.id; let g = groups.find((x) => x.k === k); if (!g) { g = { k, list: [] }; groups.push(g) } g.list.push(n) }
    groups.sort((x, y) => y.list.length - x.list.length)
    const ring = groups.flatMap((g) => g.list)
    const weightOf = (g) => Math.sqrt(g.list.length) + 0.6
    const total = groups.reduce((t, g) => t + weightOf(g), 0)
    const dirs = new Map()
    let acc = 0
    groups.forEach((g, gi) => {
      const w = weightOf(g)
      const a = ((acc + w / 2) / total) * Math.PI * 2 + 0.35
      acc += w
      const R = 3 + (gi % 3) * 1.35 + Math.sqrt(g.list.length) * 0.35
      const cz = Math.sin(gi * 1.7) * 0.9
      const c0 = new THREE.Vector3(Math.cos(a) * R * 1.15, Math.sin(a) * R * 0.72, cz)
      const step = g.list.length > 1 ? 0.62 : 0
      g.list.forEach((n, j) => {
        const r = step * Math.sqrt(j + 0.5)
        const th = j * 2.39996 + a
        const m = nodeFor(n)
        fresh(m)
        m.t.set(c0.x + Math.cos(th) * r, c0.y + Math.sin(th) * r * 0.8, c0.z + Math.sin(j * 1.3) * 0.25)
        m.to = 1; m.role = 'first'; m.group = gi
        dirs.set(n.id, m.t.clone().normalize())
      })
    })
    const R1 = 3.3
    // 直接关系多了，二级关系就不画，免得糊成一团
    const second = first.length > 16 ? [] : ego.second.filter((n) => dirs.has(n.parent) && !dirs.has(n.id) && n.id !== id)
    const per = new Map()
    for (const n of second) {
      const k = per.get(n.parent) || 0
      if (k >= 2) continue
      per.set(n.parent, k + 1)
      const d = dirs.get(n.parent)
      const side = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 0, 1)).normalize().multiplyScalar(k ? -1 : 1)
      const m = nodeFor(n)
      fresh(m)
      m.t.copy(nodes.get(n.parent).t).addScaledVector(d, 2).addScaledVector(side, 0.9).add(new THREE.Vector3(0, 0, k ? -0.4 : 0.4)); m.to = 1; m.role = 'second'
    }
    edges = [
      ...ring.map((n) => ({ a: id, b: n.id, rel: n.rel, lvl: 1 })),
      ...second.filter((n) => nodes.get(n.id) && nodes.get(n.id).role === 'second').map((n) => ({ a: n.parent, b: n.id, rel: n.rel, lvl: 2 })),
    ].slice(0, MAXE)
    many = ring.length > 14
    // 关系名标签
    edgeTags.forEach((t) => t.remove())
    edgeTags.length = 0
    for (const e of edges) {
      const t = document.createElement('span')
      t.className = `nx-rel l${e.lvl}`
      t.textContent = e.rel
      layer.insertBefore(t, layer.firstChild)
      edgeTags.push(t)
    }
    view.idle = 0
    return true
  }

  const view = { yaw: 0.12, pitch: -0.1, zoom: 1, idle: 0, shift: new THREE.Vector3() }
  let drag = null
  const cv = renderer.domElement
  const onDown = (ev) => { drag = { x: ev.clientX, y: ev.clientY, yaw: view.yaw, pitch: view.pitch }; box.classList.add('dragging') }
  const onMove = (ev) => {
    if (!drag) return
    view.yaw = drag.yaw + (ev.clientX - drag.x) * 0.006
    view.pitch = clamp(drag.pitch + (ev.clientY - drag.y) * 0.005, -1.2, 1.2)
    view.idle = 0
  }
  const onUp = () => { drag = null; box.classList.remove('dragging') }
  const onWheel = (ev) => { ev.preventDefault(); view.zoom = clamp(view.zoom * Math.exp(-ev.deltaY * 0.0012), 0.6, 2.2); view.idle = 0 }
  const onClick = (ev) => { const b = ev.target.closest('[data-g3node]'); if (b && opts.onPick) opts.onPick(b.dataset.g3node) }
  cv.addEventListener('pointerdown', onDown)
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  cv.addEventListener('wheel', onWheel, { passive: false })
  layer.addEventListener('click', onClick)
  const onOver = (ev) => { const b = ev.target.closest('[data-g3node]'); hoverId = b ? b.dataset.g3node : '' }
  layer.addEventListener('mouseover', onOver)
  layer.addEventListener('mouseout', () => { hoverId = '' })

  const tmp = new THREE.Vector3()
  const tmp2 = new THREE.Vector3()
  let last = clock()
  let zoomNow = 1
  let raf = 0
  let alive = true
  const scr = new Map()
  const project = (v) => { tmp.copy(v).applyMatrix4(rig.matrixWorld); const depth = tmp.z; tmp.project(camera); return { x: (tmp.x * 0.5 + 0.5) * W0(), y: (-tmp.y * 0.5 + 0.5) * H0(), depth } }
  function frame() {
    if (!alive) return
    const now = clock()
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    view.idle += dt
    if (!drag && view.idle > 3 && !reduced()) view.yaw += dt * 0.06
    zoomNow += (view.zoom - zoomNow) * Math.min(1, dt * 8)
    const k = 1 - Math.exp(-dt * 3.2)
    view.shift.multiplyScalar(1 - k)
    rig.rotation.set(view.pitch, view.yaw, 0)
    rig.position.set(0, 0, 0)
    camera.position.set(0, 0, 17 / zoomNow)
    rig.updateMatrixWorld(true)
    for (const m of [...nodes.values()]) {
      m.p.lerp(m.t, k)
      m.o += (m.to - m.o) * Math.min(1, dt * 4)
      if (m.to === 0 && m.o < 0.01) { m.el.remove(); rig.remove(m.g); m.g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose() }); nodes.delete(m.id); continue }
      const sp = project(tmp2.copy(m.p).sub(view.shift))
      scr.set(m.id, sp)
      const near = clamp((sp.depth + 8) / 14, 0.35, 1)
      const size = (m.role === 'center' ? 86 : m.role === 'first' ? 54 : 38) * zoomNow * (0.75 + 0.35 * near) * (m.img ? 1 : 0.55)
      m.el.style.transform = `translate3d(${(sp.x - size / 2).toFixed(1)}px,${(sp.y - size / 2).toFixed(1)}px,0)`
      m.el.style.setProperty('--s', `${size.toFixed(1)}px`)
      m.el.style.opacity = String(m.o * (m.role === 'second' ? 0.55 + 0.45 * near : 0.6 + 0.4 * near))
      m.el.style.zIndex = String(Math.round(near * 100) + (m.role === 'center' ? 200 : 0))
      m.el.classList.toggle('center', m.role === 'center')
      const gs = m.role === 'center' ? 0 : m.role === 'first' ? 1 : 0.7
      m.g.position.copy(m.p).sub(view.shift)
      m.g.visible = !m.img && gs > 0 && m.o > 0.02
      m.g.scale.setScalar(Math.max(0.001, gs))
      m.gem.rotation.y = now / 1000 * 0.8 + m.spin
      m.gem.material.opacity = m.o
      m.halo.material.opacity = 0.3 * m.o
      m.el.style.pointerEvents = m.to ? '' : 'none'
    }
    const cm = nodes.get(centerId)
    core.visible = Boolean(cm && !cm.img)
    if (cm) { core.position.copy(cm.p).sub(view.shift); keyLight.position.copy(core.position); core.rotation.y = now / 1000 * 0.15 }
        // 连线和沿线的关系名
    let n = 0
    edges.forEach((e, i) => {
      const A = nodes.get(e.a)
      const B = nodes.get(e.b)
      const tag = edgeTags[i]
      if (!A || !B) { if (tag) tag.style.opacity = '0'; return }
      const o = Math.min(A.o, B.o)
      const col = (e.lvl === 1 ? GOLD : BLUE).clone().multiplyScalar((e.lvl === 1 ? 0.75 : 0.5) * o)
      tmp.copy(A.p).sub(view.shift); tmp2.copy(B.p).sub(view.shift)
      lpos.set([tmp.x, tmp.y, tmp.z, tmp2.x, tmp2.y, tmp2.z], n * 6)
      lcol.set([col.r, col.g, col.b, col.r, col.g, col.b], n * 6)
      n++
      if (tag) {
        const sa = scr.get(e.a)
        const sb = scr.get(e.b)
        if (!sa || !sb) return
        let ang = Math.atan2(sb.y - sa.y, sb.x - sa.x)
        if (ang > Math.PI / 2) ang -= Math.PI
        if (ang < -Math.PI / 2) ang += Math.PI
        const mx = sa.x + (sb.x - sa.x) * (e.lvl === 1 ? 0.55 : 0.5)
        const my = sa.y + (sb.y - sa.y) * (e.lvl === 1 ? 0.55 : 0.5)
        tag.style.transform = `translate3d(${mx.toFixed(1)}px,${my.toFixed(1)}px,0) translate(-50%,-50%) rotate(${ang.toFixed(3)}rad) translateY(-8px)`
        // 关系多时只在悬停那个人时显示连线上的字
        const show = !many || hoverId === e.a || hoverId === e.b
        tag.style.opacity = String(show ? o * (e.lvl === 1 ? 0.95 : 0.6) : 0)
      }
    })
    for (let i = n * 6; i < MAXE * 6; i++) { lpos[i] = 0; lcol[i] = 0 }
    lg.attributes.position.needsUpdate = true
    lg.attributes.color.needsUpdate = true
    lg.setDrawRange(0, n * 2)
    composer.render()
    if (!MANUAL) raf = requestAnimationFrame(frame)
  }
  focus(opts.center)
  frame()
  if (MANUAL) {
    const prev = window.__arkStep
    window.__arkStep = (ms) => { if (prev) prev(ms); frame() }
  }
  return {
    focus,
    center: () => centerId,
    destroy() {
      alive = false
      cancelAnimationFrame(raf)
      if (ro) ro.disconnect()
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach((m) => { if (m.map) m.map.dispose(); m.dispose() }) })
      renderer.dispose()
      cv.remove()
      layer.remove()
    },
  }
}

window.ArkStar3D = { supported, mount, mountGraph }
