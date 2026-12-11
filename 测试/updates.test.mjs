import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { loadCorpus } from '../源码/load.js'
import { checkUpdates, latestDigest, listActivities, parseDataVersion } from '../源码/updates.js'
import { dataDir } from './helpers.mjs'

function mockFetch(routes) {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url) => {
    const href = String(url)
    calls.push(href)
    for (const [match, body] of routes()) {
      if (href.includes(match)) return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: 200 })
    }
    return new Response('not found', { status: 404 })
  }
  return { calls, restore: () => { globalThis.fetch = original } }
}

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'ark-upd-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

const VERSION_1 = 'Stream://torappu-data/v080/rel80.0\nChange:100 on 2026/12/04\nVersionControl:80.2.0\n'
const VERSION_2 = 'Stream://torappu-data/v080/rel80.1\nChange:200 on 2026/12/18\nVersionControl:80.3.0\n'

function review(withNew) {
  const table = {
    act_old: { id: 'act_old', name: '旧活动', entryType: 'ACTIVITY', startTime: 1700000000, infoUnlockDatas: [] },
  }
  if (withNew) {
    table.act_new = {
      id: 'act_new',
      name: '测试新活动',
      entryType: 'ACTIVITY',
      startTime: 1796166000,
      infoUnlockDatas: [
        { storyTxt: 'activities/act_new/level_new_01_beg', storyCode: 'NW-1', storyName: '开场', avgTag: '行动前', storyInfo: 'info/activities/act_new/level_new_01_beg' },
        { storyTxt: 'activities/act_new/level_new_01_end', storyCode: 'NW-1', storyName: '开场', avgTag: '行动后' },
      ],
    }
  }
  return table
}

function characters(withNew) {
  const table = { char_002_amiya: { name: '阿米娅', profession: 'CASTER', rarity: 'TIER_5' } }
  if (withNew) table.char_9999_test = { name: '测试新干员', profession: 'SNIPER', rarity: 'TIER_6', itemUsage: '罗德岛测试员。' }
  return table
}

test('parseDataVersion 读版本号和日期', () => {
  assert.deepEqual(parseDataVersion(VERSION_1), { version: '80.2.0', change: '100', date: '2026-12-04' })
})

test('listActivities 按开放时间排，剧情 id 和库里一致', () => {
  const list = listActivities(review(true))
  assert.equal(list[list.length - 1].name, '测试新活动')
  assert.equal(list[list.length - 1].stories[0].id, 'story.activities.act_new.level_new_01_beg')
})

test('追更：版本变了就出摘要、拉新剧情，没变就说没变', async (t) => {
  const stateDir = tempDir(t)
  let phase = 1
  const net = mockFetch(() => [
    ['data_version.txt', phase === 1 ? VERSION_1 : VERSION_2],
    ['story_review_table.json', review(phase === 2)],
    ['character_table.json', characters(phase === 2)],
    ['enemy_handbook_table.json', { enemyData: {} }],
    ['%5Buc%5Dinfo/activities/act_new/level_new_01_beg.txt', '这是新活动的简介。'],
    ['story/activities/act_new/level_new_01_beg.txt', '[name="阿米娅"]博士，新活动开始了。\n'],
    ['story/activities/act_new/level_new_01_end.txt', '[name="阿米娅"]结束了。\n'],
  ])
  t.after(net.restore)
  const corpus = loadCorpus(dataDir, { stateDir })

  // 第一次：记基线（库里没下载干员数据，干员不比）
  const first = await checkUpdates({ corpus, stateDir })
  assert.equal(first.changed, true)
  assert.match(first.text, /第一次检查/)
  assert.ok(existsSync(join(stateDir, 'updates', 'snapshot.json')))

  // 同版本再查：没变
  const same = await checkUpdates({ corpus, stateDir })
  assert.equal(same.changed, false)
  assert.match(same.text, /没更新/)

  // 新版本：新活动、新干员都列出来，新剧情进库
  phase = 2
  const fresh = await checkUpdates({ corpus, stateDir })
  assert.equal(fresh.changed, true)
  assert.match(fresh.text, /v80\.3\.0（2026-12-18）/)
  assert.match(fresh.text, /\*\*测试新活动\*\*（活动/)
  assert.match(fresh.text, /简介：这是新活动的简介。/)
  assert.match(fresh.text, /NW-1 开场（行动前）/)
  assert.match(fresh.text, /\*\*测试新干员\*\* 6★ 狙击：罗德岛测试员。/)
  assert.match(fresh.text, /新剧情已拉进库 2 段/)
  assert.ok(corpus.storyById.has('story.activities.act_new.level_new_01_beg'))
  const saved = JSON.parse(readFileSync(join(stateDir, 'dynamic.json'), 'utf8'))
  assert.equal(saved.stories.length, 2)
  assert.match(latestDigest(stateDir).text, /测试新干员/)
  for (const url of net.calls) assert.match(url, /\/zh_CN\/gamedata\//)
})
