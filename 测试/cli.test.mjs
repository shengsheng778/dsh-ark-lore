import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import vm from 'node:vm'

import { parseArgs, run } from '../源码/cli.js'
import { exportDataset, snapshot, toCsv } from '../源码/dataset.js'
import { buildWeb, bundleCorpus } from '../源码/web.js'
import { Corpus } from '../源码/corpus.js'
import { corpus, hasText, needText, stateDir } from './helpers.mjs'

function tempDir(t, prefix = 'ark-lore-cli-') {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

async function cli(args) {
  const out = []
  const err = []
  const code = await run(args, { out: (text) => out.push(text), err: (text) => err.push(text), env: { ARK_LORE_STATE: stateDir } })
  return { code, out: out.join('\n'), err: err.join('\n') }
}

test('命令行：参数解析', () => {
  assert.deepEqual(parseArgs(['read', 'longmen', 'full', '--json']), { positional: ['read', 'longmen', 'full'], options: { json: true } })
  assert.deepEqual(parseArgs(['export', '--format=csv', '--state', '/x']).options, { format: 'csv', state: '/x' })
  assert.throws(() => parseArgs(['--nope']), /不认识的选项/)
  assert.throws(() => parseArgs(['--state']), /要跟一个值/)
})

test('命令行：不写命令就是 find，--json 给结构化结果', async () => {
  const plain = await cli(['龙门'])
  assert.equal(plain.code, 0)
  assert.match(plain.out, /longmen/)
  assert.match(plain.out, /ark-lore read/)
  const json = await cli(['find', '龙门', '--json'])
  const rows = JSON.parse(json.out)
  assert.equal(rows[0].id, 'longmen')
  assert.equal(rows[0].kind, 'entity')
})

test('命令行：--kind 限定类型，写错报错', async () => {
  assert.equal((await cli(['find', '龙门', '--kind', 'nope'])).code, 2)
  const events = JSON.parse((await cli(['find', '龙门', '--kind', 'event', '--json'])).out)
  assert.ok(events.every((row) => row.kind === 'event'))
  assert.equal((await cli(['read', 'longmen', 'skills'])).code, 0)
})

test('命令行：read / timeline / canon / stats / 帮助', async () => {
  const read = await cli(['read', '龙门'])
  assert.equal(read.code, 0)
  assert.match(read.out, /【龙门】/)
  const missing = await cli(['read', '完全不存在的东西xyz'])
  assert.equal(missing.code, 1)
  const badView = await cli(['read', 'longmen', 'everything'])
  assert.equal(badView.code, 2)
  assert.match((await cli(['timeline', '1097', '1097-02'])).out, /1097/)
  assert.ok((await cli(['canon'])).out.length > 200)
  const stats = JSON.parse((await cli(['stats', '--json'])).out)
  assert.equal(stats.entities, corpus.stats().entities)
  assert.match((await cli(['help'])).out, /ark-lore <命令>/)
  assert.match((await cli([])).out, /ark-lore <命令>/)
  assert.match((await cli(['-v'])).out, /^\d+\.\d+\.\d+/)
})

test('导出：默认不含原文，CSV 带 BOM、能转义', async (t) => {
  const dir = tempDir(t)
  const result = await cli(['export', dir])
  assert.equal(result.code, 0)
  for (const name of ['ark-lore.json', 'entities.csv', 'events.csv', 'memes.csv', 'stories.csv', 'entities.jsonl', 'canon.md', 'README.txt']) {
    assert.ok(existsSync(join(dir, name)), name)
  }
  assert.ok(!existsSync(join(dir, 'stories-text.jsonl')))
  assert.ok(!existsSync(join(dir, 'records.json')))
  const data = JSON.parse(readFileSync(join(dir, 'ark-lore.json'), 'utf8'))
  assert.equal(data.meta.withText, false)
  assert.equal(data.entities.length, corpus.entities.filter((row) => !row.generated).length)
  assert.ok(data.stories.every((row) => !row.lines && row.pending), '剧情只能有目录')
  assert.deepEqual(data.records, {})
  assert.equal(data.gamedata, undefined, '技能/语音/敌人是下载的游戏数据，默认不导出')
  assert.ok(data.entities.every((row) => !row.generated), '按游戏数据自动补的卡不算自带内容')
  const csv = readFileSync(join(dir, 'events.csv'), 'utf8')
  assert.ok(csv.startsWith('﻿id,time,title'))
  assert.equal(toCsv([{ a: 'x,"y"\nz', b: ['p', 'q'] }], ['a', 'b']), '﻿a,b\r\n"x,""y""\nz",p|q\r\n')
})

test('导出：--format 只出一种，格式写错报错', async (t) => {
  const dir = tempDir(t)
  assert.equal((await cli(['export', dir, '--format', 'csv'])).code, 0)
  assert.ok(existsSync(join(dir, 'entities.csv')))
  assert.ok(!existsSync(join(dir, 'ark-lore.json')))
  assert.equal((await cli(['export', dir, '--format', 'xml'])).code, 2)
})

test('导出：--with-text 带上本机原文', needText, (t) => {
  const dir = tempDir(t)
  const files = exportDataset(corpus, dir, { format: 'json', withText: true })
  assert.ok(files.includes('stories-text.jsonl'))
  const first = JSON.parse(readFileSync(join(dir, 'stories-text.jsonl'), 'utf8').split('\n')[0])
  assert.ok(first.lines.length > 0)
  assert.ok(Object.keys(JSON.parse(readFileSync(join(dir, 'records.json'), 'utf8'))).length > 0)
})

test('快照能原样喂回 Corpus，查询结果一致', () => {
  const data = snapshot(corpus)
  const copy = new Corpus({ ...data, pendingRecords: data.recordIds })
  for (const q of ['龙门', '整合运动', '刀客塔', '切城']) {
    assert.deepEqual(copy.find(q).rows.map((row) => row.id), corpus.find(q).rows.map((row) => row.id), q)
  }
  assert.equal(copy.timeline({ from: '1097', to: '1097-03' }), corpus.timeline({ from: '1097', to: '1097-03' }))
  assert.equal(copy.events.length, corpus.events.length)
})

test('网页：打包的 Corpus 能在浏览器环境里跑', () => {
  const sandbox = { window: {} }
  vm.runInNewContext(bundleCorpus(), sandbox)
  const data = snapshot(corpus)
  const web = new sandbox.window.ArkLore.Corpus({ ...data, pendingRecords: data.recordIds })
  assert.equal(web.find('龙门').rows[0].id, 'longmen')
  // 关系图谱和考据对照也打包进去了，网页里跑出来和插件一样
  const rel = sandbox.window.ArkLore.Relations
  assert.ok(rel.relationsOf(web, 'amiya').some((row) => row.type === 'member' && row.other === 'rhodes'))
  assert.equal(rel.compareSources(web, '塔露拉').id, 'talulah')
})

test('命令行：relations / compare', async () => {
  const one = await cli(['relations', '阿米娅'])
  assert.equal(one.code, 0)
  assert.match(one.out, /【阿米娅】/)
  const two = await cli(['relations', '塔露拉', '阿米娅'])
  assert.match(two.out, /【塔露拉】和【阿米娅】/)
  const compare = await cli(['compare', '塔露拉', '--topic', '科西切', '--source', 'timeline'])
  assert.equal(compare.code, 0)
  assert.match(compare.out, /科西切/)
  assert.doesNotMatch(compare.out, /ark_read|ark_compare/)
  const json = await cli(['compare', '塔露拉', '--json'])
  assert.equal(JSON.parse(json.out).id, 'talulah')
})

test('网页：默认不含原文，--with-text 才写 text.js', (t) => {
  const dir = tempDir(t, 'ark-lore-web-')
  buildWeb(corpus, dir, { version: 'test' })
  const html = readFileSync(join(dir, 'index.html'), 'utf8')
  assert.match(html, /window\.ARK_DATA = /)
  assert.equal(html.split('</script>').length, html.split('<script').length, '内联数据不能提前结束 <script>')
  assert.equal(html.split('</script>').length - 1, 9) // 多了一块没 WebGL 时的 2D 首页（neural2d.js）
  assert.match(readFileSync(join(dir, 'text.js'), 'utf8'), /ARK_TEXT = null/)
  if (hasText) {
    // 随便挑几句原文，网页里不能有
    const story = corpus.stories.find((row) => row.lines.some((line) => line.text.length > 12))
    const line = story.lines.find((row) => row.text.length > 12).text
    assert.ok(!html.includes(line), '网页里混进了剧情原文')
    const record = [...corpus.records.values()][0]
    assert.ok(!html.includes(record.sections.at(-1).text.slice(0, 40)), '网页里混进了干员档案')
    const voice = [...corpus.voices.values()].flat().find((row) => row.text.length > 16)
    assert.ok(!html.includes(voice.text.slice(0, 16)), '网页里混进了干员语音')
    const enemy = corpus.enemies.find((row) => row.description && row.description.length > 16)
    assert.ok(!html.includes(enemy.description.slice(0, 16)), '网页里混进了敌人图鉴')
    buildWeb(corpus, dir, { withText: true })
    assert.ok(readFileSync(join(dir, 'text.js'), 'utf8').includes(JSON.stringify(line).slice(1, -1).slice(0, 10)))
    buildWeb(corpus, dir, {})
    assert.match(readFileSync(join(dir, 'text.js'), 'utf8'), /ARK_TEXT = null/, '重新生成不带原文的版本要把旧原文盖掉')
  }
})
