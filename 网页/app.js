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
    // 首页聚焦某颗卫星时，Esc 退回总览
    // 先收详情栏，再退回总览
    else if (event.key === 'Escape' && homeSel >= 0 && $('star') && !event.target.closest('input, textarea')) { if (homeItem) closeItem(); else pickSat(-1) }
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
    // 首页：全景源石星图。中间源石晶簇、六个分类当卫星；点一颗镜头飞过去围着它转，右边再展开它的条目；下面是最近收录
    const sats = starNodes()
    // 分类：手机上和没有 WebGL 时显示成编号网格，样式和 3D 标签同一套（■ 编号 / 中英名 / 等宽数字 / 副标）
    const chipsHtml = sats.map((n, i) => `<button class="star-chip${i === homeSel ? ' on' : ''}" type="button" data-sat="${i}" aria-pressed="${i === homeSel}">`
      + `<span class="no"><i></i>${pad(i + 1)} / ${pad(sats.length)}</span><span class="nm"><b>${esc(n.label)}</b><em>${esc(n.en)}</em></span>`
      + `<span class="ct">${fmt(n.count)}</span><span class="sb">${esc(n.sub)}</span></button>`).join('')
    return '<div class="home">'
      + `<section class="star${homeSel >= 0 ? ' focused' : ''}${homeSel >= 0 && homeItem ? ' reading' : ''}" id="star"><canvas class="star-cv" aria-hidden="true"></canvas>`
      + `<div class="star-hero"><span class="label">Terra Archive · Vol. __VERSION__</span><h1 class="display">让泰拉的每一段记录，<br>都找得到来处。</h1>`
      + '<p>《明日方舟》世界观资料：势力、人物、泰拉历时间线、剧情目录和社区梗。和 AI 插件里的 <code>ark_find</code> 同一套逻辑，本地运行，不上传。</p>'
      + `<div class="stats">${stat('条目', s.entities)}${stat('事件', s.events)}${stat('剧情', s.stories)}${stat('梗', s.memes)}</div></div>`
      + `<div class="star-chips" role="group" aria-label="分类">${chipsHtml}</div>`
      + `<button class="star-back" type="button" data-sat="-1" aria-label="回到星图（Esc）"><span>TA</span><i>·</i><span>星图</span><i>·</i><b>${esc(homeSel >= 0 ? sats[homeSel].label : '')}</b><kbd>Esc</kbd></button>`
      + '<p class="star-hint label" aria-hidden="true">拖动环视 · 滚轮缩放 · 点卫星飞过去</p>'
      + `<nav class="star-fan" id="star-fan" aria-label="条目">${fanHtml()}</nav>`
      + `<aside class="star-detail" id="star-detail" aria-label="条目详情">${homeItem ? panelHtml(homeItem) : idleHtml()}</aside>`
      + '</section>'
      + '<div class="home-more">'
      + `<div class="section-title"><span class="label">Latest</span><h3>最近收录</h3></div><div class="cards">${latest.map(card).join('')}</div>`
      + `<div class="try"><span class="label">Try</span>${tries.map((t) => `<a class="tag" href="#q=${encodeURIComponent(t)}">${esc(t)}</a>`).join('')}</div>`
      + `<p class="card-meta">${esc(text)}</p>`
      + (TEXT ? '<div class="notice"><span class="label">Notice</span>这一份带着本机下载的游戏原文，只给自己看，别上传到网上。</div>' : '')
      + '</div></div>'
  }

  // 星图卫星：六个分类，角度是在椭圆上的位置（左上留给标题，右边留给扇出的条目列）
  const SAT_ANGLE = { person: 0.02, faction: 0.95, story: 2.25, event: 3.14, concept: -1.45, meme: -0.55 }
  const FAMOUS = ['阿米娅', '能天使', '德克萨斯', '陈', '凯尔希', '塔露拉', '银灰', '临光', '史尔特尔', '黑角', '推进之王', '煌']
  let homeSel = -1
  let homeItem = '' // 聚焦层里点开的那一条：在星图右边原地展开，不跳页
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
    starCache = CATS.filter((c) => c.key in SAT_ANGLE).map((c) => ({ key: c.key, label: c.label, en: EN_PLURAL[c.key], count: c.rows.length, sub: sub[c.key] || '', angle: SAT_ANGLE[c.key], rows: c.rows }))
    return starCache
  }
  function fanHtml() {
    const n = starNodes()[homeSel]
    if (!n) return ''
    let rows = n.rows
    if (n.key === 'person') {
      const picked = FAMOUS.map((name) => corpus.byId.get(corpus.aliasToId.get(window.ArkLore.norm(name)))).filter((e) => e && e.type === 'person')
      rows = picked.length >= 6 ? picked : rows
    }
    if (n.key === 'event') rows = rows.slice().reverse()
    const title = (row) => row.name || row.title || row.term
    const sub = (row) => row.summary || row.meaning || (row.time ? dateOf(row.time) : row.chapter) || ''
    // 清单逐行入场：--i 是行号，CSS 按它错开 30ms
    return `<div class="fan-head"><span class="label">${esc(n.en)} · <span class="num">${fmt(n.count)}</span></span><a href="#cat=${n.key}">查看全部 →</a></div>`
      + rows.slice(0, 12).map((row, i) => `<a class="row${row.id === homeItem ? ' on' : ''}" style="--i:${i}" data-id="${esc(row.id)}" href="#cat=${n.key}&id=${encodeURIComponent(row.id)}" aria-current="${row.id === homeItem}"><b>${esc(title(row))}</b><small>${esc(sub(row))}</small></a>`).join('')
  }
  // 详情栏没点开条目时：先放这个分类的概览，右边不空着；点左边任意一条就换成那条的详情
  const SAT_BLURB = {
    person: '罗德岛的干员和泰拉各地的人物，按所属势力分组。点名字看档案、关系和出场的剧情。',
    faction: '泰拉的国家、城市和组织。每一条都连着它的人物、事件和相关剧情。',
    concept: '源石、矿石病、天灾这些撑起世界观的设定，以及它们在剧情里怎么被提到。',
    event: '泰拉历上的大事，按时间排。每件事标着牵涉的势力和对应的剧情章节。',
    story: '主线、活动和支线的剧情目录，按篇章归档，标着出场人物。',
    meme: '社区里的外号、语音梗和黑话，写明出处和本来的意思。',
  }
  function idleHtml() {
    const n = starNodes()[homeSel]
    if (!n) return ''
    return `<div class="sd-bar"><span class="label">${esc(n.en)} · <span class="num">${pad(homeSel + 1)} / ${pad(starNodes().length)}</span></span>`
      + `<a class="sd-open" href="#cat=${n.key}">查看全部 →</a></div>`
      + `<div class="sd-scroll sd-idle"><span class="label">Category</span><h3 class="card-title">${esc(n.label)}</h3>`
      + `<b class="sd-count num">${fmt(n.count)}</b><p class="sd-sub">${esc(n.sub)}</p>`
      + `<p class="summary">${esc(SAT_BLURB[n.key] || '')}</p>`
      + '<p class="sd-hint label">点左边任意一条，详情在这里展开</p></div>'
  }
  // 详情栏：和条目页同一套内容，放进星图右边的栏里；顶上一行是编号、关掉和「整页打开」
  function panelHtml(id) {
    const kind = kindOf(id)
    const n = starNodes()[homeSel]
    if (!kind || !n) return ''
    const saved = theme
    theme = themeOf(id, kind)
    let body = ''
    if (kind === 'entity') body = entityHtml(corpus.byId.get(id))
    else if (kind === 'event') body = eventHtml(corpus.eventById.get(id))
    else if (kind === 'meme') body = memeHtml(corpus.memeById.get(id))
    else if (kind === 'story') body = storyHtml(corpus.storyById.get(id))
    theme = saved
    const at = n.rows.findIndex((row) => row.id === id)
    return `<div class="sd-bar"><span class="label">${esc(n.en)} · <span class="num">${at >= 0 ? `${pad(at + 1)} / ${fmt(n.count)}` : ''}</span></span>`
      + `<a class="sd-open" href="#cat=${n.key}&id=${encodeURIComponent(id)}">整页打开 ↗</a>`
      + '<button class="sd-close" type="button" data-close-item="1" aria-label="收起详情（Esc）">×</button></div>'
      + `<div class="sd-scroll">${body}</div>`
  }
  function openItem(id) {
    const box = $('star')
    const panel = $('star-detail')
    if (!box || !panel || !id) return
    if (id !== homeItem) { tab = 'info'; storyShown = 200 }
    homeItem = id
    panel.innerHTML = panelHtml(id)
    panel.firstElementChild && panel.querySelector('.sd-scroll').scrollTo(0, 0)
    // 重新触发滑入动画
    box.classList.remove('reading')
    void panel.offsetWidth
    box.classList.add('reading')
    box.querySelectorAll('.star-fan .row').forEach((row) => { const on = row.dataset.id === id; row.classList.toggle('on', on); row.setAttribute('aria-current', String(on)) })
    if (star) star.redraw()
  }
  function closeItem() {
    const box = $('star')
    homeItem = ''
    if (!box) return
    box.classList.remove('reading')
    const panel = $('star-detail')
    if (panel) panel.innerHTML = idleHtml()
    box.querySelectorAll('.star-fan .row.on').forEach((row) => { row.classList.remove('on'); row.setAttribute('aria-current', 'false') })
    if (star) star.redraw()
  }
  function mountStar() {
    if (star) star.destroy()
    star = null
    const box = $('star')
    if (!box) return
    const opts = { nodes: starNodes(), sel: homeSel, onPick: (i) => pickSat(i === homeSel ? -1 : i) }
    // 能建 WebGL2 就用 three.js 的真 3D 版；建不出来（老机器、GPU 被拉黑、关了硬件加速）首页改成 2D 编号网格，不跑任何画布动画
    const gl = window.ArkStar3D && window.ArkStar3D.supported()
    try {
      if (gl) star = window.ArkStar3D.mount(box, opts)
    } catch (err) {
      console.warn('3D 星图起不来，改用编号网格', err)
      star = null
    }
    box.classList.toggle('gl', Boolean(star))
    box.classList.toggle('flat', !star)
    if (!star) star = { select() {}, redraw() {}, destroy() {} }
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

  function pickSat(i) {
    if (i !== homeSel) closeItem()
    homeSel = i
    const box = $('star')
    if (!box) return
    box.classList.toggle('focused', i >= 0)
    box.querySelectorAll('.star-chip').forEach((el, k) => { el.classList.toggle('on', k === i); el.setAttribute('aria-pressed', String(k === i)) })
    $('star-fan').innerHTML = fanHtml()
    if (!homeItem && $('star-detail')) $('star-detail').innerHTML = idleHtml()
    const crumb = box.querySelector('.star-back b')
    if (crumb && i >= 0) crumb.textContent = starNodes()[i].label
    if (star) star.select(i)
  }

  function entityHtml(e) {
    const record = corpus.records.get(e.id)
    const hasRecord = record || corpus.pendingRecords.has(e.id)
    const related = corpus.events.filter((ev) => ev.entities.includes(e.id)).sort((a, b) => b.index - a.index)
    const operator = typeof corpus._isOperator === 'function' && corpus._isOperator(e)
    const tabs = [['info', '概要']]
    if (hasRecord) tabs.push(['records', '档案'])
    if (operator) tabs.push(['skills', '技能'], ['voice', '语音'])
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
        : `<div class="notice">${NO_TEXT}</div>`
    } else if (tab === 'skills' || tab === 'voice') {
      const ready = tab === 'skills' ? corpus.operators && corpus.operators.size : corpus.voices && corpus.voices.size
      body = ready ? gameText(corpus.read(e.id, tab, 1e6)) : `<div class="notice">${NO_TEXT}</div>`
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
      body = `<div class="notice">${NO_TEXT}</div>`
    } else {
      body = '<div class="notice"><span class="label">Notice</span>以下是游戏原文，来自本机下载的数据，仅供自己查阅。</div><div class="lines">'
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
      if (at !== homeSel) homeItem = ''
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
    else if (star) { star.destroy(); star = null }
    mountBadges()
    document.title = kind && kind !== 'canon' ? `${nameOf(id)} · 方舟记忆库` : kind === 'canon' ? '泰拉常识 · 方舟记忆库' : '方舟记忆库'
    if (isTool(state.cat) && !state.q) document.title = `${state.cat === 'graph' ? '关系图谱' : '考据对照'}${id ? ` · ${nameOf(id)}` : ''} · 方舟记忆库`
  }
  $('detail').addEventListener('click', (event) => {
    // 星图右边的条目：原地展开详情栏，不跳页（按住 Ctrl/⌘/Shift 还是照常开新页）
    const row = event.target.closest('.star-fan .row')
    if (row && row.dataset.id && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
      event.preventDefault()
      return row.dataset.id === homeItem ? closeItem() : openItem(row.dataset.id)
    }
    const target = event.target.closest('button')
    if (!target) return
    if (target.closest('#star-detail')) {
      if (target.dataset.closeItem) return closeItem()
      if (target.dataset.tab) { tab = target.dataset.tab; $('star-detail').innerHTML = panelHtml(homeItem); return null }
      if (target.id === 'story-more') { storyShown = Infinity; $('star-detail').innerHTML = panelHtml(homeItem); return null }
      return null
    }
    if (target.dataset.sat) { const i = Number(target.dataset.sat); return pickSat(i === homeSel ? -1 : i) }
    if (target.dataset.tab) {
      tab = target.dataset.tab
      renderDetail()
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
