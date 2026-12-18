// 网页版的「玩法」：剧情问答、每日一档、人设卡。挂在 #play=quiz|daily|persona 上，盖在查询界面上面。
// 出题、挑档、做人设卡的逻辑和命令行是同一份（源码/quiz.js、daily.js、persona.js，打包在 window.ArkLore 里）。
;(function () {
  'use strict'

  const corpus = window.arkCorpus
  const Ark = window.ArkLore
  if (!corpus || !Ark || !Ark.makeQuiz) return
  const HAS_TEXT = Boolean(window.ARK_TEXT)

  const esc = (value) => String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const pad = (n, w = 2) => String(n).padStart(w, '0')
  const NO_TEXT = '<span class="label">No data · 原文未下载</span>这一项要用到游戏原文（语音、档案、剧情台词），原文不随网页分发。想在本机玩：先运行 <code>npx -p dsh-ark-lore ark-lore fetch</code>，再用 <code>npx -p dsh-ark-lore ark-lore web --with-text</code> 生成带原文的本地网页（别传到网上）。'

  // ---------- 外壳 ----------
  const openBtn = document.createElement('button')
  openBtn.type = 'button'
  openBtn.className = 'btn btn-ghost play-open'
  openBtn.textContent = 'Play'
  openBtn.title = '玩法：剧情问答、每日一档、人设卡'
  const themeBtn = document.getElementById('theme')
  themeBtn.parentNode.insertBefore(openBtn, themeBtn)

  const box = document.createElement('section')
  box.className = 'play'
  box.id = 'play'
  box.hidden = true
  box.setAttribute('aria-label', '玩法')
  const foot = document.querySelector('.foot')
  if (foot) foot.parentNode.insertBefore(box, foot)
  else document.body.appendChild(box)

  const TABS = [
    ['quiz', '剧情问答', 'Quiz'],
    ['daily', '每日一档', 'Daily File'],
    ['persona', '人设卡', 'Persona'],
  ]
  let tab = 'quiz'

  const readPlay = () => new URLSearchParams(location.hash.slice(1)).get('play')
  openBtn.addEventListener('click', () => { location.hash = `play=${tab}` })

  function frame(body) {
    return '<div class="play-inner enter">'
      + '<header class="play-head"><div class="play-fx" aria-hidden="true"><canvas class="play-cv"></canvas></div><div><span class="label">Terra Archive · Recreation</span><h1 class="card-title">玩法</h1></div>'
      + '<button class="btn btn-ghost" data-act="close" type="button">× Close</button></header>'
      + `<div class="tabs" role="tablist">${TABS.map(([key, label, en], i) => `<button role="tab" data-play-tab="${key}" aria-selected="${tab === key}"><span class="num">${pad(i + 1)}</span> ${esc(label)} <span class="label">${esc(en)}</span></button>`).join('')}</div>`
      + `<div class="play-body">${body}</div></div>`
  }

  // 标题区右侧的小源石，和详情页标题区同一套；每次重画先停掉上一个
  let badge = null
  function mountPlayBadge() {
    if (badge) badge.destroy()
    badge = null
    const cv = box.querySelector('.play-cv')
    if (cv && window.ArkStar) badge = window.ArkStar.mountBadge(cv, { key: 'play-' + tab, sats: 3 })
  }

  function render() {
    const want = readPlay()
    box.hidden = !want
    document.body.classList.toggle('playing', Boolean(want))
    if (!want) { if (badge) { badge.destroy(); badge = null } return }
    if (TABS.some(([key]) => key === want)) tab = want
    box.innerHTML = frame(tab === 'quiz' ? quizHtml() : tab === 'daily' ? dailyHtml() : personaHtml())
    mountPlayBadge()
    if (tab === 'daily') drawDaily()
    document.title = `${TABS.find(([key]) => key === tab)[1]} · 方舟记忆库`
  }

  // ---------- 小工具 ----------
  function copy(text, button) {
    const done = () => {
      if (!button) return
      const old = button.textContent
      button.textContent = '已复制'
      setTimeout(() => { button.textContent = old }, 1200)
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, () => fallback())
    } else fallback()
    function fallback() {
      const area = document.createElement('textarea')
      area.value = text
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      try { document.execCommand('copy') } catch (_) {}
      area.remove()
      done()
    }
  }
  function download(name, blob) {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }

  // ---------- 剧情问答 ----------
  const quiz = { types: null, count: 10, seed: '', set: null, at: 0, picked: -1, score: 0, log: [] }
  const available = Ark.quizTypesAvailable(corpus)
  if (!quiz.types) quiz.types = available.slice()

  function quizHtml() {
    if (!quiz.set) return quizSetup()
    if (quiz.at >= quiz.set.questions.length) return quizResult()
    const q = quiz.set.questions[quiz.at]
    const total = quiz.set.questions.length
    const answered = quiz.picked !== -1
    const opts = q.options.map((option, i) => {
      let cls = 'quiz-opt'
      if (answered && i === q.answer) cls += ' is-right'
      else if (answered && i === quiz.picked) cls += ' is-wrong'
      return `<button class="${cls}" type="button" data-opt="${i}"${answered ? ' disabled' : ''}><span class="num">${Ark.OPTION_LETTERS[i]}</span><span>${esc(option)}</span></button>`
    }).join('')
    return '<div class="quiz">'
      + `<div class="quiz-bar"><span class="label">Q ${pad(quiz.at + 1, 3)} / ${pad(total, 3)} · ${esc(Ark.QUIZ_TYPES[q.type].split('：')[0])}</span><span class="label">Score ${quiz.score}</span></div>`
      + `<div class="quiz-progress"><i style="width:${(quiz.at / total) * 100}%"></i></div>`
      + `<h2 class="quiz-q">${esc(q.prompt)}</h2>`
      + (q.context ? `<p class="quiz-ctx">${esc(q.context)}</p>` : '')
      + (q.quote ? `<blockquote class="quote quiz-quote">${esc(q.quote)}</blockquote>` : '')
      + `<div class="quiz-opts">${opts}</div>`
      + (answered
        ? `<div class="quiz-explain ${quiz.picked === q.answer ? 'ok' : 'ng'}"><span class="label">${quiz.picked === q.answer ? 'Correct' : 'Missed'}</span>${esc(q.explain)}</div>`
          + `<div class="play-actions"><button class="btn btn-primary" data-act="next" type="button">${quiz.at + 1 < total ? '下一题 →' : '看成绩'}</button></div>`
        : '<p class="card-meta">点选项作答，键盘按 A–D 或 1–4 也行。</p>')
      + '</div>'
  }

  function quizSetup() {
    const chips = Object.entries(Ark.QUIZ_TYPES).map(([key, label]) => {
      const ok = available.includes(key)
      const on = ok && quiz.types.includes(key)
      return `<button class="tag quiz-type${on ? ' on' : ''}" type="button" data-type="${key}"${ok ? '' : ' disabled title="要本机原文"'} aria-pressed="${on}">${esc(label.split('：')[0])}</button>`
    }).join('')
    return '<div class="quiz">'
      + '<div class="section-title"><span class="label">001</span><h3>出题范围</h3></div>'
      + `<div class="chips">${chips}</div>`
      + (available.length < 5 ? `<div class="notice">${NO_TEXT}<br>现在能玩的：年份题、势力题（只用插件自带的设定）。</div>` : '')
      + '<div class="section-title"><span class="label">002</span><h3>题数和种子</h3></div>'
      + `<div class="play-form"><label><span class="label">Count</span><select data-field="count">${[5, 10, 20, 30].map((n) => `<option${n === quiz.count ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`
      + `<label><span class="label">Seed</span><input data-field="seed" type="text" placeholder="留空就随机；同一个种子同一套题" value="${esc(quiz.seed)}"></label></div>`
      + '<div class="play-actions"><button class="btn btn-primary" data-act="start" type="button">开始答题</button></div>'
      + (quiz.log.length ? `<p class="card-meta">最近：${quiz.log.slice(-3).reverse().map((row) => `${row.score}/${row.total}（种子 ${esc(row.seed)}）`).join(' · ')}</p>` : '')
      + '</div>'
  }

  function quizResult() {
    const total = quiz.set.questions.length
    const rate = quiz.score / total
    const words = rate === 1 ? '全对。泰拉通，认证完毕。' : rate >= 0.8 ? '很熟了，再刷几章剧情就能满分。' : rate >= 0.5 ? '及格。档案室常来坐坐。' : '……博士，您是不是又失忆了？'
    return '<div class="quiz quiz-done">'
      + '<span class="label">Result · Seed ' + esc(quiz.set.seed) + '</span>'
      + `<div class="quiz-score"><b>${quiz.score}</b><span>/ ${total}</span></div>`
      + `<p class="summary">${esc(words)}</p>`
      + '<div class="play-actions"><button class="btn btn-primary" data-act="again" type="button">再来一套</button>'
      + '<button class="btn btn-ghost" data-act="same" type="button">同一套重来</button>'
      + '<button class="btn btn-ghost" data-act="share" type="button">复制战绩</button></div>'
      + '</div>'
  }

  function startQuiz(seed) {
    quiz.set = Ark.makeQuiz(corpus, { count: quiz.count, types: quiz.types, seed: seed || quiz.seed || undefined })
    quiz.at = 0
    quiz.picked = -1
    quiz.score = 0
    render()
  }
  function answer(i) {
    if (!quiz.set || quiz.picked !== -1) return
    const q = quiz.set.questions[quiz.at]
    if (!q || i < 0 || i >= q.options.length) return
    quiz.picked = i
    if (i === q.answer) quiz.score++
    render()
  }

  // ---------- 每日一档 ----------
  const today = () => Ark.dateKey(new Date())
  const daily = { date: today(), kind: 'auto', salt: 0 }
  const dailyKinds = Ark.dailyKindsAvailable(corpus)
  const currentDaily = () => Ark.dailyPick(corpus, { date: daily.date, kind: daily.kind, salt: daily.salt ? String(daily.salt) : '' })

  function dailyHtml() {
    const item = currentDaily()
    if (!item) return '<div class="empty"><span class="label">No data</span>没有能推的内容。</div>'
    const kinds = [['auto', '按日期轮换'], ...Object.entries(Ark.DAILY_KINDS)]
    return '<div class="daily">'
      + '<div class="daily-card"><canvas id="daily-canvas" width="1080" height="1440" aria-label="每日一档图片卡"></canvas></div>'
      + '<div class="daily-side">'
      + `<div class="play-form"><label><span class="label">Date</span><input data-field="date" type="date" value="${esc(daily.date)}"></label>`
      + `<label><span class="label">Kind</span><select data-field="kind">${kinds.map(([key, label]) => `<option value="${key}"${key === daily.kind ? ' selected' : ''}${key !== 'auto' && !dailyKinds.includes(key) ? ' disabled' : ''}>${esc(label)}</option>`).join('')}</select></label></div>`
      + '<div class="play-actions"><button class="btn btn-ghost" data-act="reroll" type="button">换一档</button><button class="btn btn-primary" data-act="png" type="button">下载图片</button></div>'
      + (dailyKinds.length === 1 ? `<div class="notice">${NO_TEXT}<br>现在只推插件自带的设定、事件和梗。</div>` : '')
      + '<div class="section-title"><span class="label">001</span><h3>发群</h3><button class="btn btn-ghost mini" data-act="copy-group" type="button">复制</button></div>'
      + `<pre class="play-pre">${esc(Ark.dailyGroupText(item))}</pre>`
      + '<div class="section-title"><span class="label">002</span><h3>小红书</h3><button class="btn btn-ghost mini" data-act="copy-xhs" type="button">复制</button></div>'
      + `<pre class="play-pre">${esc(Ark.dailyXhsText(item))}</pre>`
      + `<p class="card-meta">只生成，不会替你发出去。${item.original ? '这一档是游戏原文，发的时候注明出处、别商用。' : ''}</p>`
      + '</div></div>'
  }

  const FONT = '"Noto Sans SC","Source Han Sans SC","PingFang SC","Microsoft YaHei",sans-serif'
  const MONO = '"JetBrains Mono","Consolas","Menlo",monospace'
  function drawDaily() {
    const canvas = document.getElementById('daily-canvas')
    const item = currentDaily()
    if (!canvas || !item) return
    const theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
    const layout = Ark.dailyLayout(item, { theme })
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = layout.background
    ctx.fillRect(0, 0, layout.width, layout.height)
    for (const b of layout.blocks) {
      if (b.type === 'rect') {
        if (b.fill) { ctx.fillStyle = b.fill; ctx.fillRect(b.x, b.y, b.w, b.h) }
        if (b.stroke) { ctx.strokeStyle = b.stroke; ctx.lineWidth = 1; ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w, b.h) }
      } else if (b.type === 'line') {
        ctx.strokeStyle = b.stroke
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(b.x1, b.y1 + 0.5)
        ctx.lineTo(b.x2, b.y2 + 0.5)
        ctx.stroke()
      } else if (b.type === 'path') {
        ctx.strokeStyle = b.stroke
        ctx.lineWidth = b.width
        ctx.stroke(new Path2D(b.d))
      } else if (b.type === 'text') {
        ctx.fillStyle = b.color
        ctx.font = `${b.weight || 400} ${b.size}px ${b.mono ? MONO : FONT}`
        ctx.textAlign = b.anchor === 'end' ? 'right' : 'left'
        ctx.textBaseline = 'alphabetic'
        if ('letterSpacing' in ctx) ctx.letterSpacing = b.spacing ? `${b.spacing}px` : '0px'
        ctx.fillText(b.text, b.x, b.y)
      }
    }
  }

  // ---------- 人设卡 ----------
  const persona = { name: '', format: 'md' }
  let personaNames = null
  function personaHtml() {
    if (!HAS_TEXT) return `<div class="notice">${NO_TEXT}</div><p class="card-meta">人设卡会从干员语音、档案和剧情台词里统计自称、怎么叫博士、口癖、常一起出场的人，再整理成能直接贴给 AI 的扮演指令。</p>`
    if (!personaNames) personaNames = Ark.personaCandidates(corpus).map((e) => e.name).sort((a, b) => a.localeCompare(b, 'zh'))
    const formats = [['md', '人设卡'], ['prompt', '扮演指令'], ['tavern', '酒馆角色卡']]
    let output = ''
    if (persona.name) {
      const p = Ark.buildPersona(corpus, persona.name)
      if (!p.ok) output = `<div class="empty"><span class="label">No data</span>${esc(p.reason)}</div>`
      else {
        const text = personaText(p)
        const s = p.speech
        output = '<div class="persona-head">'
          + `<div class="stat"><b>${s.lineCount}</b><span class="label">Lines</span></div>`
          + `<div class="stat"><b>${esc(s.self[0] ? s.self[0][0] : '我')}</b><span class="label">Self</span></div>`
          + `<div class="stat"><b>${esc(s.address[0] ? s.address[0][0] : '—')}</b><span class="label">To Doctor</span></div>`
          + `<div class="stat"><b>${s.avgLength}</b><span class="label">Chars / Line</span></div></div>`
          + `<div class="tabs" role="tablist">${formats.map(([key, label]) => `<button role="tab" data-format="${key}" aria-selected="${persona.format === key}">${esc(label)}</button>`).join('')}</div>`
          + `<pre class="play-pre persona-out">${esc(text)}</pre>`
          + '<div class="play-actions"><button class="btn btn-primary" data-act="copy-persona" type="button">复制</button><button class="btn btn-ghost" data-act="save-persona" type="button">下载文件</button></div>'
          + '<p class="card-meta">卡里摘了游戏原文，只给自己用，别公开发布。</p>'
      }
    }
    return '<div class="persona">'
      + '<form class="play-form" data-form="persona"><label class="grow"><span class="label">Operator</span>'
      + `<input data-field="persona" list="persona-names" type="search" placeholder="干员或人物名，比如 能天使、凯尔希" value="${esc(persona.name)}"></label>`
      + `<datalist id="persona-names">${personaNames.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>`
      + '<button class="btn btn-primary" type="submit">生成</button></form>'
      + output + '</div>'
  }
  function personaText(p) {
    if (persona.format === 'prompt') return Ark.personaPrompt(p)
    if (persona.format === 'tavern') return JSON.stringify(Ark.personaTavern(p), null, 2)
    return Ark.personaMarkdown(p)
  }

  // ---------- 事件 ----------
  box.addEventListener('click', (event) => {
    const tabBtn = event.target.closest('[data-play-tab]')
    if (tabBtn) { location.hash = `play=${tabBtn.dataset.playTab}`; return }
    const opt = event.target.closest('[data-opt]')
    if (opt) { answer(Number(opt.dataset.opt)); return }
    const type = event.target.closest('[data-type]')
    if (type) {
      const key = type.dataset.type
      quiz.types = quiz.types.includes(key) ? quiz.types.filter((k) => k !== key) : [...quiz.types, key]
      if (!quiz.types.length) quiz.types = [key]
      render()
      return
    }
    const fmt = event.target.closest('[data-format]')
    if (fmt) { persona.format = fmt.dataset.format; render(); return }
    const act = event.target.closest('[data-act]')
    if (!act) return
    const a = act.dataset.act
    if (a === 'close') { location.hash = '' }
    else if (a === 'start') startQuiz()
    else if (a === 'next') { quiz.at++; quiz.picked = -1; render() }
    else if (a === 'again') { quiz.log.push({ score: quiz.score, total: quiz.set.questions.length, seed: quiz.set.seed }); quiz.set = null; quiz.seed = ''; render() }
    else if (a === 'same') { quiz.log.push({ score: quiz.score, total: quiz.set.questions.length, seed: quiz.set.seed }); startQuiz(quiz.set.seed) }
    else if (a === 'share') copy(`方舟记忆库 · 剧情问答 ${quiz.score}/${quiz.set.questions.length}（种子 ${quiz.set.seed}，同种子同一套题，来比比）`, act)
    else if (a === 'reroll') { daily.salt++; render() }
    else if (a === 'png') {
      const canvas = document.getElementById('daily-canvas')
      if (canvas) canvas.toBlob((blob) => blob && download(`方舟每日一档-${daily.date}.png`, blob), 'image/png')
    } else if (a === 'copy-group') copy(Ark.dailyGroupText(currentDaily()), act)
    else if (a === 'copy-xhs') copy(Ark.dailyXhsText(currentDaily()), act)
    else if (a === 'copy-persona' || a === 'save-persona') {
      const p = Ark.buildPersona(corpus, persona.name)
      if (!p.ok) return
      const text = personaText(p)
      if (a === 'copy-persona') copy(text, act)
      else download(`${p.name}-${persona.format === 'tavern' ? '角色卡.json' : persona.format === 'prompt' ? '扮演指令.txt' : '人设卡.md'}`, new Blob([text], { type: 'text/plain;charset=utf-8' }))
    }
  })
  box.addEventListener('change', (event) => {
    const field = event.target.dataset.field
    if (field === 'count') quiz.count = Number(event.target.value) || 10
    else if (field === 'seed') quiz.seed = event.target.value.trim()
    else if (field === 'date') { daily.date = event.target.value || today(); daily.salt = 0; render() }
    else if (field === 'kind') { daily.kind = event.target.value; daily.salt = 0; render() }
  })
  box.addEventListener('submit', (event) => {
    event.preventDefault()
    const input = box.querySelector('[data-field="persona"]')
    persona.name = input ? input.value.trim() : ''
    render()
  })
  document.addEventListener('keydown', (event) => {
    if (box.hidden) return
    if (event.key === 'Escape') { location.hash = ''; return }
    if (tab !== 'quiz' || !quiz.set || /input|select|textarea/i.test(event.target.tagName)) return
    const key = event.key.toUpperCase()
    const index = '1234'.includes(key) ? Number(key) - 1 : Ark.OPTION_LETTERS.indexOf(key)
    if (index >= 0 && index < 4 && quiz.picked === -1) answer(index)
    else if ((event.key === 'Enter' || event.key === ' ') && quiz.picked !== -1) { event.preventDefault(); quiz.at++; quiz.picked = -1; render() }
  })
  // 切深浅色时卡片跟着换
  if (themeBtn) themeBtn.addEventListener('click', () => { if (!box.hidden && tab === 'daily') setTimeout(drawDaily, 0) })
  window.addEventListener('hashchange', render)
  render()
})()
