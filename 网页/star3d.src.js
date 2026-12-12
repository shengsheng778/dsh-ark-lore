/*
 * 首页全景星图（WebGL / three.js 版）。
 * 这是源码；网页里内嵌的是打包后的 网页/star3d.js。改完重新打包：
 *   npm i --no-save three@0.187.0 esbuild && node 脚本/build-star3d.mjs
 * 打包产物挂到 window.ArkStar3D = { supported(), mount(box, opts) }。
 * 浏览器不支持 WebGL2 时 supported() 返回 false，网页退回 star.js 里的 2D 版。
 *
 * 场景：中间一簇黑曜石质感的源石（清漆反光 + 橙色裂纹发光 + 内火点光），
 * 六颗真玻璃卫星（透射折射，里面封一小块源石），远处是按色温上色的星空、一条斜穿的星河带和两团星云，
 * 卫星轨道上只有一圈若隐若现的尘埃带。后期：辉光、ACES 色调映射、雾、轻微景深、暗角和颗粒。
 * 标签用 CSS2DRenderer 钉在 3D 点上（编号 + 细引线），会自己躲开重叠。
 */
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js'

const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2)
const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
// 录屏时可以把 window.__arkClock 设成一个毫秒数，逐帧推着走（平时就是 performance.now()）
const clock = () => (typeof window.__arkClock === 'number' ? window.__arkClock : performance.now())
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

const ORANGE = new THREE.Color(0xff5a1f)
const ORBIT = 4.3
const TILT = 0.22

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

// ---------- 几何：一根晶柱 = 不规则六棱柱 + 偏心尖顶，非索引几何算出来就是平面法线 ----------
function shardGeometry(rnd, h, r) {
  const sides = 6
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

const obsidian = () => new THREE.MeshPhysicalMaterial({
  color: 0x0c0d11,
  roughness: 0.16,
  metalness: 0.05,
  clearcoat: 1,
  clearcoatRoughness: 0.06,
  iridescence: 0.18,
  iridescenceIOR: 1.4,
  envMapIntensity: 1.1,
  flatShading: true,
})

// 一簇源石：count 根晶柱从一个点往外斜着长，带底座岩石；veins 比例的晶柱棱上发橙光
function cluster(rnd, { count = 13, size = 1, veins = 0.4, base = true, glow = 1 } = {}) {
  const group = new THREE.Group()
  const mat = obsidian()
  const veinMat = new THREE.LineBasicMaterial({ color: new THREE.Color(1.6, 0.45, 0.12).multiplyScalar(glow), transparent: true, opacity: 0.9 })
  const up = new THREE.Vector3(0, 1, 0)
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
    const rockMesh = new THREE.Mesh(rock, new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: 0.85, metalness: 0.1, flatShading: true }))
    rockMesh.geometry.computeVertexNormals()
    rockMesh.scale.set(1.25, 0.32, 1.25)
    rockMesh.position.y = -0.12 * size
    group.add(rockMesh)
  }
  group.userData.veinMat = veinMat
  return group
}

// 软圆点 / 光晕贴图（画在小 canvas 上）
function glowTexture(stops) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [at, col] of stops) grad.addColorStop(at, col)
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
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

// 星点着色器：每颗星有自己的大小和颜色，圆形软边，轻微闪烁
function starMaterial(pixelRatio, bright = 1) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPR: { value: pixelRatio }, uBright: { value: bright } },
    vertexShader: `
      attribute float size; attribute vec3 tint; varying vec3 vColor; varying float vTw;
      uniform float uTime; uniform float uPR;
      void main() {
        vColor = tint;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float tw = 0.82 + 0.18 * sin(uTime * (0.6 + fract(position.x * 0.37) * 1.6) + position.y);
        vTw = tw;
        gl_PointSize = min(size * uPR * (240.0 / -mv.z) * tw, 7.0 * uPR);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vColor; varying float vTw; uniform float uBright;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = pow(smoothstep(0.5, 0.0, d), 1.8);
        gl_FragColor = vec4(vColor * a * uBright * vTw, a);
      }`,
  })
}
function pointCloud(list, mat) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap((s) => s.p), 3))
  g.setAttribute('tint', new THREE.Float32BufferAttribute(list.flatMap((s) => s.c), 3))
  g.setAttribute('size', new THREE.Float32BufferAttribute(list.map((s) => s.s), 1))
  const pts = new THREE.Points(g, mat)
  pts.frustumCulled = false
  return pts
}
// 色温：偏蓝白、白、暖黄、橙红
const TEMPS = [[0.72, 0.82, 1.0], [0.95, 0.96, 1.0], [1.0, 0.9, 0.76], [1.0, 0.68, 0.48]]
const pickTemp = (rnd) => { const x = rnd(); return TEMPS[x < 0.3 ? 0 : x < 0.72 ? 1 : x < 0.92 ? 2 : 3] }
const gauss = (rnd) => (rnd() + rnd() + rnd() - 1.5) / 1.5

const VIGNETTE = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = (vUv - 0.5) * vec2(1.15, 1.0);
      float v = smoothstep(0.95, 0.28, length(d));
      c.rgb *= mix(0.42, 1.0, v);
      float n = fract(sin(dot(vUv * vec2(1123.1, 817.7) + fract(uTime) * 91.0, vec2(12.9898, 78.233))) * 43758.5453);
      c.rgb += (n - 0.5) * 0.018;
      gl_FragColor = c;
    }`,
}

/**
 * box 里要有 canvas.star-cv 和 .star-fan（条目列，.row 是一条）。
 * nodes: [{ key, label, en, count, sub }]；sel: -1 是总览；onPick(i) 点到卫星时调用。
 * 返回 { select(i), redraw(), destroy() }。
 */
function mount(box, { nodes, sel = -1, onPick } = {}) {
  const cv = box.querySelector('.star-cv')
  const still = reduced()
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' })
  let pr = Math.min(window.devicePixelRatio || 1, 1.75)
  renderer.setPixelRatio(pr)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.outputColorSpace = THREE.SRGBColorSpace

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x040508)
  scene.fog = new THREE.FogExp2(0x05060a, 0.032)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environment = envTex
  scene.environmentIntensity = 0.55

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400)
  const rnd = rng(11)

  // 灯：左上冷白主光、背后橙色轮廓光、内火点光，再给一点冷蓝环境光
  const key = new THREE.DirectionalLight(0xcfdcff, 1.6)
  key.position.set(-5, 8, 6)
  const rim = new THREE.DirectionalLight(0xff7a3a, 2.4)
  rim.position.set(4, 2, -7)
  const fill = new THREE.HemisphereLight(0x4a6a9a, 0x120806, 0.35)
  const fire = new THREE.PointLight(0xff5a1f, 9, 3.2, 2)
  fire.position.set(0, 0.35, 0)
  scene.add(key, rim, fill, fire)

  // ---------- 核心源石 ----------
  const core = cluster(rnd, { count: 14, size: 1, veins: 0.45 })
  core.position.y = -0.55
  scene.add(core)
  const coreGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture([[0, 'rgba(255,190,120,1)'], [0.25, 'rgba(255,110,40,.55)'], [1, 'rgba(255,80,20,0)']]), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.45 }))
  coreGlow.scale.setScalar(2.4)
  coreGlow.position.set(0, -0.05, 0)
  scene.add(coreGlow)
  // 往上飘的火星
  const SPARKS = 140
  const sparkData = Array.from({ length: SPARKS }, () => [rnd() * Math.PI * 2, rnd(), rnd(), rnd()])
  const sparkGeo = new THREE.BufferGeometry()
  sparkGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(SPARKS * 3), 3))
  sparkGeo.setAttribute('tint', new THREE.Float32BufferAttribute(sparkData.flatMap(([, s]) => [2.4, 0.9 + s * 0.6, 0.35]), 3))
  sparkGeo.setAttribute('size', new THREE.Float32BufferAttribute(sparkData.map(([, s]) => 0.25 + s * 0.35), 1))
  const sparkMat = starMaterial(pr, 1)
  const sparks = new THREE.Points(sparkGeo, sparkMat)
  sparks.frustumCulled = false
  scene.add(sparks)

  // ---------- 卫星：真玻璃球 + 里面一小块源石 ----------
  const N = nodes.length
  const satAng = nodes.map((_, i) => -Math.PI / 2 + (i / N) * Math.PI * 2 + 0.35)
  const satPos = satAng.map((a) => new THREE.Vector3(Math.cos(a) * ORBIT, Math.sin(a) * ORBIT * Math.sin(TILT) * 0.9, Math.sin(a) * ORBIT * Math.cos(TILT)))
  const glassGeo = new THREE.SphereGeometry(0.42, 64, 40)
  const sats = nodes.map((n, i) => {
    const g = new THREE.Group()
    g.position.copy(satPos[i])
    const glass = new THREE.Mesh(glassGeo, new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transmission: 1,
      thickness: 0.9,
      roughness: 0.03,
      ior: 1.5,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      attenuationColor: new THREE.Color(0xc9dcff),
      attenuationDistance: 2.4,
      specularIntensity: 1,
      envMapIntensity: 0.9,
      dispersion: 0.2,
    }))
    glass.userData.sat = i
    const inner = cluster(rng(40 + i * 7), { count: 4, size: 0.26, veins: 0.8, base: false, glow: 0.6 })
    inner.position.y = -0.22
    const light = new THREE.PointLight(0xff5a1f, 0, 1.6, 2)
    light.position.y = -0.05
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.006, 8, 120), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.9, 0.3), transparent: true, opacity: 0 }))
    halo.rotation.x = Math.PI / 2 - 0.3
    g.add(inner, light, glass, halo)
    scene.add(g)
    return { g, glass, inner, light, halo, on: 0 }
  })

  // ---------- 远景：星空、星河带、星云、轨道尘埃 ----------
  const stars = []
  for (let i = 0; i < 4200; i++) {
    const u = rnd() * 2 - 1
    const a = rnd() * Math.PI * 2
    const r = 110 + rnd() * 70
    const k = Math.sqrt(1 - u * u)
    const big = rnd()
    stars.push({ p: [Math.cos(a) * k * r, u * r, Math.sin(a) * k * r], c: pickTemp(rnd).map((x) => x * (0.5 + rnd() * 0.7)), s: big > 0.985 ? 3.2 + rnd() * 2 : big > 0.9 ? 1.6 + rnd() : 0.7 + rnd() * 0.7 })
  }
  // 星河：沿一条倾斜大圆分布，中间密两边稀，暖冷两种色混着
  const bandN = new THREE.Vector3(0.35, 1, -0.5).normalize()
  const bandU = new THREE.Vector3(1, 0, 0).cross(bandN).normalize()
  const bandV = bandN.clone().cross(bandU)
  for (let i = 0; i < 14000; i++) {
    const a = rnd() * Math.PI * 2
    const off = gauss(rnd) * 0.16 * (0.6 + 0.4 * Math.sin(a * 2 + 1))
    const r = 120 + rnd() * 40
    const dir = bandU.clone().multiplyScalar(Math.cos(a)).add(bandV.clone().multiplyScalar(Math.sin(a))).add(bandN.clone().multiplyScalar(off)).normalize()
    const warm = rnd() < 0.45
    const c = warm ? [1.0, 0.78, 0.6] : [0.7, 0.8, 1.0]
    const dim = 0.35 + rnd() * 0.6
    stars.push({ p: [dir.x * r, dir.y * r, dir.z * r], c: c.map((x) => x * dim), s: 0.5 + rnd() * 0.8 })
  }
  const starMat = starMaterial(pr, 1.7)
  const sky = pointCloud(stars, starMat)
  scene.add(sky)
  // 星云放在天顶两侧和脚下，平视时只露个边，不会糊在源石背后
  const nebulae = [[new THREE.Vector3(70, 62, -60), 70, '255,120,60'], [new THREE.Vector3(-85, 48, 40), 85, '110,150,230'], [new THREE.Vector3(30, -75, 70), 60, '255,90,40']]
  for (const [p, size, rgb] of nebulae) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: nebulaTexture(rnd, rgb), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.4, fog: false }))
    s.position.copy(p)
    s.scale.setScalar(size)
    scene.add(s)
  }
  // 卫星轨道上的尘埃带（代替原来的虚线轨道）
  const dust = []
  for (let i = 0; i < 2600; i++) {
    const a = rnd() * Math.PI * 2
    const rr = ORBIT + gauss(rnd) * 0.55
    const y = gauss(rnd) * 0.18
    const p = new THREE.Vector3(Math.cos(a) * rr, Math.sin(a) * rr * Math.sin(TILT) * 0.9 + y, Math.sin(a) * rr * Math.cos(TILT))
    const t = rnd() < 0.3 ? [1, 0.6, 0.35] : [0.6, 0.66, 0.78]
    dust.push({ p: [p.x, p.y, p.z], c: t.map((x) => x * (0.1 + rnd() * 0.18)), s: 0.18 + rnd() * 0.3 })
  }
  const dustMat = starMaterial(pr, 1)
  const dustCloud = pointCloud(dust, dustMat)
  scene.add(dustCloud)

  // ---------- 选中卫星时的条目小球 ----------
  const orbGeo = new THREE.SphereGeometry(0.06, 24, 16)
  let orbs = []
  const orbGroup = new THREE.Group()
  scene.add(orbGroup)
  function buildOrbs() {
    for (const o of orbs) { orbGroup.remove(o.mesh); o.mesh.material.dispose() }
    orbs = []
    const rows = sel >= 0 ? [...box.querySelectorAll('.star-fan .row')] : []
    rows.forEach((row, j) => {
      const mesh = new THREE.Mesh(orbGeo, new THREE.MeshPhysicalMaterial({ color: 0x1a1c21, roughness: 0.1, clearcoat: 1, emissive: ORANGE, emissiveIntensity: 0.12, envMapIntensity: 1.2 }))
      mesh.userData.orb = j
      orbGroup.add(mesh)
      orbs.push({ mesh, row, a: (j / rows.length) * Math.PI * 2, hot: 0 })
    })
  }

  // ---------- 标签：编号 + 细引线 + 名字，钉在卫星上 ----------
  const labels = new CSS2DRenderer()
  labels.domElement.className = 'star-tags'
  box.appendChild(labels.domElement)
  const tags = nodes.map((n, i) => {
    const el = document.createElement('div')
    el.className = 'sat-pin'
    el.innerHTML = `<button class="sat-tag" type="button" data-sat="${i}"><span class="idx">${String(i + 1).padStart(2, '0')}</span><i class="rule"></i>`
      + `<span class="txt"><b>${esc(n.label)}</b><em>${esc(n.en)}</em><small><span class="num">${esc(Number(n.count).toLocaleString('en-US'))}</span> · ${esc(n.sub)}</small></span></button>`
    const obj = new CSS2DObject(el)
    obj.center.set(0, 0)
    sats[i].g.add(obj)
    return { el, obj }
  })

  // 悬停条目时从小球连到右边那一条的线（只连一条）
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('class', 'star-link')
  svg.innerHTML = '<path d=""/><circle r="3"/>'
  box.appendChild(svg)

  // ---------- 后期 ----------
  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  const bokeh = new BokehPass(scene, camera, { focus: 12, aperture: 0.0016, maxblur: 0.0045 })
  composer.addPass(bokeh)
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.4, 0.93)
  composer.addPass(bloom)
  const vignette = new ShaderPass(VIGNETTE)
  composer.addPass(vignette)
  composer.addPass(new OutputPass())

  // ---------- 镜头 ----------
  const rig = lastRig ? { ...lastRig, target: lastRig.target.clone() } : { target: new THREE.Vector3(), dist: 28, az: 0.9, el: 0.62, off: 0 }
  let tween = null
  let W = 0
  let H = 0
  const compact = () => W < 720
  function goalFor(i) {
    const fan = box.querySelector('.star-fan')
    const fanW = fan && !compact() ? box.getBoundingClientRect().right - fan.getBoundingClientRect().left : 0
    if (i >= 0) {
      const p = satPos[i]
      const phi = Math.atan2(p.z, p.x)
      return { target: p.clone().multiplyScalar(0.92), dist: compact() ? 7 : 6.2, az: phi + 0.8, el: 0.34, off: compact() ? 0 : (fanW + 24) / 2 }
    }
    return { target: new THREE.Vector3(0, 0, 0), dist: compact() ? 17 : 14, az: rig.az, el: 0.5, off: compact() ? 0 : -W * 0.1 }
  }
  function flyTo(i, ms = 1500) {
    const to = goalFor(i)
    // 方位角走近的那一边
    to.az = rig.az + Math.atan2(Math.sin(to.az - rig.az), Math.cos(to.az - rig.az))
    if (still || ms === 0) { Object.assign(rig, to); tween = null; return }
    const from = { ...rig, target: rig.target.clone() }
    const p0 = camPos(from)
    const p1 = camPos(to)
    const mid = p0.clone().add(p1).multiplyScalar(0.5)
    const flat = Math.hypot(mid.x, mid.z) || 1
    const reach = Math.max(Math.hypot(p0.x, p0.z), Math.hypot(p1.x, p1.z)) * 1.2
    mid.x *= reach / flat
    mid.z *= reach / flat
    mid.y += 2.5
    tween = { from, to, p0, p1, mid, t0: clock(), ms }
  }
  function camPos(r) {
    const c = Math.cos(r.el)
    return new THREE.Vector3(r.target.x + r.dist * c * Math.cos(r.az), r.target.y + r.dist * Math.sin(r.el), r.target.z + r.dist * c * Math.sin(r.az))
  }
  function applyRig() {
    const c = Math.cos(rig.el)
    camera.position.set(rig.target.x + rig.dist * c * Math.cos(rig.az), rig.target.y + rig.dist * Math.sin(rig.el), rig.target.z + rig.dist * c * Math.sin(rig.az))
    camera.lookAt(rig.target)
    if (W && H) camera.setViewOffset(W, H, rig.off, 0, W, H)
    bokeh.uniforms.focus.value = rig.dist
  }

  const resize = () => {
    W = cv.clientWidth
    H = cv.clientHeight
    if (W < 40 || H < 40) return
    renderer.setSize(W, H, false)
    composer.setSize(W, H)
    composer.setPixelRatio(pr)
    labels.setSize(W, H)
    camera.aspect = W / H
    camera.updateProjectionMatrix()
    if (!tween) Object.assign(rig, { off: goalFor(sel).off })
  }

  // ---------- 交互：拖动环视、点卫星飞过去、点小球打开条目 ----------
  const ray = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  let down = null
  let hoverOrb = -1
  const pickAt = (ev) => {
    const b = cv.getBoundingClientRect()
    ndc.set(((ev.clientX - b.left) / b.width) * 2 - 1, -((ev.clientY - b.top) / b.height) * 2 + 1)
    ray.setFromCamera(ndc, camera)
    const hits = ray.intersectObjects([...sats.map((s) => s.glass), ...orbs.map((o) => o.mesh)], false)
    return hits[0] ? hits[0].object.userData : null
  }
  const onDown = (ev) => { down = { x: ev.clientX, y: ev.clientY, moved: 0 }; cv.setPointerCapture(ev.pointerId) }
  const onMove = (ev) => {
    if (!down) {
      const hit = pickAt(ev)
      cv.style.cursor = hit ? 'pointer' : 'grab'
      const o = hit && hit.orb !== undefined ? hit.orb : -1
      if (o !== hoverOrb) {
        hoverOrb = o
        orbs.forEach((it, j) => it.row.classList.toggle('hot', j === o))
        if (still) render()
      }
      return
    }
    const dx = ev.clientX - down.x
    const dy = ev.clientY - down.y
    down.moved += Math.abs(dx) + Math.abs(dy)
    down.x = ev.clientX
    down.y = ev.clientY
    if (down.moved < 4) return
    if (tween) {
      // 飞到一半被拖：从镜头现在的位置接手
      const d = camera.position.clone().sub(rig.target)
      rig.dist = d.length()
      rig.el = Math.asin(d.y / rig.dist)
      rig.az = Math.atan2(d.z, d.x)
      tween = null
    }
    cv.style.cursor = 'grabbing'
    rig.az += dx * 0.005
    rig.el = Math.max(-0.15, Math.min(1.1, rig.el + dy * 0.004))
    if (still) render()
  }
  const onUp = (ev) => {
    if (down && down.moved < 4) {
      const hit = pickAt(ev)
      if (hit && hit.orb !== undefined && orbs[hit.orb]) location.hash = orbs[hit.orb].row.getAttribute('href').slice(1)
      else if (hit && hit.sat !== undefined && onPick) onPick(hit.sat)
    }
    down = null
    cv.style.cursor = 'grab'
  }
  cv.addEventListener('pointerdown', onDown)
  cv.addEventListener('pointermove', onMove)
  cv.addEventListener('pointerup', onUp)
  cv.addEventListener('pointercancel', onUp)
  // 标签是 button[data-sat]，点击由网页那边统一处理（app.js 里 #detail 的点击）
  cv.style.cursor = 'grab'
  cv.style.touchAction = 'pan-y'

  // ---------- 每帧 ----------
  const t0 = clock()
  let last = t0
  let raf = 0
  let alive = true
  let visible = true
  let slow = 0
  let frames = 0
  const tmp = new THREE.Vector3()
  const camDir = new THREE.Vector3()

  function render(now = clock()) {
    if (W < 40 || H < 40) return
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    const t = still ? 6 : (now - t0) / 1000
    // 镜头
    if (tween) {
      const u = Math.min(1, (now - tween.t0) / tween.ms)
      const e = ease(u)
      const { from, to, p0, p1, mid } = tween
      // 镜头沿一条往外、往上拱的二次曲线飞，绕开中间的源石，不会穿模
      const k = 1 - e
      camera.position.set(0, 0, 0).addScaledVector(p0, k * k).addScaledVector(mid, 2 * k * e).addScaledVector(p1, e * e)
      rig.target.lerpVectors(from.target, to.target, e)
      rig.off = from.off + (to.off - from.off) * e
      camera.lookAt(rig.target)
      if (W && H) camera.setViewOffset(W, H, rig.off, 0, W, H)
      bokeh.uniforms.focus.value = camera.position.distanceTo(rig.target)
      if (u >= 1) { Object.assign(rig, to, { target: to.target.clone() }); tween = null }
    } else if (!still && !down && !box.querySelector('.sat-tag:hover')) {
      rig.az += dt * (sel >= 0 ? 0.025 : 0.045)
    }
    if (!tween) applyRig()
    // 核心
    core.rotation.y = t * 0.12
    const pulse = 0.85 + 0.15 * Math.sin(t * 2.1)
    fire.intensity = 7 + 4 * pulse
    // 镜头离源石近了（飞到卫星跟前时源石在画面边上），光晕跟着收，免得糊成一大片
    const near = Math.max(0, Math.min(1, (camera.position.length() - 7) / 6))
    coreGlow.material.opacity = (0.3 + 0.12 * pulse) * (0.15 + 0.85 * near)
    const sp = sparkGeo.attributes.position
    sparkData.forEach(([a, s, k, ph], j) => {
      const life = (t * (0.1 + 0.16 * s) + ph) % 1
      const rr = 0.2 + k * 1.1
      sp.setXYZ(j, Math.cos(a + t * 0.1) * rr, -0.4 + life * 2.6, Math.sin(a + t * 0.1) * rr)
    })
    sp.needsUpdate = true
    sparkMat.uniforms.uBright.value = 1
    // 卫星
    sats.forEach((s, i) => {
      const want = i === sel ? 1 : 0
      s.on += (want - s.on) * (still ? 1 : Math.min(1, dt * 4))
      s.inner.rotation.y = t * 0.35 + i
      s.g.position.y = satPos[i].y + Math.sin(t * 0.6 + i * 1.3) * 0.05
      s.light.intensity = 0.8 + 3.2 * s.on
      s.halo.material.opacity = s.on
      s.halo.rotation.z = t * 0.4
      s.inner.userData.veinMat.color.setRGB(1.3 + 1.6 * s.on, 0.37 + 0.45 * s.on, 0.1 + 0.12 * s.on)
    })
    // 条目小球：围着选中卫星转一圈，环面朝着镜头
    if (orbs.length && sel >= 0) {
      const c = sats[sel].g.position
      camDir.subVectors(camera.position, c).normalize()
      const u = new THREE.Vector3(0, 1, 0).cross(camDir).normalize()
      const v = camDir.clone().cross(u).normalize()
      orbs.forEach((o, j) => {
        const a = o.a + t * 0.12
        const hot = o.row.matches(':hover, :focus-visible, .hot') ? 1 : 0
        o.hot += (hot - o.hot) * (still ? 1 : Math.min(1, dt * 8))
        tmp.copy(c).addScaledVector(u, Math.cos(a) * 1.2).addScaledVector(v, Math.sin(a) * 0.8).addScaledVector(camDir, Math.sin(a) * -0.35)
        o.mesh.position.copy(tmp)
        o.mesh.scale.setScalar(1 + o.hot * 0.5)
        o.mesh.material.emissiveIntensity = 0.12 + o.hot * 1.4
      })
    }
    starMat.uniforms.uTime.value = t
    dustMat.uniforms.uTime.value = t
    dustCloud.rotation.y = t * 0.01
    vignette.uniforms.uTime.value = t

    composer.render()
    labels.render(scene, camera)
    layoutTags()
    drawLink()
  }

  // 标签：屏幕上离卫星边缘 8px 起；飞镜头时只留选中那颗；离得近的先摆，压到别人的就藏
  const proj = new THREE.Vector3()
  function layoutTags() {
    if (compact()) { for (const tg of tags) tg.el.classList.add('off'); return }
    const placed = []
    const order = tags.map((tg, i) => {
      sats[i].g.getWorldPosition(proj)
      return { tg, i, d: proj.distanceTo(camera.position) }
    }).sort((a, b) => a.d - b.d)
    for (const { tg, i, d } of order) {
      const rpx = (0.5 / d) * (H / 2) / Math.tan((camera.fov * Math.PI) / 360)
      tg.el.style.setProperty('--r', `${rpx.toFixed(1)}px`)
      tg.el.style.setProperty('--fade', String(Math.max(0.45, Math.min(1, 1.35 - d / 22))))
      let off = sel >= 0 && i !== sel
      if (!off) {
        const btn = tg.el.firstElementChild
        const r = btn.getBoundingClientRect()
        if (placed.some((p) => !(r.right < p.left || r.left > p.right || r.bottom < p.top || r.top > p.bottom))) off = true
        else placed.push(r)
      }
      tg.el.classList.toggle('off', off)
      tg.el.classList.toggle('on', i === sel)
      // 标签往右放不下就翻到左边
      sats[i].g.getWorldPosition(proj).project(camera)
      const sx = (proj.x * 0.5 + 0.5) * W
      tg.el.classList.toggle('flip', sx + 250 > W)
    }
  }
  function drawLink() {
    const path = svg.firstElementChild
    const dot = svg.lastElementChild
    const o = orbs.find((it) => it.hot > 0.5)
    if (!o || compact()) { path.setAttribute('d', ''); dot.setAttribute('r', '0'); return }
    proj.copy(o.mesh.position).project(camera)
    const bx = box.getBoundingClientRect()
    const cb = cv.getBoundingClientRect()
    const x = (proj.x * 0.5 + 0.5) * cb.width + cb.left - bx.left
    const y = (-proj.y * 0.5 + 0.5) * cb.height + cb.top - bx.top
    const rb = o.row.getBoundingClientRect()
    const ex = rb.left - bx.left
    const ey = rb.top - bx.top + rb.height / 2
    path.setAttribute('d', `M${x.toFixed(1)},${y.toFixed(1)} C${(x + (ex - x) * 0.5).toFixed(1)},${y.toFixed(1)} ${(x + (ex - x) * 0.5).toFixed(1)},${ey.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}`)
    dot.setAttribute('cx', x.toFixed(1))
    dot.setAttribute('cy', y.toFixed(1))
    dot.setAttribute('r', '3')
  }

  function loop(now) {
    if (!alive) return
    raf = requestAnimationFrame(loop)
    if (!visible || document.hidden || typeof window.__arkClock === 'number') return
    const spent = now - last
    render(now)
    // 跑得吃力就降级：先关景深，再把像素比降到 1
    if (++frames > 30 && frames < 240) {
      slow = slow * 0.95 + (spent > 34 ? 1 : 0) * 0.05
      if (slow > 0.5 && bokeh.enabled) { bokeh.enabled = false; slow = 0 } else if (slow > 0.5 && pr > 1) { pr = 1; renderer.setPixelRatio(1); composer.setPixelRatio(1); resize(); slow = 0 }
    }
  }
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
  io.observe(box)
  const ro = new ResizeObserver(() => { resize(); if (still) render() })
  ro.observe(box)
  const onHover = () => { if (still) render() }
  box.addEventListener('pointerover', onHover)

  resize()
  buildOrbs()
  if (!lastRig && !played && sel < 0) {
    // 第一次打开首页：从远处推镜进来
    played = true
    applyRig()
    flyTo(-1, 2600)
  } else {
    played = true
    flyTo(sel, lastRig ? 1500 : 0)
  }
  applyRig()
  if (still) render()
  else raf = requestAnimationFrame(loop)
  // 录屏用：外面推一帧
  window.__arkStep = () => render(clock())

  return {
    select(i) {
      sel = i
      buildOrbs()
      flyTo(i)
      if (still) render()
    },
    redraw() { if (still) render() },
    destroy() {
      alive = false
      cancelAnimationFrame(raf)
      lastRig = { ...rig, target: rig.target.clone() }
      ro.disconnect()
      io.disconnect()
      box.removeEventListener('pointerover', onHover)
      labels.domElement.remove()
      svg.remove()
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose()
        if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose() }
      })
      envTex.dispose()
      pmrem.dispose()
      composer.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

window.ArkStar3D = { supported, mount }
