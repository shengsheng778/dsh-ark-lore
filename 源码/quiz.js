// 剧情问答小游戏：猜台词是谁说的、猜档案写的是谁、泰拉历哪年发生了什么、谁属于哪个势力。
// 台词/档案题要本机下载过原文才出；年份题和势力题只用插件自带的设定，网页公开版也能玩。
import { norm, oneLine } from './text.js'

export const QUIZ_TYPES = {
  voice: '猜语音：这句话是哪位干员说的',
  story: '猜台词：剧情里这句是谁说的',
  record: '猜档案：这段档案写的是谁',
  year: '泰拉历：这件事发生在哪一年',
  faction: '势力：这个人属于哪边',
}

/** 字符串当种子的伪随机数（mulberry32），同一个种子出同一套题。 */
export function seededRandom(seed) {
  let h = 1779033703 ^ String(seed ?? '').length
  for (const ch of String(seed ?? '')) {
    h = Math.imul(h ^ ch.codePointAt(0), 3432918353)
    h = (h << 13) | (h >>> 19)
  }
  let a = h >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const pick = (rand, list) => list[Math.floor(rand() * list.length)]
function shuffle(rand, list) {
  const out = list.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}
const lengthOf = (text) => [...String(text)].length

/** 把名字和别名换成「□□」，免得题面直接露答案。 */
export function maskNames(text, names) {
  let out = String(text)
  for (const name of [...new Set(names.filter((label) => lengthOf(label) >= 2))].sort((a, b) => b.length - a.length)) {
    out = out.split(name).join('□□')
  }
  return out
}

/** 从候选里凑 3 个干扰项：先拿「像」的（同职业/同势力/同章节），不够再随便补。 */
function distractors(rand, answer, similar, all, n = 3) {
  const out = []
  const seen = new Set([answer])
  for (const pool of [shuffle(rand, similar), shuffle(rand, all)]) {
    for (const name of pool) {
      if (out.length >= n) return out
      if (!name || seen.has(name)) continue
      seen.add(name)
      out.push(name)
    }
  }
  return out
}

function question(rand, base, answer, wrong) {
  const options = shuffle(rand, [answer, ...wrong])
  return { ...base, options, answer: options.indexOf(answer) }
}

// ---------- 题库 ----------

const cache = new WeakMap()
function poolsOf(corpus) {
  const key = `${corpus.voices.size}/${corpus.records.size}/${corpus.stories.filter((s) => !s.pending).length}`
  const hit = cache.get(corpus)
  if (hit && hit.key === key) return hit

  // 语音：每个有语音的干员一份
  const voiceOps = []
  for (const [charId, list] of corpus.voices) {
    const op = corpus.operators.get(charId)
    const entityId = corpus.entityByChar.get(charId) ?? `op.${charId}`
    const entity = corpus.byId.get(entityId)
    const name = op?.name ?? entity?.name
    if (!name || op?.formOf) continue
    const lines = list.filter((voice) => !voice.set && lengthOf(voice.text) >= 12 && lengthOf(voice.text) <= 90)
    if (lines.length < 3) continue
    voiceOps.push({ name, entityId, profession: op?.profession ?? '', faction: entity?.faction ?? '', names: [name, ...(entity?.aliases ?? [])], lines })
  }

  // 剧情：说话人能对上人物卡、台词够多的才出题
  const speakerCount = new Map()
  for (const story of corpus.stories) {
    if (story.pending) continue
    for (const line of story.lines) speakerCount.set(line.speaker, (speakerCount.get(line.speaker) ?? 0) + 1)
  }
  const speakers = new Map()
  for (const [speaker, total] of speakerCount) {
    if (total < 60) continue
    const id = corpus.aliasToId.get(norm(speaker))
    const entity = id ? corpus.byId.get(id) : null
    if (entity?.type === 'person') speakers.set(speaker, entity)
  }
  const storyStories = corpus.stories.filter((story) => !story.pending && story.lines.some((line) => speakers.has(line.speaker)))

  // 档案：档案资料一~四、晋升记录这类有内容的段落
  const recordRows = []
  for (const [id, record] of corpus.records) {
    const entity = corpus.byId.get(id)
    if (!entity) continue
    const sections = record.sections.filter((section) => /^(档案资料|晋升记录)/.test(section.title) && lengthOf(section.text) >= 40)
    if (sections.length) recordRows.push({ entity, sections })
  }

  // 年份：插件自带时间线，按年精度以上、可信度不低的事件
  const yearEvents = corpus.events.filter((event) => event.time?.year && event.confidence !== 'low' && event.confidence !== 'pending')
  const years = [...new Set(corpus.events.map((event) => event.time?.year).filter(Boolean))].sort((a, b) => a - b)

  // 势力：手写的人物卡里势力是国家的（组织、小队归属常有歧义，不出）；选项也只用国家名
  const nations = new Set(corpus.entities.filter((entity) => entity.type === 'nation').map((entity) => entity.name))
  const factionPeople = corpus.entities.filter((entity) => entity.type === 'person' && !entity.generated && nations.has(topFaction(entity.faction ?? '')))
  const factions = [...new Set(factionPeople.map((entity) => topFaction(entity.faction)))]

  const pools = { key, voiceOps, speakers, speakerNames: [...speakers.keys()], storyStories, recordRows, yearEvents, years, factionPeople, factions }
  cache.set(corpus, pools)
  return pools
}

const topFaction = (faction) => String(faction).split(/[-·/]/)[0].trim()

/** 现在能出哪几类题（缺原文的类型不出）。 */
export function quizTypesAvailable(corpus) {
  const pools = poolsOf(corpus)
  const out = []
  if (pools.voiceOps.length >= 4) out.push('voice')
  if (pools.storyStories.length && pools.speakers.size >= 4) out.push('story')
  if (pools.recordRows.length >= 4) out.push('record')
  if (pools.yearEvents.length >= 4 && pools.years.length >= 4) out.push('year')
  if (pools.factionPeople.length >= 4 && pools.factions.length >= 4) out.push('faction')
  return out
}

const MAKERS = {
  voice(rand, pools) {
    const op = pick(rand, pools.voiceOps)
    const voice = pick(rand, op.lines)
    const similar = pools.voiceOps.filter((row) => row.profession === op.profession || (op.faction && row.faction === op.faction)).map((row) => row.name)
    return question(rand, {
      type: 'voice',
      prompt: '这句语音是哪位干员说的？',
      quote: maskNames(voice.text, op.names),
      explain: `${op.name} · ${voice.title}`,
      ref: op.entityId,
      original: true,
    }, op.name, distractors(rand, op.name, similar, pools.voiceOps.map((row) => row.name)))
  },
  story(rand, pools) {
    for (let tries = 0; tries < 20; tries++) {
      const story = pick(rand, pools.storyStories)
      const candidates = story.lines
        .map((line, index) => ({ line, index }))
        .filter(({ line }) => pools.speakers.has(line.speaker) && lengthOf(line.text) >= 14 && lengthOf(line.text) <= 90)
      if (!candidates.length) continue
      const { line, index } = pick(rand, candidates)
      const entity = pools.speakers.get(line.speaker)
      const inStory = [...new Set(story.lines.map((row) => row.speaker).filter((name) => pools.speakers.has(name)))]
      const prev = story.lines[index - 1]
      return question(rand, {
        type: 'story',
        prompt: '剧情里这句是谁说的？',
        quote: maskNames(line.text, [line.speaker, entity.name, ...entity.aliases]),
        context: prev ? `上一句 · ${prev.speaker}：${oneLine(maskNames(prev.text, [line.speaker, entity.name, ...entity.aliases]), 60)}` : '',
        explain: `${line.speaker} · ${story.title}${story.chapter && !story.title.includes(story.chapter) ? `（${story.chapter}）` : ''} 第${index + 1}句`,
        ref: `${story.id}#${index + 1}`,
        original: true,
      }, line.speaker, distractors(rand, line.speaker, inStory, pools.speakerNames))
    }
    return null
  },
  record(rand, pools) {
    const row = pick(rand, pools.recordRows)
    const section = pick(rand, row.sections)
    const op = row.entity
    const text = maskNames(section.text.replace(/\s+/g, ' '), [op.name, ...op.aliases])
    const chars = [...text]
    const quote = chars.length > 140 ? `${chars.slice(0, 140).join('')}…` : text
    const similar = pools.recordRows.filter((other) => other.entity.faction && other.entity.faction === op.faction).map((other) => other.entity.name)
    return question(rand, {
      type: 'record',
      prompt: '这段干员档案写的是谁？',
      quote,
      explain: `${op.name} · ${section.title}`,
      ref: op.id,
      original: true,
    }, op.name, distractors(rand, op.name, similar, pools.recordRows.map((other) => other.entity.name)))
  },
  year(rand, pools) {
    const event = pick(rand, pools.yearEvents)
    const year = event.time.year
    const near = pools.years.filter((y) => y !== year && Math.abs(y - year) <= 6)
    const wrong = distractors(rand, year, near, [year - 2, year - 1, year + 1, year + 2, ...pools.years])
    const circa = event.time.precision === 'circa'
    return question(rand, {
      type: 'year',
      prompt: `「${event.title}」发生在泰拉历哪一年？${circa ? '（年表上是约数）' : ''}`,
      quote: '',
      explain: `${circa ? '约' : ''}${year} 年${event.time.month ? ` ${event.time.month} 月` : ''}${event.chapter ? ` · ${event.chapter}` : ''}`,
      ref: event.id,
      original: false,
    }, year, wrong)
  },
  faction(rand, pools) {
    const entity = pick(rand, pools.factionPeople)
    const answer = topFaction(entity.faction)
    return question(rand, {
      type: 'faction',
      prompt: `「${entity.name}」是哪国人，或者主要在哪国活动？`,
      quote: '',
      explain: `${entity.name}：${entity.faction}${entity.summary ? `。${oneLine(entity.summary, 60)}` : ''}`,
      ref: entity.id,
      original: false,
    }, answer, distractors(rand, answer, [], pools.factions))
  },
}

/**
 * 出一套题。types 不给就用能出的全部类型轮着出；seed 一样题就一样（可以拿来跟朋友比分）。
 * 返回 { seed, types, questions: [{ type, prompt, quote, context?, options, answer, explain, ref, original }] }。
 */
export function makeQuiz(corpus, { count = 10, types, seed } = {}) {
  const available = quizTypesAvailable(corpus)
  const wanted = (Array.isArray(types) && types.length ? types : available).filter((type) => available.includes(type))
  const actualSeed = seed == null || seed === '' ? String(Date.now()) : String(seed)
  if (!wanted.length) return { seed: actualSeed, types: [], questions: [], missing: Array.isArray(types) ? types.filter((type) => !available.includes(type)) : [] }
  const rand = seededRandom(actualSeed)
  const pools = poolsOf(corpus)
  const total = Math.max(1, Math.min(Number(count) || 10, 100))
  const questions = []
  const seen = new Set()
  for (let i = 0; questions.length < total && i < total * 6; i++) {
    const type = wanted[i % wanted.length]
    const q = MAKERS[type](rand, pools)
    if (!q || q.options.length < 2) continue
    const key = `${q.type}:${q.quote || q.prompt}`
    if (seen.has(key)) continue
    seen.add(key)
    questions.push(q)
  }
  return { seed: actualSeed, types: wanted, questions: shuffle(rand, questions) }
}

export const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']

/** 一道题的纯文字版（命令行、群机器人用）。 */
export function quizText(q, n = 0) {
  const lines = [`${n ? `第 ${n} 题 · ` : ''}${q.prompt}`]
  if (q.context) lines.push(q.context)
  if (q.quote) lines.push(`「${q.quote}」`)
  q.options.forEach((option, index) => lines.push(`  ${OPTION_LETTERS[index]}. ${option}`))
  return lines.join('\n')
}
