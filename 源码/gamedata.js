// 干员技能/天赋/模组、语音、敌人图鉴：都从游戏数据表里抽出精简版，
// 和剧情原文一样装好后下载，存在 stateDir/text/ 下，不随包分发。

export const GAMEDATA_TABLES = {
  character: 'excel/character_table.json',
  skill: 'excel/skill_table.json',
  uniequip: 'excel/uniequip_table.json',
  battleEquip: 'excel/battle_equip_table.json',
  charword: 'excel/charword_table.json',
  enemy: 'excel/enemy_handbook_table.json',
  patch: 'excel/char_patch_table.json',
}

export const PROFESSION_LABEL = {
  PIONEER: '先锋',
  WARRIOR: '近卫',
  TANK: '重装',
  SNIPER: '狙击',
  CASTER: '术师',
  MEDIC: '医疗',
  SUPPORT: '辅助',
  SPECIAL: '特种',
}

const SKILL_TYPE_LABEL = { PASSIVE: '被动', MANUAL: '手动触发', AUTO: '自动触发' }
const SP_TYPE_LABEL = {
  INCREASE_WITH_TIME: '自动回复',
  INCREASE_WHEN_ATTACK: '攻击回复',
  INCREASE_WHEN_TAKEN_DAMAGE: '受击回复',
  8: '被动',
}
const ATTRIBUTE_LABEL = {
  max_hp: '生命上限',
  atk: '攻击力',
  def: '防御力',
  magic_resistance: '法术抗性',
  attack_speed: '攻击速度',
  cost: '部署费用',
  respawn_time: '再部署时间',
  block_cnt: '阻挡数',
}
const LEVEL_LABEL = { NORMAL: '普通', ELITE: '精英', BOSS: '领袖' }
const DAMAGE_LABEL = { PHYSIC: '物理', MAGIC: '法术', NO_DAMAGE: '不攻击', HEAL: '治疗' }

/** 去掉 <@ba.vup>…</> 这类富文本标签，把字面的 \n 变成换行。 */
export function stripRich(text) {
  return String(text ?? '')
    .replace(/<[@$][^>]*>/g, '')
    .replace(/<\/>/g, '')
    .replace(/\\n/g, '\n')
    .trim()
}

function formatNumber(value, format) {
  if (format && format.includes('%')) {
    const percent = Math.round(value * 10000) / 100
    return `${percent}%`
  }
  if (format && /0\.0+/.test(format)) {
    const digits = format.split('.')[1].replace(/[^0]/g, '').length
    return value.toFixed(digits)
  }
  return String(Math.round(value * 100) / 100)
}

/**
 * 把描述模板里的 {key} / {key:0%} / {-key:0.0} 换成 blackboard 里的数值。
 * extra 里放 blackboard 之外能用的值（比如技能的 duration）。
 */
export function fillTemplate(text, blackboard = [], extra = {}) {
  const values = new Map()
  for (const [key, value] of Object.entries(extra)) values.set(key.toLowerCase(), value)
  for (const row of Array.isArray(blackboard) ? blackboard : []) {
    if (row?.key != null) values.set(String(row.key).toLowerCase(), row.valueStr ?? row.value)
  }
  const filled = String(text ?? '').replace(/\{(-?)([^{}:]+)(?::([^{}]+))?\}/g, (whole, minus, key, format) => {
    const value = values.get(key.trim().toLowerCase())
    if (value == null) return whole
    if (typeof value === 'string') return value
    return formatNumber(minus ? -value : value, format)
  })
  return stripRich(filled)
}

function rarityOf(raw) {
  if (typeof raw === 'number') return raw + 1
  const match = String(raw ?? '').match(/(\d)/)
  return match ? Number(match[1]) : 0
}

function lastCandidate(block) {
  const list = Array.isArray(block?.candidates) ? block.candidates : []
  return list[list.length - 1] ?? null
}

function skillLevel(level, label) {
  const sp = level?.spData ?? {}
  const duration = Number(level?.duration)
  return {
    label,
    name: String(level?.name ?? '').trim(),
    type: SKILL_TYPE_LABEL[level?.skillType] ?? '',
    spType: SP_TYPE_LABEL[sp.spType] ?? '',
    spCost: Number(sp.spCost) || 0,
    initSp: Number(sp.initSp) || 0,
    duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
    text: fillTemplate(level?.description, level?.blackboard, { duration }),
  }
}

function extractSkill(skillId, skillTable) {
  const skill = skillTable?.[skillId]
  const levels = Array.isArray(skill?.levels) ? skill.levels : []
  if (!levels.length) return null
  const picked = []
  if (levels.length >= 7) picked.push(skillLevel(levels[6], '7级'))
  if (levels.length >= 10) picked.push(skillLevel(levels[9], '专精3'))
  if (!picked.length) picked.push(skillLevel(levels[levels.length - 1], `${levels.length}级`))
  return { id: skillId, name: picked[picked.length - 1].name, levels: picked }
}

function extractModules(charId, uniequip, battleEquip) {
  const out = []
  const dict = uniequip?.equipDict ?? {}
  for (const equip of Object.values(dict)) {
    // 异格形态（比如阿米娅近卫）的模组挂在本体 charId 下，用 tmplId 区分
    if ((equip?.tmplId || equip?.charId) !== charId) continue
    if (String(equip.typeIcon ?? '').toLowerCase() === 'original') continue
    const stages = []
    for (const phase of battleEquip?.[equip.uniEquipId]?.phases ?? []) {
      const effects = []
      for (const part of phase?.parts ?? []) {
        const trait = part?.overrideTraitDataBundle?.candidates?.[0]
        if (trait) {
          const text = trait.overrideDescripton ?? trait.additionalDescription
          if (text) effects.push(`特性：${fillTemplate(text, trait.blackboard)}`)
        }
        const talent = part?.addOrOverrideTalentDataBundle?.candidates?.[0]
        if (talent) {
          const text = talent.upgradeDescription ?? talent.description
          if (text) effects.push(`天赋${talent.name ? `「${talent.name}」` : ''}：${fillTemplate(text, talent.blackboard)}`)
        }
      }
      const attributes = (phase?.attributeBlackboard ?? [])
        .map((row) => `${ATTRIBUTE_LABEL[row.key] ?? row.key}+${formatNumber(row.value)}`)
      stages.push({ level: Number(phase?.equipLevel) || stages.length + 1, attributes, effects })
    }
    const type = [equip.typeName1, equip.typeName2].filter(Boolean).join('-')
    out.push({ id: equip.uniEquipId, name: String(equip.uniEquipName ?? '').trim(), type, stages })
  }
  return out
}

/** char_patch_table → { 异格 charId: 本体 charId }，比如 char_1001_amiya2 → char_002_amiya。 */
export function patchForms(patch) {
  const out = {}
  for (const [base, info] of Object.entries(patch?.infos ?? {})) {
    for (const id of info?.tmplIds ?? []) if (id !== base) out[id] = base
  }
  return out
}

/**
 * character_table + skill_table + 模组两张表（+ 可选 char_patch_table）→ { charId: 干员卡 }，
 * 跳过预备干员、召唤物和装置。异格形态（阿米娅近卫/医疗）带 formOf 指回本体。
 */
export function extractOperators({ character, skill, uniequip, battleEquip, patch }) {
  const subNames = {}
  for (const [id, row] of Object.entries(uniequip?.subProfDict ?? {})) subNames[id] = row?.subProfessionName ?? ''
  const forms = patchForms(patch)
  const rows = [...Object.entries(character ?? {}), ...Object.entries(patch?.patchChars ?? {})]
  const out = {}
  for (const [charId, row] of rows) {
    if (out[charId]) continue
    if (!charId.startsWith('char_') || !row || row.isNotObtainable) continue
    if (!PROFESSION_LABEL[row.profession]) continue
    const traitCandidate = lastCandidate(row.trait)
    const trait = traitCandidate
      ? fillTemplate(traitCandidate.overrideDescripton ?? row.description, traitCandidate.blackboard)
      : stripRich(row.description)
    const talents = []
    for (const block of row.talents ?? []) {
      const candidate = lastCandidate(block)
      if (!candidate?.name || candidate.isHideTalent) continue
      talents.push({ name: String(candidate.name).trim(), text: fillTemplate(candidate.description, candidate.blackboard) })
    }
    const skills = []
    for (const entry of row.skills ?? []) {
      const parsed = entry?.skillId ? extractSkill(entry.skillId, skill) : null
      if (parsed) skills.push(parsed)
    }
    out[charId] = {
      name: String(row.name ?? '').trim(),
      rarity: rarityOf(row.rarity),
      profession: PROFESSION_LABEL[row.profession],
      branch: subNames[row.subProfessionId] ?? '',
      trait,
      talents,
      potentials: (row.potentialRanks ?? []).map((rank) => stripRich(rank?.description)).filter(Boolean),
      skills,
      modules: extractModules(charId, uniequip, battleEquip),
    }
    if (forms[charId]) out[charId].formOf = forms[charId]
  }
  return out
}

/**
 * charword_table → { charId: [{ title, text, set }] }。set 是语音组：空的是默认语音，否则是皮肤语音。
 * 给了 char_patch_table 时，异格形态的语音（游戏里挂在本体下）归到异格自己的 charId。
 */
export function extractVoices(charword, patch) {
  const forms = patchForms(patch)
  const out = {}
  for (const row of Object.values(charword?.charWords ?? {})) {
    if (!row?.charId || !row.voiceText) continue
    const owner = forms[row.wordKey] === row.charId ? row.wordKey : row.charId
    const list = out[owner] ?? (out[owner] = [])
    list.push({
      title: String(row.voiceTitle ?? '').trim(),
      text: stripRich(row.voiceText),
      set: row.wordKey && row.wordKey !== owner ? String(row.wordKey) : '',
      index: Number(row.voiceIndex) || 0,
    })
  }
  for (const list of Object.values(out)) list.sort((a, b) => a.set.localeCompare(b.set) || a.index - b.index)
  for (const list of Object.values(out)) for (const row of list) delete row.index
  return out
}

/** enemy_handbook_table → [敌人卡]，跳过图鉴里隐藏的条目。 */
export function extractEnemies(table) {
  const out = []
  for (const row of Object.values(table?.enemyData ?? {})) {
    if (!row?.enemyId || !row.name || row.hideInHandbook) continue
    const abilities = (row.abilityList ?? []).map((item) => stripRich(item?.text)).filter(Boolean)
    if (!abilities.length && row.ability) abilities.push(stripRich(row.ability))
    out.push({
      id: `enemy.${row.enemyId}`,
      name: String(row.name).trim(),
      index: String(row.enemyIndex ?? '').trim(),
      level: LEVEL_LABEL[row.enemyLevel] ?? '',
      attackType: stripRich(row.attackType),
      damage: (row.damageType ?? []).map((type) => DAMAGE_LABEL[type] ?? type),
      abilities,
      description: stripRich(row.description),
      sort: Number(row.sortId) || 0,
    })
  }
  out.sort((a, b) => a.sort - b.sort)
  for (const row of out) delete row.sort
  return out
}

// ---------- 剧情、档案原文（纯函数，插件和网页共用） ----------

const LINE_RE = /^\[name="([^"]*)"\]\s*(.*)$/
const TAG_RE = /\[[^\]]*\]/

/**
 * 剧情 txt → 台词数组。format：
 * - 'dialog'（默认）：只认 [name="…"] 台词行
 * - 'plain'：不带标签的整行也算旁白（肉鸽结局是这种格式）
 * - 'blob'：去掉全部标签，整篇作为一段旁白（肉鸽月度聊天、资料）
 */
export function parseStory(text, { format = 'dialog' } = {}) {
  const source = String(text ?? '').replace(/^﻿/, '').replaceAll('\r', '')
  if (format === 'blob') {
    const body = source.replace(/\[[^\]]*\]/g, '').split('\n').filter((line) => line.trim()).join('\n').trim()
    return body ? [{ speaker: '旁白', text: body }] : []
  }
  const plain = format === 'plain'
  const lines = []
  for (const raw of source.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const match = line.match(LINE_RE)
    if (match) {
      const body = match[2].replace(TAG_RE, '').trim()
      if (body) lines.push({ speaker: match[1].trim() || '旁白', text: body })
      continue
    }
    if (plain && !line.startsWith('[')) lines.push({ speaker: '旁白', text: line })
  }
  return lines
}

/** 剧情 id → 游戏数据里的相对路径，例如 story.obt.main.level_main_01-01_beg → story/obt/main/level_main_01-01_beg.txt */
export function storyPath(id) {
  const rest = String(id).replace(/^story\./, '').replace(/\.txt$/, '')
  return `story/${rest.replaceAll('.', '/')}.txt`
}

/**
 * handbook_info_table → { 'op.<charId>': { name, sections, source } }，只取 wanted 里的干员。
 * 手写条目（如 amiya）的 id 不是 charId，靠 charIds（text-index.json 里的 实体id → charId）对上。
 */
export function recordsFromHandbook(table, wanted, charIds = {}) {
  const dict = table?.handbookDict ?? {}
  const out = {}
  for (const id of wanted) {
    const entry = dict[charIds?.[id] ?? String(id).replace(/^op\./, '')]
    if (!entry) continue
    const sections = []
    for (const block of entry.storyTextAudio ?? []) {
      const text = (block?.stories ?? []).map((story) => String(story?.storyText ?? '')).join('\n').trim()
      if (text) sections.push({ title: String(block?.storyTitle ?? '档案').trim() || '档案', text })
    }
    if (sections.length) out[id] = { name: 'Unknown', sections, source: '游戏数据 handbook_info_table' }
  }
  return out
}
