// 每日一档：每天按日期挑一段冷门干员档案、语音、剧情台词或设定，排成适合发群、发小红书的文字，外加一张竖版图片卡（SVG）。
// 只生成，不自动往外发。档案/语音/台词是游戏原文，要本机下载过才有；lore 类只用插件自带内容。
import { oneLine } from './text.js'
import { seededRandom } from './quiz.js'

export const DAILY_KINDS = {
  record: '冷门档案',
  voice: '冷门语音',
  line: '剧情一句',
  lore: '泰拉设定',
}

const lengthOf = (text) => [...String(text)].length
const pickOne = (rand, list) => list[Math.floor(rand() * list.length)]

/** 'YYYY-MM-DD'；不给就是本地今天。 */
export function dateKey(date) {
  if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) return date
  const d = date instanceof Date ? date : new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const dayNumber = (key) => Math.floor(Date.UTC(...key.split('-').map((v, i) => Number(v) - (i === 1 ? 1 : 0))) / 86400000)

// 「冷门」= 剧情里戏份少的人：按剧情台词数排，去掉最热的那一截
const heatCache = new WeakMap()
function heatOf(corpus) {
  let heat = heatCache.get(corpus)
  if (heat) return heat
  heat = new Map()
  for (const story of corpus.stories) for (const line of story.lines) heat.set(line.speaker, (heat.get(line.speaker) ?? 0) + 1)
  heatCache.set(corpus, heat)
  return heat
}
const coldEnough = (corpus, name, entity) => {
  const heat = heatOf(corpus)
  return [name, ...(entity ? [entity.name, ...entity.aliases] : [])].every((label) => (heat.get(label) ?? 0) < 150)
}

function pools(corpus) {
  const records = []
  for (const [id, record] of corpus.records) {
    const entity = corpus.byId.get(id)
    if (!entity || !coldEnough(corpus, entity.name, entity)) continue
    for (const section of record.sections) {
      if (!/^(档案资料|晋升记录)/.test(section.title)) continue
      const length = lengthOf(section.text)
      if (length >= 60 && length <= 420) records.push({ entity, section })
    }
  }
  const voices = []
  for (const [charId, list] of corpus.voices) {
    const op = corpus.operators.get(charId)
    const entity = corpus.byId.get(corpus.entityByChar.get(charId) ?? `op.${charId}`)
    const name = op?.name ?? entity?.name
    if (!name || !coldEnough(corpus, name, entity)) continue
    for (const voice of list) {
      if (voice.set || !/交谈|闲置|信赖|晋升后/.test(voice.title)) continue
      const length = lengthOf(voice.text)
      if (length >= 20 && length <= 160) voices.push({ name, entityId: entity?.id ?? `op.${charId}`, voice, op })
    }
  }
  const lines = []
  for (const story of corpus.stories) {
    if (story.pending) continue
    story.lines.forEach((line, index) => {
      if (line.speaker === '旁白' || /^[？?]+$/.test(line.speaker)) return
      const length = lengthOf(line.text)
      if (length >= 24 && length <= 110 && /[，。！？…]/.test(line.text)) lines.push({ story, line, index })
    })
  }
  const lore = [
    ...corpus.entities.filter((row) => !row.generated && !/^所属：/.test(row.body) && lengthOf(row.body || row.summary) >= 40).map((row) => ({ kind: 'entity', row })),
    ...corpus.events.filter((row) => !row.imported && lengthOf(row.body || row.summary) >= 30).map((row) => ({ kind: 'event', row })),
    ...corpus.memes.filter((row) => row.confidence !== 'low' && lengthOf(row.meaning) >= 20).map((row) => ({ kind: 'meme', row })),
  ]
  return { records, voices, lines, lore }
}

/** 现在能出哪几类（原文没下载就只有 lore）。 */
export function dailyKindsAvailable(corpus) {
  const p = pools(corpus)
  return Object.keys(DAILY_KINDS).filter((kind) => p[POOL_OF[kind]].length)
}
const POOL_OF = { record: 'records', voice: 'voices', line: 'lines', lore: 'lore' }

/**
 * 按日期挑一档。kind=auto 时四类轮着来；同一天、同一个 kind 结果固定，salt 可以换一档。
 * 返回 { date, kind, label, title, subtitle, body, source, ref, tags, original }。
 */
export function dailyPick(corpus, { date, kind = 'auto', salt = '' } = {}) {
  const key = dateKey(date)
  const p = pools(corpus)
  const available = Object.keys(DAILY_KINDS).filter((k) => p[POOL_OF[k]].length)
  if (!available.length) return null
  const chosen = kind === 'auto' || !available.includes(kind)
    ? available[dayNumber(key) % available.length]
    : kind
  const rand = seededRandom(`${key}/${chosen}/${salt}`)
  const no = String(dayNumber(key) - dayNumber('2026-01-01') + 1).padStart(3, '0')

  if (chosen === 'record') {
    const { entity, section } = pickOne(rand, p.records)
    return {
      date: key, no, kind: chosen, label: DAILY_KINDS[chosen],
      title: `${entity.name} · ${section.title}`,
      subtitle: [entity.faction, entity.summary && oneLine(entity.summary, 40)].filter(Boolean).join(' · '),
      body: section.text.trim(),
      source: `干员档案 · ${entity.name}`,
      ref: entity.id,
      tags: ['明日方舟', '干员档案', entity.name],
      original: true,
    }
  }
  if (chosen === 'voice') {
    const { name, entityId, voice, op } = pickOne(rand, p.voices)
    return {
      date: key, no, kind: chosen, label: DAILY_KINDS[chosen],
      title: `${name} · ${voice.title}`,
      subtitle: op ? `${op.rarity}星${op.profession}${op.branch ? ` · ${op.branch}` : ''}` : '',
      body: voice.text,
      source: `干员语音 · ${name}`,
      ref: entityId,
      tags: ['明日方舟', '干员语音', name],
      original: true,
    }
  }
  if (chosen === 'line') {
    const { story, line, index } = pickOne(rand, p.lines)
    const prev = story.lines[index - 1]
    const next = story.lines[index + 1]
    const around = [prev, line, next].filter(Boolean).map((row) => `${row.speaker}：${row.text}`)
    return {
      date: key, no, kind: chosen, label: DAILY_KINDS[chosen],
      title: `「${oneLine(line.text, 28)}」`,
      subtitle: `${line.speaker} · ${story.title}`,
      body: around.join('\n'),
      source: `剧情 · ${story.chapter && !story.title.includes(story.chapter) ? `${story.chapter} · ` : ''}${story.title} 第${index + 1}句`,
      ref: `${story.id}#${index + 1}`,
      tags: ['明日方舟', '剧情', line.speaker, story.chapter].filter(Boolean),
      original: true,
    }
  }
  // lore：插件自带的设定、事件、梗，可以放心公开
  const month = Number(key.slice(5, 7))
  const sameMonth = p.lore.filter((item) => item.kind === 'event' && item.row.time?.month === month)
  const item = sameMonth.length && rand() < 0.4 ? pickOne(rand, sameMonth) : pickOne(rand, p.lore)
  const row = item.row
  if (item.kind === 'event') {
    const when = `泰拉历 ${row.time.precision === 'circa' ? '约' : ''}${row.time.year} 年${row.time.month ? ` ${row.time.month} 月` : ''}`
    return {
      date: key, no, kind: 'lore', label: DAILY_KINDS.lore,
      title: row.title, subtitle: `${when}${row.factions.length ? ` · ${row.factions.join(' / ')}` : ''}`,
      body: row.body || row.summary, source: `时间线${row.chapter ? ` · ${row.chapter}` : ''}`, ref: row.id,
      tags: ['明日方舟', '泰拉历', ...row.factions.slice(0, 2)], original: false,
    }
  }
  if (item.kind === 'meme') {
    return {
      date: key, no, kind: 'lore', label: '社区黑话',
      title: row.term, subtitle: row.aliases.length ? `又叫 ${row.aliases.slice(0, 3).join('、')}` : '',
      body: [row.meaning, row.origin && `来历：${row.origin}`].filter(Boolean).join('\n'), source: '梗', ref: row.id,
      tags: ['明日方舟', '方舟梗', row.term], original: false,
    }
  }
  return {
    date: key, no, kind: 'lore', label: DAILY_KINDS.lore,
    title: row.name, subtitle: [row.faction !== row.name && row.faction, row.aliases.slice(0, 2).join('、')].filter(Boolean).join(' · '),
    body: row.body || row.summary, source: '设定卡', ref: row.id,
    tags: ['明日方舟', '泰拉设定', row.name], original: false,
  }
}

const COPYRIGHT = '游戏文本版权归鹰角网络，此处仅作同好分享。'

/** 发群用的纯文字。 */
export function dailyGroupText(item) {
  if (!item) return ''
  return [
    `【方舟每日一档 No.${item.no}】${item.date} · ${item.label}`,
    item.title,
    item.subtitle,
    '',
    item.body,
    '',
    `—— ${item.source}`,
    item.original ? COPYRIGHT : '',
  ].filter((line, index, all) => line !== '' || (all[index - 1] !== '' && index > 0)).join('\n').trim()
}

/** 小红书笔记：标题（20 字内）+ 正文 + 话题。 */
export function dailyXhsText(item) {
  if (!item) return ''
  const title = `方舟冷知识｜${oneLine(item.title.replace(/[「」]/g, ''), 13)}`
  const body = [
    `今日份${item.label}：${item.title}`,
    item.subtitle,
    '',
    item.body,
    '',
    `出处：${item.source}`,
    item.original ? COPYRIGHT : '',
    '',
    item.tags.map((tag) => `#${tag.replace(/\s+/g, '')}`).join(' '),
  ].filter((line, index, all) => line !== '' || all[index - 1] !== '').join('\n').trim()
  return `${title}\n\n${body}`
}

// ---------- 图片卡 ----------

const isWide = (ch) => /[ᄀ-￿]/.test(ch) && !/[｡-ﾟ]/.test(ch)
/** 按宽度折行：中文算 1，英文数字算 0.55。 */
export function wrapText(text, width) {
  const out = []
  for (const para of String(text).split('\n')) {
    let line = ''
    let used = 0
    for (const ch of para) {
      const w = isWide(ch) ? 1 : 0.55
      // 句首别落标点
      if (used + w > width && !/[，。！？、；：」』）…—]/.test(ch)) {
        out.push(line)
        line = ''
        used = 0
      }
      line += ch
      used += w
    }
    out.push(line)
  }
  return out
}

/**
 * 竖版卡片的排版（1080×1440，小红书 3:4）。返回 { width, height, theme, blocks }，
 * SVG 和网页里的 canvas 都按这份画，长得一样。
 */
export function dailyLayout(item, { theme = 'dark' } = {}) {
  const W = 1080
  const H = 1440
  const pad = 96
  const colors = theme === 'light'
    ? { bg: '#EEF0F2', fg: '#15181C', sub: '#5B636C', line: '#C5CBD1', accent: '#1A8FBF' }
    : { bg: '#121417', fg: '#ECEEF0', sub: '#8B939C', line: '#2C3137', accent: '#23B5E8' }
  const blocks = []
  blocks.push({ type: 'rect', x: 48, y: 48, w: W - 96, h: H - 96, stroke: colors.line })
  // 角标
  for (const [x, y, dx, dy] of [[48, 48, 1, 1], [W - 48, 48, -1, 1], [48, H - 48, 1, -1], [W - 48, H - 48, -1, -1]]) {
    blocks.push({ type: 'path', d: `M${x} ${y + dy * 36}V${y}H${x + dx * 36}`, stroke: colors.fg, width: 3 })
  }
  blocks.push({ type: 'text', x: pad, y: 150, size: 26, color: colors.sub, text: `TERRA ARCHIVE · DAILY No.${item.no}`, mono: true, spacing: 4 })
  blocks.push({ type: 'text', x: W - pad, y: 150, size: 26, color: colors.sub, text: item.date, mono: true, anchor: 'end' })
  blocks.push({ type: 'rect', x: pad, y: 190, w: 8, h: 40, fill: colors.accent })
  blocks.push({ type: 'text', x: pad + 28, y: 222, size: 32, color: colors.accent, text: item.label, weight: 700 })

  const titleLines = wrapText(item.title, 13).slice(0, 3)
  let y = 330
  for (const line of titleLines) {
    blocks.push({ type: 'text', x: pad, y, size: 64, color: colors.fg, text: line, weight: 700 })
    y += 84
  }
  if (item.subtitle) {
    for (const line of wrapText(item.subtitle, 30).slice(0, 2)) {
      blocks.push({ type: 'text', x: pad, y: y - 10, size: 28, color: colors.sub, text: line })
      y += 42
    }
  }
  y += 10
  blocks.push({ type: 'line', x1: pad, y1: y, x2: W - pad, y2: y, stroke: colors.line })
  y += 70

  const bodyLines = wrapText(item.body, 26)
  const room = Math.floor((H - 260 - y) / 52)
  const shown = bodyLines.slice(0, room)
  if (bodyLines.length > room && shown.length) shown[shown.length - 1] = `${[...shown[shown.length - 1]].slice(0, 24).join('')}……`
  for (const line of shown) {
    blocks.push({ type: 'text', x: pad, y, size: 34, color: colors.fg, text: line })
    y += 52
  }

  blocks.push({ type: 'line', x1: pad, y1: H - 210, x2: W - pad, y2: H - 210, stroke: colors.line })
  blocks.push({ type: 'text', x: pad, y: H - 160, size: 26, color: colors.sub, text: `—— ${item.source}` })
  blocks.push({ type: 'text', x: pad, y: H - 112, size: 22, color: colors.sub, text: item.original ? 'UNOFFICIAL · 游戏文本版权归鹰角网络 · 同好分享' : 'UNOFFICIAL · 方舟记忆库 dsh-ark-lore', mono: false })
  blocks.push({ type: 'text', x: W - pad, y: H - 112, size: 22, color: colors.sub, text: 'DSH-ARK-LORE', mono: true, anchor: 'end', spacing: 3 })
  return { width: W, height: H, background: colors.bg, blocks }
}

const FONT = "'Noto Sans SC','Source Han Sans SC','PingFang SC','Microsoft YaHei',sans-serif"
const MONO = "'JetBrains Mono','Consolas','Menlo',monospace"
const xml = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** 图片卡 SVG。浏览器打开就能看，截图或另存为 PNG 都行。 */
export function dailySvg(item, options = {}) {
  if (!item) return ''
  const layout = dailyLayout(item, options)
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}">`,
    `<rect width="100%" height="100%" fill="${layout.background}"/>`]
  for (const b of layout.blocks) {
    if (b.type === 'rect') parts.push(`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="${b.fill ?? 'none'}"${b.stroke ? ` stroke="${b.stroke}" stroke-width="1"` : ''}/>`)
    else if (b.type === 'line') parts.push(`<line x1="${b.x1}" y1="${b.y1}" x2="${b.x2}" y2="${b.y2}" stroke="${b.stroke}" stroke-width="1"/>`)
    else if (b.type === 'path') parts.push(`<path d="${b.d}" fill="none" stroke="${b.stroke}" stroke-width="${b.width}"/>`)
    else if (b.type === 'text') {
      parts.push(`<text x="${b.x}" y="${b.y}" font-family="${xml(b.mono ? MONO : FONT)}" font-size="${b.size}" fill="${b.color}"${b.weight ? ` font-weight="${b.weight}"` : ''}${b.anchor ? ` text-anchor="${b.anchor}"` : ''}${b.spacing ? ` letter-spacing="${b.spacing}"` : ''}>${xml(b.text)}</text>`)
    }
  }
  parts.push('</svg>')
  return parts.join('\n')
}
