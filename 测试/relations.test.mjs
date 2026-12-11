import assert from 'node:assert/strict'
import test from 'node:test'

import { compareSources, compareText, egoGraph, relationGraph, relationsOf, relationsText } from '../源码/relations.js'
import { corpus, needText } from './helpers.mjs'

test('关系图：势力归属、同一事件不依赖原文也能连上', () => {
  const graph = relationGraph(corpus)
  assert.ok(graph.nodes.has('amiya'))
  const rows = relationsOf(corpus, 'amiya')
  assert.ok(rows.some((row) => row.type === 'member' && row.other === 'rhodes' && row.dir === 'out'))
  assert.ok(rows.some((row) => row.type === 'event' && row.other === 'kaltsit'))
  // 罗德岛这边看是成员
  assert.ok(relationsOf(corpus, 'rhodes', { types: ['member'] }).some((row) => row.other === 'amiya' && row.dir === 'in'))
  // 缓存：同一份语料再取是同一个对象
  assert.equal(relationGraph(corpus), graph)
})

test('关系图：每条边都带出处', () => {
  for (const edge of relationGraph(corpus).edges.slice(0, 500)) {
    assert.ok(edge.weight >= 1)
    assert.ok(edge.evidence.length >= 1, `${edge.type} ${edge.a} ${edge.b} 没有出处`)
    assert.ok(edge.evidence.length <= 4)
  }
})

test('ark_relations 文字：单人和两人', () => {
  const one = relationsText(corpus, '阿米娅').text
  assert.match(one, /【阿米娅】/)
  assert.match(one, /属于/)
  const two = relationsText(corpus, '塔露拉', { with: '阿米娅' }).text
  assert.match(two, /【塔露拉】和【阿米娅】/)
  assert.match(two, /同一事件/)
  assert.match(relationsText(corpus, '完全不存在的名字xyz').text, /没认出/)
})

test('局部网：中心在、所属一定上图、点数受限', () => {
  const ego = egoGraph(corpus, 'amiya', { depth: 1, max: 10 })
  const ids = ego.nodes.map((node) => node.id)
  assert.ok(ids.includes('amiya'))
  assert.ok(ids.includes('rhodes'))
  assert.ok(ego.nodes.length <= 11)
  assert.ok(ego.edges.every((edge) => ids.includes(edge.a) && ids.includes(edge.b)))
  assert.ok(ego.edges.every((edge) => edge.type !== 'inEvent'))
})

test('考据对照：设定卡和时间线总在', () => {
  const result = compareSources(corpus, '塔露拉')
  assert.equal(result.mode, 'entity')
  assert.equal(result.id, 'talulah')
  assert.ok(result.groups.card.length >= 1)
  assert.ok(result.groups.timeline.length >= 3)
  const topic = compareSources(corpus, '塔露拉', { topic: '科西切' })
  assert.ok(topic.groups.timeline.length >= 1)
  assert.ok(topic.groups.timeline.every((row) => row.text.includes('科西切') || row.where.includes('科西切')))
})

test('考据对照：认不出的当关键词', () => {
  const result = compareSources(corpus, '石棺')
  assert.equal(result.mode, 'keyword')
  assert.ok(Object.values(result.groups).some((list) => list.length))
  assert.match(compareText(corpus, '石棺').text, /【石棺】/)
})

test('关系图：带原文时有剧情同场、档案出身和提及', needText, () => {
  const rows = relationsOf(corpus, 'amiya')
  assert.ok(rows.some((row) => row.type === 'story' && row.other === 'kaltsit' && row.weight >= 10))
  assert.ok(rows.some((row) => row.type === 'mention' && row.dir === 'in'))
  assert.ok(relationGraph(corpus).edges.some((edge) => edge.type === 'origin'))
})

test('考据对照：带原文时按上线顺序找伏笔、并上异格', needText, () => {
  const talulah = compareSources(corpus, '塔露拉')
  assert.ok(talulah.groups.story.length > 0)
  // 主线 0-11 就被提到，1-6 才开口
  assert.ok(talulah.hints.some((hint) => hint.kind === 'foreshadow' && /0-11/.test(hint.text)))
  const nearl = compareSources(corpus, '临光')
  // 耀骑士临光是同一个人的异格，档案算本人的
  assert.ok(nearl.groups.record.some((row) => row.where.startsWith('耀骑士临光')))
  assert.match(compareText(corpus, '临光', { topic: '耀骑士', source: 'story' }).text, /剧情台词/)
})

test('剧情顺序：主线 R8-1 排在 1-1 后面', needText, () => {
  const r81 = corpus.storyById.get('story.obt.main.level_main_08-01_beg')
  const s11 = corpus.storyById.get('story.obt.main.level_main_01-01_beg')
  assert.ok(Number.isFinite(r81.order) && Number.isFinite(s11.order))
  assert.ok(s11.order < r81.order)
})
