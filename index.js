import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { loadCorpus } from './源码/load.js'
import { createLangTool } from './源码/lang.js'
import { createLiveTools } from './源码/live.js'
import { autoCheck } from './源码/updates.js'
import { loadSkill } from './源码/skill.js'
import { createTools } from './源码/tools.js'

export const name = 'ark-lore'
export const inject = ['tools', 'skills']

const expandHome = (value) => resolve(String(value).replace(/^~(?=$|[\\/])/, homedir()))

// 老版本把 corrections.json / dynamic.json 写在数据目录里；新位置还没有时搬一份过去（原文件不删）
function hasContent(file) {
  try {
    const doc = JSON.parse(readFileSync(file, 'utf8'))
    return Object.values(doc ?? {}).some((value) => (Array.isArray(value) ? value.length : value && typeof value === 'object'))
  } catch {
    return false
  }
}

export function migrateState(dataDir, stateDir, logger) {
  if (resolve(dataDir) === resolve(stateDir)) return []
  const moved = []
  for (const name of ['corrections.json', 'dynamic.json']) {
    const from = join(dataDir, name)
    const to = join(stateDir, name)
    if (existsSync(to) || !existsSync(from) || !hasContent(from)) continue
    try {
      mkdirSync(stateDir, { recursive: true })
      copyFileSync(from, to)
      moved.push(name)
    } catch (error) {
      logger?.warn?.(`[ark-lore] 没能把 ${name} 搬到 ${stateDir}：${error.message}`)
    }
  }
  if (moved.length) logger?.info?.(`[ark-lore] 已把 ${moved.join('、')} 搬到 ${stateDir}`)
  return moved
}

/**
 * 不依赖 DSH 的核心：加载数据、建好七个工具。DSH 插件入口和 MCP 入口都用它。
 * 返回的工具是 { name, description, parameters, execute(args) → { text } }。
 */
export function createArkLore(config = {}, logger) {
  const dataDir = config.dataDir
    ? expandHome(config.dataDir)
    : fileURLToPath(new URL('./数据/', import.meta.url))

  // 修正、新梗、新剧情存在插件目录外，插件更新不会冲掉
  const stateDir = config.stateDir ? expandHome(config.stateDir) : join(homedir(), '.dsh', 'ark-lore')
  migrateState(dataDir, stateDir, logger)

  const corpus = loadCorpus(dataDir, { stateDir })
  const tools = [...createTools(corpus, config), createLangTool(corpus, stateDir), ...createLiveTools(corpus, stateDir, config)]
  // autoUpdate：启动时距上次检查超过一天，就在后台查一次游戏数据更新、拉新剧情、写摘要
  const updating = config.autoUpdate ? autoCheck({ corpus, stateDir, logger, hours: Number(config.autoUpdateHours) || 20 }) : null
  return { corpus, tools, dataDir, stateDir, updating }
}

export function apply(ctx, config = {}) {
  const { corpus, tools } = createArkLore(config, ctx.logger)
  const disposers = []

  for (const definition of tools) {
    disposers.push(ctx.tools.register(definition))
  }

  const skill = loadSkill()
  disposers.push(ctx.skills.register({
    name: skill.name,
    description: skill.description,
    source: 'bundled',
    provider: 'dsh-ark-lore',
    content: skill.content,
    resourceBase: { kind: 'directory', path: skill.directory },
  }))

  const stats = corpus.stats()
  ctx.logger?.info?.(`[ark-lore] loaded ${stats.entities} entities / ${stats.events} events / ${stats.stories} stories`)

  return () => {
    for (const dispose of disposers.reverse()) {
      try {
        dispose?.()
      } catch {
        // unloading is best-effort
      }
    }
  }
}
