#!/usr/bin/env node
// 给 数据/text-index.json 里每段剧情标上 order：按游戏里的上线先后（篇章开放时间）和篇章内顺序（storySort）排。
// 考据对照的「最早出现」「登场前就被提到」靠它；没有 order 时退回文件顺序，主线 R8/M8/JT8 会排乱。
// 用法：node 脚本/story-order.mjs [--table 本地 story_review_table.json]
// 不加 --table 时从 Kengxxiao/ArknightsGameData 下载（要联网）。只改 order 字段，其它内容和排版不动。
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const indexFile = fileURLToPath(new URL('../数据/text-index.json', import.meta.url))
const args = process.argv.slice(2)
const tableAt = args.indexOf('--table')

async function loadTable() {
  if (tableAt >= 0) return JSON.parse(readFileSync(args[tableAt + 1], 'utf8'))
  const url = 'https://raw.githubusercontent.com/Kengxxiao/ArknightsGameData/master/zh_CN/gamedata/excel/story_review_table.json'
  const response = await fetch(url)
  if (!response.ok) throw new Error(`下载失败：${response.status} ${url}`)
  return response.json()
}

const table = await loadTable()
// 主线前几章在表里的开放时间是同一个补录时间（2020-06-01），不是真上线时间。
// 这几章本来就是最早的那批剧情，当作 0 排在最前，章内按章号。
const mainTimes = new Map()
for (const entry of Object.values(table)) {
  if (entry?.entryType !== 'MAINLINE') continue
  mainTimes.set(entry.startShowTime, (mainTimes.get(entry.startShowTime) ?? 0) + 1)
}
const backfilled = new Set([...mainTimes].filter(([, count]) => count >= 3).map(([time]) => time))
const rows = []
for (const entry of Object.values(table)) {
  // 主线、活动的开放时间都在 startShowTime；没有的（-1）放到最后
  let shown = Number(entry?.startShowTime) > 0 ? Number(entry.startShowTime) : Number.MAX_SAFE_INTEGER
  if (entry?.entryType === 'MAINLINE' && backfilled.has(entry.startShowTime)) shown = 0
  for (const info of entry?.infoUnlockDatas ?? []) {
    const txt = String(info?.storyTxt ?? '').trim()
    if (!txt) continue
    rows.push({ key: `story.${txt.replaceAll('/', '.')}`, shown, chapter: String(entry.id), sort: Number(info.storySort) || 0 })
  }
}
// 主线各章按章号排（main_0 … main_15），开放时间相同的活动按 id 排，保证结果稳定
const mainNo = (id) => (/^main_(\d+)$/.exec(id) ? Number(RegExp.$1) : -1)
rows.sort((a, b) => a.shown - b.shown || mainNo(a.chapter) - mainNo(b.chapter) || a.chapter.localeCompare(b.chapter) || a.sort - b.sort)
const orderOf = new Map()
rows.forEach((row, index) => {
  if (!orderOf.has(row.key)) orderOf.set(row.key, index + 1)
})

const source = readFileSync(indexFile, 'utf8')
let hit = 0
let miss = 0
const out = source.replace(/^(\s*\{"id": "(story\.[^"]+)".*?)(, "order": \d+)?\}(,?)$/gm, (_all, head, id, _old, comma) => {
  const order = orderOf.get(id)
  if (!order) {
    miss++
    return `${head}}${comma}`
  }
  hit++
  return `${head}, "order": ${order}}${comma}`
})
writeFileSync(indexFile, out)
console.log(`标好 ${hit} 段剧情的顺序，${miss} 段在游戏表里没找到（考据时排在最后）。`)
