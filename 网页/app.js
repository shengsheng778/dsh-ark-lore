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
  const state = { cat: '', q: '', id: '', filter: '', faction: '', shown: 300 }
  const readHash = () => {
    const params = new URLSearchParams(location.hash.slice(1))
    return { cat: params.get('cat') || '', q: params.get('q') || '', id: params.get('id') || '' }
  }
  const go = (patch) => {
    const next = Object.assign({ cat: state.cat, q: state.q, id: state.id }, patch)
    const params = new URLSearchParams()
    if (next.q) params.set('q', next.q)
    else if (next.cat) params.set('cat', next.cat)
    if (next.id) params.set('id', next.id)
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
    $('side').innerHTML = '<span class="label">Index</span>' + CATS.map((c, i) => (
      `<button data-cat="${c.key}" aria-current="${active === c.key}"><span class="num">${pad(i + 1)}</span><span>${esc(c.label)}</span><span class="count">${c.rows.length}</span></button>`
    )).join('') + `<button data-canon="1" aria-current="${!state.q && !state.cat && state.id === 'canon'}"><span class="num">${pad(CATS.length + 1)}</span><span>泰拉常识</span><span class="count">CARD</span></button>`
      + '<div class="stripe-band" aria-hidden="true"></div>'
  }
  $('side').addEventListener('click', (event) => {
    const button = event.target.closest('button')
    if (!button) return
    if (button.dataset.canon) return go({ q: '', cat: '', id: 'canon' })
    state.filter = ''
    state.faction = ''
    state.shown = 300
    $('q').value = ''
    go({ q: '', cat: button.dataset.cat, id: '' })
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
  const head = (label, title, meta, en) => `<header class="band" data-tex="${theme.tex}"><div class="band-fx" aria-hidden="true">${theme.tex === 'ink' ? '<span class="seal">档<br>案</span>' : ''}</div>`
    + `${back}<span class="label band-code">${label}</span><h1 class="card-title">${esc(title)}</h1>`
    + (en ? `<div class="band-sub"><span class="rule"></span><em>${esc(en)}</em></div>` : '')
    + (meta ? `<div class="card-meta">${meta}</div>` : '') + '</header>'
  const section = (n, title) => `<div class="section-title"><span class="label">${no(n)}</span><h3>${esc(title)}</h3></div>`
  const tabsHtml = (list) => `<div class="tabs" role="tablist">${list.map(([key, label]) => (
    `<button role="tab" data-tab="${key}" aria-selected="${tab === key}">${esc(label)}</button>`
  )).join('')}</div>`
  const back = '<button class="btn btn-ghost back" id="back">← Back</button>'

  function homeHtml() {
    const s = corpus.stats()
    const text = TEXT ? `${s.stories - s.storiesPending} 段剧情原文、${s.records} 份干员档案（本机）` : '剧情只有目录，原文需本机下载'
    const tries = ['龙门', '整合运动', '黑角', '切城事件', '刀客塔', '1097']
    const fmt = (n) => Number(n).toLocaleString('en-US')
    const stat = (label, value) => `<div class="stat"><b>${fmt(value)}</b><span class="label">${label}</span></div>`
    const latest = corpus.events.slice(-3).reverse()
    const card = (ev, i) => {
      const t = pickTheme(ev.factions || [])
      return `<a class="archive-card"${t.color ? ` style="--tc:${t.color}"` : ''} href="#cat=event&id=${encodeURIComponent(ev.id)}"><span class="label num">EV-${no(ev.index + 1)} · ${esc(dateOf(ev.time))}</span><h3>${esc(ev.title)}</h3>`
        + `${t.en ? `<em class="en">${esc(t.en)}</em>` : ''}<p>${esc(ev.factions.join(' / '))}</p></a>`
    }
    // 首页像一张活动封面：大字标题压一行外文、网点和圆环做底、引言框、一排数字
    return '<div class="home">'
      + '<section class="hero"><div class="hero-fx" aria-hidden="true"><i class="ring r1"></i><i class="ring r2"></i></div>'
      + `<span class="label hero-code">Index / 001 — Terra Archive · ${esc(s.dataVersion || 'Unofficial')}</span>`
      + '<div class="hero-no"><i></i><span class="label">Vol. __VERSION__ · Archive</span></div>'
      + '<h1 class="display glitch">方舟记忆库</h1>'
      + '<div class="band-sub"><span class="rule"></span><em>Terra Archive</em></div>'
      + '<blockquote class="quote">《明日方舟》世界观资料：势力、人物、泰拉历时间线、剧情目录和社区梗。搜索和 AI 插件里的 <code>ark_find</code> 是同一套逻辑，本地运行，不上传。</blockquote>'
      + `<div class="stats">${stat('Entities', s.entities)}${stat('Events', s.events)}${stat('Stories', s.stories)}${stat('Memes', s.memes)}</div>`
      + '</section>'
      + `<div class="section-title"><span class="label">Latest</span><h3>最近收录</h3></div><div class="cards">${latest.map(card).join('')}</div>`
      + `<div class="try"><span class="label">Try</span>${tries.map((t) => `<a class="tag" href="#q=${encodeURIComponent(t)}">${esc(t)}</a>`).join('')}</div>`
      + `<p class="card-meta">${esc(text)}</p>`
      + (TEXT ? '<div class="notice"><span class="label">Notice</span>这一份带着本机下载的游戏原文，只给自己看，别上传到网上。</div>' : '')
      + '</div>'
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
      + tabsHtml(tabs) + `<div class="tab-body">${body}</div>`
  }

  function eventHtml(ev) {
    const start = Math.max(0, ev.index - 3)
    const around = corpus.events.slice(start, Math.min(corpus.events.length, ev.index + 4))
    return `${head(`Event · <span class="num">${esc(dateOf(ev.time))}</span>`, ev.title, `${esc(dateOf(ev.time, true))} · 置信：${esc(CONF[ev.confidence])}${ev.chapter ? ` · 篇章：${esc(ev.chapter)}` : ''}`, `${theme.en ? `${theme.en} · ` : ''}Terra Chronicle`)}`
      + (ev.summary && ev.summary !== ev.title ? `<div class="summary">${esc(ev.summary)}</div>` : '')
      + (ev.body && ev.body !== ev.summary ? `<div class="body">${esc(ev.body)}</div>` : '')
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
    document.body.classList.toggle('show-detail', Boolean(kind))
    theme = themeOf(id, kind)
    if (theme.color) box.style.setProperty('--tc', theme.color)
    else box.style.removeProperty('--tc')
    if (!id) box.innerHTML = `<div>${homeHtml()}</div>`
    else if (kind === 'canon') box.innerHTML = `<div>${canonHtml()}</div>`
    else if (kind === 'entity') box.innerHTML = `<div>${entityHtml(corpus.byId.get(id))}</div>`
    else if (kind === 'event') box.innerHTML = `<div>${eventHtml(corpus.eventById.get(id))}</div>`
    else if (kind === 'meme') box.innerHTML = `<div>${memeHtml(corpus.memeById.get(id))}</div>`
    else if (kind === 'story') box.innerHTML = `<div>${storyHtml(corpus.storyById.get(id))}</div>`
    else if (kind === 'enemy') box.innerHTML = `<div>${enemyHtml(enemyMap.get(id))}</div>`
    else box.innerHTML = `<div>${back}<div class="empty"><span class="label">No data</span>没有「${esc(id)}」这一条。</div></div>`
    box.firstElementChild?.classList.add('enter')
    document.title = kind && kind !== 'canon' ? `${nameOf(id)} · 方舟记忆库` : kind === 'canon' ? '泰拉常识 · 方舟记忆库' : '方舟记忆库'
  }
  $('detail').addEventListener('click', (event) => {
    const target = event.target.closest('button')
    if (!target) return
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

  const s = corpus.stats()
  $('foot-stats').textContent = `ENTITIES ${s.entities} / EVENTS ${s.events} / STORIES ${s.stories} / MEMES ${s.memes}${TEXT ? ' / LOCAL TEXT' : ' / INDEX ONLY'}`
  window.addEventListener('hashchange', render)
  render()
  window.arkCorpus = corpus
})()
