import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { LangCompare, extractLangVoices, parseLangs } from '../源码/lang.js'
import { corpus } from './helpers.mjs'

// 不连真网：按地址里的服和表名回假数据
function mockFetch(routes) {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url) => {
    const href = String(url)
    calls.push(href)
    for (const [match, body] of routes) {
      if (href.includes(match)) return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: 200 })
    }
    return new Response('not found', { status: 404 })
  }
  return { calls, restore: () => { globalThis.fetch = original } }
}

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'ark-lang-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

const word = (charId, wordKey, voiceId, title, text, index) => ({ charId, wordKey, voiceId, voiceTitle: title, voiceText: text, voiceIndex: index })

function charword(lang) {
  const text = {
    zh: ['博士，现在起由我担任你的护卫。', '我一直觉得你们罗德岛很可疑。'],
    en: ['I will be your bodyguard, Doctor.', 'I have always found Rhodes Island suspicious.'],
    ja: ['ドクター、これよりキミの護衛を担当させてもらう。', null],
  }[lang]
  const words = {
    a: word('char_010_chen', 'char_010_chen', 'CN_001', lang === 'en' ? 'Appointed as Assistant' : '任命助理', text[0], 1),
  }
  if (text[1]) words.b = word('char_010_chen', 'char_010_chen', 'CN_002', '交谈1', text[1], 2)
  if (lang === 'zh') {
    words.c = word('char_010_chen', 'char_010_chen_CN_TOPOLECT', 'CN_001', '任命助理', '博士，接下来就由我担任你的护卫。', 1)
    words.d = word('char_010_chen', 'char_010_chen_CN_TOPOLECT', 'CN_002', '交谈1', '你唔系好可疑，佢哋都系咁讲嘅，唔好怪我。', 2)
  }
  return {
    charWords: words,
    voiceLangDict: {
      char_010_chen: {
        charId: 'char_010_chen',
        dict: {
          CN_MANDARIN: { wordkey: 'char_010_chen', cvName: [lang === 'zh' ? '虫虫' : 'Jen Zhang'] },
          CN_TOPOLECT: { wordkey: 'char_010_chen_CN_TOPOLECT', cvName: ['包少爷'] },
          JP: { wordkey: 'char_010_chen', cvName: ['石上静香'] },
        },
      },
    },
    voiceLangTypeDict: { CN_MANDARIN: { name: '中文-普通话' }, CN_TOPOLECT: { name: '中文-方言' }, JP: { name: '日文' } },
  }
}

const STORY = {
  zh: '[name="杜宾"]  ……也许只是你多心了。\n[name="杜宾"]  不过我们本来时间就不多。\n',
  en: '[name="Dobermann"]  ...Perhaps you are overthinking it.\n[name="Dobermann"]  We never had much time anyway.\n[name="Dobermann"]  Extra line.\n',
}

function routes() {
  return [
    ['/zh_CN/gamedata/excel/charword_table.json', charword('zh')],
    ['/en_US/gamedata/excel/charword_table.json', charword('en')],
    ['/ja_JP/gamedata/excel/charword_table.json', charword('ja')],
    ['/zh_CN/gamedata/excel/character_table.json', { char_010_chen: { name: '陈', skills: [] } }],
    ['/en_US/gamedata/excel/character_table.json', { char_010_chen: { name: "Ch'en", skills: [] } }],
    ['/zh_CN/gamedata/story/obt/test/level_x.txt', STORY.zh],
    ['/en_US/gamedata/story/obt/test/level_x.txt', STORY.en],
  ]
}

test('parseLangs 认中外文叫法、方言和繁中', () => {
  assert.deepEqual(parseLangs('日文,英语').langs, ['zh', 'ja', 'en'])
  assert.deepEqual(parseLangs('all').langs, ['zh', 'en', 'ja', 'ko'])
  assert.equal(parseLangs('方言').dialect, true)
  assert.deepEqual(parseLangs('方言').langs, ['zh'])
  assert.match(parseLangs('繁中').unsupported[0], /繁中/)
})

test('extractLangVoices 按语音组存，方言是单独一组，声优带上', () => {
  const data = extractLangVoices(charword('zh'))
  assert.equal(data.words.char_010_chen.length, 2)
  assert.equal(data.words.char_010_chen_CN_TOPOLECT.length, 2)
  const topolect = data.langs.char_010_chen.find((row) => row.type === 'CN_TOPOLECT')
  assert.deepEqual(topolect.cv, ['包少爷'])
  assert.equal(data.types.CN_TOPOLECT, '中文-方言')
})

test('语音对照：各服按 voiceId 对齐，外服缺的老实说', async (t) => {
  const net = mockFetch(routes())
  t.after(net.restore)
  const compare = new LangCompare(corpus, tempDir(t))
  const text = await compare.run({ id: 'char_010_chen', langs: 'ja,en' })
  assert.match(text, /\[简中\] 博士，现在起由我担任你的护卫/)
  assert.match(text, /\[英文\] I will be your bodyguard/)
  assert.match(text, /\[日文\] ドクター/)
  assert.match(text, /日服少 1 条对不上/)
})

test('方言：并排列普通话和方言台词，按用字提示像粤语', async (t) => {
  const net = mockFetch(routes())
  t.after(net.restore)
  const compare = new LangCompare(corpus, tempDir(t))
  const text = await compare.run({ id: 'char_010_chen', langs: '方言' })
  assert.match(text, /\[方言\] 你唔系好可疑/)
  assert.match(text, /方言配音：包少爷/)
  assert.match(text, /像是粤语/)
  const list = await compare.run({ view: 'cv', query: '方言' })
  assert.match(list, /中文-方言配音 1 个/)
  const byCv = await compare.run({ view: 'cv', query: '包少爷' })
  assert.match(byCv, /声优「包少爷」配过 1 个/)
})

test('配音语种：列出各语种声优，外服写法不同时标出来', async (t) => {
  const net = mockFetch(routes())
  t.after(net.restore)
  const compare = new LangCompare(corpus, tempDir(t))
  const text = await compare.run({ id: 'char_010_chen', view: 'cv', langs: 'en' })
  assert.match(text, /中文-普通话：虫虫；国际服数据写作 Jen Zhang/)
  assert.match(text, /中文-方言：包少爷/)
})

test('外服名字也能认，比如 Ch\'en', async (t) => {
  const net = mockFetch(routes())
  t.after(net.restore)
  const compare = new LangCompare(corpus, tempDir(t))
  const { chars } = await compare.resolveChars("Ch'en")
  assert.deepEqual(chars, ['char_010_chen'])
})

test('剧情对照：句数对不上要说明，外服没上的要说明', async (t) => {
  const net = mockFetch(routes())
  t.after(net.restore)
  const compare = new LangCompare(corpus, tempDir(t))
  const text = await compare.run({ id: 'story.obt.test.level_x', langs: 'en,ko' })
  assert.match(text, /\[英文\] Dobermann：\.\.\.Perhaps/)
  assert.match(text, /句数对不上/)
  assert.match(text, /韩服还没上这段剧情/)
})

test('拿外文台词反查中文', async (t) => {
  const net = mockFetch(routes())
  t.after(net.restore)
  const compare = new LangCompare(corpus, tempDir(t))
  const text = await compare.run({ query: 'bodyguard', langs: 'en' })
  assert.match(text, /\[英文\] I will be your bodyguard/)
  assert.match(text, /\[简中\] 博士，现在起由我担任你的护卫/)
})

test('外文反查按词头匹配，不在单词中间命中', async (t) => {
  const net = mockFetch(routes())
  t.after(net.restore)
  const compare = new LangCompare(corpus, tempDir(t))
  assert.match(await compare.run({ query: 'body', langs: 'en' }), /bodyguard/)
  assert.match(await compare.run({ query: 'guard', langs: 'en' }), /没搜到/)
})

test('下载过一次就走本地缓存', async (t) => {
  const stateDir = tempDir(t)
  const net = mockFetch(routes())
  t.after(net.restore)
  await new LangCompare(corpus, stateDir).run({ id: 'char_010_chen', langs: 'en' })
  const before = net.calls.length
  await new LangCompare(corpus, stateDir).run({ id: 'char_010_chen', langs: 'en' })
  assert.equal(net.calls.length, before)
})
