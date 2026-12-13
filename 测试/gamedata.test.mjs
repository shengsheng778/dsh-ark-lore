import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { apply } from '../index.js'
import { extractEnemies, extractOperators, extractVoices, fillTemplate, stripRich } from '../源码/gamedata.js'
import { loadCorpus } from '../源码/load.js'
import { corpus, dataDir, needText } from './helpers.mjs'

// 小号的假游戏数据表，结构照真表来
const level = (name, description, blackboard, sp = {}) => ({
  name,
  description,
  skillType: 'MANUAL',
  durationType: 'NONE',
  spData: { spType: 'INCREASE_WITH_TIME', spCost: sp.cost ?? 40, initSp: sp.init ?? 10 },
  duration: 20,
  blackboard,
})
const TABLES = {
  character: {
    char_9001_test: {
      name: '测试干员',
      description: '攻击造成<@ba.kw>法术伤害</>',
      trait: null,
      profession: 'CASTER',
      subProfessionId: 'corecaster',
      rarity: 'TIER_6',
      isNotObtainable: false,
      skills: [{ skillId: 'skchr_test_1' }],
      talents: [{
        candidates: [
          { name: '测试天赋', description: '攻击力+{atk:0%}', blackboard: [{ key: 'atk', value: 0.1 }] },
          { name: '测试天赋', description: '攻击力+{atk:0%}<@ba.talpu>（+2%）</>', blackboard: [{ key: 'atk', value: 0.12 }] },
        ],
      }],
      potentialRanks: [{ description: '部署费用-1' }],
    },
    char_9002_token: { name: '召唤物', profession: 'TOKEN', rarity: 'TIER_1', skills: [], talents: [] },
    char_9003_hidden: { name: '预备干员', profession: 'WARRIOR', rarity: 'TIER_3', isNotObtainable: true, skills: [], talents: [] },
  },
  skill: {
    skchr_test_1: {
      levels: [
        ...Array.from({ length: 6 }, (_, i) => level('测试技能', '攻击力+{atk:0%}', [{ key: 'atk', value: 0.1 * (i + 1) }])),
        level('测试技能', '攻击力+{ATK:0%}，持续{duration}秒\\n<$ba.stun>晕眩</>', [{ key: 'atk', value: 0.7 }]),
        level('测试技能', 'x', []),
        level('测试技能', 'x', []),
        level('测试技能', '攻击力+{atk:0%}，防御{-def:0.0}', [{ key: 'atk', value: 1 }, { key: 'def', value: -0.25 }], { cost: 30, init: 15 }),
      ],
    },
  },
  uniequip: {
    subProfDict: { corecaster: { subProfessionName: '中坚术师' } },
    equipDict: {
      uniequip_001_test: { uniEquipId: 'uniequip_001_test', uniEquipName: '测试证章', charId: 'char_9001_test', typeIcon: 'original' },
      uniequip_002_test: { uniEquipId: 'uniequip_002_test', uniEquipName: '测试模组', charId: 'char_9001_test', typeIcon: 'ccr-x', typeName1: 'CCR', typeName2: 'X' },
      uniequip_003_test: { uniEquipId: 'uniequip_003_test', uniEquipName: '异格模组', charId: 'char_9001_test', tmplId: 'char_9004_alt', typeIcon: 'aft-x', typeName1: 'AFT', typeName2: 'X' },
    },
  },
  battleEquip: {
    uniequip_002_test: {
      phases: [
        {
          equipLevel: 1,
          parts: [{ overrideTraitDataBundle: { candidates: [{ additionalDescription: '攻击力提升至{atk_scale:0%}', blackboard: [{ key: 'atk_scale', value: 1.1 }] }] }, addOrOverrideTalentDataBundle: { candidates: null } }],
          attributeBlackboard: [{ key: 'atk', value: 30 }],
        },
        {
          equipLevel: 2,
          parts: [
            { overrideTraitDataBundle: { candidates: [{ additionalDescription: '攻击力提升至{atk_scale:0%}', blackboard: [{ key: 'atk_scale', value: 1.1 }] }] }, addOrOverrideTalentDataBundle: { candidates: null } },
            { overrideTraitDataBundle: { candidates: null }, addOrOverrideTalentDataBundle: { candidates: [{ name: '测试天赋', upgradeDescription: '攻击力+15%', blackboard: [] }] } },
          ],
          attributeBlackboard: [{ key: 'atk', value: 40 }],
        },
      ],
    },
  },
  patch: {
    infos: { char_9001_test: { tmplIds: ['char_9001_test', 'char_9004_alt'], default: 'char_9001_test' } },
    patchChars: {
      char_9004_alt: { name: '测试干员', profession: 'WARRIOR', rarity: 'TIER_6', subProfessionId: 'artsfghter', skills: [{ skillId: 'skchr_test_1' }], talents: [], potentialRanks: [] },
    },
  },
  charword: {
    charWords: {
      d: { charId: 'char_9001_test', wordKey: 'char_9004_alt', voiceTitle: '交谈1', voiceText: '异格形态的语音。', voiceIndex: 1 },
      a: { charId: 'char_9001_test', wordKey: 'char_9001_test', voiceTitle: '交谈1', voiceText: '今天的风有点<@ba.kw>咸</>。', voiceIndex: 2 },
      b: { charId: 'char_9001_test', wordKey: 'char_9001_test', voiceTitle: '任命助理', voiceText: '博士，独一无二的口令是菠萝蜜。', voiceIndex: 1 },
      c: { charId: 'char_9001_test', wordKey: 'char_9001_test_skin', voiceTitle: '交谈1', voiceText: '皮肤语音。', voiceIndex: 1 },
    },
  },
  enemy: {
    enemyData: {
      enemy_9001_bug: { enemyId: 'enemy_9001_bug', enemyIndex: 'T1', name: '测试虫', enemyLevel: 'ELITE', description: '一种只在测试里出现的虫子。', attackType: '近战', damageType: ['PHYSIC'], abilityList: [{ text: '死亡时<@ba.kw>爆炸</>' }], hideInHandbook: false, sortId: 2 },
      enemy_9002_hide: { enemyId: 'enemy_9002_hide', name: '隐藏的', hideInHandbook: true, sortId: 1 },
    },
  },
}

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'ark-lore-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

function stateWith(t, parts) {
  const stateDir = tempDir(t)
  mkdirSync(join(stateDir, 'text'), { recursive: true })
  for (const [name, value] of Object.entries(parts)) writeFileSync(join(stateDir, 'text', `${name}.json`), JSON.stringify(value))
  return stateDir
}

const fixtureOps = () => extractOperators(TABLES)

test('描述模板：百分比、小数、负号、大小写、富文本标签', () => {
  const board = [{ key: 'atk', value: 0.255 }, { key: 'Def', value: -0.25 }, { key: 'times', value: 3 }]
  assert.equal(fillTemplate('攻击力+{atk:0%}，{-def:0.0}，{TIMES}连射，{missing}', board), '攻击力+25.5%，0.3，3连射，{missing}')
  assert.equal(stripRich('<@ba.vup>提升</>\\n<$ba.stun>晕眩</>'), '提升\n晕眩')
  assert.equal(fillTemplate('持续{duration}秒', [], { duration: 15 }), '持续15秒')
})

test('干员表抽成干员卡：特性、天赋取满潜、7级和专三、模组，跳过召唤物和预备干员', () => {
  const ops = fixtureOps()
  assert.deepEqual(Object.keys(ops), ['char_9001_test', 'char_9004_alt'])
  const op = ops.char_9001_test
  assert.equal(op.rarity, 6)
  assert.equal(op.profession, '术师')
  assert.equal(op.branch, '中坚术师')
  assert.equal(op.trait, '攻击造成法术伤害')
  assert.deepEqual(op.talents, [{ name: '测试天赋', text: '攻击力+12%（+2%）' }])
  assert.deepEqual(op.skills[0].levels.map((row) => row.label), ['7级', '专精3'])
  assert.equal(op.skills[0].levels[0].text, '攻击力+70%，持续20秒\n晕眩')
  assert.equal(op.skills[0].levels[1].text, '攻击力+100%，防御0.3')
  assert.equal(op.skills[0].levels[1].spCost, 30)
  assert.equal(op.modules.length, 1, '默认证章不算模组')
  assert.equal(op.modules[0].type, 'CCR-X')
  assert.deepEqual(op.modules[0].stages[1].effects, ['特性：攻击力提升至110%', '天赋「测试天赋」：攻击力+15%'])
})

test('异格形态（char_patch_table）单独成卡，模组和语音归到自己名下', () => {
  const alt = fixtureOps().char_9004_alt
  assert.equal(alt.profession, '近卫')
  assert.equal(alt.formOf, 'char_9001_test')
  assert.deepEqual(alt.modules.map((row) => row.name), ['异格模组'])
  assert.deepEqual(fixtureOps().char_9001_test.modules.map((row) => row.name), ['测试模组'])
  const voices = extractVoices(TABLES.charword, TABLES.patch)
  assert.deepEqual(voices.char_9004_alt, [{ title: '交谈1', text: '异格形态的语音。', set: '' }])
  assert.ok(voices.char_9001_test.every((row) => row.set !== 'char_9004_alt'))
})

test('语音按默认组/皮肤组分开，敌人跳过图鉴隐藏条目', () => {
  const voices = extractVoices(TABLES.charword).char_9001_test
  assert.deepEqual(voices.map((row) => row.title), ['任命助理', '交谈1', '交谈1', '交谈1'])
  assert.equal(voices[1].text, '今天的风有点咸。')
  assert.deepEqual(voices.slice(2).map((row) => row.set), ['char_9001_test_skin', 'char_9004_alt'])
  const enemies = extractEnemies(TABLES.enemy)
  assert.deepEqual(enemies.map((row) => row.id), ['enemy.enemy_9001_bug'])
  assert.equal(enemies[0].level, '精英')
  assert.deepEqual(enemies[0].abilities, ['死亡时爆炸'])
})

test('下载好的数据能查：技能、语音、敌人、新干员自动补卡', (t) => {
  const stateDir = stateWith(t, {
    operators: fixtureOps(),
    voices: extractVoices(TABLES.charword, TABLES.patch),
    enemies: extractEnemies(TABLES.enemy),
  })
  const local = loadCorpus(dataDir, { stateDir })
  assert.equal(local.stats().gamedataPending, 0)

  const found = local.find('测试干员', 'entity')
  assert.equal(found.rows[0]?.id, 'op.char_9001_test')
  const skills = local.read('op.char_9001_test', 'skills')
  assert.match(skills, /（术师形态）6★ 术师·中坚术师/)
  assert.match(skills, /（近卫形态，异格）6★ 近卫/)
  assert.match(skills, /专精3（初始 15 \/ 消耗 30 \/ 持续 20 秒）：攻击力\+100%/)
  assert.match(skills, /模组「测试模组」（CCR-X）/)
  assert.match(skills, /只当资料引用/)
  assert.match(local.read('op.char_9001_test'), /view=skills；语音 3 条/)

  const voice = local.read('测试干员', 'voice')
  assert.match(voice, /任命助理：博士，独一无二的口令是菠萝蜜/)
  assert.match(voice, /另有 1 组皮肤\/异格语音/)
  assert.match(voice, /（近卫形态）语音 · 1 条\n交谈1：异格形态的语音/)
  assert.doesNotMatch(voice, /皮肤语音。/)

  const enemy = local.find('测试虫', 'enemy')
  assert.equal(enemy.rows[0]?.id, 'enemy.enemy_9001_bug')
  assert.match(local.read('enemy.enemy_9001_bug'), /测试虫】敌人 · 编号 T1 · 精英[\s\S]*死亡时爆炸/)

  const line = local.find('口令 菠萝蜜', 'line')
  assert.equal(line.rows[0]?.kind, 'voice')
  assert.equal(line.rows[0]?.id, 'op.char_9001_test')
  assert.equal(local.find('菠萝蜜', 'line', 6, { speaker: '别人' }).rows.length, 0)

  assert.deepEqual(local.lint().errors, [])
})

test('没下载时给出提示而不是假装没有', (t) => {
  const local = loadCorpus(dataDir, { stateDir: tempDir(t) })
  assert.equal(local.stats().gamedataPending, 3)
  assert.match(local.read('op.char_103_angel', 'skills'), /技能数据还没下载/)
  assert.match(local.read('op.char_103_angel', 'voice'), /语音还没下载/)
  assert.match(local.read('op.char_103_angel'), /技能和语音：还没下载/)
  assert.match(local.find('源石虫', 'enemy').text, /敌人图鉴还没下载/)
  assert.match(local.find('随便一句', 'line').text, /原文还没下载/)
})

function mockFetch(routes) {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url) => {
    const href = String(url)
    calls.push(href)
    for (const [match, body] of routes) {
      if (href.includes(match)) return new Response(JSON.stringify(body), { status: 200 })
    }
    return new Response('not found', { status: 404 })
  }
  return { calls, restore: () => { globalThis.fetch = original } }
}

test('fetch_text 顺带下载技能/语音/敌人表，refresh 能重拉', async (t) => {
  const stateDir = tempDir(t)
  const net = mockFetch([
    ['excel/character_table.json', TABLES.character],
    ['excel/skill_table.json', TABLES.skill],
    ['excel/uniequip_table.json', TABLES.uniequip],
    ['excel/battle_equip_table.json', TABLES.battleEquip],
    ['excel/charword_table.json', TABLES.charword],
    ['excel/enemy_handbook_table.json', TABLES.enemy],
    ['excel/char_patch_table.json', TABLES.patch],
  ])
  t.after(net.restore)
  const tools = []
  apply({
    tools: { register: (definition) => { tools.push(definition); return () => {} } },
    skills: { register: () => () => {} },
    logger: { info: () => {}, warn: () => {} },
  }, { stateDir })
  const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool]))

  const done = await byName.ark_web.execute({ action: 'fetch_text', limit: 1 })
  assert.match(done.text, /游戏数据：干员技能 2 条，干员语音 2 条，敌人图鉴 1 条/)
  const skills = await byName.ark_read.execute({ id: 'op.char_9001_test', view: 'skills' })
  assert.match(skills.text, /测试技能/)
  const enemy = await byName.ark_find.execute({ query: '测试虫', kind: 'enemy' })
  assert.match(enemy.text, /enemy\.enemy_9001_bug/)

  const before = net.calls.length
  const refreshed = await byName.ark_web.execute({ action: 'fetch_text', refresh: true })
  assert.match(refreshed.text, /重新下载了：干员技能 2 条/)
  assert.equal(net.calls.filter((url) => url.includes('excel/')).length - net.calls.slice(0, before).filter((url) => url.includes('excel/')).length, 7)

  // 重启后从 stateDir 读回来
  const again = loadCorpus(dataDir, { stateDir })
  assert.equal(again.stats().operators, 2)
  assert.equal(again.stats().enemies, 1)
})

test('真数据：能天使技能和模组、台词搜索、敌人图鉴', needText, () => {
  const skills = corpus.read('能天使', 'skills')
  assert.match(skills, /技能3「过载模式」/)
  assert.match(skills, /专精3/)
  assert.match(skills, /模组「/)
  assert.doesNotMatch(skills, /[{}]|<@/)
  assert.match(corpus.read('能天使', 'voice'), /任命助理：/)
  const amiya = corpus.read('阿米娅', 'skills')
  assert.match(amiya, /（近卫形态，异格）/)
  assert.match(amiya, /（医疗形态，异格）/)

  const lines = corpus.find('派对', 'line', 6, { speaker: '能天使' })
  assert.ok(lines.rows.length >= 3)
  const storyHit = lines.rows.find((row) => row.kind === 'story')
  assert.match(corpus.read(storyHit.id), /→ 能天使：/)

  assert.ok(corpus.find('源石虫', 'enemy').rows.some((row) => row.id === 'enemy.enemy_1007_slime'))
  // 人物和敌人同名时，不限类型先给人物卡
  const talulah = corpus.find('塔露拉').rows
  assert.equal(talulah[0]?.id, 'talulah')
  assert.ok(talulah.some((row) => row.id === 'enemy.enemy_1503_talula'))
  assert.ok(corpus.stats().operators >= 400)
  assert.ok(corpus.stats().enemies >= 1000)
})

test('手写干员条目（阿米娅）认作干员，档案按 charIds 对上 charId，只有语音数据时也读得到语音', async () => {
  const { recordsFromHandbook } = await import('../源码/gamedata.js')
  const local = loadCorpus(dataDir, { stateDir: mkdtempSync(join(tmpdir(), 'ark-hand-')) })
  assert.equal(local.recordCharIds.amiya, 'char_002_amiya')
  assert.equal(local.charIdOf('amiya'), 'char_002_amiya')
  assert.equal(local.charIdOf('op.char_103_angel'), 'char_103_angel')
  assert.ok(local._isOperator(local.byId.get('amiya')))
  const table = { handbookDict: { char_002_amiya: { storyTextAudio: [{ storyTitle: '基础档案', stories: [{ storyText: '【代号】阿米娅' }] }] } } }
  const records = recordsFromHandbook(table, ['amiya'], local.recordCharIds)
  assert.deepEqual(Object.keys(records), ['amiya'])
  local.addGameData({ voices: { char_002_amiya: [{ title: '任命助理', text: '博士，您工作辛苦了。', set: '' }] } })
  assert.match(local.read('amiya', 'voice', 2000), /您工作辛苦了/)
})
