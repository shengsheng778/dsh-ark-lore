// 剧情和干员档案原文不在仓库里。要跑依赖原文的测试，先下载：
//   node 脚本/fetch-text.mjs --state <目录>
// 再用 ARK_LORE_STATE=<目录> 跑测试。CI 会先下载，并设 ARK_LORE_REQUIRE_TEXT=1，原文缺了直接算失败。
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { loadCorpus } from '../源码/load.js'

export const dataDir = fileURLToPath(new URL('../数据/', import.meta.url))
export const stateDir = process.env.ARK_LORE_STATE || join(homedir(), '.dsh', 'ark-lore')
export const corpus = loadCorpus(dataDir, { stateDir })

const stats = corpus.stats()
export const hasText = stats.storiesPending === 0 && stats.recordsPending === 0 && stats.gamedataPending === 0
if (process.env.ARK_LORE_REQUIRE_TEXT && !hasText) {
  throw new Error(`原文没下载全：还差剧情 ${stats.storiesPending} 段、档案 ${stats.recordsPending} 份、技能/语音/敌人数据 ${stats.gamedataPending} 份（${stateDir}）`)
}

/** 依赖原文的测试用这个选项：原文没下载就跳过并说明原因。 */
export const needText = { skip: hasText ? false : `原文没下载，先跑 node 脚本/fetch-text.mjs --state ${stateDir}` }
