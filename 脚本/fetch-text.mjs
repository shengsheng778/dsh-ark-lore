#!/usr/bin/env node
// 一次把剧情和干员档案原文全拉下来，不受工具调用超时限制。
// 用法：node 脚本/fetch-text.mjs [--state ~/.dsh/ark-lore] [--data 数据目录] [--refresh]
// --refresh：重新下载技能/语音/敌人数据（游戏更新后用）。
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { downloadGameData, downloadText } from '../源码/fulltext.js'
import { loadCorpus } from '../源码/load.js'

const args = process.argv.slice(2)
const option = (name) => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}
const expandHome = (value) => resolve(String(value).replace(/^~(?=$|[\\/])/, homedir()))

const dataDir = option('--data') ? expandHome(option('--data')) : fileURLToPath(new URL('../数据/', import.meta.url))
const stateDir = option('--state') ? expandHome(option('--state')) : join(homedir(), '.dsh', 'ark-lore')

const corpus = loadCorpus(dataDir, { stateDir })
const before = corpus.stats()
console.log(`原文存到：${stateDir}`)
if (args.includes('--refresh')) {
  console.log('重新下载技能/语音/敌人数据…')
  const fresh = await downloadGameData({ corpus, stateDir, parts: ['operators', 'voices', 'enemies'] })
  for (const line of fresh.done) console.log(`  ${line}`)
  for (const line of fresh.failed) console.log(`  失败：${line}`)
  if (fresh.failed.length) process.exitCode = 1
}
const pendingData = corpus.gamedataMissing.length
console.log(`待下载：剧情 ${before.storiesPending} 段，干员档案 ${before.recordsPending} 份${pendingData ? `，技能/语音/敌人数据 ${pendingData} 份` : ''}`)
if (!before.storiesPending && !before.recordsPending && !pendingData) process.exit(process.exitCode ?? 0)

let last = 0
const result = await downloadText({
  corpus,
  stateDir,
  onProgress: (done, total) => {
    if (done - last >= 100 || done === total) {
      last = done
      console.log(`  剧情 ${done}/${total}`)
    }
  },
})
console.log(`下载完成：剧情 ${result.stories} 段，干员档案 ${result.records} 份。`)
if (result.gamedata.length) console.log(`游戏数据：${result.gamedata.join('，')}`)
if (result.failed.length) {
  console.log(`失败 ${result.failed.length} 条：`)
  for (const line of result.failed.slice(0, 20)) console.log(`  ${line}`)
  process.exitCode = 1
}
