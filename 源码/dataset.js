import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// 把加载好的 Corpus 变成干净的纯数据。命令行导出和网页版都用它。
// 剧情台词、干员档案、技能/语音/敌人这些游戏数据不随插件分发：默认只导出目录（标题、章节），
// withText=true 才把本机已下载的带上，那份只能自己用，别再往外发。

const clean = (row, drop = []) => {
  const out = {}
  for (const [key, value] of Object.entries(row)) {
    if (!drop.includes(key)) out[key] = value
  }
  return out
}

/**
 * 返回 { meta, canon, entities, events, memes, stories, records, recordIds, chapters }，withText 时另有 gamedata。
 * 这份结构可以原样喂回 new Corpus(...)（网页版就是这么用的）。
 */
export function snapshot(corpus, { withText = false, version = '' } = {}) {
  const stats = corpus.stats()
  const stories = corpus.stories.map((story) => {
    const row = clean(story, ['lines', 'pending'])
    row.lineCount = story.lines.length
    if (withText && !story.pending) row.lines = story.lines.map((line) => ({ ...line }))
    else row.pending = true
    return row
  })
  const records = {}
  if (withText) {
    for (const [id, record] of corpus.records) {
      records[id] = { ...record, sections: record.sections.map((section) => ({ ...section })) }
    }
  }
  return {
    meta: {
      name: 'dsh-ark-lore',
      version,
      dataVersion: stats.dataVersion,
      schemaVersion: stats.schemaVersion,
      withText: Boolean(withText),
      counts: {
        entities: stats.entities,
        events: stats.events,
        memes: stats.memes,
        stories: stats.stories,
        records: withText ? corpus.records.size : 0,
        operators: withText ? corpus.operators?.size ?? 0 : 0,
        voices: withText ? corpus.voices?.size ?? 0 : 0,
        enemies: withText ? corpus.enemies?.length ?? 0 : 0,
      },
      note: withText
        ? '含本机下载的游戏数据（剧情台词、干员档案、技能、语音、敌人），只供自己使用，不要公开发布。'
        : '只含插件自带内容和剧情目录；剧情台词、干员档案、技能、语音、敌人这些游戏数据不在里面。',
    },
    canon: corpus.canon,
    // 按下载的游戏数据自动补的干员卡不算自带内容；带原文时 Corpus 会按 gamedata 重新补出来
    entities: corpus.entities.filter((row) => !row.generated).map((row) => clean(row)),
    events: corpus.events.map((row) => clean(row, ['index'])),
    memes: corpus.memes.map((row) => clean(row)),
    stories,
    records,
    // 有剧情原文时 hasRecords 才有意义：哪些实体有档案可读
    recordIds: [...new Set([...corpus.records.keys(), ...corpus.pendingRecords])].sort(),
    // 手写干员条目 id → 游戏 charId（网页拿它取头像、对技能语音）
    charIds: corpus.recordCharIds ?? {},
    chapters: corpus.chapterAliases,
    ...(withText ? { gamedata: gamedataOf(corpus) } : {}),
  }
}

/** 本机下载的技能/语音/敌人数据（没下载就是空的）。 */
function gamedataOf(corpus) {
  return {
    operators: Object.fromEntries(corpus.operators ?? []),
    voices: Object.fromEntries(corpus.voices ?? []),
    enemies: [...(corpus.enemies ?? [])],
  }
}

// ---------- 表格 ----------

const timeText = (time) => {
  if (!time?.year) return ''
  const pad = (n) => String(n).padStart(2, '0')
  const base = time.day ? `${time.year}-${pad(time.month)}-${pad(time.day)}` : time.month ? `${time.year}-${pad(time.month)}` : `${time.year}`
  return time.precision === 'circa' ? `约${base}` : base
}

const cell = (value) => {
  const text = Array.isArray(value) ? value.join('|') : value == null ? '' : String(value)
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/** 对象数组 → CSV 文本（带 BOM，Excel 直接打开不乱码）。 */
export function toCsv(rows, columns) {
  const lines = [columns.join(',')]
  for (const row of rows) lines.push(columns.map((column) => cell(row[column])).join(','))
  return `﻿${lines.join('\r\n')}\r\n`
}

const TABLES = {
  entities: {
    columns: ['id', 'name', 'type', 'faction', 'aliases', 'summary', 'body', 'tags', 'knowledge', 'confidence', 'source', 'asOf', 'file'],
    rows: (data) => data.entities,
  },
  events: {
    columns: ['id', 'time', 'title', 'factions', 'entities', 'summary', 'body', 'chapter', 'confidence', 'source'],
    rows: (data) => data.events.map((row) => ({ ...row, time: timeText(row.time) })),
  },
  memes: {
    columns: ['id', 'term', 'aliases', 'kind', 'meaning', 'origin', 'usage', 'avoid', 'confidence', 'source', 'freshUntil'],
    rows: (data) => data.memes,
  },
  stories: {
    columns: ['id', 'title', 'chapter', 'aliases', 'lineCount', 'source'],
    rows: (data) => data.stories,
  },
}

/**
 * 导出到目录。format: json | csv | jsonl | all（默认 all）。
 * withText=true 时另外写 stories-text.jsonl、records.json（原文，仅自用）。
 * 返回写出的文件名列表。
 */
export function exportDataset(corpus, outDir, { format = 'all', withText = false, version = '' } = {}) {
  const formats = format === 'all' ? ['json', 'csv', 'jsonl'] : [format]
  for (const value of formats) {
    if (!['json', 'csv', 'jsonl'].includes(value)) throw new Error(`不认识的格式：${value}（可选 json、csv、jsonl、all）`)
  }
  const data = snapshot(corpus, { withText: false, version })
  const written = []
  const write = (name, content) => {
    writeFileSync(join(outDir, name), content)
    written.push(name)
  }
  mkdirSync(outDir, { recursive: true })

  if (formats.includes('json')) {
    write('ark-lore.json', `${JSON.stringify(data, null, 2)}\n`)
  }
  for (const [name, table] of Object.entries(TABLES)) {
    if (formats.includes('csv')) write(`${name}.csv`, toCsv(table.rows(data), table.columns))
    if (formats.includes('jsonl')) {
      write(`${name}.jsonl`, data[name].map((row) => JSON.stringify(row)).join('\n') + '\n')
    }
  }
  if (formats.includes('csv') || formats.includes('jsonl')) write('canon.md', `${data.canon}\n`)

  if (withText) {
    const full = snapshot(corpus, { withText: true, version })
    const downloaded = full.stories.filter((row) => row.lines)
    write('stories-text.jsonl', downloaded.map((row) => JSON.stringify({ id: row.id, title: row.title, chapter: row.chapter, lines: row.lines })).join('\n') + '\n')
    write('records.json', `${JSON.stringify(full.records, null, 2)}\n`)
    write('gamedata.json', `${JSON.stringify(full.gamedata, null, 2)}\n`)
    write('原文仅供自用.txt', '这个目录里的 stories-text.jsonl、records.json、gamedata.json 是从游戏数据下载的剧情台词、干员档案、技能、语音和敌人资料，版权归游戏方。\n只供自己查阅、分析，不要公开发布或再分发。\n')
  }

  write('README.txt', [
    `方舟记忆库数据导出${version ? ` · dsh-ark-lore ${version}` : ''}`,
    `实体 ${data.meta.counts.entities}，事件 ${data.meta.counts.events}，梗 ${data.meta.counts.memes}，剧情目录 ${data.meta.counts.stories} 段。`,
    data.meta.note,
    withText ? '另含本机已下载的游戏数据（stories-text.jsonl、records.json、gamedata.json），只供自用。' : '',
    '',
    '文件：',
    '  ark-lore.json     全部内容一个文件（可直接喂回 new Corpus()）',
    '  *.csv             表格，Excel 能直接打开；多值字段用 | 分隔',
    '  *.jsonl           一行一条，方便灌数据库或做向量库',
    '  canon.md          泰拉常识卡',
    '',
  ].filter((line, index, all) => line !== '' || all[index - 1] !== '').join('\n'))
  return written
}
