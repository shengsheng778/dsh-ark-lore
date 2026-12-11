// 角色扮演包：用本机下载的干员档案、语音和剧情台词，给一个干员生成人设卡（口吻、自称、怎么叫博士、口癖、关系、台词样本），
// 导出成 Markdown、纯提示词或酒馆角色卡（chara_card_v2），丢给 AI 就能演。
// 卡片会摘录游戏原文，只在用户本机生成；仓库和 npm 包里只有这份生成逻辑，没有原文。
import { norm, oneLine, truncate } from './text.js'

const SELF_WORDS = ['本小姐', '本大爷', '本姑娘', '本天才', '本王', '本座', '本人', '老娘', '老子', '老夫', '小女子', '妾身', '在下', '鄙人', '人家', '俺', '咱们', '咱', '吾', '余', '朕', '我们', '我']
const ADDRESS_WORDS = ['博士', 'Doctor', '刀客塔', '老板', '阁下', '先生', '大人', '主人', '义人', '盟友', '长官', '指挥官', '领袖', '前辈', '老师', '朋友', '亲爱的', '盟主', '恩人']
const PARTICLES = ['呢', '哦', '喔', '啦', '嘛', '吧', '呀', '哟', '咯', '哈', '呐', '噢', '耶', '哇', '么', '啊', '诶', '唔', '嗯', '哼', '捏']
const MARKS = { '~': '波浪号～', '～': '波浪号～', '★': '★', '☆': '☆', '♪': '♪', '♡': '♡', '…': '省略号', '！': '感叹号', '!': '感叹号', '？': '问号', '?': '问号', '——': '破折号' }
// 语音里优先挑来当样本的标题（越靠前越能看出性格）
const SAMPLE_TITLES = ['交谈1', '交谈2', '交谈3', '信赖提升后交谈1', '信赖提升后交谈2', '信赖提升后交谈3', '晋升后交谈1', '晋升后交谈2', '闲置', '干员报到', '精英化晋升2', '戳一下', '信赖触摸', '问候']
const GREETING_TITLES = ['任命助理', '问候', '干员报到', '交谈1']
const GENERIC_ALIASES = new Set(['博士', '医生', '老板', '大哥', '姐姐', '哥哥', '妹妹', '老师', '队长', '小姐', '先生', '大人', '长官', '领袖', '殿下', '陛下'])
const NOISE = new Set(['博士', '罗德岛', '这个', '那个', '什么', '我们', '你们', '他们', '一下', '没有', '不是', '就是', '可以', '知道', '时候', '已经', '还是', '自己', '一个', '这样', '那样', '怎么', '为什么', '如果', '因为', '所以', '但是', '不过', '而且'])

const count = (map, key, by = 1) => map.set(key, (map.get(key) ?? 0) + by)
const top = (map, n, min = 1) => [...map].filter(([, value]) => value >= min).sort((a, b) => b[1] - a[1]).slice(0, n)
const occurrences = (text, word) => {
  if (!word) return 0
  let hits = 0
  let at = text.indexOf(word)
  while (at !== -1) {
    hits++
    at = text.indexOf(word, at + word.length)
  }
  return hits
}

/** 找到要做人设的那个人：返回实体，或 null。 */
function personEntity(corpus, query) {
  const raw = String(query ?? '').trim()
  if (!raw) return null
  let id = corpus.byId.has(raw) ? raw : corpus.aliasToId.get(norm(raw))
  if (!id) id = corpus.resolveId(raw)
  let entity = id ? corpus.byId.get(id) : null
  // 名字撞上概念卡（比如「魔王」）时找同名干员
  if (entity && entity.type !== 'person' && typeof corpus._operatorNamed === 'function') {
    const op = corpus._operatorNamed(entity)
    if (op && op !== entity) entity = op
  }
  return entity && entity.type === 'person' ? entity : null
}

function recordOf(corpus, entity, charIds) {
  if (corpus.records.has(entity.id)) return corpus.records.get(entity.id)
  for (const charId of charIds) if (corpus.records.has(`op.${charId}`)) return corpus.records.get(`op.${charId}`)
  return null
}

/** 从【基础档案】里拆出 代号/性别/出身地/种族/生日/身高 这些键值。 */
export function parseProfile(record) {
  const out = {}
  const base = record?.sections?.find((section) => section.title === '基础档案')
  if (!base) return out
  for (const match of base.text.matchAll(/【([^】]{1,8})】([^\n【]*)/g)) {
    const value = match[2].trim()
    if (value) out[match[1]] = value
  }
  return out
}

// 全体干员语音里每个短语出现在几句里，用来判断某个说法是不是这个人特有的
const baselineCache = new WeakMap()
function gramsOf(text, nameRe) {
  const seen = new Set()
  const clean = nameRe ? text.replace(nameRe, '|') : text
  for (const part of clean.split(/[^\p{Script=Han}A-Za-z0-9]+/u)) {
    const arr = [...part]
    for (let size = 3; size <= 6; size++) {
      for (let i = 0; i + size <= arr.length; i++) seen.add(arr.slice(i, i + size).join(''))
    }
  }
  return seen
}
function namePattern(corpus) {
  const names = new Set()
  for (const entity of corpus.entities) {
    for (const label of [entity.name, ...entity.aliases]) if ([...label].length >= 2) names.add(label)
  }
  if (!names.size) return null
  const escaped = [...names].sort((a, b) => b.length - a.length).map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return new RegExp(escaped.join('|'), 'g')
}
function baselineOf(corpus) {
  let cached = baselineCache.get(corpus)
  if (cached && cached.size === corpus.voices.size) return cached
  const nameRe = namePattern(corpus)
  const df = new Map()
  let total = 0
  for (const list of corpus.voices.values()) {
    for (const voice of list) {
      if (voice.set) continue
      total++
      for (const gram of gramsOf(voice.text, nameRe)) count(df, gram)
    }
  }
  cached = { df, total, nameRe, size: corpus.voices.size }
  baselineCache.set(corpus, cached)
  return cached
}

/** 在一堆台词里数自称、对博士的称呼、句尾语气词、符号、常用短语。baseline 给了就按全体语音挑这个人特有的说法。 */
export function analyseSpeech(lines, { baseline = null } = {}) {
  const self = new Map()
  const address = new Map()
  const particles = new Map()
  const marks = new Map()
  const grams = new Map()
  let chars = 0
  let sentences = 0
  let you = 0
  let youPolite = 0
  for (const text of lines) {
    chars += [...text].length
    // 自称：长的先数，数过的位置盖掉，免得「本小姐」里的「我」被重复算
    let rest = text
    for (const word of SELF_WORDS) {
      const hits = occurrences(rest, word)
      if (hits) {
        count(self, word, hits)
        rest = rest.split(word).join('□')
      }
    }
    for (const word of ADDRESS_WORDS) {
      const hits = occurrences(text, word)
      if (hits) count(address, word, hits)
    }
    youPolite += occurrences(text, '您')
    you += occurrences(text.replaceAll('你们', ''), '你')
    for (const [mark, label] of Object.entries(MARKS)) {
      const hits = occurrences(text, mark)
      if (hits) count(marks, label, hits)
    }
    for (const sentence of text.split(/[。！？!?…~～★♪\n]+/)) {
      const clean = sentence.replace(/[\s，、,：:；;“”"'‘’（）()《》—-]+$/u, '')
      if (!clean) continue
      sentences++
      const last = clean.slice(-1)
      if (PARTICLES.includes(last)) count(particles, last)
    }
    // 常用短语：同一句里只算一次；人名地名先挖掉，免得口癖全是专有名词
    for (const gram of gramsOf(text, baseline?.nameRe)) count(grams, gram)
  }
  // 口癖：至少 3 句里出现，而且比全体干员的平均用得明显多；短的被长的覆盖就丢掉
  const n = Math.max(1, lines.length)
  let phrases = top(grams, 400, 3)
    .filter(([gram]) => !NOISE.has(gram))
    .map(([gram, hits]) => {
      const df = baseline?.df.get(gram) ?? 0
      const lift = baseline?.total ? (hits / n) / ((df + 1) / (baseline.total + 1)) : 1
      return [gram, hits, lift]
    })
    .filter(([, , lift]) => !baseline || lift >= 4)
    .sort((a, b) => b[1] * Math.log(1 + b[2]) - a[1] * Math.log(1 + a[2]))
  phrases = phrases.filter(([gram, hits]) => !phrases.some(([other, otherHits]) => other !== gram && other.includes(gram) && otherHits >= hits - 1))
  const lineRate = (label) => (marks.get(label) ?? 0) / n
  return {
    lineCount: lines.length,
    avgLength: lines.length ? Math.round(chars / lines.length) : 0,
    sentences,
    self: top(self, 4),
    address: top(address, 4),
    you: { 你: you, 您: youPolite },
    particles: top(particles, 6, 2),
    marks: top(marks, 5, 2).filter(([label]) => lineRate(label) >= 0.03),
    phrases: phrases.slice(0, 6).map(([gram, hits]) => [gram, hits]),
  }
}

/** 剧情里这人说过的台词、出现在哪些剧情、跟谁对话最多。 */
function storyPresence(corpus, names) {
  const who = new Set(names.map(norm).filter(Boolean))
  const lines = []
  const stories = new Map()
  const partners = new Map()
  for (const story of corpus.stories) {
    if (story.pending) continue
    const list = story.lines
    for (let i = 0; i < list.length; i++) {
      if (!who.has(norm(list[i].speaker))) continue
      lines.push({ story, index: i, text: list[i].text })
      count(stories, story)
      for (const j of [i - 1, i + 1]) {
        const other = list[j]?.speaker
        if (!other || other === '旁白' || /^[？?]+$/.test(other) || who.has(norm(other))) continue
        count(partners, other)
      }
    }
  }
  return { lines, stories: top(stories, 6), partners: top(partners, 8, 3) }
}

/** 档案和语音里提到的其他人和势力。 */
function mentions(corpus, entity, texts) {
  const people = new Map()
  const groups = new Map()
  const blob = texts.join('\n')
  const own = new Set([entity.name, ...entity.aliases])
  for (const other of corpus.entities) {
    if (other.id === entity.id || other.generated && other.type !== 'person') continue
    if (other.id === 'doctor') continue
    const names = [other.name, ...other.aliases].filter((label) => [...label].length >= 2 && !own.has(label) && !GENERIC_ALIASES.has(label))
    let hits = 0
    for (const label of new Set(names)) hits += occurrences(blob, label)
    if (!hits) continue
    if (other.type === 'person') count(people, other, hits)
    else if (other.type !== 'concept') count(groups, other, hits)
  }
  return { people: top(people, 8), groups: top(groups, 5) }
}

function pickSamples(voices, max = 6) {
  const base = voices.filter((voice) => !voice.set)
  const out = []
  for (const title of SAMPLE_TITLES) {
    const voice = base.find((row) => row.title === title)
    if (voice && !out.includes(voice)) out.push(voice)
    if (out.length >= max) break
  }
  for (const voice of base) {
    if (out.length >= max) break
    if (!out.includes(voice) && [...voice.text].length >= 12) out.push(voice)
  }
  return out.map((voice) => ({ title: voice.title, text: voice.text }))
}

function pickStoryLines(lines, max = 4) {
  // 挑长度适中、分散在不同剧情里的句子
  const good = lines.filter((line) => {
    const length = [...line.text].length
    return length >= 14 && length <= 70
  })
  const out = []
  const used = new Set()
  const step = Math.max(1, Math.floor(good.length / (max * 3)))
  for (let i = 0; i < good.length && out.length < max; i += step) {
    const line = good[i]
    if (used.has(line.story.id)) continue
    used.add(line.story.id)
    out.push({ story: line.story.title, id: `${line.story.id}#${line.index + 1}`, text: line.text })
  }
  return out
}

/**
 * 生成人设数据。query 是名字、别名或实体 id。
 * 返回 { ok:false, reason } 或 { ok:true, ...人设 }。
 */
export function buildPersona(corpus, query) {
  const entity = personEntity(corpus, query)
  if (!entity) return { ok: false, reason: `没找到叫「${String(query ?? '').trim()}」的人物。` }
  const charIds = corpus.charsByEntity.get(entity.id) ?? []
  const operator = charIds.map((charId) => corpus.operators.get(charId)).find(Boolean) ?? null
  const voices = charIds.flatMap((charId) => corpus.voices.get(charId) ?? [])
  const record = recordOf(corpus, entity, charIds)
  const names = [entity.name, ...entity.aliases, operator?.name].filter(Boolean)
  const story = storyPresence(corpus, names)
  const missing = []
  if (!corpus.voices.size) missing.push('语音')
  if (!corpus.records.size) missing.push('档案')
  if (corpus.stories.every((row) => row.pending)) missing.push('剧情台词')

  const voiceTexts = voices.filter((voice) => !voice.set).map((voice) => voice.text)
  const speech = analyseSpeech([...voiceTexts, ...story.lines.map((line) => line.text)], { baseline: corpus.voices.size ? baselineOf(corpus) : null })
  const recordTexts = record ? record.sections.filter((section) => section.title !== '基础档案').map((section) => section.text) : []
  const related = mentions(corpus, entity, [...voiceTexts, ...recordTexts])
  const profile = parseProfile(record)
  const sections = record?.sections ?? []
  const bio = sections.find((section) => section.title === '客观履历')?.text ?? ''
  const notes = sections.filter((section) => /^档案资料/.test(section.title)).map((section) => ({ title: section.title, text: section.text }))
  const greeting = GREETING_TITLES.map((title) => voices.find((voice) => !voice.set && voice.title === title)).find(Boolean)

  return {
    ok: true,
    id: entity.id,
    name: entity.name,
    aliases: entity.aliases,
    faction: entity.faction,
    summary: entity.summary,
    lore: entity.generated ? '' : entity.body,
    operator: operator ? { rarity: operator.rarity, profession: operator.profession, branch: operator.branch } : null,
    profile,
    bio,
    notes,
    speech,
    relations: {
      people: related.people.map(([row, hits]) => ({ id: row.id, name: row.name, hits })),
      groups: related.groups.map(([row, hits]) => ({ id: row.id, name: row.name, hits })),
      partners: story.partners.map(([name, hits]) => ({ name, hits })),
    },
    stories: story.stories.map(([row, hits]) => ({ id: row.id, title: row.title, chapter: row.chapter, lines: hits })),
    storyLineCount: story.lines.length,
    samples: pickSamples(voices),
    storySamples: pickStoryLines(story.lines),
    greeting: greeting?.text ?? '',
    missing,
  }
}

// ---------- 文字描述 ----------

function toneOf(speech) {
  const out = []
  if (speech.avgLength && speech.avgLength <= 22) out.push('说话简短')
  else if (speech.avgLength >= 45) out.push('说话偏长、爱铺开讲')
  const total = speech.you['你'] + speech.you['您']
  if (total >= 4) {
    if (speech.you['您'] / total >= 0.6) out.push('对人多用「您」，客气')
    else if (speech.you['您'] / total <= 0.15) out.push('对人用「你」，不太讲客套')
  }
  const marks = Object.fromEntries(speech.marks)
  const per = (n) => (speech.lineCount ? n / speech.lineCount : 0)
  if (per(marks['感叹号'] ?? 0) >= 0.4) out.push('语气冲、感叹多')
  if (per(marks['省略号'] ?? 0) >= 0.4) out.push('常停顿、话里留白')
  if (per(marks['问号'] ?? 0) >= 0.4) out.push('爱反问')
  if (marks['波浪号～'] || marks['★'] || marks['♪'] || marks['♡']) out.push('句尾会带～★♪这类俏皮符号')
  return out
}

const list = (rows, fn, sep = '、') => rows.map(fn).join(sep)

/** 给 AI 的扮演指令（纯文字，可直接当 system prompt）。 */
export function personaPrompt(p) {
  if (!p?.ok) return p?.reason ?? ''
  const s = p.speech
  const self = s.self.length ? s.self[0][0] : '我'
  const lines = [
    `你现在扮演《明日方舟》里的「${p.name}」${p.operator ? `（${p.operator.rarity}星${p.operator.profession}${p.operator.branch ? `·${p.operator.branch}` : ''}）` : ''}。对方是罗德岛的博士。`,
    '',
    '【身份】',
    [p.summary.replace(/[。.]$/, ''), p.faction && `所属：${p.faction}`, ...['种族', '出身地', '生日', '性别'].filter((key) => p.profile[key]).map((key) => `${key}：${p.profile[key]}`)].filter(Boolean).join('；'),
  ]
  if (p.bio) lines.push(`履历：${truncate(p.bio.replace(/\s+/g, ' '), 160)}`)
  if (p.notes[0]) lines.push(`性格（档案摘录）：${truncate(p.notes[0].text.replace(/\s+/g, ' '), 200)}`)
  lines.push('', '【说话方式】')
  lines.push(`- 自称：${s.self.length ? list(s.self, ([word, hits]) => `「${word}」${hits}次`) : '没统计到，用「我」'}。默认用「${self}」。`)
  if (s.address.length) lines.push(`- 叫博士：${list(s.address, ([word, hits]) => `「${word}」${hits}次`)}。`)
  if (s.particles.length) lines.push(`- 句尾常用：${list(s.particles, ([word]) => `「${word}」`)}。`)
  if (s.phrases.length) lines.push(`- 反复出现的说法：${list(s.phrases, ([word]) => `「${word}」`)}。`)
  const tone = toneOf(s)
  if (tone.length) lines.push(`- 语气：${tone.join('，')}。平均一句 ${s.avgLength} 字左右。`)
  const people = [...p.relations.people.map((row) => row.name), ...p.relations.partners.map((row) => row.name)]
  const uniq = [...new Set(people)].slice(0, 8)
  if (uniq.length || p.relations.groups.length) {
    lines.push('', '【关系】')
    if (uniq.length) lines.push(`- 常提到或常一起出场的人：${uniq.join('、')}。`)
    if (p.relations.groups.length) lines.push(`- 相关势力：${list(p.relations.groups, (row) => row.name)}。`)
  }
  const samples = [...p.samples.map((row) => row.text), ...p.storySamples.map((row) => row.text)].slice(0, 8)
  if (samples.length) {
    lines.push('', '【原台词参考，只学语气，别整句照搬】')
    for (const text of samples) lines.push(`- ${oneLine(text, 120)}`)
  }
  lines.push('', '【规则】', '- 只用这个角色的口吻说话，不跳出角色解说设定。', '- 不确定的设定就含糊带过，别编造剧情事实。', '- 动作描写少用，以对话为主。')
  return lines.join('\n')
}

/** 给人看的 Markdown 人设卡。 */
export function personaMarkdown(p) {
  if (!p?.ok) return p?.reason ?? ''
  const s = p.speech
  const out = [`# ${p.name} · 人设卡`, '']
  out.push(`> 由 dsh-ark-lore 从本机下载的游戏档案、语音和剧情台词自动统计生成。含游戏原文摘录，版权归鹰角网络，只供自己用，别公开发布。${p.missing.length ? `\n> 本机还缺：${p.missing.join('、')}（先跑 ark-lore fetch），统计不全。` : ''}`, '')
  out.push('## 身份', '')
  if (p.operator) out.push(`- 干员：${p.operator.rarity}星 ${p.operator.profession}${p.operator.branch ? ` · ${p.operator.branch}` : ''}`)
  if (p.faction) out.push(`- 所属：${p.faction}`)
  if (p.aliases.length) out.push(`- 别名：${p.aliases.join('、')}`)
  for (const [key, value] of Object.entries(p.profile)) out.push(`- ${key}：${value}`)
  if (p.summary) out.push(`- 简介：${p.summary}`)
  if (p.lore) out.push('', p.lore)
  if (p.bio) out.push('', '**客观履历**', '', p.bio)
  for (const note of p.notes.slice(0, 2)) out.push('', `**${note.title}**`, '', note.text)
  out.push('', '## 口吻', '')
  out.push(`统计了 ${s.lineCount} 句（语音 ${p.samples.length ? '有' : '无'}，剧情台词 ${p.storyLineCount} 句），平均每句 ${s.avgLength} 字。`, '')
  out.push(`- 自称：${s.self.length ? list(s.self, ([word, hits]) => `${word}（${hits}）`) : '—'}`)
  out.push(`- 叫博士：${s.address.length ? list(s.address, ([word, hits]) => `${word}（${hits}）`) : '—'}`)
  out.push(`- 你/您：${s.you['你']} / ${s.you['您']}`)
  out.push(`- 句尾语气词：${s.particles.length ? list(s.particles, ([word, hits]) => `${word}（${hits}）`) : '—'}`)
  out.push(`- 符号习惯：${s.marks.length ? list(s.marks, ([word, hits]) => `${word}（${hits}）`) : '—'}`)
  out.push(`- 口癖/常用说法：${s.phrases.length ? list(s.phrases, ([word, hits]) => `「${word}」（${hits}句）`) : '—'}`)
  const tone = toneOf(s)
  if (tone.length) out.push(`- 小结：${tone.join('，')}`)
  out.push('', '## 关系', '')
  out.push(`- 档案和语音里提到：${p.relations.people.length ? list(p.relations.people, (row) => `${row.name}（${row.hits}）`) : '—'}`)
  out.push(`- 剧情里常对话：${p.relations.partners.length ? list(p.relations.partners, (row) => `${row.name}（${row.hits}）`) : '—'}`)
  out.push(`- 相关势力：${p.relations.groups.length ? list(p.relations.groups, (row) => row.name) : '—'}`)
  if (p.stories.length) out.push(`- 戏份多的剧情：${list(p.stories, (row) => `${row.title}${row.chapter ? `（${row.chapter}）` : ''} ${row.lines} 句`)}`)
  if (p.samples.length || p.storySamples.length) {
    out.push('', '## 台词样本', '')
    for (const row of p.samples) out.push(`- 【${row.title}】${row.text}`)
    for (const row of p.storySamples) out.push(`- 【${row.story}】${row.text}`)
  }
  out.push('', '## 给 AI 的扮演指令', '', '```text', personaPrompt(p), '```', '')
  return out.join('\n')
}

/** 酒馆类前端（SillyTavern 等）能导入的 chara_card_v2 角色卡。 */
export function personaTavern(p, { version = '' } = {}) {
  if (!p?.ok) return null
  const examples = p.samples.slice(0, 4).map((row) => `<START>\n{{user}}：（${row.title}）\n{{char}}：${row.text}`).join('\n')
  return {
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data: {
      name: p.name,
      description: [p.summary.replace(/[。.]$/, ''), p.faction && `所属：${p.faction}`, ...Object.entries(p.profile).map(([key, value]) => `${key}：${value}`), p.bio && `履历：${p.bio}`].filter(Boolean).join('\n'),
      personality: [toneOf(p.speech).join('，'), p.notes[0]?.text].filter(Boolean).join('\n'),
      scenario: '罗德岛本舰。{{user}} 是博士。',
      first_mes: p.greeting || `……${p.name}，报到。`,
      mes_example: examples,
      creator_notes: '由 dsh-ark-lore 从本机游戏数据自动生成，含游戏原文摘录，版权归鹰角网络，只供个人使用。',
      system_prompt: personaPrompt(p),
      post_history_instructions: '',
      alternate_greetings: p.samples.slice(0, 3).map((row) => row.text).filter((text) => text !== p.greeting),
      tags: ['明日方舟', 'Arknights', p.faction, p.operator?.profession].filter(Boolean),
      creator: 'dsh-ark-lore',
      character_version: version,
      extensions: { 'dsh-ark-lore': { id: p.id, relations: p.relations } },
    },
  }
}

/** 列出能做人设卡的人：有语音或档案或剧情台词的人物。 */
export function personaCandidates(corpus) {
  const out = []
  for (const entity of corpus.entities) {
    if (entity.type !== 'person') continue
    const charIds = corpus.charsByEntity.get(entity.id) ?? []
    if (charIds.some((charId) => corpus.voices.has(charId)) || corpus.records.has(entity.id)) out.push(entity)
  }
  return out
}
