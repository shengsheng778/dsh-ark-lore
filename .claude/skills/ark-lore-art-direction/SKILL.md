---
name: ark-lore-art-direction
description: 方舟记忆库网页版（仓库 网页/ 目录：star.js、style.css、app.js、play.css）的美术规格。动首页源石星图、任何 3D 场景、配色、字体、标签和面板、镜头动效之前先读；改完按第 10 节验收，自己截图录动效对照参考，不要只看测试过没过。
---

# 方舟记忆库 · 美术规格 v1

写于 2026-12-12。起因：PR 12 的「源石星图」被评「廉价」。诊断见第 9 节禁止清单，几乎每一条都来自那一版的截图。本规格里的数值都是**起点值**，可以调，但调之前先按第 10 节截图对比，调完把新值写回这里。

## 0. 一句话方向和硬约束

**方向**：A 的真 3D 场景 + B 的方舟工业终端文字层。
- 场景（WebGL / three.js）负责「质感」：黑曜石源石、真玻璃卫星、溢光、雾、星河。写实、安静、暗。
- 文字层（DOM / CSS）负责「方舟味」：编号、细线、几何角标、大号等宽数字、克制的英文副标。平、硬、准。
- 两层之间只用**细引线**连接，不用毛玻璃卡片把文字「贴」在 3D 上。

**硬约束**（任何改动都不能破）：
1. `ark-lore web` 生成的是**单文件**，要能双击离线打开。three.js 和所有 3D 代码要打包内联；不加载外部 HDR、贴图、字体、CDN。环境光照用代码生成（见 5.2）。
2. 不用鹰角的任何素材、logo、立绘、游戏截图。源石、星图全部程序生成。页脚保留「UNOFFICIAL · 游戏内容版权归鹰角网络」。
3. 必须有无 WebGL 的降级路径（见第 8 节），不能白屏。
4. 3D 代码体积预算：打包压缩后 gzip ≤ 250 KB（three 只引用用到的模块，用 esbuild 之类做 tree-shaking）。

## 1. 视觉目标与反目标

要像：深空观测站里的档案终端。一块会呼吸的黑曜石源石悬在雾里，周围几颗玻璃样本球，星河斜穿背景，文字像仪器读数一样钉在旁边。
不要像：Windows 屏保、雷达扫描图、2010 年代 Flash 网站、手机壁纸、科技公司 PPT 封面。

三条判断标准，每次改完问自己：
- **光是不是从物体里来的？**（溢光、反射、折射是真的，不是画一个渐变圆）
- **远近是不是一眼可读？**（雾、景深、亮度、大小四个线索至少占三个）
- **文字是不是只有一种语气？**（编号 + 细线 + 等宽数字，全站统一，不混入圆角卡片）

## 2. 配色

### 2.1 深色档（主档，首页默认）

| token | 色值 | 用在哪 |
|---|---|---|
| `--bg` | `#06070A` | 页面底、three 场景 `background` 和 `fog` 颜色（三者必须同色，否则雾边会露馅） |
| `--bg-slab` | `#0C0E12` | 侧栏、清单面板底 |
| `--bg-raised` | `#13161C` | 输入框、按钮底 |
| `--line` | `rgba(190,205,230,.10)` | 细线、分隔线 |
| `--line-strong` | `rgba(190,205,230,.22)` | 引线、选中态边线 |
| `--text` | `#E6EAF0` | 正文主色 |
| `--text-2` | `#9AA3B0` | 次要说明 |
| `--text-3` | `#5C6470` | 编号、英文副标、页脚 |
| `--accent` 源石橙 | `#FF5A1F` | 选中、可点、发光裂纹 |
| `--accent-hot` | `#FF8A4C` | 只用于发光核心和 hover 高亮 |
| `--ice` 冷蓝 | `#7FA8FF` | 轮廓光、星云、玻璃里的冷色、次级数据 |
| `--ice-soft` | `#BFD3FF` | 星星主色、玻璃衰减色 |
| `--caution` 警示黄 | `#F2C14E` | 只用于「施工中/实验功能」标记和警示斜纹，全站出现不超过 2 处 |

**比例**（按屏幕面积估）：黑灰 ≈ 85%，冷蓝（含星河、轮廓光）≈ 10%，源石橙 ≤ 4%，警示黄 ≤ 1%。
橙色是「稀缺」的：同一屏里只有中心源石、选中的那颗卫星、hover 的那一行是橙的。其余可点元素用 `--text`/`--line-strong`，不要全部染橙。
冷蓝的作用是压住橙色，让橙显得热；**不要**把冷蓝用在按钮和文字强调上。

### 2.2 浅色档

规则：**页面和文字层变浅，3D 视口不变浅**。首页的 3D 场景在浅色档里依然是深色，作为一块嵌在浅色页面里的「观测窗」（四周 1px `--line` 边 + 四角几何角标，见 3.4）。PR 12 把玻璃球和晶体直接改成白色材质，结果像塑料泡沫球，禁止再这么做。

| token | 色值 |
|---|---|
| `--bg` | `#ECEEF1` |
| `--bg-slab` | `#E2E5E9` |
| `--bg-raised` | `#FFFFFF` |
| `--line` | `rgba(20,24,32,.10)` |
| `--line-strong` | `rgba(20,24,32,.24)` |
| `--text` | `#14171C` |
| `--text-2` | `#4E5560` |
| `--text-3` | `#868D98` |
| `--accent` | `#E84A12`（浅底上要比深色档略深，文字用 `#B83A0A` 保证对比度 ≥ 4.5） |
| `--ice` | `#3D6BD6` |

### 2.3 3D 里的颜色（线性空间，代码里用 `THREE.Color`）

- 源石体：`#15161B`（不是纯黑，纯黑吃掉所有反射）
- 裂纹发光：`#FF5A1F` × 3～5 倍强度，`toneMapped:false`（让 bloom 只抓它）
- 内核点光：`#FF6A2A`
- 主光：`#DCE6FF`（偏冷白），轮廓光：`#7FA8FF`
- 星星色温表：冷白 `#CFE0FF` 60%，纯白 25%，暖 `#FFC39A` 15%，每颗再乘 0.4～1.2 的亮度随机

## 3. 字体与排版

### 3.1 字体栈

单文件离线，中文字体**不内嵌**（几 MB），用系统栈；西文和数字可以子集化内嵌（每个 woff2 ≤ 40 KB，base64 进 CSS）。

```css
--sans: "HarmonyOS Sans SC", "MiSans", "PingFang SC", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif;
--display: "Barlow Condensed", "Bahnschrift", "DIN Alternate", var(--sans);   /* 英文大标题、分类英文名 */
--mono: "JetBrains Mono", ui-monospace, "SF Mono", Consolas, monospace;     /* 编号、数字、坐标 */
```

授权（截至 2026-12-12 查到的）：
- **JetBrains Mono**：SIL OFL，可内嵌、可随网页分发。
- **Barlow Condensed**：Google Fonts 上的 OFL 字体，可内嵌。内嵌前在仓库里放一份它的 OFL.txt。
- **MiSans**：小米官方 FAQ 说可免费商用、可在软件里嵌入，但**要在软件里注明使用了 MiSans**。如果内嵌，页脚加一句。现在只在系统栈里引用，不内嵌，就不用注明。
- **HarmonyOS Sans**：没查到能直接引用的授权原文，只放在系统栈里，不内嵌。
- **Bender**：方舟游戏里基建界面用的就是它（PRTS/B 站方舟 wiki 字体列表），但网页内嵌授权没查到。**不要内嵌**，用 Barlow Condensed 近似。

### 3.2 字号与层级（桌面 1440 宽）

| 层级 | 字体 | 字号/行高 | 字重 | 字距 | 例子 |
|---|---|---|---|---|---|
| 主标题 | `--sans` | 40/48 | 700 | -0.01em | 让泰拉的每一段记录，都找得到来处。 |
| 大数字 | `--mono` | 36/40 | 300 | 0 | 503 |
| 分类名 | `--sans` | 15/20 | 600 | 0 | 势力·地区 |
| 英文副标 | `--display` | 11/14 | 500 | 0.16em，全大写 | FACTIONS |
| 编号 | `--mono` | 10/12 | 400 | 0.08em | 02 / 06 |
| 正文 | `--sans` | 14/22 | 400 | 0 | 条目简介 |
| 说明/页脚 | `--mono` | 11/16 | 400 | 0.04em | ENTITIES 503 / EVENTS 607 |

数字一律 `font-variant-numeric: tabular-nums`。手机（< 720 宽）主标题 28/36，其余降一档。

### 3.3 编号体系

方舟味的一半来自编号。全站统一格式：
- 分类：`01 / 06`、`02 / 06`……（顺序固定：干员·人物、势力·地区、概念、时间线、剧情、梗）
- 区块标题：`TA-02 · FACTIONS`（TA = Terra Archive）
- 坐标/读数装饰：`RA 04h 21m · DEC +12°`、`VOL. 1.1.1`，用 `--text-3`，只放在角落，不超过 2 处
- 条目序号：`#0042`，四位补零

### 3.4 几何元素（只用这几种）

- **细线**：1px，`--line`；强调用 `--line-strong`。不要 2px 以上的线。
- **角标**：四角各一个 L 形，臂长 10px，1px，`--line-strong`。用在观测窗、选中的分类标签、清单面板。用 CSS `background` 渐变或 SVG 画，不用图片。
- **小方块**：4×4px 实心，标在编号前；选中态变 `--accent` 并带 `0 0 8px` 同色光。
- **斜纹**：45°，条宽 4px 间距 4px，`--caution` 透明度 .6，只用于实验功能标记。
- **刻度**：清单面板左边一条竖线，每行对应一个 6px 横向刻度。

禁止：圆角大于 4px 的卡片、毛玻璃卡片当标签、胶囊形徽章、渐变描边、emoji。按钮圆角 ≤ 4px（PR 12 的胶囊按钮改掉）。

## 4. 首页构图（1440×900 为基准）

- 主标题区：左侧，`left: 48px`，宽 ≤ 420px，垂直居于上三分之一。后面垫一层从左到右的渐变遮罩 `linear-gradient(90deg, var(--bg) 0%, transparent 38%)`，保证文字压在场景上也可读。
- 源石中心：屏幕坐标约 (62%, 52%)。不要放正中，给左边标题留气口。
- 卫星轨道半径：源石半径的 2.6～3.0 倍，轨道面倾斜 18°～25°。
- 选中某颗卫星后：卫星移到约 (42%, 50%)，源石退到它后方偏左、被雾吃掉一半亮度；右侧清单面板占 `right: 0` 宽 380px。
- 相机：`PerspectiveCamera` FOV 35（不要 50 以上，广角会让球变形、显得廉价），near 0.1，far 200。

## 5. 3D 场景

### 5.1 渲染器

```js
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
renderer.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 1.5 : 1.75))
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.0          // 0.85～1.15 之间调
scene.background = new THREE.Color(BG)      // 和 --bg、fog 同色
scene.fog = new THREE.FogExp2(BG, 0.04)     // 0.03～0.05；总览镜头距离 11 左右时，最远的卫星亮度应掉到 60% 左右
```

色调映射选 ACES：对比强、暗部沉，适合这个场景。代价是高亮的橙会往黄、往白偏（three.js 论坛的色调映射对比帖有实测）。如果裂纹变成「黄白色」，先把裂纹强度倍数从 5 降到 3；还不行就换 `AgXToneMapping`（更平、色相更准），再用后期把对比拉回来。

### 5.2 环境光照（必须自建，不能用现成 RoomEnvironment 原样）

玻璃和黑曜石的质感全靠反射。实测 `RoomEnvironment` 原样用会在玻璃球上反出一排白色方块高光，一看就是假的。自建一个只有三块柔光板的小场景，交给 PMREM：

```js
function makeEnv(renderer) {
  const s = new THREE.Scene()
  const panel = (color, intensity, w, h, pos) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }))
    m.position.set(...pos); m.lookAt(0, 0, 0); s.add(m)
  }
  panel('#DCE6FF', 2.5, 6, 2,  [-4, 6, 4])   // 左上冷白长条：主高光
  panel('#7FA8FF', 1.5, 3, 8,  [5, 1, -5])   // 右后冷蓝竖条：轮廓
  panel('#FF6A2A', 2.0, 4, 1,  [0, -3, 2])   // 下方暖橙：源石映上来的火光
  const env = new THREE.PMREMGenerator(renderer).fromScene(s, 0.04).texture
  return env
}
scene.environment = makeEnv(renderer)
scene.environmentIntensity = 0.6   // 0.4～0.9
```

高光要是**长条形、柔边**，这是「贵」的关键。

### 5.3 灯光

| 灯 | 类型 | 颜色 | 强度起点 | 位置 |
|---|---|---|---|---|
| 主光 | DirectionalLight | `#DCE6FF` | 3.0（2.5～3.5） | 左上前方 (-4, 6, 5) |
| 轮廓光 | DirectionalLight | `#7FA8FF` | 2.0（1.5～2.5） | 右后方 (3, 2, -6) |
| 内核火 | PointLight | `#FF6A2A` | 40（30～60），distance 8，decay 2 | 源石根部 (0, 0.4, 0)，强度随呼吸 ±15%，周期 2.8s |

不开阴影（贵，而且太空里没有地面接阴影）。

### 5.4 源石晶簇（中心）

- **形状**：保留现在 star.js 里 `druse()` 的生成逻辑（5～6 边、半径不等、尖头偏心、两级斜切），转成 `BufferGeometry` 用 `flatShading:true`。**不要**用 `ConeGeometry`/`CylinderGeometry` 直接拼，实测看起来像一丛草。
- **材质**：
```js
const obsidian = new THREE.MeshPhysicalMaterial({
  color: '#15161B', metalness: 0.1, roughness: 0.22,   // roughness 0.15～0.3
  clearcoat: 1, clearcoatRoughness: 0.08, ior: 1.6,
  envMapIntensity: 1.6, flatShading: true,
})
```
- **裂纹**：沿 `veins` 那几条棱生成细长棱柱（截面半径 = 晶体半径 × 0.05），挂成晶体的子物体，材质 `MeshBasicMaterial({ color: new Color('#FF5A1F').multiplyScalar(4), toneMapped:false })`。强度随内核呼吸同步。
- **根部**：晶簇底下的扁石用同一材质，`roughness` 提到 0.5，`emissive '#FF4A14'`、`emissiveIntensity 0.08`，表现被内火映红。
- **火星粒子**：60～120 个 `Points`，从根部往上飘，`AdditiveBlending`，`depthWrite:false`，大小 1.5～2.5px，寿命 2～4s，透明度按 `sin(life·π)`。
- **光晕**：靠 bloom + 内核点光出来。如果非要加 Sprite 光晕：缩放 ≤ 晶簇半径 × 3，`opacity` ≤ 0.35，贴图用指数衰减（`exp(-6r²)`），否则会变成一个红色大圆盘（实测踩过）。

### 5.5 玻璃卫星

```js
const glass = new THREE.MeshPhysicalMaterial({
  transmission: 1, thickness: 0.35, ior: 1.45, roughness: 0.06,
  clearcoat: 0.6, clearcoatRoughness: 0.05, specularIntensity: 0.6,
  attenuationColor: new THREE.Color('#CFE0FF'), attenuationDistance: 4,
  dispersion: 1.0,          // 0.5～2，边缘一点彩虹
  envMapIntensity: 0.45,    // 0.3～0.6；太高就成了镀铬球
})
```
- 球体 `SphereGeometry(r, 64, 32)`，半径约为源石半径的 0.4 倍。
- 球里放一小簇源石（`druse` 3～4 根，缩放 0.28），材质用 obsidian 的克隆加 `emissive '#FF5A1F'`、`emissiveIntensity` 0.10～0.20（选中时 0.6，并在里面加一个 intensity 6 的小点光）。
- **透射需要背后有东西可折射**：纯黑背景前的玻璃球会变成镀铬球。所以背景必须有星河带和星云（5.7），玻璃才「透」。
- 每颗球外加一圈极细的环：`RingGeometry(r·1.24, r·1.25, 128)`，`--ice-soft`，opacity 0.3，始终朝向相机。选中时换成 `--accent`、opacity 0.9，并做一次 400ms 的外扩脉冲。
- **不要**再在球上叠线框二十面体。

### 5.6 条目小球（选中卫星后展开的那一圈）

- 用一个 `InstancedMesh`（最多 24 个），不用透射材质（太贵）：`MeshStandardMaterial({ color:'#1A1D23', roughness:0.35, metalness:0.2 })` + 每个实例一个 emissive 小点。
- 排成一圈绕卫星的倾斜环，半径为卫星半径 × 2.6，整体缓慢自转 0.12 rad/s。
- hover（或右侧清单 hover 对应行）：缩放 1.25、emissive 换成 `--accent-hot`，180ms。
- **连线规则**：小球到卫星的辐条 opacity 0.08；小球到右侧清单的引线**只画当前 hover 的那一条**（PR 12 每颗都拉一条，缠成面条，禁止）。

### 5.7 星空、星河带、星云

- **星空**：`Points` 3000～5000 颗，分布在半径 60 的球面上，色温见 2.3，`sizeAttenuation:false`，大小 1.0～2.2px（亮的少），`fog:false`，`depthWrite:false`。闪烁用顶点着色器里的 `sin(time·f + phase)`，幅度 ±25%，只给 20% 的星星。
- **星河带**：再加一组 12000～20000 颗的 `Points`，沿一个倾斜 25°～35° 的大圆分布，厚度按高斯分布（σ ≈ 4），亮度比背景星低一半，颜色偏 `--ice-soft`。这条带斜穿画面，是空间感的主要来源，替代 PR 12 的地面网格。
- **星云**：2～3 个大 Sprite，径向渐变贴图，`AdditiveBlending`：冷蓝一团（opacity 0.08～0.12）在左上远处，源石橙一团（0.10～0.15）在右下远处，大小 40～60。不要超过 3 团。
- **地面**：**不要网格，不要极坐标环**。如果需要「地平面」感，用一圈很淡的尘埃盘：3000 颗粒子分布在 y = -2.2 的圆环里（内径 3，外径 9），opacity 0.15，随雾消失。

### 5.8 轨道和连线

- 卫星轨道：一条实线（不要虚线），`Line2`/`LineMaterial` 宽 1px，`--ice-soft`，opacity 0.12。
- 源石到卫星的弧：默认 opacity 0.06；选中的那条 `--accent` opacity 0.8，上面跑一个光点（`toneMapped:false`，乘 3 倍让 bloom 抓到），周期 2.4s。

### 5.9 后期

顺序：`RenderPass` → `UnrealBloomPass` →（聚焦时）`BokehPass` → 暗角+颗粒 `ShaderPass` → `OutputPass`。

| 效果 | 参数起点 | 范围 | 备注 |
|---|---|---|---|
| Bloom | strength 0.7，radius 0.5，threshold 0.9 | strength 0.5～1.0，radius 0.4～0.6，threshold 0.85～0.95 | 分辨率用画布的一半。threshold 高 + 发光物 `toneMapped:false` 倍增 = 只有裂纹、光点、内核会溢光，玻璃和文字不糊 |
| 景深 Bokeh | focus = 相机到选中卫星的距离，aperture 0.0004，maxblur 0.008 | aperture 0.0002～0.0008，maxblur 0.005～0.01 | **只在聚焦某颗卫星时开**，总览不开；手机不开 |
| 暗角 | offset 1.0，darkness 1.1 | darkness 0.9～1.3 | 四角压暗，视线往中间收 |
| 颗粒 | amount 0.035，每帧换种子 | 0.025～0.05 | 去掉「数码干净感」；`prefers-reduced-motion` 时固定种子 |

`UnrealBloomPass` 官方文档要求渲染器开色调映射；记得窗口缩放时 `composer.setSize()`、`bloom.setSize()`。

## 6. 标签与 UI 层

### 6.1 卫星标签（CSS2DRenderer）

- 用 three.js 的 `CSS2DRenderer` / `CSS2DObject`，锚点挂在卫星球心。
- **结构**（从上到下）：
  ```
  ■ 02 / 06                   ← 小方块 + 编号，--mono 10px，--text-3
  势力·地区  FACTIONS          ← --sans 15px 600 + --display 11px 全大写 --text-3
  38                          ← --mono 24px 300，tabular-nums
  国家 19 · 组织 15             ← --sans 12px --text-2
  ```
- **没有底板**。不要毛玻璃、不要圆角卡。可读性靠：文字 `text-shadow: 0 0 12px var(--bg), 0 0 2px var(--bg)`。
- **引线**：从球的边缘（不是球心）出发，先 45° 斜出 24～40px，再水平 16px 到文字块，1px `--line-strong`。用一个绝对定位的 SVG 覆盖层统一画所有引线，每帧更新。
- 文字块放在球的哪一侧：看球的屏幕坐标在源石左边还是右边，左边的标签往左放、右边的往右放，永远不压在源石上。
- **遮挡**：每 100ms 对每个锚点从相机做一次射线检测，被源石挡住就 `opacity:0`（200ms 过渡）。
- **防重叠**：每帧按深度从近到远排序，逐个取 `getBoundingClientRect()`，和已放下的矩形相交就隐藏（近的赢）。
- **出界**：投影后离视口边缘 < 24px 的直接隐藏，不留被切半的标签（PR 12 左边切出半张「52 人物」）。
- **聚焦时**：非选中卫星的标签直接 `opacity:0; pointer-events:none`，不是 0.4 的半透明残影。选中的标签换角标框（3.4）+ `--accent` 小方块。

### 6.2 左侧索引侧栏（抽屉）

- 顶栏左边「索引」按钮触发，宽 320px，从左滑出，280ms，`cubic-bezier(.2,.8,.2,1)`。
- 底 `color-mix(in srgb, var(--bg-slab) 82%, transparent)` + `backdrop-filter: blur(12px)`；右边 1px `--line`。场景在背后继续渲染但降到 30fps（见 8.3）。
- 每项：编号 `01` + 名称 + 右对齐计数（mono）。当前项左侧 2px `--accent` 竖条。
- `Esc` 关闭，焦点回到按钮；打开时焦点进第一项。点遮罩关闭。

### 6.3 右侧条目清单（选中卫星后）

- 宽 380px，贴右，上下留 96px。头部：`MEMES · 70` + 右边「查看全部 →」（`--accent`）。
- 左边一条竖刻度线（3.4），每行一个 6px 刻度。
- 行：名称 `--sans 14px 600` + 一行简介 `--text-2 12px` 单行省略。行高 44px。最多 12 行，其余进「查看全部」。
- 入场：卫星飞到位后 200ms 开始，逐行从右 12px 处淡入，每行间隔 30ms，单行 240ms。
- 行 hover ↔ 对应小球高亮是**双向**的；只给 hover 的那一行画到小球的引线（5.6）。

### 6.4 顶栏

- 高 64px，底部 1px `--line`，背景透明（首页）/ `--bg` 82% + blur（内页）。
- 品牌：小方块 + 「方舟记忆库」+ 下面一行 `TERRA ARCHIVE · ARK LORE`（`--display` 10px）。
- 搜索框：宽 520px，高 40px，圆角 4px，`--bg-raised`，1px `--line`；聚焦时边线 `--accent`，外加 `0 0 0 4px` 的 `--accent` 14% 光圈。
- 按钮（Play、主题切换）：圆角 4px，不是胶囊。

## 7. 镜头与动效

| 动作 | 时长 | 缓动 | 细节 |
|---|---|---|---|
| 首页入场 | 2.2s | easeOutCubic | 相机从距离 22、俯仰 -0.6、偏航 -40° 推到距离 11、俯仰 -0.36；星星透明度 0→1 用前 1.2s；源石内火从 0 亮起用后 1.0s；标签在最后 400ms 淡入 |
| 飞向卫星 | 1.2s（1.1～1.4） | easeInOutCubic | 目标点线性插值；相机位置在球坐标里插值（距离、偏航、俯仰分别插），中途距离额外拉远 12% 再收回，形成一条弧，不是直线平移；FOV 35→32 |
| 返回总览 | 0.9s | easeInOutCubic | 反向弧；清单面板先 160ms 淡出再动镜头 |
| 闲置自转 | 0.03 rad/s | — | 鼠标停在场景上、拖动中、侧栏打开时暂停；松手 4s 后用 1s 渐入恢复 |
| 拖动环视 | — | 阻尼 0.08 | 俯仰限制在 -1.1～0.1 rad；惯性衰减 |
| 卫星 hover | 180ms | easeOut | 缩放 1.08，内部源石 emissive 0.15→0.4，标签文字 `--text-2`→`--text` |
| 点击反馈 | 400ms | easeOut | 外环从 1.0 扩到 1.4 倍并淡出 |
| 源石呼吸 | 周期 2.8s | sin | 内核光强 ±15%，裂纹强度同步 |

所有动画用同一个时钟（见 10.3 的可控时钟），不要 `setTimeout` 串动画。

`prefers-reduced-motion: reduce` 时：不入场、不自转、飞镜头改成 200ms 交叉淡入直接切换、颗粒固定、火星粒子停、呼吸幅度降到 ±5%。

## 8. 性能与降级

### 8.1 预算

- 桌面集显 1440×900：稳定 60fps。手机中端机：≥ 30fps。
- draw call ≤ 150，三角面 ≤ 30 万，透射材质物体 ≤ 7 个。
- 条目小球、火星、星星全部用 `InstancedMesh` / `Points`，不要一个条目一个 Mesh。

### 8.2 分级

| 等级 | 判定 | 做法 |
|---|---|---|
| 高 | 桌面、`pointer: fine`、宽 ≥ 1024 | 全部效果 |
| 中 | 手机/平板，或高档运行 2s 平均 < 45fps | DPR 上限 1.25；关 Bokeh；bloom 分辨率 1/4；星星 2000、星河 8000；玻璃 `transmission` 换成假玻璃（`transmission:0, transparent:true, opacity:0.25` + 菲涅耳边光） |
| 低 | 中档仍 < 30fps | 关 bloom，改用发光物自身亮度；关雾外的星河；停火星粒子 |
| 无 WebGL | 建不出 WebGL2 上下文 | 首页直接用 2D 布局：六个分类做成编号网格（同一套标签样式），不跑任何 canvas 动画 |

自动降级用帧时间滑动平均，**只降不升**，避免来回抖。

### 8.3 其他

- 检测 WebGL：`try { canvas.getContext('webgl2') } catch {}`，拿到 `null` 就走无 WebGL 分支。Chrome 141 起已经取消了自动掉到 SwiftShader 软渲染的兜底，GPU 被拉黑的机器上建上下文会直接失败，所以这条分支一定会有人走到。
- 页面隐藏（`visibilitychange`）、切到玩法页、详情页盖住首页时：`renderer.setAnimationLoop(null)` 停渲染；侧栏打开时降到 30fps。
- 窗口缩放：节流 100ms 后统一 `setSize`。
- 卸载首页时 `dispose()` 几何、材质、贴图、composer、PMREM。

## 9. 禁止清单（每一条都会立刻显得廉价）

1. 用 canvas 2D 手写投影来假装 3D（PR 12 的做法）。3D 一律 WebGL。
2. 用径向渐变圆、渐变圆盘冒充发光或玻璃。
3. 在球上叠线框多面体网格。
4. 地面网格、极坐标环、雷达扫描线、虚线轨道。
5. 每个条目都拉一条线到面板，或任何超过 3 条同时高亮的连线。
6. 毛玻璃圆角卡片当 3D 标签；胶囊形按钮和徽章；圆角 > 4px。
7. 半透明残留的标签、被视口切掉一半的标签、标签压在源石上。
8. 浅色档把 3D 材质改成白色/浅灰。
9. 全屏只有灰和橙；或者橙色超过屏幕面积 4%。
10. 所有卫星一样大、一样亮、一样清楚（没有远近）。
11. 1px 方块当星星、均匀撒点；星星全是纯白。
12. 线性/匀速的镜头移动；镜头直线平移穿过场景。
13. `RoomEnvironment` 原样当环境贴图（方块高光）；纯黑背景前放透射玻璃（变镀铬球）。
14. 大而亮的 Sprite 光晕（变成一个色块圆盘）。
15. 外部请求：CDN、HDR、网络字体。单文件要离线能开。
16. FOV ≥ 50 的广角镜头。
17. 系统默认 sans 做数字（数字用 `--mono`，tabular-nums）。

## 10. 验收

### 10.1 每次改完的固定流程

1. `node cli.js web` 生成到 `ark-lore-web/`，再用一个本地 http 服务打开（`python3 -m http.server`），同时也双击 `index.html` 用 `file://` 打开一次，确认离线单文件能跑。
2. 跑无头浏览器截图和录帧（10.2、10.3）。
3. 拿截图对照第 11 节参考和第 9 节禁止清单逐条过 10.4 的检查表。
4. 在 PR 描述里贴：首页深/浅、聚焦两颗不同卫星、hover 一行、侧栏打开、手机 390×844，各一张；外加一段 6～10 秒的动效视频（入场 + 飞一次 + 返回）。

### 10.2 无头浏览器跑 WebGL 的注意事项

- 没有 GPU 的机器上要显式开 SwiftShader，否则 WebGL 上下文建不出来、截图全黑：
  ```
  --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist
  ```
  （`--enable-unsafe-swiftshader` 是 Chrome 官方说明里保留软件 WebGL 的开关，只用于本地测试，不要在页面代码里依赖它。）
- 截图前**必须**确认真的跑在 WebGL 上，打印渲染器名：
  ```js
  const gl = document.createElement('canvas').getContext('webgl2')
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)   // 期望看到 "ANGLE (... SwiftShader ...)" 或真实 GPU 名
  ```
  拿到 `null` 说明在走无 WebGL 降级分支，截出来的不是 3D 版。2026-12-12 在云端用 `@sparticuz/chromium` + `puppeteer-core` + 上面三个参数实测能跑 three.js r187 的透射、bloom，渲染器显示 SwiftShader（Vulkan）。
- SwiftShader 很慢，**不要用固定 sleep 等画面**。页面在第一帧合成完后设 `window.__arkReady = true`，脚本 `waitForFunction` 等它。
- SwiftShader 的帧率**不代表**真机性能。性能只在真机上测（Chrome DevTools Performance + `renderer.info.render.calls`）。无头只用来看「长什么样」。
- 透射、bloom 用了额外的渲染目标，截图时机要在 `composer.render()` 之后；必要时 `preserveDrawingBuffer:true`（只在测试参数下开）。

### 10.3 录动效（可控时钟 + 逐帧）

不要依赖实时录屏（软渲染会掉帧，录出来是幻灯片）。做法：
1. 所有动画读同一个时钟 `arkClock.now()`。URL 带 `?clock=manual` 时，时钟不走，由 `window.__arkStep(ms)` 手动推进并同步渲染一帧，渲染完设 `window.__arkFrameDone = true`。
2. 无头脚本每次 `__arkStep(1000/30)`，等 `__arkFrameDone`，截一张 PNG，循环 300 张（10 秒 30fps）。
3. `ffmpeg -framerate 30 -i f%04d.png -c:v libx264 -pix_fmt yuv420p -crf 18 out.mp4`。
这样录出来是匀速、确定的，每次改完同一段脚本录一遍，前后两版可以并排比。

### 10.4 检查表（每项答「是」才算过）

**光与材质**
- [ ] 源石表面能看到长条形柔边高光，转动时高光在面之间流动
- [ ] 裂纹有溢光，溢光不糊到旁边的玻璃球和文字上
- [ ] 玻璃球能透出背后的星河/星云，有折射变形，不像镀铬球
- [ ] 没有任何「渐变圆盘」形状的光

**空间**
- [ ] 不看标签，也能分出哪颗卫星近、哪颗远（雾、大小、亮度、清晰度）
- [ ] 星河带斜穿画面，没有地面网格
- [ ] 聚焦时背景卫星和源石明显虚化、变暗

**文字层**
- [ ] 所有标签都没有底板卡片，都有编号和细引线
- [ ] 没有标签压在源石上、没有被切半的、没有半透明残留的
- [ ] 数字全部是等宽字体
- [ ] 圆角都 ≤ 4px

**颜色**
- [ ] 一屏里橙色只出现在：源石、选中卫星、hover 行
- [ ] 能找到冷蓝（轮廓光或星云），和橙形成冷暖对比
- [ ] 浅色档的 3D 视口还是深色观测窗

**动效**
- [ ] 飞镜头是弧线、有加减速，1.1～1.4s
- [ ] 清单逐行入场，不是整块弹出
- [ ] reduced-motion 下没有自转、没有长动画

**工程**
- [ ] 双击 `index.html` 离线能开，网络面板没有外部请求
- [ ] 关掉 WebGL（`--disable-webgl` 或 Chrome 设置）时首页是 2D 编号网格，不是白屏
- [ ] 3D 代码 gzip ≤ 250 KB

## 11. 参考（每个学什么）

**同类界面**
- 100,000 Stars（Google Chrome 实验）案例：https://web.dev/case-studies/100000stars ——星星按色温上色；标签用 CSS 贴在 3D 空间、始终朝向相机；镜头远近切换时调 FOV。
- Cartographia Imperialis（战锤 40K 同人 3D 银河图）：https://cartographia40k.com ——点星球出词条、索引搜索直接飞过去，和记忆库需求一致；轻量、加载快。
- WikiGalaxy：https://xdef3r.github.io/WikiGalaxy ——十万词条按类别着色聚成星云，侧栏放正文和浏览记录。学「知识库做成星系」的信息组织。
- 3d-force-graph：https://github.com/vasturiano/3d-force-graph ——three.js 力导向图，点节点飞镜头、bloom 示例；条目小球那层可以参考它的交互。
- Explore Runeterra（拳头官方世界观地图）：https://map.leagueoflegends.com ——按区域挂合集、原画、音效、英雄小传；学内容怎么分层挂在场景上。（只读过官方 FAQ，没进站点逐项看。）
- New World 世界观站（Immersive Garden 制作）：https://immersive-g.com/projects/amazon-new-world ——用 WebGL 地图做世界观叙事，hover 才展开 3D 细节。学「克制，交互才揭示」。

**材质与后期**
- Codrops「three.js 里的透明玻璃和塑料」：https://tympanus.net/codrops/2021/10/27/creating-the-effect-of-transparent-glass-and-plastic-in-three-js/ ——`MeshPhysicalMaterial` 透射参数怎么调。
- Codrops「Volatile Nexus」：https://tympanus.net/codrops/2026/08/31/volatile-nexus-tinkering-with-glass-caustics-cubes-and-sound-in-three-js/ ——玻璃里封物体的折射、掠射角变镜面、焦散。卫星「玻璃封源石」的高配参考。
- three.js `UnrealBloomPass` 文档：https://threejs.org/docs/pages/UnrealBloomPass.html ——参数含义；必须开色调映射；radius 取 0～1。
- three.js 论坛「Tone Mapping Overview」：https://discourse.threejs.org/t/tone-mapping-overview/75204 ——ACES / AgX / Neutral 的取舍，ACES 会让橙偏黄。
- three.js 手册「HTML 元素对齐 3D」：https://threejs.org/manual/pages/align-html-elements-to-3d.html ——标签投影、遮挡和隐藏的做法。

**方舟风格**
- 机核「从 6 个角度拆解《明日方舟》的视觉细节」：https://www.gcores.com/articles/112810 ——全息悬浮主界面、模糊材质分层、装饰性字体（基础系统用伪等宽的 Bender）、焦点虚化、颗粒和网点质感、警示斜纹、缩放转场。本规格的编号体系、颗粒、警示斜纹、聚焦虚化都从这里来。
- 明日方舟 wiki 字体列表：https://wiki.biligame.com/arknights/%E5%AD%97%E4%BD%93%E5%88%97%E8%A1%A8 ——Bender 用在基建界面。

**字体授权**
- MiSans 官方 FAQ：https://hyperos.mi.com/font/zh/faq ——免费商用，嵌入软件要注明。
- JetBrains Mono：https://github.com/JetBrains/JetBrainsMono ——OFL。
- Barlow：https://github.com/jpt/Barlow ——内嵌前从这里取 OFL.txt 和字体文件。

**无头测试**
- Chrome 博客「用 GPU 跑 Web AI 测试」：https://developer.chrome.com/blog/supercharge-web-ai-testing ——无头 Chrome 的 WebGL/WebGPU 参数、怎么看 `GL_RENDERER` 判断是不是 SwiftShader。
- Blink「移除 SwiftShader 兜底」：https://groups.google.com/a/chromium.org/g/Blink-dev/c/yhFguWS_3pM ——Chrome 141+ 不再自动掉到软渲染，`--enable-unsafe-swiftshader` 才能开。

## 12. 补充：参考 neural-creator-dashboard 的构图、光影、切场景（只借思路，不照搬）

来源：github.com/luoluo-121/neural-creator-dashboard（2026-10 版，读过 Home.jsx、NetworkCanvas.jsx、neural.css、theme.js）。
授权是 PolyForm Noncommercial，**代码和素材（orb.mp4、jellyfish.mp4 等）一律不拷**，只学下面这些做法，用我们自己的 three.js 和方舟视觉重新实现。它的银灰香槟金配色、毛玻璃胶囊、圆角卡片、水母造型都不要，第 9 节禁止清单照旧有效。

### 12.1 它为什么显得「贵」
1. 主体是高质量、带内部运动的发光物，边缘用径向遮罩一点点化进背景，没有硬边。
2. 背景不是纯黑，是跟着主体走的一团很淡的径向光，主体移动时这团光 1s 跟过去。画面永远有一个「光源中心」。
3. 主体外有一圈很大、很模糊的呼吸光晕（直径约主体 2 倍，周期 5.5s），亮度极低，只负责「空气感」。
4. 次级元素用 screen 混合叠在背景上，黑底发光，不是贴图卡片。
5. 所有东西都在微动：位置 ±3~9px 的正弦漂移、角度 ±6°，相位各不相同。
6. 连线两层：6px 宽、模糊 3.2 的光晕线 + 细芯线；线上有光点往返跑。
7. 切换层级时背景网络降到 22% 透明度并轻微模糊，焦点自然突出。

### 12.2 我们怎么借
- 源石边缘：场景背景加一个跟随源石屏幕位置的径向渐变（`--bg` 外圈，中心提亮到约 `#14161C`，半径约 0.55 屏高），源石移动时中心 1s 缓动跟过去，晶簇剪影不要「切」得太硬。
- 呼吸光晕：源石背后面向相机的大 Sprite，冷暖两层（内层源石橙 opacity ≤ .12，外层冷蓝 ≤ .06），直径约晶簇 2.2 倍，边缘指数衰减，周期 5.5s、幅度 ±8%。守第 9 节第 14 条：截图里看不出明显边界才算对。
- 微动：卫星除公转外再加各自相位的小漂移（位置 ±0.04 单位、轴倾角 ±4°）；标签跟着动，文字不抖，由引线吸收漂移。
- 双层连线：源石到卫星的弧改两层，底层屏幕约 5px 宽、低透明度、只给 bloom 抓，上层 1px 芯线；光点「源石→卫星」「卫星→源石」各一个，速度 .31 / .23 周期每秒，透明度按 sin(u·π)。
- 聚焦降噪：进卫星层时星河、其他卫星、其他轨道统一降到约 25% 并加景深；返回 0.9s 恢复。

### 12.3 构图（补第 4 节）
- 总览：源石在 (62%, 53%)，六颗卫星排成扁椭圆（横半径约 0.34 屏宽、纵半径约 0.30 屏高），标签统一在卫星下方。
- 聚焦一颗卫星，三段式：
  1. 源石退场：缩到约 40%，退到画面左侧（x ≈ 9%~12%），亮度降、光晕放大 1.45 倍并淡到 .7，像远处光源。
  2. 卫星列队：六颗卫星在源石右侧排成竖列，选中的在正中、大 40%，其余 60% 透明度；列和源石之间双层弧线相连。
  3. 条目伞状展开：选中卫星向右伸出一束三次贝塞尔曲线，从标签右侧出发，一根根长出，间隔 min(90ms, 1.8s / 条数)，末端是条目行；条目列位置以右侧清单面板为基准，清单滑入时线不跳。
  4. 点条目：右侧滑出详情；其他曲线降到 35%，选中那根加粗到 1.8 倍。
  5. 返回：左上面包屑（`TA · 势力·地区 · 条目名`）+ Esc 逐层退，每退一层走反向动画。
- 手机：源石缩到左上角，卫星横排一行在顶部，条目竖排在下方。

### 12.4 镜头与切换（补第 7 节）
- 层级切换中卫星位置、标签、条目和 UI 用临界阻尼弹簧：刚度 k ≈ 62（透明度 30~50，大小 40），阻尼 2√k，dt 上限 1/30s，中途改点能平滑改道。3D 相机飞行仍按第 7 节弧线。
- 入场改成「由源石生长」：源石从 35% 大小弹起（前 0.15s），火星迸发 2.2s；卫星从源石中心依次飞出，间隔 0.17s；标签在卫星到位后约 1s 淡入；背景星图按离源石远近分层亮起，每层延迟约 0.3s。
- 所有动画仍读同一个可控时钟（10.3），reduced-motion 下取消漂移、生长和光点。

### 12.5 不借的东西
- 预渲染视频当主体、黑底视频 screen 混合（它的 orb.mp4 就 8MB，单文件扛不住，也换不了源石造型）。
- 毛玻璃胶囊导航、圆角 12~18px 卡片、银灰香槟金配色、彩色马卡龙模块色。
- 2D canvas 画背景网络。

### 12.6 验收补充（加进 10.4）
- [ ] 不看 UI 也能找到「光源中心」，背景不是死黑一片
- [ ] 静止 5 秒截两张，卫星位置有细微差别，文字没抖
- [ ] 点一颗卫星：源石退左变远光，卫星列队，条目一根根长出，中途改点不跳
- [ ] 弧线看得出两层（光晕 + 芯线），有往返光点
## 13. 修订：看过参考视频和素材后（2026-12-12，优先级高于第 4、5、7、9、12 节里冲突的条目）

依据：用户给的参考录屏（28 秒，neural-creator-dashboard 实机演示）和它仓库里的光球、水母原始素材。仍然只借做法，代码和素材不拷。

### 13.1 冲突裁定
- **切层时相机不动**。第 7 节「飞向卫星」的 1.2 秒相机弧线作废，改为第 12.3 节的屏幕空间重排（源石缩小退到左侧 9%~12%，卫星竖列）。相机只在总览闲置自转和拖动环视时动。重排 0.3~0.4 秒到位（弹簧，k 按到位时间调）。
- **第 4 节「选中卫星移到 (42%, 50%)、源石退到后方」作废**，以第 12.3 节为准。
- **第 9 节第 5 条改为**：条目伞状线可以全部画出，但默认全暗（opacity ≈ .15~.25），同时高亮的不超过 1 根（hover 或选中那根）。第 6.3 节最多 12 行保留。

### 13.2 源石内火（替换第 5.4 节「裂纹」的做法）
- 外壳：黑曜石晶簇保持不透明、偏暗，作为「挡光的壳」。
- 内火：壳里放一团发光体（小发光球或体积感 Sprite 团 + 内核点光），光只从晶体之间的缝隙和棱边透出来，不再把裂纹做成独立发光棱柱。
- **热点游走**：内火里 2~4 个更亮的热点沿随机路径慢慢移动（每个 1.5~3s 换方向），缝里透出的亮处随之变化。
- **不规则放电**：每隔 0.6~2.5s 随机一次，某处缝隙/棱边突然窜亮（强度 ×2~3，60~120ms 冲上、300~500ms 衰减），偶尔两三处连着闪。均匀呼吸保留但降到 ±6%，主节奏交给放电。
- reduced-motion：关游走和放电，只留 ±3% 呼吸。

### 13.3 光与曝光
- **背景再亮一点**：`--bg` 角落保持 `#06070A`，但第 12.2 节跟随源石的径向光中心提到约 `#1A1C20`~`#22242A`，半径约 0.6 屏高。截图里源石周围必须看得出明显更亮的一块。
- **曝光过冲（只在转场里）**：源石出生、点击源石、切层瞬间，光晕和 bloom 短暂冲到静止值的 2~2.5 倍（150~250ms 冲上），0.8~1.0s 内回落。光晕 opacity 上限只约束静止态，转场峰值可以超过，但不能出硬边圆盘。
- **点源石反馈**：内火 0.4s 内亮一倍再回落，之后才开始重排。

### 13.4 转场手法
- **失焦 + 提亮当转场**：进入卫星层、返回总览的前 0.35~0.45s，整层画面一起失焦（景深 maxblur 拉满或全屏模糊 pass）并提亮发灰（曝光 +0.3~0.5），像雾涌进来；新布局在雾里成形，0.4~0.6s 内清回来。右侧面板最后才糊、最后才出现。
- **径向速度线**：源石出生时从中心往外射一圈 40~80 根细长亮线（长度随时间拉长、尾部渐隐，`toneMapped:false`），0.5s 内射出并淡掉，和火星迸发同时。冲击感主要靠它。
- **卫星出场路径**：先沿一条穿过源石的水平光束向左右飞出，再到上下方位置，1s 内到位；光束 0.6s 内淡掉。

### 13.5 镜头质感
- **总览也留一点浅景深**：源石作焦点，前景粒子和远处卫星轻微虚化（aperture 约为聚焦时 1/3），像微距拍摄。手机/中档关。
- **镜头光斑**：屏幕上 3~6 个半透明圆形光斑，20~60px，冷白/暖金，opacity .04~.10，随相机微微视差漂移。
- **掉落金粉**：源石边缘偏下 20~40 颗金色细粉往外往下飘落（寿命 2~3s，AdditiveBlending），和向上飘的火星区分开。

### 13.6 不学
- 暗色底板小卡片当标签（照第 6.1 节，无底板 + 引线）。
- 粒子之间牵细线的「神经网络」背景。
- 外壳线框网格。

### 13.7 验收补充
- [ ] 进卫星层、回总览时相机没转，只有屏幕空间重排，0.3~0.4s 到位
- [ ] 转场开头能看到整层失焦提亮，0.4s 左右清回来
- [ ] 源石出生有一圈径向速度线和一次曝光过冲，1s 内回落，无硬边圆盘
- [ ] 静止 10 秒至少 4 次不规则内火放电，热点位置在变
- [ ] 源石周围背景明显比四角亮
- [ ] 伞状线只亮一根

## 14. 实测定值（2026-12-12，PR 12 按 10.4 / 12.6 / 13.7 验收后写回）

下面是在 SwiftShader 无头渲染里逐项截图、录帧对照后保留的值。和前面各节不同的，以这里为准；再调时照第 10 节流程截图对比，改完更新这一节。

| 项 | 规格起点 | 实测保留 | 为什么 |
|---|---|---|---|
| `--text-3`（深色） | `#5C6470` | `#6E7682` | 10/11px 编号在 `#06070A` 上对比度不到 4.5，提亮一档 |
| 雾 | 0.04 | 0.04 | 照用 |
| 内核点光 | 40，distance 8 | 6，distance 4，位置跟着最亮的热点走 | 40/8 把整簇晶体照成一片橙，壳看不出暗；点光贴着晶面会烧出白色热斑 |
| 裂纹 | 细长棱柱 ×4 | 晶柱棱边 `LineSegments`，每根自己一份材质，基础亮度 ×1.35（glow 3 × 0.45），放电时单根 ×2~3 | 13.2 改成暗壳透光后，棱边当「缝」最省也最像；分材质才能单根放电 |
| 热点 | 2~4 个 | 3 个发光小球（半径 0.09，主热点 ×1.4，亮度 2.6/1.8），1.5~3s 换方向 | 真显卡上半径 0.13 × 4 从缝里看是一颗白色圆球 |
| 放电间隔 | 0.6~2.5s | 同，25% 概率连闪 2~3 根，间隔 60~150ms | 静止 10 秒平均 6 次 |
| 呼吸 | ±6%（13.2） | 同；reduced-motion ±3% | — |
| 光晕 Sprite | 内橙 .12、外冷蓝 .06 | 内 `rgb(255,150,80)` .12 直径 5.6；外 `rgb(160,175,205)` .06 直径 8.5；贴图 `exp(-k r²)·(1-r²)` | 纯 `#7FA8FF` 和橙叠加发品红，外层改成去饱和的冷灰蓝 |
| 光源中心 | `#1A1C20`~`#22242A`，0.6 屏高 | 暗角 pass 里线性空间加 (0.0125, 0.0135, 0.016)·exp(-1.8·d²/0.6²)，转场时 ×1.8 | 加在色调映射前，ACES 之后正好落在 #1B1D22 附近 |
| 环境主光板 | 6×2 | 9×1.4 | 6×2 在球上反成一个圆点；拉长才是「长条柔边」 |
| 玻璃清漆 | clearcoat .6 | 0；specularIntensity .15 | 清漆把主光反成圆亮点，再被 bloom 放大成圆盘（第 9 节 14 条） |
| 玻璃边光 | — | 加一层菲涅耳边光壳（`pow(1-N·V, 2.6)`，`#BFD3FF` × .32，加色混合）；envMapIntensity .6 | 用户电脑真显卡上看过：纯黑底前的透射玻璃只剩外环，球体看不出来 |
| 玻璃里的源石 | 缩放 0.28，emissive .10~.20 | 缩放 0.16，emissive .08（hover +.06，选中 +.2，选中点光 3） | 透射会放大里面的东西，0.28 + .15 在聚焦时成了一整块红 |
| 轨道 | 半径 2.6~3 倍源石 | ORBIT 5.2、倾斜 0.38 rad，相机距离 17、俯仰 0.62 | 12.3 要扁椭圆约 0.34W×0.30H，这组最接近 |
| 构图偏移 | 源石 (62%, 52%) | `setViewOffset` 横移 -0.12W | — |
| 相机 | 飞向卫星 1.2s | 切层不动相机（13.1）；只在总览自转 0.03 rad/s、拖动 | — |
| 重排弹簧 | k≈62 | 位置 k=180（0.35s 到位），大小/透明度 k=40，标签锚点 k=120 | 13.1 要 0.3~0.4s |
| 聚焦布局 | 源石 9~12%，卫星竖列 | 源石 (10.5%, 50%) 深度 ×1.15、缩到 0.4；卫星列 x=30%，行距 min(0.13H, (H-160)/6)；选中 ×1.4，其余 ×0.8、内部 60% | — |
| 双层弧 | 5px 光晕 + 1px 芯 | `Line2`：光晕 5px 加色混合 opacity .01（聚焦 +.015，选中 +.07），芯线 .06（聚焦 +.12，选中 +.6） | 光晕再亮就成了一道道蓝色彗尾 |
| 往返光点 | .31 / .23 周每秒 | 同；`InstancedMesh` 12 个，亮度写进 instanceColor（加色混合） | — |
| 条目曲线 | 默认 .15~.25 | 描边 `rgba(190,205,230,.2)`，hover 那根 1.8px 橙，其他 .35；每根 400ms 长出，间隔 min(90ms, 1.8s/n)，从切层后 0.5s 开始；行入场 `750ms + i·90ms` | — |
| 转场雾 | 前 0.35~0.45s 失焦提亮 | 0~0.15s 升、到 0.4s 保持、0.9s 清完；曝光 +0.4，景深光圈 +0.004、maxblur 0.008→0.02 | — |
| 曝光过冲 | ×2~2.5 | bloom 强度和光晕 ×2.2~2.3，0.2s 冲上、0.85s 落回 | — |
| Bloom | .7 / .5 / .9 | .55 / .45 / .9，半分辨率 | .7 时裂纹溢到玻璃上 |
| 总览景深 | 聚焦的 1/3 | aperture .0002 对焦源石；聚焦层 .0006 对焦选中卫星；中档以下关 | — |
| 速度线 | 40~80 根，0.5s | 60 根，`LineSegments` 头亮尾黑（顶点色），速度 6~14 | — |
| 横光束 | 0.6s 淡掉 | 宽 2px，长 ±1.1×ORBIT，卫星先沿它飞 0.45s 再归位 | 更长会横穿左边标题区 |
| 光斑 | 3~6 个，20~60px，.04~.10 | 5 个 DOM 圆（`mix-blend-mode: screen`），按相机方位做视差 | 放在 DOM 里便宜，不进 bloom |
| 金粉 | 20~40 颗 | 30 颗，寿命 2~3s | — |
| 标签 | 45° 斜出 24~40px | 斜出 26px + 水平 16px；总览优先放卫星下方，放不下依次试另一侧、上方；避让源石框、标题区、其他卫星框，矩形外扩 6px 判重叠 | 12.3 要标签在下方 |
| 手动时钟 | `__arkStep(ms)` | 同时把 `document.getAnimations()` 全部暂停并按同样的毫秒推进 | 否则 CSS 动画按真实时间跑，录出来和 3D 对不上 |

已知限制：SwiftShader 里帧率约 3~4fps，性能只能在真机上看（8.1）。
