#!/usr/bin/env node
// 从游戏数据重新生成 数据/导入/operators.json。
// 用法：node 脚本/import-operators.mjs <游戏数据 excel 目录> [--out 文件]
// 目录里要有 character_table.json 和 handbook_team_table.json（ArknightsGameData zh_CN/gamedata/excel）。
// 势力取最具体的一层：小队 > 组织 > 国家；组织或小队和国家不同时，正文写成「所属：企鹅物流（炎-龙门）」。
// 已经在势力文件里手写的干员（text-index.json 的 charIds）不再导入。
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
const excel = args.find((arg) => !arg.startsWith('--'))
if (!excel) {
  console.error('用法：node 脚本/import-operators.mjs <游戏数据 excel 目录> [--out 文件]')
  process.exit(2)
}
const outIndex = args.indexOf('--out')
const dataDir = fileURLToPath(new URL('../数据/', import.meta.url))
const out = outIndex >= 0 ? args[outIndex + 1] : join(dataDir, '导入', 'operators.json')

const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const chars = read(join(excel, 'character_table.json'))
const teams = read(join(excel, 'handbook_team_table.json'))
const textIndex = read(join(dataDir, 'text-index.json'))

const HANDWRITTEN = new Set(Object.values(textIndex.charIds ?? {}))
const PROFESSION = { PIONEER: '先锋', WARRIOR: '近卫', TANK: '重装', SNIPER: '狙击', CASTER: '术师', MEDIC: '医疗', SUPPORT: '辅助', SPECIAL: '特种' }

const power = (id) => (id ? teams[id]?.powerName ?? id : '')

function entityOf(charId, c) {
  const nation = power(c.nationId)
  const faction = power(c.teamId) || power(c.groupId) || nation || '泰拉'
  const belong = faction === '泰拉' ? '未知' : nation && nation !== faction && !faction.startsWith(`${nation}-`) ? `${faction}（${nation}）` : faction
  const profession = PROFESSION[c.profession] ?? c.profession
  const rarity = Number(String(c.rarity).replace('TIER_', ''))
  const tags = [...(c.tagList ?? []), profession].map((tag) => String(tag).trim()).filter(Boolean)
  return {
    id: `op.${charId}`,
    type: 'person',
    name: c.name,
    aliases: c.appellation && c.appellation !== c.name ? [c.appellation] : [],
    faction,
    summary: String(c.itemUsage ?? '').trim(),
    body: `所属：${belong}。职业：${profession}。稀有度：${rarity}星。标签：${tags.join('、')}。${String(c.itemDesc ?? '').trim()}`,
    tags,
    knowledge: 'public',
    confidence: 'high',
    source: '游戏数据 character_table',
    asOf: '1099',
    background: true,
  }
}

const obtainable = Object.entries(chars).filter(([id, c]) =>
  id.startsWith('char_') && !c.isNotObtainable && PROFESSION[c.profession])

// 保持原文件顺序，新干员接在后面，方便看 diff
let previous = []
try { previous = read(out).entities ?? [] } catch { /* 第一次生成 */ }
const order = new Map(previous.map((entity, index) => [entity.id, index]))
const rows = obtainable
  .filter(([id]) => !HANDWRITTEN.has(id))
  .map(([id, c]) => entityOf(id, c))
  .sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity))

writeFileSync(out, `${JSON.stringify({ entities: rows }, null, 2)}\n`)
const added = rows.filter((row) => !order.has(row.id)).map((row) => row.name)
console.log(`游戏里可获得 ${obtainable.length} 名，手写 ${obtainable.length - rows.length} 名，导入 ${rows.length} 名${added.length ? `（新增：${added.join('、')}）` : ''}`)
