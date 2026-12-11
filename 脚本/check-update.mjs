#!/usr/bin/env node
// 新活动追更：查游戏数据有没有更新，有就把新剧情拉进库、刷新干员/敌人数据，出一份「本期新增人物和事件」摘要。
// 适合挂到 Windows 任务计划程序 / cron 每天跑一次。
// 用法：node 脚本/check-update.mjs [--state ~/.dsh/ark-lore（默认读 ARK_LORE_STATE）] [--data 数据目录] [--force] [--no-sync] [--limit 200]
// --force：版本号没变也重新比一遍；--no-sync：只出摘要，不拉剧情。
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { loadCorpus } from '../源码/load.js'
import { checkUpdates } from '../源码/updates.js'

const args = process.argv.slice(2)
if (args.includes('-h') || args.includes('--help')) {
  console.log('用法：ark-lore-update [--state ~/.dsh/ark-lore] [--data 数据目录] [--force] [--no-sync] [--limit 200]\n查游戏数据有没有更新，有就拉新剧情、刷新干员和敌人数据，出一份本期新增摘要。\n不给 --state 时用环境变量 ARK_LORE_STATE，再没有就是 ~/.dsh/ark-lore。')
  process.exit(0)
}
const option = (name) => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}
const expandHome = (value) => resolve(String(value).replace(/^~(?=$|[\\/])/, homedir()))

const dataDir = option('--data') ? expandHome(option('--data')) : fileURLToPath(new URL('../数据/', import.meta.url))
const stateValue = option('--state') ?? process.env.ARK_LORE_STATE
const stateDir = stateValue ? expandHome(stateValue) : join(homedir(), '.dsh', 'ark-lore')

const corpus = loadCorpus(dataDir, { stateDir })
try {
  const result = await checkUpdates({
    corpus,
    stateDir,
    force: args.includes('--force'),
    sync: !args.includes('--no-sync'),
    storyLimit: Number(option('--limit')) || 500,
  })
  console.log(result.text)
  if (result.file) console.log(`摘要存在：${result.file}`)
} catch (error) {
  console.error(`追更失败：${error.message}`)
  process.exitCode = 1
}
