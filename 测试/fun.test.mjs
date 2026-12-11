import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import vm from 'node:vm'

import { run } from '../源码/cli.js'
import { Corpus } from '../源码/corpus.js'
import { dailyGroupText, dailyKindsAvailable, dailyLayout, dailyPick, dailySvg, dailyXhsText, wrapText } from '../源码/daily.js'
import { analyseSpeech, buildPersona, parseProfile, personaMarkdown, personaPrompt, personaTavern } from '../源码/persona.js'
import { makeQuiz, maskNames, quizTypesAvailable, seededRandom } from '../源码/quiz.js'
import { createTools } from '../源码/tools.js'
import { bundleCorpus } from '../源码/web.js'
import { corpus, needText, stateDir } from './helpers.mjs'

async function cli(args, input = '') {
  const out = []
  const err = []
  const code = await run(args, { out: (text) => out.push(text), err: (text) => err.push(text), env: { ARK_LORE_STATE: stateDir }, input: Readable.from([input]) })
  return { code, out: out.join('\n'), err: err.join('\n') }
}
function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'ark-lore-fun-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
// 只有插件自带内容、没有任何原文的库（相当于网页公开版）
const bare = () => {
  const stories = corpus.stories.map((story) => ({ ...story, lines: [], pending: true }))
  return new Corpus({ canon: corpus.canon, entities: corpus.entities.filter((row) => !row.generated), events: corpus.events, memes: corpus.memes, stories })
}

test('问答：同一个种子出同一套题，答案在选项里，选项不重复', () => {
  const a = makeQuiz(corpus, { count: 12, seed: 'same' })
  const b = makeQuiz(corpus, { count: 12, seed: 'same' })
  assert.deepEqual(a, b)
  assert.ok(a.questions.length >= 10)
  for (const q of a.questions) {
    assert.equal(new Set(q.options).size, q.options.length, `${q.prompt} 选项重复`)
    assert.ok(q.answer >= 0 && q.answer < q.options.length)
    assert.ok(q.explain)
  }
  assert.notDeepEqual(makeQuiz(corpus, { count: 12, seed: 'other' }).questions, a.questions)
  assert.ok(seededRandom('x')() < 1)
})

test('问答：没原文时只出年份题和势力题', () => {
  const lite = bare()
  assert.deepEqual(quizTypesAvailable(lite), ['year', 'faction'])
  const quiz = makeQuiz(lite, { count: 8, seed: 1 })
  assert.ok(quiz.questions.length === 8)
  assert.ok(quiz.questions.every((q) => ['year', 'faction'].includes(q.type) && !q.original))
  assert.deepEqual(makeQuiz(lite, { types: ['voice'] }).questions, [])
})

test('问答：题面把名字遮掉', () => {
  assert.equal(maskNames('能天使说，能天使最棒', ['能天使']), '□□说，□□最棒')
})

test('问答：语音、台词、档案题都出得来，题面不漏答案', needText, () => {
  assert.deepEqual(quizTypesAvailable(corpus), ['voice', 'story', 'record', 'year', 'faction'])
  for (const type of ['voice', 'story', 'record']) {
    const quiz = makeQuiz(corpus, { count: 15, types: [type], seed: type })
    assert.equal(quiz.questions.length, 15)
    for (const q of quiz.questions) {
      assert.ok(q.quote && q.original)
      assert.ok(!q.quote.includes(q.options[q.answer]), `${type} 题面漏了答案：${q.quote}`)
    }
  }
})

test('命令行 quiz：从输入读答案、算分；--json 给题目', async () => {
  const json = await cli(['quiz', '3', '--seed', 'cli', '--type', 'year,faction', '--json'])
  assert.equal(json.code, 0)
  const set = JSON.parse(json.out)
  assert.equal(set.questions.length, 3)
  const letters = set.questions.map((q) => 'ABCD'[q.answer]).join('\n')
  const played = await cli(['quiz', '3', '--seed', 'cli', '--type', 'year,faction'], `${letters}\n`)
  assert.equal(played.code, 0)
  assert.match(played.out, /得分 3 \/ 3/)
  assert.equal((await cli(['quiz', '--type', 'nope'])).code, 2)
})

test('每日一档：同一天结果固定，没原文时只推插件自带的设定', () => {
  const lite = bare()
  assert.deepEqual(dailyKindsAvailable(lite), ['lore'])
  const a = dailyPick(lite, { date: '2026-12-11' })
  assert.deepEqual(a, dailyPick(lite, { date: '2026-12-11' }))
  assert.equal(a.kind, 'lore')
  assert.equal(a.original, false)
  assert.match(dailyGroupText(a), /方舟每日一档 No\.345/)
  assert.match(dailyXhsText(a), /#明日方舟/)
  const svg = dailySvg(a)
  assert.match(svg, /^<svg[^>]+width="1080" height="1440"/)
  assert.ok(!/<script/i.test(svg))
  assert.ok(dailyLayout(a, { theme: 'light' }).blocks.length > 8)
})

test('每日一档：折行按宽度，句首不落标点', () => {
  const lines = wrapText('一二三四五，六七八九十。', 5)
  assert.deepEqual(lines, ['一二三四五，', '六七八九十。'])
})

test('每日一档：有原文时四类轮换，原文类带版权提示', needText, () => {
  const kinds = new Set()
  for (let day = 1; day <= 8; day++) {
    const item = dailyPick(corpus, { date: `2026-12-${String(day).padStart(2, '0')}` })
    kinds.add(item.kind)
    if (item.original) assert.match(dailyGroupText(item), /版权归鹰角网络/)
  }
  assert.deepEqual([...kinds].sort(), ['line', 'lore', 'record', 'voice'])
})

test('命令行 daily：--out 每天写三个文件', async (t) => {
  const dir = tempDir(t)
  const result = await cli(['daily', '--date', '2026-12-11', '--days', '2', '--out', dir])
  assert.equal(result.code, 0)
  assert.deepEqual(readdirSync(dir).sort(), ['2026-12-11', '2026-12-12'])
  assert.deepEqual(readdirSync(join(dir, '2026-12-11')).sort(), ['卡片.svg', '小红书.txt', '群.txt'])
  assert.equal((await cli(['daily', '--date', '12-11'])).code, 2)
})

test('人设卡：口吻统计', () => {
  const speech = analyseSpeech(['本小姐才不在乎呢！博士，你说是吧？', '本小姐今天心情好呢~', '博士，本小姐饿了呢。'])
  assert.equal(speech.self[0][0], '本小姐')
  assert.equal(speech.address[0][0], '博士')
  assert.equal(speech.particles[0][0], '呢')
  assert.deepEqual(parseProfile({ sections: [{ title: '基础档案', text: '【代号】某某\n【种族】菲林' }] }), { 代号: '某某', 种族: '菲林' })
})

test('人设卡：找不到人、不是人物都会说明', () => {
  assert.equal(buildPersona(corpus, '完全不存在的名字xyz').ok, false)
  assert.equal(buildPersona(corpus, 'longmen').ok, false)
})

test('人设卡：能天使的自称、称呼和关系', needText, () => {
  const p = buildPersona(corpus, '能天使')
  assert.ok(p.ok)
  assert.equal(p.operator.profession, '狙击')
  assert.equal(p.profile.种族, '萨科塔')
  assert.equal(p.speech.address[0][0], '老板')
  assert.ok(p.relations.partners.some((row) => row.name === '德克萨斯'))
  assert.ok(p.samples.length >= 4)
  assert.match(personaMarkdown(p), /## 给 AI 的扮演指令/)
  assert.match(personaPrompt(p), /扮演《明日方舟》里的「能天使」/)
  const card = personaTavern(p, { version: 'test' })
  assert.equal(card.spec, 'chara_card_v2')
  assert.equal(card.data.name, '能天使')
  assert.ok(card.data.first_mes)
})

test('人设卡：ark_read view=persona', needText, async () => {
  const read = createTools(corpus).find((tool) => tool.name === 'ark_read')
  assert.ok(read.parameters.properties.view.enum.includes('persona'))
  const { text } = await read.execute({ id: '能天使', view: 'persona' })
  assert.match(text, /扮演《明日方舟》里的「能天使」/)
})

test('命令行 persona：格式、--all 批量', needText, async (t) => {
  const md = await cli(['persona', '能天使'])
  assert.equal(md.code, 0)
  assert.match(md.out, /# 能天使 · 人设卡/)
  const tavern = await cli(['persona', '能天使', '--format', 'tavern'])
  assert.equal(JSON.parse(tavern.out).spec, 'chara_card_v2')
  const dir = tempDir(t)
  const all = await cli(['persona', '--all', dir, '--format', 'prompt'])
  assert.equal(all.code, 0)
  assert.ok(readdirSync(dir).length > 300)
  assert.match(readFileSync(join(dir, '能天使.txt'), 'utf8'), /能天使/)
  assert.equal((await cli(['persona'])).code, 2)
  assert.equal((await cli(['persona', '能天使', '--format', 'pdf'])).code, 2)
})

test('网页打包：玩法模块挂在 window.ArkLore 上，能在浏览器环境里出题', () => {
  const sandbox = { window: {} }
  vm.runInNewContext(bundleCorpus(), sandbox)
  const Ark = sandbox.window.ArkLore
  for (const name of ['makeQuiz', 'buildPersona', 'dailyPick', 'dailyLayout', 'personaPrompt']) assert.equal(typeof Ark[name], 'function', name)
  const lite = new Ark.Corpus({ entities: corpus.entities.filter((row) => !row.generated), events: corpus.events, memes: corpus.memes })
  assert.ok(Ark.makeQuiz(lite, { count: 4, seed: 'web' }).questions.length === 4)
  assert.ok(Ark.dailyPick(lite, { date: '2026-12-11' }))
})
