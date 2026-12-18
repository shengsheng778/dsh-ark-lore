// 方舟记忆库网页版。数据在 window.ARK_DATA，查询逻辑是插件同一份 Corpus（window.ArkLore）。
// 本机带原文生成时，text.js 会提供 window.ARK_TEXT。
;(function () {
  'use strict'

  const DATA = window.ARK_DATA
  const TEXT = window.ARK_TEXT || null

  // ---------- 建库 ----------
  const stories = DATA.stories.map((row) => {
    const lines = TEXT && TEXT.stories && TEXT.stories[row.id]
    if (lines && lines.length) {
      const copy = Object.assign({}, row, { lines })
      delete copy.pending
      return copy
    }
    return Object.assign({}, row, { lines: [], pending: true })
  })
  const corpus = new window.ArkLore.Corpus({
    canon: DATA.canon,
    entities: DATA.entities,
    events: DATA.events,
    memes: DATA.memes,
    stories,
    records: (TEXT && TEXT.records) || {},
    chapters: DATA.chapters,
    pendingRecords: DATA.recordIds || [],
    recordCharIds: DATA.charIds || {},
    gamedata: (TEXT && TEXT.gamedata) || {},
  })
  const enemyMap = corpus.enemyById || new Map()

  // ---------- 小工具 ----------
  const $ = (id) => document.getElementById(id)
  const esc = (value) => String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const pad = (n) => String(n).padStart(2, '0')
  const dateOf = (time, long) => {
    if (!time || !time.year) return '时间不明'
    const pre = time.precision === 'circa' ? '约' : ''
    if (long) {
      if (!time.month) return `${pre}${time.year}年`
      if (!time.day) return `${pre}${time.year}年${time.month}月`
      return `${pre}${time.year}年${time.month}月${time.day}日`
    }
    return time.month ? `${pre}${time.year}-${pad(time.month)}` : `${pre}${time.year}`
  }
  const EN = { enemy: 'Enemy', person: 'Operator', faction: 'Faction', concept: 'Concept', event: 'Timeline', story: 'Story', meme: 'Meme', nation: 'Nation', city: 'City', org: 'Faction', canon: 'Canon' }
  const TYPE = { nation: '国家', city: '城市', org: '组织', person: '人物', concept: '概念' }
  const MEME_KIND = { nickname: '外号', voice: '语音', story: '剧情', gameplay: '玩法', community: '社区' }
  const CONF = { high: '高', medium: '中', low: '低', pending: '待核' }
  const KNOW = { public: '公开', rumor: '传闻', rhodes: '罗德岛档案', seen: '亲眼见过' }

  const kindOf = (id) => {
    if (id === 'canon') return 'canon'
    if (corpus.byId.has(id)) return 'entity'
    if (corpus.eventById.has(id)) return 'event'
    if (corpus.memeById.has(id)) return 'meme'
    if (corpus.storyById.has(id)) return 'story'
    if (enemyMap.has(id)) return 'enemy'
    return null
  }
  const nameOf = (id) => {
    const e = corpus.byId.get(id) || corpus.eventById.get(id) || corpus.memeById.get(id) || corpus.storyById.get(id) || enemyMap.get(id)
    return e ? (e.name || e.title || e.term) : id
  }

  // ---------- 路由：#cat=person&id=xxx / #q=黑角&id=xxx ----------
  const state = { cat: '', q: '', id: '', topic: '', filter: '', faction: '', shown: 300 }
  const readHash = () => {
    const params = new URLSearchParams(location.hash.slice(1))
    return { cat: params.get('cat') || '', q: params.get('q') || '', id: params.get('id') || '', topic: params.get('topic') || '' }
  }
  const go = (patch) => {
    const next = Object.assign({ cat: state.cat, q: state.q, id: state.id, topic: state.topic }, patch)
    const params = new URLSearchParams()
    if (next.q) params.set('q', next.q)
    else if (next.cat) params.set('cat', next.cat)
    if (next.id) params.set('id', next.id)
    if (next.topic && next.cat === 'compare' && !next.q) params.set('topic', next.topic)
    const hash = `#${params.toString()}`
    if (hash === location.hash) render()
    else location.hash = hash
  }
  const href = (id) => {
    const params = new URLSearchParams()
    if (state.q) params.set('q', state.q)
    else if (state.cat) params.set('cat', state.cat)
    params.set('id', id)
    return `#${params.toString()}`
  }
  const link = (id, label, cls) => `<a class="${cls || ''}" href="${esc(href(id))}">${esc(label)}</a>`
  // 跳到某个工具页（关系图谱 / 考据对照）
  const toolHref = (cat, id, topic) => {
    const params = new URLSearchParams()
    params.set('cat', cat)
    if (id) params.set('id', id)
    if (topic) params.set('topic', topic)
    return `#${params.toString()}`
  }
  // 普通条目页（从工具页跳出去看原条目）
  const cardHref = (id) => `#id=${encodeURIComponent(id)}`

  // ---------- 分类 ----------
  const zh = (a, b) => a.localeCompare(b, 'zh')
  // 同一势力的人排在一起，势力人多的在前
  const factionSize = new Map()
  for (const e of corpus.entities) if (e.type === 'person') factionSize.set(e.faction || '其他', (factionSize.get(e.faction || '其他') || 0) + 1)
  const people = corpus.entities.filter((e) => e.type === 'person').sort((a, b) => {
    const fa = a.faction || '其他'
    const fb = b.faction || '其他'
    return factionSize.get(fb) - factionSize.get(fa) || zh(fa, fb) || zh(a.name, b.name)
  })
  const typeOrder = { nation: 0, city: 1, org: 2 }
  const powers = corpus.entities.filter((e) => e.type in typeOrder).sort((a, b) => typeOrder[a.type] - typeOrder[b.type] || zh(a.name, b.name))
  const concepts = corpus.entities.filter((e) => e.type === 'concept')
  const CATS = [
    { key: 'person', label: '干员·人物', rows: people },
    { key: 'faction', label: '势力·地区', rows: powers },
    { key: 'concept', label: '概念', rows: concepts },
    { key: 'event', label: '时间线', rows: corpus.events },
    { key: 'story', label: '剧情', rows: corpus.stories },
    { key: 'meme', label: '梗', rows: corpus.memes },
  ]
  // 敌人图鉴是下载的游戏数据，只有带原文生成时才有
  if (corpus.enemies && corpus.enemies.length) CATS.push({ key: 'enemy', label: '敌人', rows: corpus.enemies })
  const catByKey = Object.fromEntries(CATS.map((c) => [c.key, c]))
  const TOOLS = [
    { key: 'graph', label: '关系图谱', en: 'GRAPH' },
    { key: 'compare', label: '考据对照', en: 'X-REF' },
  ]
  const isTool = (cat) => cat === 'graph' || cat === 'compare'


  // ---------- 势力主题 ----------
  // 只学活动封面的做法：一套骨架，按势力换主题色、纹理和外文名。纹理全是 CSS 画的，不用任何官方素材。
  const T = (en, tex, color) => ({ en, tex, color })
  const THEMES = {
    乌萨斯: T('УРСУС', 'ribbon', '#C8102E'), 切尔诺伯格: T('ЧЕРНОБОГ', 'ribbon', '#C8102E'), 整合运动: T('REUNION', 'ribbon', '#D9381E'),
    乌萨斯学生自治团: T('URSUS STUDENT SELF-GOVERNING GROUP', 'ribbon', '#C8102E'), 锈锤: T('RUSTHAMMER', 'ribbon', '#B5532A'),
    炎: T('YAN', 'ink', '#2E9B7A'), 龙门: T('LUNGMEN', 'ink', '#1FA28A'), 龙门近卫局: T('LUNGMEN GUARD DEPARTMENT', 'ink', '#1FA28A'),
    鲤氏侦探事务所: T('LEE\'S DETECTIVE AGENCY', 'ink', '#1FA28A'), 东: T('HIGASHI', 'ink', '#C0392B'), 东国: T('HIGASHI', 'ink', '#C0392B'),
    维多利亚: T('VICTORIA', 'ornate', '#C9A227'), 伦蒂尼姆: T('LONDINIUM', 'ornate', '#C9A227'), 格拉斯哥帮: T('GLASGOW', 'noir', '#C9A227'),
    深池: T('DUBLINN', 'ornate', '#3F8F5A'), 莱塔尼亚: T('LEITHANIEN', 'ornate', '#9A7BE0'), 拉特兰: T('LATERANO', 'ornate', '#F0B43C'),
    赦罪师: T('CONFESSOR', 'ornate', '#F0B43C'), 卡西米尔: T('KAZIMIERZ', 'ornate', '#A9BDD1'), 米诺斯: T('MINOS', 'sun', '#D98C3A'),
    叙拉古: T('SIRACUSA', 'noir', '#B3121C'), 贾维团伙: T('JAYE GANG', 'noir', '#B3121C'),
    哥伦比亚: T('COLUMBIA', 'grid', '#3B7DD8'), 莱茵生命: T('RHINE LAB', 'grid', '#4FB3A9'), 雷姆必拓: T('RIM BILLITON', 'grid', '#E07B24'),
    玻利瓦尔: T('BOLÍVAR', 'grid', '#D4A73A'), 黑钢国际: T('BLACKSTEEL', 'grid', '#8A9BA8'), 企鹅物流: T('PENGUIN LOGISTICS', 'grid', '#E8B53A'),
    谢拉格: T('KJERAG', 'snow', '#8FD3F4'), 喀兰贸易: T('KARLAN TRADE', 'snow', '#8FD3F4'), 萨米: T('SAMI', 'snow', '#7FC8C0'),
    萨尔贡: T('SARGON', 'sun', '#E0A040'), 汐斯塔: T('SIESTA', 'sun', '#F08A5D'),
    伊比利亚: T('IBERIA', 'deep', '#3A86B5'), 阿戈尔: T('ÆGIR', 'deep', '#1E9BB0'), 深海猎人: T('ABYSSAL HUNTERS', 'deep', '#1E9BB0'),
    卡兹戴尔: T('KAZDEL', 'noir', '#9B2335'), 萨卡兹: T('SARKAZ', 'noir', '#9B2335'), 高卢: T('GAUL', 'ribbon', '#8C8C8C'),
    罗德岛: T('RHODES ISLAND', 'halftone', ''), 巴别塔: T('BABEL', 'halftone', ''),
  }
  const PLAIN = T('', 'halftone', '')
  const pickTheme = (names) => {
    for (const name of names) {
      if (!name) continue
      if (THEMES[name]) return THEMES[name]
      for (const part of String(name).split(/[-·/]/).reverse()) if (THEMES[part]) return THEMES[part]
    }
    return PLAIN
  }
  const themeOf = (id, kind) => {
    if (kind === 'entity') { const e = corpus.byId.get(id); return e ? pickTheme([e.name, e.faction]) : PLAIN }
    if (kind === 'event') { const ev = corpus.eventById.get(id); return ev ? pickTheme(ev.factions || []) : PLAIN }
    return PLAIN
  }
  let theme = PLAIN

  function renderSide() {
    const active = state.q ? '' : state.cat
    const home = !state.q && !state.cat && !state.id
    $('side').innerHTML = '<div class="side-head"><span class="label">Index · 索引</span><button class="side-close" data-close="1" type="button" aria-label="收起索引">×</button></div>'
      + `<button data-home="1" class="side-home" aria-current="${home}"><span class="num">00</span><span>星图总览</span><span class="count">MAP</span></button>`
      + '<span class="label">Index</span>' + CATS.map((c, i) => (
      `<button data-cat="${c.key}" aria-current="${active === c.key}"><span class="num">${pad(i + 1)}</span><span>${esc(c.label)}</span><span class="count">${c.rows.length}</span></button>`
    )).join('') + `<button data-canon="1" aria-current="${!state.q && !state.cat && state.id === 'canon'}"><span class="num">${pad(CATS.length + 1)}</span><span>泰拉常识</span><span class="count">CARD</span></button>`
      + '<span class="label side-sub">Tools</span>'
      + TOOLS.map((t, i) => `<button data-cat="${t.key}" aria-current="${active === t.key}"><span class="num">${pad(CATS.length + 2 + i)}</span><span>${esc(t.label)}</span><span class="count">${esc(t.en)}</span></button>`).join('')
  }
  // 左边索引收在抽屉里：顶栏按钮拉出来，点了某一项、点遮罩或按 Esc 就收回去
  const setSide = (open) => {
    document.body.classList.toggle('side-open', open)
    $('side-toggle').setAttribute('aria-expanded', String(open))
    if (open) $('side').querySelector('[aria-current="true"], button:not(.side-close)')?.focus()
  }
  $('side-toggle').addEventListener('click', () => setSide(!document.body.classList.contains('side-open')))
  $('scrim').addEventListener('click', () => setSide(false))
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && document.body.classList.contains('side-open')) { setSide(false); $('side-toggle').focus() }
    // 首页：Esc 一层一层退——先收详情栏，再回总览
    else if (event.key === 'Escape' && homeSel >= 0 && $('star') && !event.target.closest('input, textarea')) { if (g3 && noteId && noteFull) { noteFull = false; paintPanel(true) } else if (g3 && noteId) closeItem(); else if (g3) backGraph3d(); else if (noteId && noteFull) { noteFull = false; paintPanel(true) } else if (noteId) closeItem(); else if (inDrill() && storyPath.length) storyUp(); else pickSat(-1) }
  })
  $('side').addEventListener('click', (event) => {
    const button = event.target.closest('button')
    if (!button) return
    setSide(false)
    if (button.dataset.close) return
    if (button.dataset.canon) return go({ q: '', cat: '', id: 'canon' })
    if (button.dataset.home) { $('q').value = ''; return go({ q: '', cat: '', id: '', topic: '' }) }
    state.filter = ''
    state.faction = ''
    state.shown = 300
    $('q').value = ''
    // 切到工具页时带上正在看的人
    const keep = isTool(button.dataset.cat) && state.id && kindOf(state.id) && kindOf(state.id) !== 'canon' ? state.id : ''
    go({ q: '', cat: button.dataset.cat, id: keep, topic: '' })
  })

  // ---------- 列表 ----------
  let counter = 0
  const no = (n) => String(n).padStart(3, '0')
  const itemHtml = (id, name, sub, tag) => (
    `<a class="item" href="${esc(href(id))}"${state.id === id ? ' aria-current="true"' : ''}>`
    + `<span class="num">${no(++counter)}</span>`
    + `<div class="name">${tag ? `<span class="tag">${esc(tag)}</span>` : ''}${esc(name)}</div>`
    + (sub ? `<div class="sub">${esc(sub)}</div>` : '') + '</a>'
  )
  const rowHtml = (row) => {
    if (row.term) return itemHtml(row.id, row.term, row.meaning, MEME_KIND[row.kind])
    if (enemyMap.has(row.id)) return itemHtml(row.id, row.name, row.description, row.level)
    if (row.lines) return itemHtml(row.id, row.title, row.pending ? row.chapter : `${row.chapter} · ${row.lines.length} 句`)
    if (row.time) return itemHtml(row.id, row.title, row.summary && row.summary !== row.title ? `${dateOf(row.time)} · ${row.summary}` : dateOf(row.time))
    return itemHtml(row.id, row.name, row.summary, row.type !== 'person' ? TYPE[row.type] : '')
  }
  const groupKey = (cat, row) => {
    if (cat === 'person') return row.faction || '其他'
    if (cat === 'faction') return TYPE[row.type]
    if (cat === 'event') return `${row.time.year} 年`
    if (cat === 'story') return row.chapter || '其他'
    if (cat === 'meme') return MEME_KIND[row.kind]
    if (cat === 'enemy') return row.level || '其他'
    return ''
  }
  const matches = (row, needle) => {
    if (!needle) return true
    const hay = [row.name, row.title, row.term, row.chapter, row.faction, ...(row.aliases || [])].join(' ').toLowerCase()
    return hay.includes(needle)
  }

  function renderList() {
    const box = $('list')
    counter = 0
    if (state.q) {
      const rows = corpus.find(state.q, 'any', 40).rows
      const head = `<div class="list-head"><span class="label">Search · ${rows.length} hits</span><h2>「${esc(state.q)}」</h2><div class="hint">${rows.length ? '按相关度排' : ''}</div></div>`
      if (!rows.length) {
        box.innerHTML = head + '<div class="empty"><span class="label">No data</span>没搜到。换个叫法试试，比如干员代号、外号、章节名。</div>'
        return
      }
      const label = { entity: '', event: '事件', meme: '梗', story: '剧情' }
      box.innerHTML = head + rows.map((hit) => {
        const kind = kindOf(hit.id)
        const row = corpus.byId.get(hit.id) || corpus.eventById.get(hit.id) || corpus.memeById.get(hit.id) || corpus.storyById.get(hit.id) || enemyMap.get(hit.id)
        if (kind === 'enemy') return itemHtml(hit.id, row.name, row.description, '敌人')
        if (kind === 'entity') return itemHtml(hit.id, row.name, row.summary, TYPE[row.type])
        if (kind === 'event') return itemHtml(hit.id, row.title, `${dateOf(row.time)} · ${row.summary}`, label.event)
        if (kind === 'meme') return itemHtml(hit.id, row.term, row.meaning, label.meme)
        return itemHtml(hit.id, row.title, row.chapter, label.story)
      }).join('')
      return
    }
    if (isTool(state.cat)) return renderToolList(box)
    const cat = catByKey[state.cat]
    if (!cat) {
      box.innerHTML = `<div class="list-head"><span class="label">Index</span><h2>从哪儿开始</h2><div class="hint">选个分类，或者直接搜</div></div>`
        + CATS.map((c, i) => `<a class="item" href="#cat=${c.key}"><span class="num">${no(i + 1)}</span><div class="name">${esc(c.label)}</div><div class="sub">${c.rows.length} 条</div></a>`).join('')
      return
    }
    const needle = state.filter.trim().toLowerCase()
    let rows = cat.rows.filter((row) => matches(row, needle))
    if (cat.key === 'event' && state.faction) rows = rows.filter((row) => row.factions.includes(state.faction))
    if (cat.key === 'event') rows = rows.slice().reverse()
    const factions = cat.key === 'event'
      ? [...new Set(corpus.events.flatMap((e) => e.factions))].sort((a, b) => a.localeCompare(b, 'zh'))
      : []
    const head = `<div class="list-head"><span class="label">${esc(EN[cat.key])} · ${rows.length}</span><h2>${esc(cat.label)}</h2><div class="hint">${cat.key === 'event' ? '新的在前' : `共 ${rows.length} 条`}</div>`
      + `<input id="filter" type="search" placeholder="在这一类里筛…" value="${esc(state.filter)}">`
      + (factions.length ? `<select id="faction"><option value="">全部势力</option>${factions.map((f) => `<option${f === state.faction ? ' selected' : ''}>${esc(f)}</option>`).join('')}</select>` : '')
      + '</div>'
    let last = null
    const parts = []
    for (const row of rows.slice(0, state.shown)) {
      const group = groupKey(cat.key, row)
      if (group !== last) {
        parts.push(`<div class="group"><b>${esc(group)}</b></div>`)
        last = group
      }
      parts.push(rowHtml(row))
    }
    if (rows.length > state.shown) parts.push(`<button class="btn btn-ghost more" id="more">More + ${Math.min(300, rows.length - state.shown)} / ${rows.length}</button>`)
    if (!rows.length) parts.push('<div class="empty"><span class="label">No data</span>这一类里没有匹配的。</div>')
    const scroll = box.scrollTop
    box.innerHTML = head + parts.join('')
    box.scrollTop = scroll
  }
  $('list').addEventListener('input', (event) => {
    if (event.target.id !== 'filter') return
    state.filter = event.target.value
    state.shown = 300
    renderList()
    const input = $('filter')
    input.focus()
    input.setSelectionRange(input.value.length, input.value.length)
  })
  $('list').addEventListener('change', (event) => {
    if (event.target.id !== 'faction') return
    state.faction = event.target.value
    state.shown = 300
    renderList()
  })
  $('list').addEventListener('click', (event) => {
    if (event.target.id !== 'more') return
    state.shown += 300
    renderList()
  })

  // ---------- 详情 ----------
  const NO_TEXT = '<span class="label">No data · 原文未下载</span>原文不随网页分发。想在本机看：装插件后运行 <code>npx -p dsh-ark-lore ark-lore fetch</code> 下载，再用 <code>npx -p dsh-ark-lore ark-lore web --with-text</code> 生成带原文的本地网页（别把它传到网上）。'
  // ---------- 在线读原文 ----------
  // 网页不带游戏原文；联网时，点到技能·模组、语音、档案、剧情页签就从 ArknightsGameData 镜像现拉（和插件的 fetch 同一个来源、同一套抽取代码），
  // 抽好的精简结果存进这台电脑浏览器的 IndexedDB，下次直接用。原文始终不进仓库、不进网页文件。
  const ONLINE_BASES = [
    'https://fastly.jsdelivr.net/gh/Kengxxiao/ArknightsGameData@master/zh_CN/gamedata/',
    'https://raw.githubusercontent.com/Kengxxiao/ArknightsGameData/master/zh_CN/gamedata/',
  ]
  const ONLINE_KEEP_DAYS = 30
  const online = {}
  const onlineLabel = { skills: '技能·模组', voice: '语音', records: '干员档案', story: '剧情原文' }
  const canOnline = () => !TEXT && typeof fetch === 'function' && window.ArkLore.extractOperators && !(typeof navigator !== 'undefined' && navigator.onLine === false)
  function idb() {
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open('ark-lore-online', 1)
        req.onupgradeneeded = () => req.result.createObjectStore('kv')
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => resolve(null)
      } catch (_) { resolve(null) }
    })
  }
  async function cacheGet(key) {
    const db = await idb()
    if (!db) return null
    return new Promise((resolve) => {
      try {
        const req = db.transaction('kv').objectStore('kv').get(key)
        req.onsuccess = () => {
          const row = req.result
          resolve(row && Date.now() - row.at < ONLINE_KEEP_DAYS * 864e5 ? row.value : null)
        }
        req.onerror = () => resolve(null)
      } catch (_) { resolve(null) }
    })
  }
  async function cachePut(key, value) {
    const db = await idb()
    if (!db) return
    try { db.transaction('kv', 'readwrite').objectStore('kv').put({ at: Date.now(), value }, key) } catch (_) {}
  }
  async function gameFile(path, as, timeoutMs) {
    let last = null
    for (const base of ONLINE_BASES) {
      const ctl = typeof AbortController === 'function' ? new AbortController() : null
      const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : 0
      try {
        const res = await fetch(base + path, ctl ? { signal: ctl.signal } : {})
        if (!res.ok) { last = new Error(`HTTP ${res.status}`); continue }
        return as === 'json' ? await res.json() : await res.text()
      } catch (error) {
        last = error
      } finally {
        clearTimeout(timer)
      }
    }
    throw last || new Error('镜像都连不上')
  }
  const ONLINE_PARTS = {
    skills: async () => {
      const L = window.ArkLore
      const T = L.GAMEDATA_TABLES
      const tables = {}
      for (const name of ['character', 'patch', 'skill', 'uniequip', 'battleEquip']) tables[name] = await gameFile(T[name], 'json', 180000)
      return { operators: L.extractOperators(tables) }
    },
    voice: async () => {
      const L = window.ArkLore
      const T = L.GAMEDATA_TABLES
      return { voices: L.extractVoices(await gameFile(T.charword, 'json', 180000), await gameFile(T.patch, 'json', 60000)) }
    },
    records: async () => {
      const table = await gameFile('excel/handbook_info_table.json', 'json', 180000)
      return { records: window.ArkLore.recordsFromHandbook(table, [...corpus.pendingRecords], corpus.recordCharIds || {}) }
    },
  }
  function applyOnline(value) {
    if (value.operators && Object.keys(value.operators).length) corpus.addGameData({ operators: value.operators })
    if (value.voices && Object.keys(value.voices).length) corpus.addGameData({ voices: value.voices })
    if (value.records) corpus.addRecords(value.records)
  }
  function repaintOnline() {
    if (noteId && $('nx-panel') && $('nx-panel').innerHTML) paintPanel(false)
    else renderDetail()
  }
  // 页签渲染时调用：已经有就返回 ''；正在拉就返回进度提示；拉不了返回 NO_TEXT
  function onlineNotice(part, storyRow) {
    const key = part === 'story' ? `story:${storyRow.id}` : part
    if (!canOnline()) return `<div class="notice">${NO_TEXT}</div>`
    const st = online[key]
    if (st && st.state === 'fail') {
      return `<div class="notice"><span class="label">Offline</span>在线读取${esc(onlineLabel[part])}没成功（${esc(st.msg)}）。<button class="btn btn-ghost" type="button" data-online-retry="${esc(key)}">再试一次</button></div><div class="notice">${NO_TEXT}</div>`
    }
    if (st && st.state === 'done') return '<div class="notice"><span class="label">No data</span>游戏数据里没有这一条。</div>'
    if (!st) setTimeout(() => startOnline(part, storyRow), 0)
    const big = part === 'story' ? '' : '第一次要从镜像下几十 MB 的游戏数据表，读完存在这台电脑的浏览器里，下次直接打开。'
    return `<div class="notice"><span class="label">Loading</span>正在从 ArknightsGameData 镜像在线读取${esc(onlineLabel[part])}…${big}</div>`
  }
  function retryOnline(k) {
    delete online[k]
    if (k.startsWith('story:')) startOnline('story', corpus.storyById.get(k.slice(6)))
    else startOnline(k)
    repaintOnline()
  }
  async function startOnline(part, storyRow) {
    const key = part === 'story' ? `story:${storyRow.id}` : part
    if (online[key] && online[key].state !== 'fail') return
    online[key] = { state: 'loading' }
    try {
      if (part === 'story') {
        let lines = await cacheGet(key)
        if (!lines) {
          lines = window.ArkLore.parseStory(await gameFile(window.ArkLore.storyPath(storyRow.id), 'text', 60000), { format: storyRow.format })
          if (!lines.length) throw new Error('正文是空的')
          cachePut(key, lines)
        }
        corpus.fillStory(storyRow.id, lines)
      } else {
        let value = await cacheGet(key)
        if (!value) {
          value = await ONLINE_PARTS[part]()
          cachePut(key, value)
        }
        applyOnline(value)
      }
      online[key] = { state: 'done' }
    } catch (error) {
      online[key] = { state: 'fail', msg: error && error.name === 'AbortError' ? '超时' : String((error && error.message) || error).slice(0, 80) }
    }
    repaintOnline()
  }
  let tab = ''

  const chips = (items) => items.length ? `<div class="chips">${items.join('')}</div>` : ''
  const tag = (text) => `<span class="tag">${esc(text)}</span>`
  const evItem = (event, here) => `<li${here ? ' class="here"' : ''}><span class="date">${esc(dateOf(event.time))}</span><span class="t">${here ? esc(event.title) : link(event.id, event.title)}</span></li>`
  // 每条顶上一块「封面」：编号小标签 + 大标题 + 细线隔开的外文副标题，纹理和主题色按势力换
  // 每条顶上一块标题区：小标签 + 大标题 + 外文副标题，背后一点源石橙的暗晕。全站只用这一种彩色，不再按势力换色
  // 右边是这一条专属的小星图：按标题生成的一块源石，外圈转着几颗卫星
  const head = (label, title, meta, en) => `<header class="band"><div class="band-fx" aria-hidden="true"><canvas class="band-cv" data-key="${esc(title)}"></canvas></div>`
    + `${back}<span class="label band-code">${label}</span><h1 class="card-title">${esc(title)}</h1>`
    + (en ? `<div class="band-sub"><span class="rule"></span><em>${esc(en)}</em></div>` : '')
    + (meta ? `<div class="card-meta">${meta}</div>` : '') + '</header>'
  const section = (n, title) => `<div class="section-title"><span class="label">${no(n)}</span><h3>${esc(title)}</h3></div>`
  const tabsHtml = (list) => `<div class="tabs" role="tablist">${list.map(([key, label]) => (
    `<button role="tab" data-tab="${key}" aria-selected="${tab === key}">${esc(label)}</button>`
  )).join('')}</div>`
  const back = '<button class="btn btn-ghost back" id="back">← Back</button>'

  const fmt = (n) => Number(n).toLocaleString('en-US')
  function homeHtml() {
    const s = corpus.stats()
    const text = TEXT ? `${s.stories - s.storiesPending} 段剧情原文、${s.records} 份干员档案（本机）` : '剧情只有目录，原文需本机下载'
    const tries = ['龙门', '整合运动', '黑角', '切城事件', '刀客塔', '1097']
    const stat = (label, value) => `<div class="stat"><b>${fmt(value)}</b><span class="label">${label}</span></div>`
    const latest = corpus.events.slice(-3).reverse()
    const card = (ev, i) => {
      const t = pickTheme(ev.factions || [])
      return `<a class="archive-card" href="#cat=event&id=${encodeURIComponent(ev.id)}"><span class="label num">EV-${no(ev.index + 1)} · ${esc(dateOf(ev.time))}</span><h3>${esc(ev.title)}</h3>`
        + `${t.en ? `<em class="en">${esc(t.en)}</em>` : ''}<p>${esc(ev.factions.join(' / '))}</p></a>`
    }
    // 首页：神经星图。中间源石核心，六个分类是玻璃泡；点分类 → 核心退到左边、触须扇出条目；点条目 → 右边滑出详情栏（原地展开）
    const sats = starNodes()
    const satsHtml = sats.map((n, i) => `<button class="nx-sat" type="button" data-sat="${i}" style="--tint:${n.tint}" aria-label="${esc(n.label)} ${esc(n.en)}，${n.count} 条"><canvas aria-hidden="true"></canvas></button>`).join('')
    const labelsHtml = sats.map((n, i) => `<button class="nx-label" type="button" data-sat="${i}" tabindex="-1" style="--mod:${n.color}">`
      + `<span class="no">${pad(i + 1)}</span><span class="ct">${fmt(n.count)}</span><span class="nm">${esc(n.label)}<em>${esc(n.en)}</em></span><span class="sb">${esc(n.sub)}</span></button>`).join('')
    const nxTries = ['龙门', '整合运动', '阿米娅', '切城事件', '刀客塔', '源石']
    const kpi = (zh, en, v, gold) => `<div${gold ? ' class="g"' : ''}><span>${zh}<em>${en}</em></span><strong>${fmt(v)}</strong></div>`
    return '<div class="home">'
      + `<section class="nx" id="star" data-stage="hub" aria-label="泰拉档案神经星图">`
      + '<canvas class="nx-net" aria-hidden="true"></canvas>'
      + '<div class="nx-orb" aria-hidden="true"><div class="nx-halo"></div><canvas class="nx-core"></canvas><canvas class="nx-dust"></canvas></div>'
      + '<svg class="nx-threads" aria-hidden="true"></svg>'
      + satsHtml + labelsHtml
      + `<div class="nx-fan" id="star-fan" role="list" aria-label="条目">${fanHtml()}</div>`
      + `<div class="nx-copy"><p class="nx-eyebrow">TERRA ARCHIVE · VOL. __VERSION__ <span>明日方舟世界观记忆库</span></p>`
      + '<h1>让泰拉的每一段记录，<br>都找得到来处。</h1><p class="nx-en">Every record of Terra, traced to its source.</p>'
      + `<p class="nx-meta">${sats.length} 个分类 <em>categories</em> · ${fmt(s.entities)} 条目 <em>entries</em> · ${fmt(s.events)} 事件 <em>events</em></p>`
      + '<p class="nx-tip">点击分类，展开条目 · <em>Tap a category to expand</em></p></div>'
      + `<nav class="nx-crumbs" id="nx-crumbs" aria-label="星图路径">${crumbsHtml()}</nav>`
      + `<div class="nx-legend nx-glass" aria-label="图例"><h3>图例 <em>Legend</em></h3>${sats.map((n, i) => `<button type="button" data-sat="${i}"><i style="--kc:${n.color}"></i>${esc(n.label)}<em>${esc(n.en)}</em><b>${fmt(n.count)}</b></button>`).join('')}`
      + '<div class="nx-lines"><span><i class="g3ln gold"></i>同场事件 <em>Co-event</em></span><span><i class="ln"></i>所属 <em>Member</em></span></div></div>'
      + '<div class="nx-dock nx-glass">'
      + `<div class="nx-kpis">${kpi('条目', 'Entries', s.entities)}${kpi('事件', 'Events', s.events)}${kpi('剧情', 'Stories', s.stories, true)}${kpi('梗', 'Memes', s.memes)}</div>`
      + '<form class="nx-ask" id="nx-ask" role="search"><input id="nx-q" type="search" autocomplete="off" placeholder="问问泰拉档案… 干员、势力、事件、梗" aria-label="搜索泰拉档案"><button type="submit" aria-label="搜索">↵</button></form>'
      + `<div class="nx-chips"><span class="me">试试 <em>Try</em></span>${nxTries.map((t) => `<button type="button" data-try="${esc(t)}">${esc(t)}</button>`).join('')}</div></div>`
      + '<p class="nx-hint">选一条，右边展开详情 · <em>Select an entry to see its details</em></p>'
      + '<aside class="nx-panel" id="nx-panel" aria-label="条目详情" aria-live="polite"></aside>'
      + '</section>'
      + '<div class="home-more">'
      + `<div class="section-title"><span class="label">Latest</span><h3>最近收录</h3></div><div class="cards">${latest.map(card).join('')}</div>`
      + `<div class="try"><span class="label">Try</span>${tries.map((t) => `<a class="tag" href="#q=${encodeURIComponent(t)}">${esc(t)}</a>`).join('')}</div>`
      + `<p class="card-meta">${esc(text)}</p>`
      + (TEXT ? '<div class="notice"><span class="label">Notice</span>这一份带着本机下载的游戏原文，只给自己看，别上传到网上。</div>' : '')
      + '</div></div>'
  }

  // 星图分类：六个玻璃泡，角度（度，0 = 正右，顺时针）是在核心外椭圆上的位置——左上留给标题，正下方留给搜索栏
  const SAT_ANGLE = { person: 195, event: 148, concept: -115, faction: -55, meme: 0, story: 40 }
  // 每类一种淡彩（参考看板的银灰 + 淡彩做法）；玻璃泡里的源石原本是橙色，用 hue-rotate 转到这个色上
  const NX_COLOR = { person: '#c3bcf2', faction: '#ecc98f', concept: '#e2e5e8', event: '#acd6e8', story: '#ace0cf', meme: '#e8b7c8' }
  const NX_TINT = { person: 'hue-rotate(228deg) saturate(.9)', faction: 'hue-rotate(16deg) saturate(.85)', concept: 'saturate(.12) brightness(1.2)', event: 'hue-rotate(178deg) saturate(.85)', story: 'hue-rotate(138deg) saturate(.8)', meme: 'hue-rotate(318deg) saturate(.8)' }
  const FAMOUS = ['阿米娅', '能天使', '德克萨斯', '陈', '凯尔希', '塔露拉', '银灰', '临光', '史尔特尔', '黑角', '推进之王', '煌']
  let homeSel = -1
  let star = null
  let starCache = null
  function starNodes() {
    if (starCache) return starCache
    const years = corpus.events.map((e) => e.time && e.time.year).filter(Boolean)
    const sub = {
      person: `按势力分 ${factionSize.size} 组`,
      faction: `国家 ${powers.filter((e) => e.type === 'nation').length} · 组织 ${powers.filter((e) => e.type === 'org').length}`,
      concept: concepts.slice(0, 3).map((e) => e.name).join(' · '),
      event: years.length ? `泰拉历 ${Math.min(...years)}–${Math.max(...years)}` : '',
      story: `${new Set(corpus.stories.map((e) => e.chapter)).size} 个篇章`,
      meme: '外号 · 语音 · 社区黑话',
    }
    const EN_PLURAL = { person: 'Operators', faction: 'Factions', concept: 'Concepts', event: 'Timeline', story: 'Stories', meme: 'Memes' }
    starCache = CATS.filter((c) => c.key in SAT_ANGLE).map((c) => ({ key: c.key, label: c.label, en: EN_PLURAL[c.key], count: c.rows.length, sub: sub[c.key] || '', angle: SAT_ANGLE[c.key], color: NX_COLOR[c.key], tint: NX_TINT[c.key], rows: c.rows }))
    return starCache
  }
  // 背景网：每类挑一些条目当光点，同一事件里一起出现的连成金线，所属关系连成细线
  let netCache = null
  function netData() {
    if (netCache) return netCache
    const sats = starNodes()
    const rnd = window.ArkStar.rng(31)
    const nodes = []
    const at = new Map()
    const per = { person: 26, faction: 16, concept: 9, event: 18, story: 12, meme: 10 }
    const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5
    sats.forEach((n, c) => {
      let rows = n.rows
      if (n.key === 'person') {
        const famous = FAMOUS.map((name) => corpus.byId.get(corpus.aliasToId.get(window.ArkLore.norm(name)))).filter(Boolean)
        rows = [...famous, ...rows.filter((r) => !famous.includes(r))]
      }
      if (n.key === 'event') rows = rows.slice().reverse()
      rows.slice(0, per[n.key] || 12).forEach((row, k) => {
        at.set(row.id, nodes.length)
        nodes.push({ c, a: gauss() * 24, d: 0.38 + rnd() * 0.8, r: 1.6 + rnd() * 1.6, label: k < 3 ? String(row.name || row.title || row.term).slice(0, 10) : '', star: k < 2 })
      })
    })
    const links = []
    const seen = new Set()
    const add = (a, b, gold) => {
      if (a == null || b == null || a === b) return
      const key = a < b ? `${a}-${b}` : `${b}-${a}`
      if (seen.has(key)) return
      seen.add(key)
      links.push([a, b, gold])
    }
    for (const ev of corpus.events) {
      const here = [ev.id, ...ev.entities].map((id) => at.get(id)).filter((i) => i != null)
      for (let i = 1; i < Math.min(here.length, 3) && links.length < 90; i++) add(here[0], here[i], true)
    }
    for (const e of corpus.entities) {
      if (!e.faction || !at.has(e.id)) continue
      const f = corpus.aliasToId.get(window.ArkLore.norm(e.faction))
      add(at.get(e.id), at.get(f), false)
    }
    netCache = { nodes, links }
    return netCache
  }
  // 条目属于哪一类（详情栏的标签和颜色用）
  const catOf = (id) => {
    const kind = kindOf(id)
    if (kind === 'entity') { const e = corpus.byId.get(id); return e.type === 'person' ? 'person' : e.type === 'concept' ? 'concept' : 'faction' }
    return kind === 'event' || kind === 'story' || kind === 'meme' ? kind : ''
  }
  // 选中分类后扇出的条目：一页放得下多少放多少，下面翻页；点一条在右边原地展开，不换页
  let fanPage = 0
  let noteId = ''
  // 剧情不一上来铺开两千多段：先分大类（主线、支线活动、故事集、干员密录、集成战略），再分章节/活动/干员/主题，最后才是一段段剧情。
  // 分组只按数据里有的信息来：主线按关卡编号分章（章名取自游戏数据 story_review_table 的主线条目），活动按篇章名，
  // 故事集名单也取自 story_review_table（entryType 为 MINI_ACTIVITY 的活动），分不出来的一律归「其他」。
  const MAIN_EP = ['黑暗时代·上', '黑暗时代·下', '异卵同生', '二次呼吸', '急性衰竭', '靶向药物', '局部坏死', '苦难摇篮', '怒号光明', '风暴瞭望', '破碎日冕', '淬火尘霾', '惊霆无声', '恶兆湍流', '慈悲灯塔', '离解复合', '反常光谱', '相变临界']
  const MINI_ACTS = new Set(['act4d0', 'act6d5', 'act7d5', 'act10d5', 'act13d0', 'act15d5', 'act7mini', 'act8mini', 'act9mini', 'act10mini', 'act11mini', 'act12mini', 'act13mini', 'act14mini', 'act15mini', 'act16mini', 'act17mini', 'act18mini', 'act19mini', 'act20mini', 'act21mini'])
  const STORY_LINES = [['main', '主线', 'Main Story'], ['side', '支线活动', 'Side Stories'], ['mini', '故事集', 'Story Collection'], ['memory', '干员密录', 'Operator Records'], ['rogue', '集成战略', 'Integrated Strategies'], ['other', '其他', 'Others']]
  let storyPath = []
  let storyTreeCache = null
  function storyTree() {
    if (storyTreeCache) return storyTreeCache
    const opByCode = new Map()
    for (const e of corpus.entities) { const m = /^op\.char_\d+_(.+)$/.exec(e.id); if (m) opByCode.set(m[1], e.name) }
    const lines = new Map(STORY_LINES.map(([key, name, en]) => [key, { key, name, en, subs: new Map() }]))
    const where = new Map()
    const put = (line, subKey, subName, st, order) => {
      const L = lines.get(line)
      if (!L.subs.has(subKey)) L.subs.set(subKey, { key: subKey, name: subName, order, rows: [] })
      L.subs.get(subKey).rows.push(st)
      where.set(st.id, [line, subKey])
    }
    for (const st of corpus.stories) {
      const p = st.id.split('.')
      const file = st.file || ''
      if (p[1] === 'obt' && (p[2] === 'main' || p[2] === 'guide')) {
        const m = /level_(?:main|st|spst|sub)_(\d+)-/.exec(file)
        const ep = p[2] === 'guide' ? 0 : m ? Number(m[1]) : -1
        if (ep >= 0) put('main', `ep${ep}`, `第 ${ep} 章 · ${MAIN_EP[ep] || '未命名'}`, st, ep)
        else put('main', 'etc', '其他', st, 999)
      } else if (p[1] === 'activities') {
        put(MINI_ACTS.has(p[2]) ? 'mini' : 'side', st.chapter || p[2], st.chapter || '其他', st, Number((/\d+/.exec(p[2]) || [0])[0]))
      } else if (p[1] === 'obt' && p[2] === 'memory') {
        const m = /^story_(.+?)_\d+_\d+/.exec(file)
        const name = m && opByCode.get(m[1])
        put('memory', name || 'etc', name || '其他', st, name ? 0 : 1)
      } else if (p[1] === 'obt' && (p[2] === 'rogue' || p[2] === 'roguelike')) {
        const theme = (st.title || '').split(' · ')[1] || ''
        put('rogue', theme || 'etc', theme || '其他', st, 0)
      } else put('other', 'all', '其他', st, 0)
    }
    for (const L of lines.values()) {
      L.list = [...L.subs.values()].sort((a, b) => a.order - b.order || (L.key === 'memory' ? zh(a.name, b.name) : 0))
      L.count = L.list.reduce((n, sub) => n + sub.rows.length, 0)
    }
    storyTreeCache = { lines: [...lines.values()].filter((L) => L.count), where }
    return storyTreeCache
  }
  const groupRow = (id, name, count, sub) => ({ id, name, group: true, count, sub })
  function storyRows() {
    const tree = storyTree()
    const L = storyPath[0] && tree.lines.find((x) => x.key === storyPath[0])
    if (!L) return tree.lines.map((x) => groupRow(`sg:${x.key}`, x.name, x.count, `${x.list.length} ${x.key === 'memory' ? '位干员' : x.key === 'main' ? '章' : '组'} · ${x.en}`))
    if (L.list.length === 1) return L.list[0].rows
    const sub = storyPath[1] && L.subs.get(storyPath[1])
    if (!sub) return L.list.map((x) => groupRow(`sg:${L.key}/${x.key}`, x.name, x.rows.length, ''))
    return sub.rows
  }
  function storyCrumbs() {
    const tree = storyTree()
    const L = storyPath[0] && tree.lines.find((x) => x.key === storyPath[0])
    if (!L) return []
    const out = [L.name]
    if (storyPath[1] && L.subs.get(storyPath[1])) out.push(L.subs.get(storyPath[1]).name)
    return out
  }
  // 干员·人物也不一上来铺开四百多人：先按势力分组（人多的在前），点了势力才显示这一势力的人
  let personTreeCache = null
  function personTree() {
    if (personTreeCache) return personTreeCache
    const famous = new Map(FAMOUS.map((name, i) => [corpus.aliasToId.get(window.ArkLore.norm(name)), i]))
    const groups = new Map()
    for (const e of people) {
      const f = e.faction || '无所属'
      if (!groups.has(f)) groups.set(f, [])
      groups.get(f).push(e)
    }
    for (const rows of groups.values()) rows.sort((a, b) => (famous.has(a.id) ? famous.get(a.id) : 99) - (famous.has(b.id) ? famous.get(b.id) : 99))
    personTreeCache = groups
    return groups
  }
  function personRows() {
    const groups = personTree()
    if (storyPath[0] && groups.has(storyPath[0])) return groups.get(storyPath[0])
    return [...groups].map(([f, rows]) => {
      const famous = rows.slice(0, 2).map((e) => e.name).join('、')
      return groupRow(`pf:${f}`, f, rows.length, famous)
    })
  }
  function storyDrill(gid) {
    storyPath = gid.startsWith('pf:') ? [gid.slice(3)] : gid.slice(3).split('/')
    fanPage = 0
    refreshFan()
  }
  function storyUp() {
    if (!inStory()) { storyPath = []; fanPage = 0; refreshFan(); return }
    const tree = storyTree()
    const L = tree.lines.find((x) => x.key === storyPath[0])
    storyPath = storyPath.length > 1 && L && L.list.length > 1 ? storyPath.slice(0, 1) : []
    fanPage = 0
    refreshFan()
  }
  function refreshFan() {
    $('star-fan').innerHTML = fanHtml()
    $('nx-crumbs').innerHTML = crumbsHtml()
    if (star) { star.sync(); if (noteId) star.setNote(true, noteId) }
  }
  const inStory = () => (starNodes()[homeSel] || {}).key === 'story'
  const inDrill = () => ['story', 'person'].includes((starNodes()[homeSel] || {}).key)
  function fanRows(n) {
    if (n.key === 'story') return storyRows()
    if (n.key === 'person') return personRows()
    let rows = n.rows
    if (n.key === 'event') rows = rows.slice().reverse()
    return rows
  }
  function fanMeta(key, row) {
    const chip = (text, gold) => text ? `<span${gold ? ' class="g"' : ''}>${esc(text)}</span>` : ''
    if (key === 'person') return chip(row.faction || '无所属') + chip(row.aliases && row.aliases[0])
    if (key === 'faction') return chip(TYPE[row.type]) + chip(row.summary)
    if (key === 'concept') return chip(row.summary)
    if (key === 'event') return chip(dateOf(row.time), true) + chip((row.factions || []).slice(0, 2).join(' / '))
    if (key === 'story') return chip(row.chapter)
    if (key === 'meme') return chip(MEME_KIND[row.kind], true) + chip(row.meaning)
    return ''
  }
  function fanHtml() {
    const n = starNodes()[homeSel]
    if (!n) return ''
    const rows = fanRows(n)
    const per = star && star.capacity ? star.capacity() : 12
    const pages = Math.max(1, Math.ceil(rows.length / per))
    fanPage = Math.min(fanPage, pages - 1)
    const from = fanPage * per
    const title = (row) => row.name || row.title || row.term
    return rows.slice(from, from + per).map((row, i) => row.group
      ? `<button class="nx-item grp" type="button" role="listitem" data-group="${esc(row.id)}" style="--kc:${n.color};--i:${i}">`
        + `<span class="dot"></span><span class="bd"><b>${esc(row.name)} <i>›</i></b><span class="mt"><span class="g">${fmt(row.count)} ${n.key === 'person' ? '人' : '段'}</span>${row.sub ? `<span>${esc(row.sub)}</span>` : ''}</span></span></button>`
      : `<button class="nx-item${row.id === noteId ? ' on' : ''}" type="button" role="listitem" data-item="${esc(row.id)}" style="--kc:${n.color};--i:${i}">`
      + `<span class="dot"></span><span class="bd"><b>${esc(title(row))}</b><span class="mt">${fanMeta(n.key, row)}</span></span></button>`).join('')
      + `<div class="nx-pager"><button type="button" data-page="-1"${fanPage ? '' : ' disabled'} aria-label="上一组">‹</button>`
      + `<span><span class="num">${from + 1}–${Math.min(rows.length, from + per)}</span> / ${fmt(rows.length)}</span>`
      + `<button type="button" data-page="1"${fanPage < pages - 1 ? '' : ' disabled'} aria-label="下一组">›</button>`
      + `<a href="#cat=${n.key}">列表视图 <em>List</em></a></div>`
  }
  function crumbsHtml() {
    const n = starNodes()[homeSel]
    if (!n) return ''
    const note = noteId ? nameOf(noteId) : ''
    return `<button class="nx-cb-back" type="button" data-back="1" aria-label="返回上一层（Esc）">←</button>`
      + '<button type="button" data-sat="-1">泰拉档案 <em>Core</em></button><span>/</span>'
      + `<button type="button" data-sat="${homeSel}" style="color:${n.color}">${esc(n.label)} <em>${esc(n.en)}</em></button>`
      + (n.key === 'person' && storyPath[0] ? `<span>/</span><button type="button" data-spath="0">${esc(storyPath[0])}</button>` : '')
      + (n.key === 'story' ? storyCrumbs().map((c, k) => `<span>/</span><button type="button" data-spath="${k}">${esc(c)}</button>`).join('') : '')
      + (note ? `<span>/</span><b>${esc(note)}</b>` : '') + '<kbd>Esc</kbd>'
  }
  function mountStar() {
    closeGraph3d()
    if (star) star.destroy()
    star = null
    const box = $('star')
    if (!box) return
    const opts = { nodes: starNodes(), sel: homeSel, net: netData() }
    // 能建 WebGL2 就用 three.js 的真 3D 版；建不出来（老机器、GPU 被拉黑、关了硬件加速）退回 2D 画布版，版式一样
    const gl = window.ArkStar3D && window.ArkStar3D.supported()
    try {
      if (gl) star = window.ArkStar3D.mount(box, opts)
    } catch (err) {
      console.warn('3D 星图起不来，改用 2D 版', err)
      star = null
    }
    box.classList.toggle('gl', Boolean(star))
    try {
      if (!star && window.ArkNeural) star = window.ArkNeural.mount(box, opts)
    } catch (err) {
      console.warn('星图起不来', err)
      star = null
    }
    if (!star) { star = { select() {}, setNote() {}, sync() {}, capacity: () => 12, redraw() {}, destroy() {} }; return }
    // 容量要等量出舞台高度才知道，重排一次条目
    if (homeSel >= 0) { $('star-fan').innerHTML = fanHtml(); star.sync() }
    if (noteId) openItem(noteId)
  }

  // ---------- 首页详情栏：点条目在右边原地展开 ----------
  const KIND_TAG = { person: '人物', faction: '势力', concept: '概念', event: '事件', story: '剧情', meme: '梗' }
  const pchip = (id, label, sub) => {
    const known = kindOf(id) && kindOf(id) !== 'enemy' && catOf(id)
    const kc = known ? NX_COLOR[catOf(id)] : '#9da3a0'
    const body = `${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ''}`
    return known ? `<button type="button" class="nx-chip" data-open="${esc(id)}" style="--kc:${kc}">${body}</button>` : `<span class="nx-chip static" style="--kc:${kc}">${body}</span>`
  }
  const tagChip = (text) => `<span class="nx-chip static">${esc(text)}</span>`
  const insight = (title, en, text, tone) => text ? `<article class="nx-insight tone-${tone || 'info'}"><h4>${esc(title)} <em>${esc(en)}</em></h4><p>${esc(text)}</p></article>` : ''
  const tiles = (list) => `<div class="nx-tiles">${list.map(([v, zh, en], i) => `<div class="nx-tile" style="animation-delay:${200 + i * 70}ms"><strong>${typeof v === 'number' ? fmt(v) : esc(v)}</strong><p>${esc(zh)}<em>${esc(en)}</em></p></div>`).join('')}</div>`
  const psec = (zh, en, html) => html ? `<section class="nx-sec"><h3>${esc(zh)} <em>${esc(en)}</em></h3>${html}</section>` : ''
  const evRows = (list, here) => `<ul class="nx-evs">${list.map((ev) => `<li${ev.id === here ? ' class="here"' : ''}><span class="d">${esc(dateOf(ev.time))}</span>${ev.id === here ? `<b>${esc(ev.title)}</b>` : `<button type="button" data-open="${esc(ev.id)}">${esc(ev.title)}</button>`}</li>`).join('')}</ul>`
  function relChips(id, max) {
    let rels = []
    try { rels = R.relationsOf(corpus, id).filter((r) => r.type !== 'inEvent' && r.other !== id).sort((a, b) => b.weight - a.weight) } catch (_) { rels = [] }
    const seen = new Set()
    const out = []
    for (const r of rels) {
      if (seen.has(r.other)) continue
      seen.add(r.other)
      out.push(pchip(r.other, r.label, `${REL[r.type] ? REL[r.type].label : ''}${r.weight > 1 ? ` ×${r.weight}` : ''}`))
      if (out.length >= max) break
    }
    return { html: out.length ? `<div class="nx-chiprow">${out.join('')}</div>` : '', total: new Set(rels.map((r) => r.other)).size }
  }
  function panelHtml(id) {
    const kind = kindOf(id)
    const cat = catOf(id)
    const node = starNodes().find((n) => n.key === cat) || { label: '条目', en: 'Entry', color: '#d8d9d6' }
    let title = nameOf(id)
    let sub = ''
    let badge = KIND_TAG[cat] || '条目'
    let status = ''
    let tileList = []
    let body = ''
    if (kind === 'entity') {
      const e = corpus.byId.get(id)
      const related = corpus.events.filter((ev) => ev.entities.includes(id)).sort((a, b) => b.index - a.index)
      const rel = relChips(id, 14)
      const members = cat === 'faction' ? corpus.entities.filter((p) => p.type === 'person' && p.faction && (p.faction === e.name || String(p.faction).split(/[-·/]/).includes(e.name))) : []
      sub = e.aliases && e.aliases.length ? e.aliases.slice(0, 4).join(' · ') : (pickTheme([e.name, e.faction]).en || '')
      badge = TYPE[e.type] || badge
      status = [e.faction ? `所属 ${e.faction}` : '', `认知 ${KNOW[e.knowledge] || e.knowledge || '—'}`, e.asOf ? `截至 ${e.asOf}` : ''].filter(Boolean).join(' · ')
      tileList = [[related.length, '相关事件', 'Events'], [rel.total, '关系', 'Relations'], cat === 'faction' ? [members.length, '成员', 'Members'] : [(e.aliases || []).length, '别名', 'Aliases'], [CONF[e.confidence] || '—', '置信', 'Confidence']]
      body = insight('概要', 'Summary', e.summary, 'gold')
        + (e.body && e.body !== e.summary ? insight('设定', 'Profile', e.body, 'info') : '')
        + (e.source ? insight('出处', 'Source', e.source, 'muted') : '')
        + psec('关系最紧', 'Closest links', rel.html)
        + psec('成员', 'Members', members.length ? `<div class="nx-chiprow">${members.slice(0, 24).map((p) => pchip(p.id, p.name)).join('')}${members.length > 24 ? `<span class="nx-chip static more">+${members.length - 24}</span>` : ''}</div>` : '')
        + psec('最近的事件', 'Timeline', related.length ? evRows(related.slice(0, 8)) : '')
    } else if (kind === 'event') {
      const ev = corpus.eventById.get(id)
      const around = corpus.events.slice(Math.max(0, ev.index - 3), Math.min(corpus.events.length, ev.index + 4))
      sub = dateOf(ev.time, true)
      badge = '事件'
      status = [`泰拉历 ${dateOf(ev.time, true)}`, ev.chapter ? `篇章 ${ev.chapter}` : '', `置信 ${CONF[ev.confidence] || '—'}`].filter(Boolean).join(' · ')
      tileList = [[ev.entities.length, '涉及条目', 'Entities'], [ev.factions.length, '势力', 'Factions'], [ev.index + 1, '时间线序号', 'Index'], [CONF[ev.confidence] || '—', '置信', 'Confidence']]
      body = insight('经过', 'Summary', ev.summary && ev.summary !== ev.title ? ev.summary : '', 'gold')
        + (ev.body && ev.body !== ev.summary ? insight('细节', 'Details', ev.body, 'info') : '')
        + psec('势力', 'Factions', ev.factions.length ? `<div class="nx-chiprow">${ev.factions.map((f) => { const fid = corpus.aliasToId.get(window.ArkLore.norm(f)); return fid ? pchip(fid, f) : tagChip(f) }).join('')}</div>` : '')
        + psec('涉及', 'Involved', ev.entities.length ? `<div class="nx-chiprow">${ev.entities.map((eid) => corpus.byId.has(eid) ? pchip(eid, nameOf(eid)) : tagChip(eid)).join('')}</div>` : '')
        + psec('前后', 'Before & after', evRows(around, id))
        + (ev.source ? insight('出处', 'Source', ev.source, 'muted') : '')
    } else if (kind === 'meme') {
      const m = corpus.memeById.get(id)
      title = m.term
      sub = (m.aliases || []).slice(0, 4).join(' · ')
      badge = MEME_KIND[m.kind] || '梗'
      status = [`梗 · ${MEME_KIND[m.kind] || m.kind}`, m.freshUntil ? `时效 ${m.freshUntil} 前` : '', `置信 ${CONF[m.confidence] || '—'}`].filter(Boolean).join(' · ')
      tileList = [[(m.aliases || []).length, '别名', 'Aliases'], [CONF[m.confidence] || '—', '置信', 'Confidence']]
      body = insight('意思', 'Meaning', m.meaning, 'gold') + insight('怎么用', 'Usage', m.usage, 'info') + insight('别这么用', 'Avoid', m.avoid, 'warn') + insight('来历', 'Origin', m.origin, 'info') + (m.source ? insight('出处', 'Source', m.source, 'muted') : '')
    } else if (kind === 'story') {
      const st = corpus.storyById.get(id)
      const same = corpus.stories.filter((row) => row.chapter && row.chapter === st.chapter)
      const pos = same.findIndex((row) => row.id === id)
      title = st.title
      sub = st.chapter || ''
      badge = '剧情'
      status = [st.chapter ? `篇章 ${st.chapter}` : '', st.pending ? '原文未下载' : `${st.lines.length} 句`].filter(Boolean).join(' · ')
      tileList = [[same.length, '同篇章', 'In chapter'], [pos + 1, '第几段', 'Part'], [st.pending ? '—' : st.lines.length, '台词', 'Lines'], [st.pending ? '索引' : '原文', '内容', 'Content']]
      const near = same.slice(Math.max(0, pos - 3), pos + 4)
      body = (st.pending ? insight('原文', 'Text', '网页只带剧情目录；原文要在本机用插件下载后生成带原文的网页才有。', 'muted') : psec('开头几句', 'Opening lines', `<div class="nx-quote">${st.lines.slice(0, 8).map((l) => `<p><b>${esc(l.speaker)}</b>${esc(l.text)}</p>`).join('')}</div>`))
        + psec('同篇章', 'Chapter', `<ul class="nx-evs">${near.map((row) => `<li${row.id === id ? ' class="here"' : ''}><span class="d">${pad(same.indexOf(row) + 1)}</span>${row.id === id ? `<b>${esc(row.title)}</b>` : `<button type="button" data-open="${esc(row.id)}">${esc(row.title)}</button>`}</li>`).join('')}</ul>`)
    } else {
      return `<div class="nx-p-scroll"><header class="nx-p-head"><span class="nx-p-cat">条目</span><button class="nx-x" type="button" data-close-note="1" aria-label="关闭详情">×</button></header><p class="nx-p-sub">没有「${esc(id)}」这一条。</p></div>`
    }
    const graphLink = kind === 'entity' || kind === 'event' ? `<button class="nx-btn ghost" type="button" data-graph3d="${esc(id)}">关系图谱 <em>Graph</em></button>` : ''
    // 干员：技能·模组、语音的入口放在关系图谱、考据对照旁边，点了在这个小面板里原地切到对应页签
    const opEnt = kind === 'entity' && corpus.byId.get(id)
    const isOp = Boolean(opEnt && typeof corpus._isOperator === 'function' && corpus._isOperator(opEnt))
    const toolLinks = (kind === 'entity' ? `<a class="nx-btn ghost" href="${esc(toolHref('compare', id))}">考据对照 <em>Compare</em></a>` : '')
      + (isOp ? `<button class="nx-btn ghost" type="button" data-full="1" data-tab0="skills">技能·模组 <em>Skills</em></button><button class="nx-btn ghost" type="button" data-full="1" data-tab0="voice">语音 <em>Voice</em></button>` : '')
    return `<p class="nx-p-float">详情概览 <em>Overview</em> · ${esc(node.label)} <em>${esc(node.en)}</em></p>`
      + `<div class="nx-p-scroll" style="--kc:${node.color}">`
      + `<header class="nx-p-head"><span class="nx-p-cat"><i></i>${esc(node.label)}<em>${esc(node.en)}</em></span><button class="nx-x" type="button" data-close-note="1" aria-label="关闭详情（Esc）">×</button></header>`
      + `<div class="nx-p-title"><h2>${esc(title)}</h2>${sub ? `<p class="nx-p-sub">${esc(sub)}</p>` : ''}</div>`
      + `<div class="nx-p-status"><span class="nx-badge">${esc(badge)}</span><p>${esc(status)}</p><div class="nx-p-actions">${graphLink}${toolLinks}<button class="nx-btn" type="button" data-full="1">完整条目 <em>Full entry</em> ›</button></div></div>`
      + (tileList.length ? tiles(tileList) : '')
      + body + '</div>'
  }
  // 关系图谱：在首页舞台上另开一张 3D 星图（中间是这个人，周围是和他有关系的人、势力、事件），Esc 回原来的星图
  var g3 = null // var：首页第一次渲染可能早于这一行
  const G3_COLOR = (kind) => kind === 'person' ? NX_COLOR.person : kind === 'event' ? NX_COLOR.event : kind === 'concept' ? NX_COLOR.concept : NX_COLOR.faction
  // 关系网的干员头像：打开关系网时按需从 PRTS 取（只请求这一种图片，不打包进仓库）；没网、取不到或超时，节点就照旧画成发光源石。
  // 本机想换图可以在页面加载前设 window.ARK_AVATARS = { 条目id: '图片地址' }
  // 一个地址取不到就换下一个，全失败才画源石：
  // ① PRTS 图片站直链（按 MediaWiki 的规则用文件名 md5 算目录，不走 index.php，国内最快）
  // ② jsDelivr 镜像的 GitHub 头像库（按 charId）③ GitHub 原站 ④ PRTS 的 Special:Redirect
  const md5 = (str) => {
    const bytes = new TextEncoder().encode(str)
    const n = ((bytes.length + 8) >>> 6) + 1
    const w = new Uint32Array(n * 16)
    for (let i = 0; i < bytes.length; i++) w[i >> 2] |= bytes[i] << ((i % 4) * 8)
    w[bytes.length >> 2] |= 0x80 << ((bytes.length % 4) * 8)
    w[n * 16 - 2] = bytes.length * 8
    const K = []
    for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0
    const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21]
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476
    for (let o = 0; o < w.length; o += 16) {
      let a = a0, b = b0, c = c0, d = d0
      for (let i = 0; i < 64; i++) {
        const r = i >> 4
        let f, g
        if (r === 0) { f = (b & c) | (~b & d); g = i }
        else if (r === 1) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16 }
        else if (r === 2) { f = b ^ c ^ d; g = (3 * i + 5) % 16 }
        else { f = c ^ (b | ~d); g = (7 * i) % 16 }
        const t = d
        d = c
        c = b
        const x = (a + f + K[i] + w[o + g]) >>> 0
        const sh = S[r * 4 + (i % 4)]
        b = (b + ((x << sh) | (x >>> (32 - sh)))) >>> 0
        a = t
      }
      a0 = (a0 + a) >>> 0; b0 = (b0 + b) >>> 0; c0 = (c0 + c) >>> 0; d0 = (d0 + d) >>> 0
    }
    return [a0, b0, c0, d0].map((v) => [0, 8, 16, 24].map((k) => ((v >>> k) & 255).toString(16).padStart(2, '0')).join('')).join('')
  }
  const prtsFile = (file) => {
    const name = file.replace(/ /g, '_')
    const h = md5(name)
    return `https://media.prts.wiki/${h[0]}/${h.slice(0, 2)}/${encodeURIComponent(name)}`
  }
  const avatarOf = (n) => {
    const m = window.ARK_AVATARS
    if (m && typeof m === 'object' && typeof m[n.id] === 'string') return m[n.id]
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return ''
    const e = corpus.byId.get(n.id)
    const op = e && e.type === 'person' && (/^op\.char_/.test(n.id) || (typeof corpus._isOperator === 'function' && corpus._isOperator(e)))
    if (!op) return ''
    const name = e.name || n.label
    const charId = typeof corpus.charIdOf === 'function' ? corpus.charIdOf(n.id) : ''
    const urls = []
    if (name) urls.push(prtsFile(`头像_${name}.png`))
    if (charId) {
      urls.push(`https://fastly.jsdelivr.net/gh/yuanyan3060/ArknightsGameResource@main/avatar/${charId}.png`)
      urls.push(`https://raw.githubusercontent.com/yuanyan3060/ArknightsGameResource/main/avatar/${charId}.png`)
    }
    if (name) urls.push(`https://prts.wiki/index.php?title=Special:Redirect/file/${encodeURIComponent(`头像_${name}.png`)}`)
    return urls
  }
  window.ArkAvatarDebug = (id) => avatarOf({ id, label: nameOf(id) })
  const G3_TYPES = ['member', 'origin', 'event', 'story', 'mention']
  function g3Ego(id) {
    const g = relGraph()
    const node = g.nodes.get(id)
    if (!node) return null
    const pick = (from, max, skip) => {
      const seen = new Set(skip)
      const out = []
      for (const row of R.relationsOf(corpus, from, { types: G3_TYPES })) {
        if (seen.has(row.other) || row.kind === 'event') continue
        seen.add(row.other)
        const e = corpus.byId.get(row.other)
        out.push({ id: row.other, label: row.label, kind: row.kind, group: e && e.type === 'person' ? (e.faction || '无所属') : row.label, rel: (REL[row.type] || {})[row.dir] || (REL[row.type] || {}).label || '' })
        if (out.length >= max) break
      }
      return out
    }
    const first = pick(id, 120, [id]) // 全部直接关系（120 只是防卡死的保险）
    const taken = [id, ...first.map((n) => n.id)]
    const second = []
    for (const f of first) for (const n of pick(f.id, 2, taken)) { taken.push(n.id); second.push({ ...n, parent: f.id }) }
    return { center: { id, label: node.label, kind: node.kind }, first, second }
  }
  function g3Head(id) {
    const wrap = $('star') && $('star').querySelector('.nx-g3')
    if (!wrap) return
    const ego = g3Ego(id)
    wrap.querySelector('.nx-g3-head h3').textContent = labelOf(id)
    wrap.querySelector('.nx-g3-hint').textContent = `${ego ? ego.first.length : 0} 个直接关系 · 同阵营的挨在一起 · 点别人移过去 · 再点中心看详情`
    wrap.querySelector('[data-g3close]').innerHTML = g3.trail.length > 1 ? `← ${esc(labelOf(g3.trail[g3.trail.length - 2]))} <em>Esc</em>` : '← 星图 <em>Esc</em>'
  }
  function openGraph3d(id) {
    const box = $('star')
    if (!box || !window.ArkStar3D || !window.ArkStar3D.mountGraph || !window.ArkStar3D.supported() || !R) return false
    if (noteId) closeItem()
    if (g3 && g3.api) { if (g3.trail[g3.trail.length - 1] !== id && g3.api.focus(id)) { g3.trail.push(id); g3Head(id) } return true }
    const ego = g3Ego(id)
    if (!ego || !ego.first.length) return false
    if (g3) g3.api.destroy()
    let wrap = box.querySelector('.nx-g3')
    if (!wrap) { wrap = document.createElement('div'); wrap.className = 'nx-g3'; box.appendChild(wrap) }
    const legend = [['person', '人物'], ['faction', '势力·组织'], ['concept', '概念']]
    wrap.innerHTML = `<div class="nx-g3-stage"></div>`
      + `<div class="nx-g3-head nx-glass"><button class="nx-btn ghost" type="button" data-g3close="1"></button><div><p class="nx-g3-kicker">关系网 <em>Relations</em></p><h3></h3><p class="nx-g3-hint"></p></div></div>`
      + `<div class="nx-g3-legend nx-glass">${legend.map(([k, l]) => `<span style="--kc:${NX_COLOR[k]}"><i></i>${l}</span>`).join('')}<span class="g3ln gold"><b></b>直接关系</span><span class="g3ln blue"><b></b>二级关系</span></div>`
    box.classList.add('g3-on')
    g3 = { trail: [id], api: null }
    g3.api = window.ArkStar3D.mountGraph(wrap.querySelector('.nx-g3-stage'), {
      center: id, getEgo: g3Ego, colorOf: G3_COLOR, avatarOf,
      // 点别人：镜头移过去；已经是中心了再点一下：右边弹出详情小面板
      onPick: (to) => {
        if (!g3) return
        if (to === g3.trail[g3.trail.length - 1]) { if (kindOf(to)) { if (noteId === to) closeItem(); else openItem(to) } return }
        if (noteId) closeItem()
        if (g3.api.focus(to)) { g3.trail.push(to); g3Head(to) }
      },
    })
    g3Head(id)
    return true
  }
  // Esc / 左上按钮：沿原路退回上一个中心，退到头再回原星图
  function backGraph3d() {
    if (!g3) return
    if (g3.trail.length > 1) { g3.trail.pop(); const to = g3.trail[g3.trail.length - 1]; g3.api.focus(to); g3Head(to) } else closeGraph3d()
  }
  function closeGraph3d() {
    if (!g3) return
    g3.api.destroy()
    g3 = null
    const box = $('star')
    if (box) { box.classList.remove('g3-on'); box.querySelector('.nx-g3')?.remove() }
  }

  // 详情栏里看完整条目：不跳整页，就在这个小面板里原地换成全文；顶上「← 概览」或 Esc 退回概览
  let noteFull = false
  function fullPanelHtml(id) {
    const kind = kindOf(id)
    const cat = catOf(id)
    const node = starNodes().find((n) => n.key === cat) || { label: '条目', en: 'Entry', color: '#d8d9d6' }
    const saved = theme
    theme = themeOf(id, kind)
    let body = ''
    if (kind === 'entity') body = entityHtml(corpus.byId.get(id))
    else if (kind === 'event') body = eventHtml(corpus.eventById.get(id))
    else if (kind === 'meme') body = memeHtml(corpus.memeById.get(id))
    else if (kind === 'story') body = storyHtml(corpus.storyById.get(id))
    theme = saved
    return `<p class="nx-p-float">完整条目 <em>Full entry</em> · ${esc(node.label)} <em>${esc(node.en)}</em></p>`
      + `<div class="nx-p-scroll nx-full" style="--kc:${node.color}">`
      + `<header class="nx-p-head"><button class="nx-btn ghost nx-ov" type="button" data-overview="1">← 概览 <em>Overview</em></button><button class="nx-x" type="button" data-close-note="1" aria-label="关闭详情（Esc）">×</button></header>`
      + `<div class="nx-full-body">${body.split(back).join('')}</div></div>`
  }
  function paintPanel(top) {
    const panel = $('nx-panel')
    if (!panel || !noteId) return
    panel.innerHTML = noteFull ? fullPanelHtml(noteId) : panelHtml(noteId)
    panel.classList.toggle('full', noteFull)
    const scroll = panel.querySelector('.nx-p-scroll')
    if (scroll && top) scroll.scrollTop = 0
  }
  function openItem(id, full) {
    const box = $('star')
    if (!box || !kindOf(id)) return
    noteId = id
    noteFull = Boolean(full)
    if (noteFull) { tab = 'info'; storyShown = 200 }
    const panel = $('nx-panel')
    panel.innerHTML = noteFull ? fullPanelHtml(id) : panelHtml(id)
    panel.classList.toggle('full', noteFull)
    const scroll = panel.querySelector('.nx-p-scroll')
    if (scroll) scroll.scrollTop = 0
    box.querySelectorAll('.nx-item').forEach((el) => el.classList.toggle('on', el.dataset.item === id))
    $('nx-crumbs').innerHTML = crumbsHtml()
    if (star) star.setNote(true, id)
  }
  function closeItem() {
    noteId = ''
    noteFull = false
    if ($('nx-panel')) $('nx-panel').classList.remove('full')
    const box = $('star')
    if (!box) return
    box.querySelectorAll('.nx-item.on').forEach((el) => el.classList.remove('on'))
    $('nx-crumbs').innerHTML = crumbsHtml()
    if (star) star.setNote(false)
  }
  // 「试试」和首页搜索：能认出是哪一条就原地打开（顺带切到它那一类），认不出才去搜索页
  function tryOpen(q) {
    const id = corpus.aliasToId.get(window.ArkLore.norm(q)) || (corpus.find(q, 'any', 1).rows[0] || {}).id
    const cat = id && catOf(id)
    const at = cat ? starNodes().findIndex((n) => n.key === cat) : -1
    if (at < 0) return go({ q, cat: '', id: '' })
    if (cat === 'story') { const w = storyTree().where.get(id); if (w) { const L = storyTree().lines.find((x) => x.key === w[0]); storyPath = L && L.list.length === 1 ? [w[0]] : w.slice() } }
    if (cat === 'person') { const e = corpus.byId.get(id); storyPath = [(e && e.faction) || '无所属'] }
    if (at !== homeSel || cat === 'story' || cat === 'person') {
      const rows = fanRows(starNodes()[at])
      const per = star && star.capacity ? star.capacity() : 12
      fanPage = Math.max(0, Math.floor(rows.findIndex((r) => r.id === id) / per))
      if (at !== homeSel) { const keep = storyPath; pickSat(at, true); storyPath = keep; refreshFan() } else refreshFan()
    }
    openItem(id)
  }
  // 详情页标题区和图谱中心的小星图；换页时把上一页的停掉
  let badges = []
  function mountBadges() {
    for (const b of badges) b.destroy()
    badges = []
    if (!window.ArkStar) return
    for (const cv of $('detail').querySelectorAll('.band-cv')) {
      const key = cv.dataset.key || ''
      let sats = 2
      for (const ch of key) sats += ch.codePointAt(0)
      badges.push(window.ArkStar.mountBadge(cv, { key, sats: 2 + (sats % 3) }))
    }
    const core = $('graph-core')
    if (core) badges.push(window.ArkStar.mountBadge(core, { key: core.dataset.key, sats: 0, ring: false }))
  }

  function pickSat(i, keepPage) {
    if (i !== homeSel && !keepPage) { fanPage = 0; storyPath = [] }
    homeSel = i
    noteId = ''
    const box = $('star')
    if (!box) return
    if (star) star.select(i)
    $('star-fan').innerHTML = fanHtml()
    $('nx-crumbs').innerHTML = crumbsHtml()
    if (star) star.sync()
  }
  // 首页舞台里的点击：分类、条目、详情栏里的链接、翻页、试试
  function onStarClick(event) {
    const box = $('star')
    if (!box || !box.contains(event.target)) return false
    // 全文面板里的条目链接：也在面板里原地换，不跳整页
    const a = event.target.closest('#nx-panel a[href^="#"]')
    if (a) {
      const params = new URLSearchParams(a.getAttribute('href').slice(1))
      const to = params.get('id')
      if (!params.get('cat') && !params.get('q') && to && kindOf(to)) { event.preventDefault(); openItem(to, true); return true }
      if (params.get('cat') === 'graph' && to && openGraph3d(to)) { event.preventDefault(); return true }
      return false
    }
    const b = event.target.closest('button')
    if (!b) return false
    if (b.dataset.graph3d) { if (!openGraph3d(b.dataset.graph3d)) location.hash = toolHref('graph', b.dataset.graph3d); return true }
    if (b.dataset.g3close) { backGraph3d(); return true }
    if (b.dataset.full) { noteFull = true; tab = b.dataset.tab0 || 'info'; storyShown = 200; paintPanel(true); return true }
    if (b.dataset.overview) { noteFull = false; paintPanel(true); return true }
    if (b.closest('#nx-panel') && b.dataset.tab) { tab = b.dataset.tab; paintPanel(false); return true }
    if (b.closest('#nx-panel') && b.id === 'story-more') { storyShown = Infinity; paintPanel(false); return true }
    if (b.dataset.item) { if (b.dataset.item === noteId) closeItem(); else openItem(b.dataset.item); return true }
    if (b.dataset.open) { openItem(b.dataset.open); return true }
    if (b.dataset.closeNote) { closeItem(); return true }
    if (b.dataset.group) { if (noteId) closeItem(); storyDrill(b.dataset.group); return true }
    if (b.dataset.spath != null) { if (noteId) closeItem(); storyPath = storyPath.slice(0, Number(b.dataset.spath) + 1); fanPage = 0; refreshFan(); return true }
    if (b.dataset.back) { if (noteId) closeItem(); else if (inDrill() && storyPath.length) storyUp(); else pickSat(-1); return true }
    if (b.dataset.page) { fanPage = Math.max(0, fanPage + Number(b.dataset.page)); const keep = noteId; $('star-fan').innerHTML = fanHtml(); star.sync(); if (keep) star.setNote(true, keep); return true }
    if (b.dataset.try) { tryOpen(b.dataset.try); return true }
    if (b.dataset.onlineRetry) { retryOnline(b.dataset.onlineRetry); return true }
    if (b.dataset.sat != null) {
      const i = Number(b.dataset.sat)
      if (i < 0) pickSat(-1)
      else if (i === homeSel) { if (noteId) closeItem(); else if (storyPath.length) { storyPath = []; fanPage = 0; refreshFan() } }
      else pickSat(i)
      return true
    }
    return false
  }

  function entityHtml(e) {
    const record = corpus.records.get(e.id)
    const hasRecord = record || corpus.pendingRecords.has(e.id)
    const related = corpus.events.filter((ev) => ev.entities.includes(e.id)).sort((a, b) => b.index - a.index)
    const operator = typeof corpus._isOperator === 'function' && corpus._isOperator(e)
    const tabs = [['info', '概要']]
    if (hasRecord) tabs.push(['records', '档案'])
    if (operator) tabs.push(['skills', '技能·模组'], ['voice', '语音'])
    if (related.length) tabs.push(['events', `相关事件 ${related.length}`])
    if (!tabs.some(([key]) => key === tab)) tab = 'info'
    let body = ''
    if (tab === 'info') {
      body = (e.body ? `<div class="body">${esc(e.body)}</div>` : '')
        + '<dl class="kv">'
        + (e.faction ? `<dt>所属</dt><dd>${esc(e.faction)}</dd>` : '')
        + `<dt>认知</dt><dd>${esc(KNOW[e.knowledge] || e.knowledge)}</dd>`
        + `<dt>置信</dt><dd>${esc(CONF[e.confidence])}</dd>`
        + (e.asOf ? `<dt>截至</dt><dd>${esc(e.asOf)}</dd>` : '')
        + (e.source ? `<dt>出处</dt><dd>${esc(e.source)}</dd>` : '')
        + '</dl>'
        + (related.length ? `${section(1, '最近的事件')}<ul class="ev-list">${related.slice(0, 3).map((ev) => evItem(ev)).join('')}</ul>` : '')
    } else if (tab === 'records') {
      body = record
        ? '<div class="paper">' + record.sections.map((s, i) => `${section(i + 1, s.title)}<div class="body">${esc(s.text)}</div>`).join('')
          + (record.source ? `<p class="card-meta">出处：${esc(record.source)}</p>` : '') + '</div>'
        : onlineNotice('records')
    } else if (tab === 'skills' || tab === 'voice') {
      const ready = tab === 'skills' ? corpus.operators && corpus.operators.size : corpus.voices && corpus.voices.size
      body = ready ? gameText(corpus.read(e.id, tab, 1e6)) : onlineNotice(tab)
    } else {
      body = `<ul class="ev-list">${related.map((ev) => evItem(ev)).join('')}</ul>`
    }
    return `${head(`${esc(EN[e.type === 'person' ? 'person' : e.type])} · <span class="num">${esc(e.id)}</span>`, e.name, `${esc(TYPE[e.type])}${e.faction ? ` · ${esc(e.faction)}` : ''}`, e.type === 'person' ? `${theme.en ? `${theme.en} · ` : ''}Personnel File` : e.type === 'concept' ? 'Concept of Terra' : theme.en || `${EN[e.type]} File`)}`
      + chips(e.aliases.map(tag))
      + (e.summary ? `<div class="summary">${esc(e.summary)}</div>` : '')
      + jumpHtml(e.id)
      + tabsHtml(tabs) + `<div class="tab-body">${body}</div>`
  }

  function eventHtml(ev) {
    const start = Math.max(0, ev.index - 3)
    const around = corpus.events.slice(start, Math.min(corpus.events.length, ev.index + 4))
    return `${head(`Event · <span class="num">${esc(dateOf(ev.time))}</span>`, ev.title, `${esc(dateOf(ev.time, true))} · 置信：${esc(CONF[ev.confidence])}${ev.chapter ? ` · 篇章：${esc(ev.chapter)}` : ''}`, `${theme.en ? `${theme.en} · ` : ''}Terra Chronicle`)}`
      + (ev.summary && ev.summary !== ev.title ? `<div class="summary">${esc(ev.summary)}</div>` : '')
      + (ev.body && ev.body !== ev.summary ? `<div class="body">${esc(ev.body)}</div>` : '')
      + jumpHtml(ev.id, true)
      + (ev.factions.length ? `${section(1, '势力')}${chips(ev.factions.map(tag))}` : '')
      + (ev.entities.length ? `${section(2, '涉及')}${chips(ev.entities.map((id) => corpus.byId.has(id) ? link(id, nameOf(id), 'tag') : tag(id)))}` : '')
      + `${section(3, '前后')}<ul class="ev-list">${around.map((row) => evItem(row, row.id === ev.id)).join('')}</ul>`
      + (ev.source ? `<p class="card-meta">出处：${esc(ev.source)}</p>` : '')
  }

  function memeHtml(m) {
    return `${head(`Meme · ${esc(m.kind)}`, m.term, `梗 · ${esc(MEME_KIND[m.kind])}`, 'Community Lexicon')}`
      + chips(m.aliases.map(tag))
      + (m.meaning ? `<div class="summary">${esc(m.meaning)}</div>` : '')
      + '<dl class="kv">'
      + (m.usage ? `<dt>怎么用</dt><dd>${esc(m.usage)}</dd>` : '')
      + (m.avoid ? `<dt>别这么用</dt><dd>${esc(m.avoid)}</dd>` : '')
      + (m.origin ? `<dt>来历</dt><dd>${esc(m.origin)}</dd>` : '')
      + (m.freshUntil ? `<dt>时效</dt><dd>${esc(m.freshUntil)} 前</dd>` : '')
      + `<dt>置信</dt><dd>${esc(CONF[m.confidence])}</dd>`
      + (m.source ? `<dt>出处</dt><dd>${esc(m.source)}</dd>` : '')
      + '</dl>'
  }

  let storyShown = 200
  function storyHtml(s) {
    const same = corpus.stories.filter((row) => row.chapter && row.chapter === s.chapter)
    const pos = same.findIndex((row) => row.id === s.id)
    const nav = same.length > 1
      ? `<p>${pos > 0 ? link(same[pos - 1].id, `← ${same[pos - 1].title}`) : ''}${pos > 0 && pos < same.length - 1 ? ' · ' : ''}${pos < same.length - 1 ? link(same[pos + 1].id, `${same[pos + 1].title} →`) : ''}</p>`
      : ''
    let body
    if (s.pending) {
      body = onlineNotice('story', s)
    } else {
      body = '<div class="notice"><span class="label">Notice</span>以下是游戏原文，来自本机下载或在线读取的游戏数据，仅供自己查阅。</div><div class="lines">'
        + s.lines.slice(0, storyShown).map((l) => `<div class="line${l.speaker === '旁白' ? ' narr' : ''}"><span class="who">${esc(l.speaker)}</span><span class="say">${esc(l.text)}</span></div>`).join('')
        + '</div>'
        + (s.lines.length > storyShown ? `<button class="btn btn-ghost more" id="story-more">显示全部 ${s.lines.length} 句 +</button>` : '')
    }
    return `${head(`Story · <span class="num">${esc(s.file || s.id)}</span>`, s.title, `${s.chapter ? `${esc(s.chapter)} · ` : ''}${s.pending ? '原文未下载' : `${s.lines.length} 句`}`, 'Story Record')}`
      + nav + body
  }

  // 核心排好版的文字（技能、语音、敌人）：去掉第一行标题和给模型看的提示，放进纸感面板
  function gameText(text) {
    const lines = String(text).split('\n').filter((line) => !line.startsWith('（以下是游戏原文'))
    const body = lines.slice(1).join('\n').replace(/\s*\n?出处：[^\n]*$/, '')
    const source = (String(text).match(/出处：([^\n]*)$/) || [])[1]
    return `<div class="paper"><div class="section-title"><span class="label">${esc(lines[0].replace(/[【】]/g, ' ').trim())}</span></div><div class="body">${esc(body)}</div>`
      + (source ? `<p class="card-meta">出处：${esc(source)}</p>` : '') + '</div>'
  }

  function enemyHtml(en) {
    return `${head(`Enemy · <span class="num">${esc(en.index || en.id)}</span>`, en.name, esc([en.level, en.index && `编号 ${en.index}`].filter(Boolean).join(' · ')), 'Hostile Entry')}`
      + `<div class="notice"><span class="label">Notice</span>敌人图鉴来自本机下载的游戏数据，仅供自己查阅。</div>`
      + gameText(corpus.read(en.id, 'full', 1e6))
  }

  function canonHtml() {
    return `${head('Canon · Card', '泰拉常识', '模型聊方舟前先看的一页纸', 'Common Knowledge of Terra')}<div class="body">${esc(corpus.canon)}</div>`
  }

  function renderDetail() {
    const box = $('detail')
    const id = state.id
    const kind = id ? kindOf(id) : null
    const home = !id && !state.q && !isTool(state.cat)
    document.body.classList.toggle('show-detail', Boolean(kind))
    document.body.classList.toggle('is-home', home && !state.cat)
    theme = themeOf(id, kind)
    if (state.cat === 'graph' && !state.q) box.innerHTML = `<div>${graphHtml(id)}</div>`
    else if (state.cat === 'compare' && !state.q) box.innerHTML = `<div>${compareHtml(id)}</div>`
    else if (!id) {
      const at = state.cat ? starNodes().findIndex((n) => n.key === state.cat) : -1
      homeSel = at
      box.innerHTML = `<div>${homeHtml()}</div>`
    }
    else if (kind === 'canon') box.innerHTML = `<div>${canonHtml()}</div>`
    else if (kind === 'entity') box.innerHTML = `<div>${entityHtml(corpus.byId.get(id))}</div>`
    else if (kind === 'event') box.innerHTML = `<div>${eventHtml(corpus.eventById.get(id))}</div>`
    else if (kind === 'meme') box.innerHTML = `<div>${memeHtml(corpus.memeById.get(id))}</div>`
    else if (kind === 'story') box.innerHTML = `<div>${storyHtml(corpus.storyById.get(id))}</div>`
    else if (kind === 'enemy') box.innerHTML = `<div>${enemyHtml(enemyMap.get(id))}</div>`
    else box.innerHTML = `<div>${back}<div class="empty"><span class="label">No data</span>没有「${esc(id)}」这一条。</div></div>`
    box.firstElementChild?.classList.add('enter')
    if (state.cat === 'graph' && !state.q) mountGraph()
    if ($('star')) mountStar()
    else { closeGraph3d(); if (star) { star.destroy(); star = null } }
    mountBadges()
    document.title = kind && kind !== 'canon' ? `${nameOf(id)} · 方舟记忆库` : kind === 'canon' ? '泰拉常识 · 方舟记忆库' : '方舟记忆库'
    if (isTool(state.cat) && !state.q) document.title = `${state.cat === 'graph' ? '关系图谱' : '考据对照'}${id ? ` · ${nameOf(id)}` : ''} · 方舟记忆库`
  }
  $('detail').addEventListener('click', (event) => {
    if (onStarClick(event)) return
    const target = event.target.closest('button')
    if (!target) return
    if (target.dataset.tab) {
      tab = target.dataset.tab
      renderDetail()
    } else if (target.dataset.onlineRetry) {
      retryOnline(target.dataset.onlineRetry)
    } else if (target.id === 'back') {
      go({ id: '' })
    } else if (target.id === 'story-more') {
      storyShown = Infinity
      renderDetail()
    }
  })

  // ---------- 关系图谱 / 考据对照 ----------
  // 逻辑在 源码/relations.js（和插件的 ark_relations / ark_compare 同一份），这里只管画。
  const R = window.ArkLore.Relations
  const REL = R.REL_TYPES
  const KIND_LABEL = Object.assign({ event: '事件', group: '团体' }, TYPE)
  const graphOpts = { depth: 1, types: { member: true, origin: true, event: true, story: true, mention: true, inEvent: false } }
  const GRAPH_DEFAULT = corpus.byId.has('amiya') ? 'amiya' : ((corpus.entities[0] || {}).id || '')
  const graphView = { ego: null, center: '', pos: [] }
  const relGraph = () => R.relationGraph(corpus)
  const labelOf = (id) => { const n = relGraph().nodes.get(id); return n ? n.label : nameOf(id) }

  function jumpHtml(id) {
    return `<div class="jump"><a class="btn btn-ghost" href="${esc(toolHref('graph', id))}">关系图谱 →</a><a class="btn btn-ghost" href="${esc(toolHref('compare', id))}">考据对照 →</a></div>`
  }

  // 出处 → 能打开的条目
  const refHref = (ref) => {
    const id = String(ref || '').split(/[\s#]/)[0].replace(/:.*$/, '')
    return id && kindOf(id) ? cardHref(id) : ''
  }
  const markIn = (text, words) => {
    let html = esc(text)
    for (const word of words) {
      if (!word) continue
      html = html.split(esc(word)).join(`<mark>${esc(word)}</mark>`)
    }
    return html
  }

  // ----- 列表栏 -----
  function renderToolList(box) {
    counter = 0
    const graph = state.cat === 'graph'
    const parts = [`<div class="list-head"><span class="label">${graph ? 'Relation Graph' : 'Cross Reference'}</span><h2>${graph ? '关系图谱' : '考据对照'}</h2>`
      + `<div class="hint">${graph ? '点人物换中心，点连线看出处' : '同一个人在各处怎么说，放一起看'}</div>`
      + `<input id="filter" type="search" placeholder="${graph ? '换个人物、势力…' : '人物、势力、事件或任意关键词…'}" value="${esc(state.filter)}"></div>`]
    const needle = state.filter.trim().toLowerCase()
    if (needle) {
      if (!graph) parts.push(`<a class="item" href="${esc(toolHref('compare', state.filter.trim()))}"><span class="num">${no(++counter)}</span><div class="name"><span class="tag">关键词</span>按「${esc(state.filter.trim())}」对照</div><div class="sub">不是人名也行：地名、组织、物件、说法都能查</div></a>`)
      const rows = corpus.entities.filter((e) => e.type !== 'concept' || !graph).filter((e) => matches(e, needle)).slice(0, 80)
      for (const e of rows) parts.push(itemHtml(e.id, e.name, e.summary, TYPE[e.type]))
      if (!rows.length && graph) parts.push('<div class="empty"><span class="label">No data</span>没有叫这个的人物或势力。</div>')
    } else if (graph && state.id) {
      const rels = R.relationsOf(corpus, state.id)
      const groups = new Map()
      for (const row of rels) {
        const key = `${row.type}:${row.dir}`
        if (!groups.has(key)) groups.set(key, [])
        groups.get(key).push(row)
      }
      for (const [key, list] of groups) {
        const [type, dir] = key.split(':')
        const info = REL[type]
        parts.push(`<div class="group"><b>${esc(dir === 'out' ? info.out : dir === 'in' ? info.in : info.label)}</b> <span class="num">${list.length}</span></div>`)
        for (const row of list.slice(0, 40)) {
          const ev = row.evidence[0]
          const sub = type === 'story' ? `同场 ${row.weight} 段` : ev ? `${row.weight > 1 ? `${row.weight} 处 · ` : ''}${ev.where}` : ''
          parts.push(itemHtml(row.other, row.label, sub, row.kind === 'person' ? '' : KIND_LABEL[row.kind]))
        }
        if (list.length > 40) parts.push(`<div class="group"><span class="num">… 另有 ${list.length - 40} 个</span></div>`)
      }
      if (!rels.length) parts.push('<div class="empty"><span class="label">No data</span>这一条暂时连不上别人。</div>')
    } else if (!graph && state.id) {
      const r = compareOf(state.id, state.topic)
      Object.keys(R.CMP_GROUPS).forEach((key) => {
        const n = r.groups[key].length
        parts.push(`<a class="item" href="#" data-src="${key}"><span class="num">${no(++counter)}</span><div class="name">${esc(R.CMP_GROUPS[key])}</div><div class="sub">${n ? `${n} 条` : '没有'}${key === 'story' && r.counts.storyHits > n ? ` · 共 ${r.counts.storyHits} 句，${r.counts.storyChapters} 个篇章` : ''}</div></a>`)
      })
    } else {
      // 还没选人：列连得最多的
      const g = relGraph()
      const hubs = corpus.entities.filter((e) => e.type !== 'concept')
        .map((e) => [e, (g.adj.get(e.id) || []).filter((edge) => edge.type !== 'inEvent').length])
        .sort((a, b) => b[1] - a[1]).slice(0, 60)
      parts.push(`<div class="group"><b>关系最多</b></div>`)
      for (const [e, n] of hubs) parts.push(itemHtml(e.id, e.name, `${n} 条关系`, e.type !== 'person' ? TYPE[e.type] : ''))
    }
    const scroll = box.scrollTop
    box.innerHTML = parts.join('')
    box.scrollTop = scroll
  }

  // ----- 图谱 -----
  function graphHtml(id) {
    const g = relGraph()
    const center = id || GRAPH_DEFAULT
    if (!g.nodes.has(center)) return `<div>${back}<div class="empty"><span class="label">No data</span>关系图里没有「${esc(id)}」。</div></div>`
    const node = g.nodes.get(center)
    const isEvent = node.kind === 'event'
    const types = Object.keys(graphOpts.types).filter((key) => graphOpts.types[key] || (isEvent && key === 'inEvent'))
    const ego = R.egoGraph(corpus, center, { depth: graphOpts.depth, types, max: (window.innerWidth < 680 ? 0.6 : 1) * (graphOpts.depth === 1 ? 32 : 44) | 0, withEvents: types.includes('inEvent') })
    graphView.ego = ego
    graphView.center = center
    const total = (g.adj.get(center) || []).length
    const toggles = Object.keys(REL).map((key) => `<button class="tog" data-gtype="${key}" aria-pressed="${types.includes(key)}"${isEvent && key === 'inEvent' ? ' disabled' : ''}><i class="ln ln-${key}"></i>${esc(REL[key].label)}</button>`).join('')
    const depth = [1, 2].map((d) => `<button class="tog" data-gdepth="${d}" aria-pressed="${graphOpts.depth === d}">${d === 1 ? '一层' : '两层'}</button>`).join('')
    const known = kindOf(center)
    return head(`Graph · <span class="num">${esc(center)}</span>`, node.label, `${esc(KIND_LABEL[node.kind] || '')}${node.date ? ` · ${esc(node.date)}` : ''} · 关系 ${total} 条 · 图上 ${ego.nodes.length} 个点`, `${theme.en ? `${theme.en} · ` : ''}Relation Graph`)
      + `<div class="graph-bar"><div class="togs">${toggles}</div><div class="togs">${depth}</div></div>`
      + `<div class="graph-box"><span class="label graph-code">FIG. ${no(ego.nodes.length)} / ${no(ego.edges.length)}</span><svg id="graph" role="img" aria-label="${esc(node.label)} 的关系图"></svg></div>`
      + `<div id="edge-info" class="edge-info">${edgeListHtml(center)}</div>`
      + (TEXT ? '' : `<div class="notice"><span class="label">Index only</span>这份网页不含游戏原文，图里只有所属、同一事件和设定卡里的提及。剧情同场、档案和语音里的提及，要在本机下载原文后用 <code>npx -p dsh-ark-lore ark-lore web --with-text</code> 生成才有。</div>`)
      + `<div class="jump">${known ? `<a class="btn btn-ghost" href="${esc(cardHref(center))}">看条目 →</a>` : ''}<a class="btn btn-ghost" href="${esc(toolHref('compare', known ? center : node.label))}">考据对照 →</a></div>`
  }

  function edgeName(edge) {
    const info = REL[edge.type]
    return info.label
  }
  // 默认展示：和中心相连、分量最重的几条
  function edgeListHtml(center) {
    const rows = R.relationsOf(corpus, center).filter((row) => row.type !== 'inEvent' && row.type !== 'member')
      .sort((a, b) => b.weight - a.weight).slice(0, 8)
    if (!rows.length) return '<span class="label">Evidence</span><p class="card-meta">点连线看出处。</p>'
    return '<span class="label">Evidence · 分量最重的 ' + rows.length + ' 条</span><ul class="ev-list rel-list">'
      + rows.map((row) => `<li><span class="date">${esc(REL[row.type].label)}</span><span class="t"><a href="${esc(toolHref('graph', row.other))}">${esc(row.label)}</a> <span class="num">×${row.weight}</span>`
        + (row.evidence[0] ? `<span class="ev-src">${evidenceHtml(row.evidence[0])}</span>` : '') + '</span></li>').join('')
      + '</ul><p class="card-meta">点图上的连线看那一条的全部出处；点人物换中心。</p>'
  }
  function evidenceHtml(ev) {
    const url = refHref(ev.ref)
    const where = url ? `<a href="${esc(url)}">${esc(ev.where)}</a>` : esc(ev.where)
    return `${where}${ev.text ? `：${esc(ev.text)}` : ''}`
  }
  function edgeInfoHtml(edge) {
    const info = REL[edge.type]
    const a = labelOf(edge.a)
    const b = labelOf(edge.b)
    const verb = edge.type === 'member' || edge.type === 'origin' || edge.type === 'mention' || edge.type === 'inEvent' ? info.out : info.label
    return `<span class="label">Evidence · ${esc(info.label)} · ${edge.weight} 处</span>`
      + `<h3 class="edge-title"><a href="${esc(toolHref('graph', edge.a))}">${esc(a)}</a> <em>${esc(verb)}</em> <a href="${esc(toolHref('graph', edge.b))}">${esc(b)}</a></h3>`
      + `<ul class="xref">${edge.evidence.map((ev) => `<li>${evidenceHtml(ev)}</li>`).join('')}</ul>`
      + (edge.weight > edge.evidence.length ? `<p class="card-meta">另有 ${edge.weight - edge.evidence.length} 处没列出。两人之间全部说法看 <a href="${esc(toolHref('compare', edge.a, kindOf(edge.b) ? b : ''))}">考据对照</a>。</p>` : '')
      + `<button class="btn btn-ghost" id="edge-back" type="button">← 回到要点</button>`
  }

  // 同一对人可能有好几种关系：合成一条线，线型按最主要的那种
  const EDGE_RANK = ['member', 'origin', 'event', 'mention', 'story', 'inEvent']
  function mergePairs(ego) {
    const pairs = new Map()
    for (const edge of ego.edges) {
      const key = edge.a < edge.b ? `${edge.a}\u0000${edge.b}` : `${edge.b}\u0000${edge.a}`
      if (!pairs.has(key)) pairs.set(key, { a: edge.a, b: edge.b, edges: [], w: 0 })
      const pair = pairs.get(key)
      pair.edges.push(edge)
      pair.w += edge.weight
    }
    for (const pair of pairs.values()) {
      pair.edges.sort((x, y) => EDGE_RANK.indexOf(x.type) - EDGE_RANK.indexOf(y.type))
      pair.type = pair.edges[0].type
    }
    return [...pairs.values()]
  }

  // 放射式排版：中心在正中，一层按关系类型分扇区、分量重的靠前；二层挂在各自最亲的一层点外面。确定性，同一个人每次一样
  function layoutGraph(ego, center, W, H) {
    const pairs = mergePairs(ego)
    const nodes = ego.nodes.map((n) => ({ id: n.id, kind: n.kind, label: n.label, layer: n.layer, x: W / 2, y: H / 2 }))
    const byId = new Map(nodes.map((n) => [n.id, n]))
    const cx = W / 2
    const cy = H / 2
    const two = nodes.some((n) => n.layer === 2)
    const toCenter = new Map()
    for (const pair of pairs) {
      const other = pair.a === center ? pair.b : pair.b === center ? pair.a : null
      if (other) toCenter.set(other, pair)
    }
    const ring1 = nodes.filter((n) => n.layer === 1).sort((x, y) => {
      const px = toCenter.get(x.id)
      const py = toCenter.get(y.id)
      return EDGE_RANK.indexOf(px ? px.type : 'story') - EDGE_RANK.indexOf(py ? py.type : 'story') || (py ? py.w : 0) - (px ? px.w : 0)
    })
    const rx1 = W * (two ? 0.25 : 0.40)
    const ry1 = H * (two ? 0.24 : 0.36)
    ring1.forEach((n, i) => {
      const a = -Math.PI / 2 + (i / Math.max(1, ring1.length)) * Math.PI * 2
      const f = ring1.length > 14 && i % 2 ? 0.74 : 1
      n.angle = a
      n.x = cx + Math.cos(a) * rx1 * f
      n.y = cy + Math.sin(a) * ry1 * f
    })
    const ring2 = nodes.filter((n) => n.layer === 2)
    // 二层：按挂靠的一层点的角度排，再均匀铺满外圈
    for (const n of ring2) {
      let best = null
      for (const pair of pairs) {
        const other = pair.a === n.id ? pair.b : pair.b === n.id ? pair.a : null
        const host = other && byId.get(other)
        if (host && host.layer === 1 && (!best || pair.w > best.w)) best = { w: pair.w, host }
      }
      n.angle = best ? best.host.angle : 0
    }
    ring2.sort((x, y) => x.angle - y.angle)
    ring2.forEach((n, i) => {
      const a = -Math.PI / 2 + ((i + 0.5) / Math.max(1, ring2.length)) * Math.PI * 2
      const f = i % 2 ? 0.86 : 1
      n.x = cx + Math.cos(a) * W * 0.45 * f
      n.y = cy + Math.sin(a) * H * 0.40 * f
    })
    const c = byId.get(center)
    if (c) { c.x = cx; c.y = cy }
    const index = new Map(nodes.map((n, i) => [n.id, i]))
    const links = pairs.map((pair) => ({ s: index.get(pair.a), t: index.get(pair.b), w: pair.w, type: pair.type, edges: pair.edges }))
    return { nodes, links }
  }

  function mountGraph() {
    const svg = document.getElementById('graph')
    if (!svg || !graphView.ego) return
    const W = Math.max(320, svg.clientWidth || 760)
    const H = W < 560 ? 420 : 540
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`)
    svg.style.height = `${H}px`
    const { nodes, links } = layoutGraph(graphView.ego, graphView.center, W, H)
    const degree = new Map()
    for (const l of links) for (const i of [l.s, l.t]) degree.set(i, (degree.get(i) || 0) + l.w)
    const lines = links.map((l, i) => {
      const a = nodes[l.s]
      const b = nodes[l.t]
      const width = Math.min(4, 0.8 + Math.log2(1 + l.w) * 0.7).toFixed(2)
      // 连线弯一点，和首页星图同一套曲线
      const mx = (a.x + b.x) / 2 + (b.y - a.y) * 0.12
      const my = (a.y + b.y) / 2 - (b.x - a.x) * 0.12
      const d = `M${a.x.toFixed(1)} ${a.y.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`
      return `<path class="e e-${l.type}" data-edge="${i}" d="${d}" stroke-width="${width}"><title>${esc(`${a.label} · ${l.edges.map((e) => REL[e.type].label).join('、')} · ${b.label}`)}</title></path>`
        + `<path class="e-hit" data-edge="${i}" d="${d}"></path>`
    }).join('')
    const dots = nodes.map((n, i) => {
      const isCenter = n.id === graphView.center
      const r = isCenter ? 22 : Math.min(12, 5 + Math.log2(1 + (degree.get(i) || 1)) * 1.4)
      // 星图那套：人物是玻璃球，事件是一根小源石尖晶，势力和其他是带一圈轨道的玻璃球；中心点由上面的小星图画
      let shape
      if (isCenter) shape = `<circle class="hit" r="${r}"></circle>`
      else if (n.kind === 'person') shape = `<circle class="orb" r="${r.toFixed(1)}"></circle><path class="shine" d="M${(-r * 0.55).toFixed(1)} ${(-r * 0.2).toFixed(1)} A${(r * 0.62).toFixed(1)} ${(r * 0.62).toFixed(1)} 0 0 1 ${(-r * 0.15).toFixed(1)} ${(-r * 0.6).toFixed(1)}"></path>`
      else if (n.kind === 'event') shape = `<path class="shard" d="M0 ${(-r * 1.3).toFixed(1)} L${(r * 0.55).toFixed(1)} ${(-r * 0.2).toFixed(1)} L${(r * 0.35).toFixed(1)} ${(r * 0.9).toFixed(1)} L${(-r * 0.4).toFixed(1)} ${(r * 0.9).toFixed(1)} L${(-r * 0.6).toFixed(1)} ${(-r * 0.15).toFixed(1)} Z"></path><path class="vein" d="M0 ${(-r * 1.1).toFixed(1)} L${(-r * 0.05).toFixed(1)} ${(r * 0.8).toFixed(1)}"></path>`
      else shape = `<ellipse class="orbit" rx="${(r * 1.6).toFixed(1)}" ry="${(r * 0.55).toFixed(1)}" transform="rotate(-18)"></ellipse><circle class="orb" r="${r.toFixed(1)}"></circle>`
      const label = n.label.length > 12 ? `${n.label.slice(0, 11)}…` : n.label
      return `<g class="n n-${n.kind}${isCenter ? ' center' : ''}${n.layer === 2 ? ' far' : ''}" data-node="${esc(n.id)}" transform="translate(${n.x.toFixed(1)},${n.y.toFixed(1)})" tabindex="0" role="link" aria-label="${esc(n.label)}">`
        + `${isCenter ? `<circle class="halo" r="${r + 6}"></circle>` : ''}${shape}<text y="${(r + 14).toFixed(0)}">${esc(label)}</text><title>${esc(`${n.label}（${KIND_LABEL[n.kind] || ''}）`)}</title></g>`
    }).join('')
    // 和中心相连的线上跑一颗小光点，像首页卫星连线
    const ci = nodes.findIndex((n) => n.id === graphView.center)
    const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const runners = still ? '' : links.map((l, i) => ({ l, i })).filter(({ l }) => l.s === ci || l.t === ci).slice(0, 14).map(({ l, i }) => {
      const a = nodes[l.t === ci ? l.s : l.t]
      const b = nodes[ci]
      const mx = (a.x + b.x) / 2 + (b.y - a.y) * 0.12
      const my = (a.y + b.y) / 2 - (b.x - a.x) * 0.12
      return `<ellipse class="runner" rx="5" ry="1.8"><animateMotion dur="${(2.4 + (i % 5) * 0.5).toFixed(1)}s" repeatCount="indefinite" rotate="auto" path="M${a.x.toFixed(1)} ${a.y.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}"></animateMotion></ellipse>`
    }).join('')
    const defs = '<defs><radialGradient id="g-orb" cx="35%" cy="30%" r="75%"><stop offset="0" class="s0"></stop><stop offset=".65" class="s1"></stop><stop offset="1" class="s2"></stop></radialGradient>'
      + '<linearGradient id="g-shard" x1="0" y1="0" x2="1" y2="1"><stop offset="0" class="k0"></stop><stop offset="1" class="k1"></stop></linearGradient></defs>'
    svg.innerHTML = `${defs}<g class="edges">${lines}</g><g class="runners">${runners}</g><g class="nodes">${dots}</g>`
    // 中心点：一块按名字生成的源石，叠在 SVG 下面
    const box = svg.parentElement
    box.querySelector('.graph-core')?.remove()
    const dot = svg.querySelector('.n.center .halo')
    if (ci >= 0 && dot) {
      const size = 160
      const at = dot.getBoundingClientRect()
      const base = box.getBoundingClientRect()
      const x = at.left + at.width / 2 - base.left
      const y = at.top + at.height / 2 - base.top
      box.insertAdjacentHTML('afterbegin', `<canvas class="graph-core" id="graph-core" data-key="${esc(nodes[ci].label)}" style="left:${(x - size / 2).toFixed(0)}px;top:${(y - size * 0.62).toFixed(0)}px;width:${size}px;height:${size}px"></canvas>`)
    }
    mountBadges()
    graphView.links = links
  }

  // ----- 考据对照 -----
  let compareMemo = { key: '', value: null }
  const xrefAll = {}
  function compareOf(id, topic) {
    const key = `${id}\u0000${topic}`
    if (compareMemo.key !== key) compareMemo = { key, value: R.compareSources(corpus, id, { topic, perChapter: 30, cap: 2000 }) }
    return compareMemo.value
  }

  function compareHtml(id) {
    if (!id) {
      const tries = [['塔露拉', ''], ['临光', '耀骑士'], ['阿米娅', '戒指'], ['科西切', ''], ['特蕾西娅', '']]
      return head('X-Ref · Index', '考据对照', '把同一个人、事件或说法在各处的记载摆在一起', 'Cross Reference')
        + '<div class="summary">设定卡、时间线、本人档案、别人的档案、剧情台词（按篇章）和语音里怎么说，一页看完；自动标出档案字段对不上、年龄说法不一、登场前就被提到这些线索。</div>'
        + `<div class="try"><span class="label">Try</span>${tries.map(([who, topic]) => `<a class="tag" href="${esc(toolHref('compare', who, topic))}">${esc(who)}${topic ? ` · ${esc(topic)}` : ''}</a>`).join('')}</div>`
        + '<p class="card-meta">左边输入框里搜人物，或者直接输任意关键词。</p>'
    }
    const r = compareOf(id, state.topic)
    const words = [...r.needles, ...(r.topic ? r.topic.split(/\s+/) : [])]
    const modeLabel = r.mode === 'entity' ? KIND_LABEL[(corpus.byId.get(r.id) || {}).type] || '人物' : r.mode === 'event' ? '事件' : '关键词'
    const total = Object.values(r.groups).reduce((sum, list) => sum + list.length, 0)
    const stat = (key) => `<a class="stat" href="#" data-src="${key}"><b>${r.groups[key].length}</b><span class="label">${esc(R.CMP_GROUPS[key])}</span></a>`
    let html = head(`X-Ref · <span class="num">${esc(r.id || 'keyword')}</span>`, r.subject, `${esc(modeLabel)} · 共 ${total} 条说法${r.topic ? ` · 话题「${esc(r.topic)}」` : ''}`, `${theme.en ? `${theme.en} · ` : ''}Cross Reference`)
      + `<form class="topic" id="topic-form"><input id="topic" type="search" placeholder="缩小到某个话题，比如 科西切、矿石病、戒指" value="${esc(state.topic)}"><button class="btn btn-primary" type="submit">筛</button>${r.topic ? '<button class="btn btn-ghost" type="button" id="topic-clear">清除</button>' : ''}</form>`
      + `<div class="xstats">${Object.keys(R.CMP_GROUPS).map(stat).join('')}</div>`
    if (r.hints.length) {
      html += `<div class="clues"><span class="label">Clues · 线索 ${r.hints.length}</span><ul>${r.hints.map((h) => `<li class="clue-${h.kind}"><span class="tag${h.kind === 'conflict' ? ' warn' : ''}">${h.kind === 'conflict' ? '说法不一' : h.kind === 'foreshadow' ? '伏笔' : h.kind === 'first' ? '首次' : '注'}</span>${esc(h.text.replace(/（story\.[^）]+）/g, ''))}</li>`).join('')}</ul><p class="card-meta">线索是按文字自动比出来的提示，下结论前点出处回原文核对。</p></div>`
    }
    if (TEXT && total) html += '<div class="notice"><span class="label">Notice</span>以下含游戏原文，来自本机下载的数据，仅供自己查阅。</div>'
    let n = 0
    for (const key of Object.keys(R.CMP_GROUPS)) {
      const list = r.groups[key]
      if (!list.length) continue
      n += 1
      const all = xrefAll[key]
      const cap = all ? Infinity : key === 'story' ? 40 : 20
      html += `<div id="src-${key}">${section(n, `${R.CMP_GROUPS[key]} · ${list.length}`)}</div>`
      let lastChapter = null
      const items = []
      for (const row of list.slice(0, cap)) {
        if (key === 'story' && row.chapter !== lastChapter) {
          if (items.length) items.push('</ul>')
          items.push(`<div class="group xref-chapter"><b>${esc(row.chapter)}</b></div><ul class="xref">`)
          lastChapter = row.chapter
        }
        const url = refHref(row.ref)
        const where = url ? `<a href="${esc(url)}">${esc(row.where)}</a>` : esc(row.where)
        items.push(`<li${row.self ? ' class="self"' : ''}><span class="where">${where}</span><span class="say">${markIn(row.text, words)}</span></li>`)
      }
      html += key === 'story' ? `${items.join('')}</ul>` : `<ul class="xref">${items.join('')}</ul>`
      if (list.length > cap) html += `<button class="btn btn-ghost more" data-xall="${key}">显示全部 ${list.length} 条 +</button>`
    }
    if (!total) html += `<div class="empty"><span class="label">No data</span>没找到说法。${r.topic ? '换个话题词试试。' : ''}</div>`
    if (r.pending.length && !TEXT) html += `<div class="notice">${NO_TEXT}</div>`
    else if (r.pending.length) html += `<div class="notice"><span class="label">Partial</span>${esc(r.pending.join('、'))}原文还没下载，没比进去。</div>`
    if (r.id) html += `<div class="jump"><a class="btn btn-ghost" href="${esc(cardHref(r.id))}">看条目 →</a><a class="btn btn-ghost" href="${esc(toolHref('graph', r.id))}">关系图谱 →</a></div>`
    return html
  }

  $('detail').addEventListener('click', (event) => {
    const button = event.target.closest('button')
    if (button && button.dataset.gtype) {
      graphOpts.types[button.dataset.gtype] = !graphOpts.types[button.dataset.gtype]
      renderDetail()
      return
    }
    if (button && button.dataset.gdepth) {
      graphOpts.depth = Number(button.dataset.gdepth)
      renderDetail()
      return
    }
    if (button && button.dataset.xall) {
      xrefAll[button.dataset.xall] = true
      const keep = $('detail').scrollTop
      renderDetail()
      $('detail').scrollTop = keep
      return
    }
    if (button && button.id === 'edge-back') {
      $('edge-info').innerHTML = edgeListHtml(graphView.center)
      return
    }
    if (button && button.id === 'topic-clear') {
      go({ topic: '' })
      return
    }
    const src = event.target.closest('[data-src]')
    if (src) {
      event.preventDefault()
      const el = document.getElementById(`src-${src.dataset.src}`)
      if (el) el.scrollIntoView({ block: 'start' })
      return
    }
    const edgeEl = event.target.closest('[data-edge]')
    if (edgeEl && graphView.links) {
      const link2 = graphView.links[Number(edgeEl.dataset.edge)]
      if (!link2) return
      document.querySelectorAll('#graph .e.on').forEach((el) => el.classList.remove('on'))
      document.querySelectorAll(`#graph .e[data-edge="${edgeEl.dataset.edge}"]`).forEach((el) => el.classList.add('on'))
      $('edge-info').innerHTML = link2.edges.map(edgeInfoHtml).join('<hr class="rule-thin">').replace(/<button class="btn btn-ghost" id="edge-back" type="button">← 回到要点<\/button>/g, '') + '<button class="btn btn-ghost" id="edge-back" type="button">← 回到要点</button>'
      return
    }
    const nodeEl = event.target.closest('[data-node]')
    if (nodeEl) go({ cat: 'graph', q: '', id: nodeEl.dataset.node })
  })
  $('detail').addEventListener('keydown', (event) => {
    const nodeEl = event.target.closest && event.target.closest('[data-node]')
    if (nodeEl && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault()
      go({ cat: 'graph', q: '', id: nodeEl.dataset.node })
    }
  })
  // 悬停一个点，高亮它的连线
  $('detail').addEventListener('mouseover', (event) => {
    const nodeEl = event.target.closest && event.target.closest('[data-node]')
    const svg = document.getElementById('graph')
    if (!svg || !graphView.links) return
    svg.classList.toggle('focus', Boolean(nodeEl))
    svg.querySelectorAll('.e.hot').forEach((el) => el.classList.remove('hot'))
    if (!nodeEl) return
    const id = nodeEl.dataset.node
    graphView.links.forEach((l, i) => {
      if (l.edges[0].a === id || l.edges[0].b === id) svg.querySelectorAll(`.e[data-edge="${i}"]`).forEach((el) => el.classList.add('hot'))
    })
  })
  $('detail').addEventListener('submit', (event) => {
    if (event.target.id === 'nx-ask') {
      event.preventDefault()
      const q = $('nx-q').value.trim()
      if (q) tryOpen(q)
      return
    }
    if (event.target.id !== 'topic-form') return
    event.preventDefault()
    go({ topic: $('topic').value.trim() })
  })
  $('list').addEventListener('click', (event) => {
    const src = event.target.closest('[data-src]')
    if (!src) return
    event.preventDefault()
    const el = document.getElementById(`src-${src.dataset.src}`)
    if (el) el.scrollIntoView({ block: 'start' })
  })
  let resizeTimer = 0
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer)
    resizeTimer = setTimeout(() => { if (state.cat === 'graph' && !state.q) mountGraph() }, 150)
  })

  // ---------- 搜索 ----------
  $('search').addEventListener('submit', (event) => {
    event.preventDefault()
    const q = $('q').value.trim()
    if (!q) return
    // 刚好叫这个名字的，直接打开
    const exact = corpus.aliasToId.get(window.ArkLore.norm(q))
    go({ q, cat: '', id: exact || '' })
  })

  // ---------- 渲染 ----------
  function render() {
    const next = readHash()
    if (next.id !== state.id) {
      tab = ''
      storyShown = 200
      $('detail').scrollTop = 0
    }
    if (next.cat !== state.cat || next.q !== state.q) $('list').scrollTop = 0
    if (next.cat !== state.cat) graphOpts.depth = 1
    Object.assign(state, next)
    if (state.q && $('q').value !== state.q) $('q').value = state.q
    renderSide()
    renderList()
    renderDetail()
  }

  const root = document.documentElement
  const syncTheme = () => { $('theme').textContent = root.dataset.theme === 'light' ? 'Dark' : 'Light' }
  $('theme').addEventListener('click', () => {
    if (root.dataset.theme === 'light') delete root.dataset.theme
    else root.dataset.theme = 'light'
    try { localStorage.setItem('ark-lore-theme', root.dataset.theme || 'dark') } catch (_) {}
    syncTheme()
  })
  syncTheme()
  // 首页以外的星空背景；切主题时背景、星图、小源石都重画一下
  const ambient = window.ArkStar && $('ambient') ? window.ArkStar.mountAmbient($('ambient')) : null
  $('theme').addEventListener('click', () => { if (ambient) ambient.redraw(); if (star) star.redraw(); for (const b of badges) b.redraw() })

  const s = corpus.stats()
  $('foot-stats').textContent = `ENTITIES ${s.entities} / EVENTS ${s.events} / STORIES ${s.stories} / MEMES ${s.memes}${TEXT ? ' / LOCAL TEXT' : ' / INDEX ONLY'}`
  window.addEventListener('hashchange', render)
  render()
  window.arkCorpus = corpus
})()
