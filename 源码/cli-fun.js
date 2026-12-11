// 命令行里的三个玩法：persona（角色扮演人设卡）、quiz（剧情问答）、daily（每日一档）。
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

import { dailyGroupText, dailyKindsAvailable, dailyPick, dailySvg, dailyXhsText, DAILY_KINDS } from './daily.js'
import { buildPersona, personaCandidates, personaMarkdown, personaPrompt, personaTavern } from './persona.js'
import { makeQuiz, OPTION_LETTERS, QUIZ_TYPES, quizText, quizTypesAvailable } from './quiz.js'

export const FUN_COMMANDS = new Set(['persona', 'quiz', 'daily'])

export const FUN_HELP = `玩法
  persona <名字>                 角色扮演人设卡：口吻、自称、怎么叫博士、口癖、关系、台词样本
      --format md|prompt|tavern|json
                                 md 给人看（默认）；prompt 是直接贴给 AI 的扮演指令；
                                 tavern 是酒馆（SillyTavern 等）能导入的角色卡
      --out <文件>                 写进文件，不打到屏幕
      --all [目录]                 有语音或档案的人全做一遍，默认 ./ark-lore-persona
  quiz [题数]                    剧情问答：猜台词、猜档案、泰拉历年份、势力，默认 10 题
      --type voice,story,record,year,faction
                                 只出这几类，逗号隔开
      --seed <任意字>              同一个种子出同一套题，好跟朋友比分
      --json                       只输出题目 JSON（给群机器人用），不进答题
  daily                          每日一档：按日期挑一段冷门档案/语音/台词/设定
      --date YYYY-MM-DD            哪天，默认今天
      --kind auto|record|voice|line|lore
      --days <n>                   从那天起连出 n 天
      --format group|xhs|json      屏幕上打哪种，默认 group（发群）；xhs 是小红书笔记
      --out <目录>                 每天写 群.txt、小红书.txt、卡片.svg 三个文件
  人设卡和档案/语音/台词类的每日一档、问答题会摘游戏原文，只在本机生成，自己用，别公开发布。`

export const FUN_VALUE_OPTIONS = ['--type', '--seed', '--date', '--days', '--out']
export const FUN_FLAG_OPTIONS = ['--all']

const PERSONA_FORMATS = ['md', 'prompt', 'tavern', 'json']
const DAILY_FORMATS = ['group', 'xhs', 'json']
const safeName = (name) => String(name).replace(/[\\/:*?"<>|\s]+/g, '_')

function personaOutput(p, format, version) {
  if (format === 'prompt') return { text: personaPrompt(p), ext: 'txt' }
  if (format === 'tavern') return { text: JSON.stringify(personaTavern(p, { version }), null, 2), ext: 'json' }
  if (format === 'json') return { text: JSON.stringify(p, null, 2), ext: 'json' }
  return { text: personaMarkdown(p), ext: 'md' }
}

function missingText(corpus) {
  const missing = []
  if (!corpus.voices.size) missing.push('语音')
  if (!corpus.records.size) missing.push('档案')
  if (corpus.stories.every((story) => story.pending)) missing.push('剧情台词')
  return missing
}

async function runPersona(rest, options, { corpus, out, err, version, expandHome }) {
  const format = options.format ?? 'md'
  if (!PERSONA_FORMATS.includes(format)) {
    err(`--format 只能是 ${PERSONA_FORMATS.join('、')}，不认识「${format}」`)
    return 2
  }
  const missing = missingText(corpus)
  if (missing.length === 3) {
    err('本机还没下载原文，人设卡没材料可用。先跑：ark-lore fetch')
    return 1
  }
  if (missing.length) err(`提醒：本机还缺 ${missing.join('、')}，人设卡会不全（ark-lore fetch 补上）。`)

  if (options.all) {
    const dir = expandHome(rest[0] ?? 'ark-lore-persona')
    mkdirSync(dir, { recursive: true })
    let done = 0
    for (const entity of personaCandidates(corpus)) {
      const p = buildPersona(corpus, entity.id)
      if (!p.ok) continue
      const { text, ext } = personaOutput(p, format, version)
      writeFileSync(join(dir, `${safeName(p.name)}.${ext}`), text)
      done++
    }
    out(`做好 ${done} 张人设卡，在 ${dir}`)
    out('里面摘了游戏原文，只给自己用，别公开发布。')
    return done ? 0 : 1
  }

  const name = rest.join(' ').trim()
  if (!name) {
    err('给谁做人设卡？例：ark-lore persona 能天使')
    return 2
  }
  const p = buildPersona(corpus, name)
  if (!p.ok) {
    err(p.reason)
    return 1
  }
  const { text } = personaOutput(p, format, version)
  if (options.out) {
    const file = expandHome(options.out)
    writeFileSync(file, text)
    out(`${p.name} 的人设卡写到 ${file}（含游戏原文摘录，只给自己用）`)
  } else {
    out(text)
  }
  return 0
}

function readLines(input) {
  const rl = createInterface({ input, terminal: false })
  const queue = []
  const waiting = []
  let closed = false
  rl.on('line', (line) => (waiting.length ? waiting.shift()(line) : queue.push(line)))
  rl.on('close', () => {
    closed = true
    while (waiting.length) waiting.shift()(null)
  })
  return {
    next: () => (queue.length ? Promise.resolve(queue.shift()) : closed ? Promise.resolve(null) : new Promise((resolve) => waiting.push(resolve))),
    close: () => rl.close(),
  }
}

async function runQuiz(rest, options, { corpus, out, err, input }) {
  const types = options.type ? String(options.type).split(/[,，\s]+/).filter(Boolean) : undefined
  const unknown = (types ?? []).filter((type) => !QUIZ_TYPES[type])
  if (unknown.length) {
    err(`--type 只能是 ${Object.keys(QUIZ_TYPES).join('、')}，不认识「${unknown.join('、')}」`)
    return 2
  }
  const available = quizTypesAvailable(corpus)
  const quiz = makeQuiz(corpus, { count: Number(rest[0]) || 10, types, seed: options.seed })
  if (!quiz.questions.length) {
    err(`出不了题：${types ? `${types.join('、')} 这几类` : '这几类'}要先下载原文（ark-lore fetch）。现在能出：${available.join('、') || '无'}`)
    return 1
  }
  if (options.json) {
    out(JSON.stringify(quiz, null, 2))
    return 0
  }
  const skipped = Object.keys(QUIZ_TYPES).filter((type) => !available.includes(type))
  out(`剧情问答 · ${quiz.questions.length} 题 · 种子 ${quiz.seed}（--seed ${quiz.seed} 可以重出这一套）`)
  if (skipped.length && !types) out(`没下载原文，${skipped.map((type) => QUIZ_TYPES[type].split('：')[0]).join('、')} 先不出（ark-lore fetch 后就有）。`)
  out('输入字母作答，回车跳过，q 退出。\n')
  const reader = readLines(input)
  let score = 0
  let answered = 0
  try {
    for (const [index, q] of quiz.questions.entries()) {
      out(quizText(q, index + 1))
      const raw = await reader.next()
      if (raw == null || /^q(uit)?$/i.test(raw.trim())) break
      const pick = OPTION_LETTERS.indexOf(raw.trim().toUpperCase())
      answered++
      if (pick === q.answer) {
        score++
        out(`  对！${q.explain}\n`)
      } else {
        out(`  ${pick === -1 ? '跳过' : '不对'}，答案是 ${OPTION_LETTERS[q.answer]}. ${q.options[q.answer]} —— ${q.explain}\n`)
      }
    }
  } finally {
    reader.close()
  }
  out(`得分 ${score} / ${answered}${answered === quiz.questions.length && score === answered ? '，全对，泰拉通。' : ''}`)
  return 0
}

async function runDaily(rest, options, { corpus, out, err, expandHome }) {
  const kind = options.kind ?? 'auto'
  if (kind !== 'auto' && !DAILY_KINDS[kind]) {
    err(`--kind 只能是 auto、${Object.keys(DAILY_KINDS).join('、')}，不认识「${kind}」`)
    return 2
  }
  const format = options.format ?? 'group'
  if (!DAILY_FORMATS.includes(format)) {
    err(`--format 只能是 ${DAILY_FORMATS.join('、')}，不认识「${format}」`)
    return 2
  }
  if (options.date && !/^\d{4}-\d{2}-\d{2}$/.test(options.date)) {
    err('--date 要写成 2026-12-11 这样')
    return 2
  }
  const available = dailyKindsAvailable(corpus)
  if (kind !== 'auto' && !available.includes(kind)) {
    err(`「${DAILY_KINDS[kind]}」要先下载原文（ark-lore fetch）。现在能出：${available.map((k) => DAILY_KINDS[k]).join('、') || '无'}`)
    return 1
  }
  const days = Math.max(1, Math.min(Number(options.days) || 1, 366))
  const start = options.date ? new Date(`${options.date}T12:00:00`) : new Date()
  const items = []
  for (let i = 0; i < days; i++) {
    const day = new Date(start)
    day.setDate(start.getDate() + i)
    const item = dailyPick(corpus, { date: day, kind })
    if (item) items.push(item)
  }
  if (!items.length) {
    err('没有能推的内容。')
    return 1
  }
  if (options.out) {
    const dir = expandHome(options.out)
    for (const item of items) {
      const sub = join(dir, item.date)
      mkdirSync(sub, { recursive: true })
      writeFileSync(join(sub, '群.txt'), `${dailyGroupText(item)}\n`)
      writeFileSync(join(sub, '小红书.txt'), `${dailyXhsText(item)}\n`)
      writeFileSync(join(sub, '卡片.svg'), dailySvg(item))
    }
    out(`写好 ${items.length} 天，在 ${dir}（每天一个文件夹：群.txt、小红书.txt、卡片.svg）`)
    out('只生成，不会自动发出去。卡片.svg 用浏览器打开就能看、截图或另存。')
    if (items.some((item) => item.original)) out('里面有游戏原文，发出去请注明出处、别商用。')
    return 0
  }
  if (format === 'json') out(JSON.stringify(days === 1 ? items[0] : items, null, 2))
  else out(items.map(format === 'xhs' ? dailyXhsText : dailyGroupText).join('\n\n————————\n\n'))
  return 0
}

export async function runFun(command, rest, options, ctx) {
  if (command === 'persona') return runPersona(rest, options, ctx)
  if (command === 'quiz') return runQuiz(rest, options, ctx)
  return runDaily(rest, options, ctx)
}
