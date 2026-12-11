// 多语言对照：同一句剧情台词、干员档案、技能、语音，看国服简中和国际服英文、日服、韩服的原文；
// 还有配音语种和声优（含中文方言配音）。原文和别的数据一样装好后下载，存在 stateDir/text/lang/<服>/，不随包分发。
//
// 数据来源：国服 Kengxxiao/ArknightsGameData（zh_CN），外服 Kengxxiao/ArknightsGameData_YoStar（en_US/ja_JP/ko_KR）。
// 繁中（台服）没找到公开的游戏数据仓库，暂不支持。
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { GAMEDATA_BASES, fetchGameFile, parseStory, storyPath, textDir } from './fulltext.js'
import { fillTemplate, patchForms, stripRich } from './gamedata.js'
import { QUOTE_NOTICE } from './corpus.js'
import { norm, oneLine, truncate } from './text.js'

const yostar = (code) => [
  `https://fastly.jsdelivr.net/gh/Kengxxiao/ArknightsGameData_YoStar@master/${code}/gamedata/`,
  `https://raw.githubusercontent.com/Kengxxiao/ArknightsGameData_YoStar/master/${code}/gamedata/`,
]

export const LANGS = {
  zh: { code: 'zh_CN', label: '简中', server: '国服', bases: GAMEDATA_BASES },
  en: { code: 'en_US', label: '英文', server: '国际服', bases: yostar('en_US') },
  ja: { code: 'ja_JP', label: '日文', server: '日服', bases: yostar('ja_JP') },
  ko: { code: 'ko_KR', label: '韩文', server: '韩服', bases: yostar('ko_KR') },
}
export const ALL_LANGS = Object.keys(LANGS)

const LANG_ALIASES = {
  zh: ['zh', 'cn', 'zhcn', 'zh_cn', '中文', '简中', '简体', '国服', '普通话', 'chinese', 'mandarin'],
  en: ['en', 'enus', 'en_us', 'us', 'global', '英文', '英语', '国际服', '美服', 'english'],
  ja: ['ja', 'jp', 'jajp', 'ja_jp', '日文', '日语', '日服', '日本語', 'japanese'],
  ko: ['ko', 'kr', 'kokr', 'ko_kr', '韩文', '韩语', '韩服', '한국어', 'korean'],
  dialect: ['方言', '粤语', '粵語', '广东话', 'dialect', 'topolect', 'regional', 'cantonese', 'cntopolect'],
  tw: ['tw', 'zhtw', 'zh_tw', '繁中', '繁体', '繁體', '台服', '台湾', 'traditional'],
}
const ALIAS_TO_LANG = new Map()
for (const [lang, names] of Object.entries(LANG_ALIASES)) for (const name of names) ALIAS_TO_LANG.set(norm(name), lang)

/** "ja,en" / ["日文","方言"] / "all" → { langs, dialect, unsupported } */
export function parseLangs(value) {
  const raw = Array.isArray(value) ? value : String(value ?? '').split(/[,，、;；\s/]+/)
  const langs = []
  const unsupported = []
  let dialect = false
  for (const item of raw) {
    const key = norm(item)
    if (!key) continue
    if (['all', '全部', '所有', '全'].includes(key)) {
      langs.push(...ALL_LANGS)
      continue
    }
    const lang = ALIAS_TO_LANG.get(key)
    if (lang === 'dialect') dialect = true
    else if (lang && LANGS[lang]) langs.push(lang)
    else unsupported.push(lang === 'tw' ? '繁中（台服没找到公开的游戏数据）' : String(item).trim())
  }
  let list = [...new Set(langs)]
  if (!list.length) list = dialect ? ['zh'] : [...ALL_LANGS]
  if (!list.includes('zh')) list.unshift('zh')
  return { langs: list, dialect, unsupported }
}

// 中文方言配音的文本里粤语用字多到这个数，就提示「像粤语」。游戏数据本身不写是哪种方言。
const CANTONESE_RE = /嘅|咗|佢|啲|嚟|睇|揾|喺|嗰|哋|嘢|畀|㗎|唔系|唔好|唔会|系咪/g
const CANTONESE_MIN = 3

function langDir(stateDir, lang) {
  return join(textDir(stateDir), 'lang', LANGS[lang].code)
}

function readJson(file, fallback) {
  if (!existsSync(file)) return fallback
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

function writeJson(file, value) {
  const tmp = `${file}.tmp`
  writeFileSync(tmp, JSON.stringify(value), 'utf8')
  renameSync(tmp, file)
}

// ---------- 抽取：游戏表 → 精简 JSON ----------

/**
 * charword_table → {
 *   words: { wordKey: [[voiceId, 标题, 正文], ...] },
 *   langs: { charId: [{ type, cv: [...], key }] },   // key 是这个语种用的语音组（方言有自己的一套文本）
 *   types: { CN_TOPOLECT: '中文-方言', ... },
 * }
 */
export function extractLangVoices(charword) {
  const words = {}
  const order = {}
  for (const row of Object.values(charword?.charWords ?? {})) {
    if (!row?.wordKey || !row.voiceId || !row.voiceText) continue
    const list = words[row.wordKey] ?? (words[row.wordKey] = [])
    list.push([String(row.voiceId), String(row.voiceTitle ?? '').trim(), stripRich(row.voiceText)])
    order[`${row.wordKey}|${row.voiceId}`] = Number(row.voiceIndex) || 0
  }
  for (const [key, list] of Object.entries(words)) {
    list.sort((a, b) => (order[`${key}|${a[0]}`] - order[`${key}|${b[0]}`]) || a[0].localeCompare(b[0]))
  }
  const langs = {}
  for (const row of Object.values(charword?.voiceLangDict ?? {})) {
    if (!row?.charId) continue
    const list = langs[row.charId] ?? (langs[row.charId] = [])
    for (const [type, entry] of Object.entries(row.dict ?? {})) {
      list.push({
        type,
        cv: (entry?.cvName ?? []).map((name) => String(name).replace(/ /g, ' ').trim()).filter(Boolean),
        key: String(entry?.wordkey ?? row.charId),
      })
    }
  }
  const types = {}
  for (const [type, row] of Object.entries(charword?.voiceLangTypeDict ?? {})) types[type] = String(row?.name ?? type)
  return { words, langs, types }
}

/** handbook_info_table → { charId: [[标题, 正文], ...] } */
export function extractLangRecords(table) {
  const out = {}
  for (const [charId, entry] of Object.entries(table?.handbookDict ?? {})) {
    const sections = []
    for (const block of entry?.storyTextAudio ?? []) {
      const text = (block?.stories ?? []).map((story) => String(story?.storyText ?? '')).join('\n').trim()
      if (text) sections.push([String(block?.storyTitle ?? '').trim(), text])
    }
    if (sections.length) out[charId] = sections
  }
  return out
}

function lastCandidate(block) {
  const list = Array.isArray(block?.candidates) ? block.candidates : []
  return list[list.length - 1] ?? null
}

/** character_table (+ char_patch_table) → { charId: { name, trait, talents: [[名, 文]], skills: [skillId] } } */
export function extractLangChars(character, patch) {
  const rows = [...Object.entries(character ?? {}), ...Object.entries(patch?.patchChars ?? {})]
  const forms = patchForms(patch)
  const out = {}
  for (const [charId, row] of rows) {
    if (out[charId] || !charId.startsWith('char_') || !row?.name) continue
    const trait = lastCandidate(row.trait)
    const talents = []
    for (const block of row.talents ?? []) {
      const candidate = lastCandidate(block)
      if (!candidate?.name || candidate.isHideTalent) continue
      talents.push([String(candidate.name).trim(), fillTemplate(candidate.description, candidate.blackboard)])
    }
    out[charId] = {
      name: String(row.name).trim(),
      trait: trait ? fillTemplate(trait.overrideDescripton ?? row.description, trait.blackboard) : stripRich(row.description),
      talents,
      skills: (row.skills ?? []).map((entry) => entry?.skillId).filter(Boolean),
    }
    if (forms[charId]) out[charId].formOf = forms[charId]
  }
  return out
}

/** skill_table → { skillId: [名, 最高等级描述] } */
export function extractLangSkills(table) {
  const out = {}
  for (const [id, skill] of Object.entries(table ?? {})) {
    const levels = Array.isArray(skill?.levels) ? skill.levels : []
    const top = levels[levels.length - 1]
    if (!top?.name) continue
    out[id] = [String(top.name).trim(), fillTemplate(top.description, top.blackboard, { duration: Number(top.duration) })]
  }
  return out
}

const PARTS = {
  voices: { label: '语音', tables: ['excel/charword_table.json'], extract: ([charword]) => extractLangVoices(charword) },
  records: { label: '档案', tables: ['excel/handbook_info_table.json'], extract: ([table]) => extractLangRecords(table) },
  chars: {
    label: '干员名/特性/天赋',
    tables: ['excel/character_table.json', 'excel/char_patch_table.json'],
    optional: ['excel/char_patch_table.json'],
    extract: ([character, patch]) => extractLangChars(character, patch),
  },
  skills: { label: '技能', tables: ['excel/skill_table.json'], extract: ([table]) => extractLangSkills(table) },
}
export const LANG_PARTS = Object.keys(PARTS)

// ---------- 下载和缓存 ----------

export class LangStore {
  constructor(stateDir, { bases } = {}) {
    this.stateDir = stateDir
    this.bases = bases // 测试用：{ zh: [...], en: [...] }
    this.memo = new Map()
  }

  _bases(lang) {
    return this.bases?.[lang] ?? LANGS[lang].bases
  }

  /** 已经下载过的数据（不联网）；没有就是 null。 */
  cached(lang, part) {
    const key = `${lang}/${part}`
    if (this.memo.has(key)) return this.memo.get(key)
    const value = readJson(join(langDir(this.stateDir, lang), `${part}.json`), null)
    if (value) this.memo.set(key, value)
    return value
  }

  /** 拿一份数据，没有就下载。失败抛错。 */
  async get(lang, part, { refresh = false } = {}) {
    if (!refresh) {
      const hit = this.cached(lang, part)
      if (hit) return hit
    }
    const spec = PARTS[part]
    const tables = []
    for (const path of spec.tables) {
      try {
        tables.push(await fetchGameFile(path, { bases: this._bases(lang), as: 'json', timeoutMs: 180000 }))
      } catch (error) {
        if (!spec.optional?.includes(path)) throw new Error(`${LANGS[lang].server}${spec.label}下载失败：${error.message}`)
        tables.push(null)
      }
    }
    const value = spec.extract(tables)
    const dir = langDir(this.stateDir, lang)
    mkdirSync(dir, { recursive: true })
    writeJson(join(dir, `${part}.json`), value)
    this.memo.set(`${lang}/${part}`, value)
    return value
  }

  /** 批量拿：返回 { data: { lang: value }, failed: [文字] }，到 deadline 就停。 */
  async many(langs, part, { deadline = Infinity, refresh = false } = {}) {
    const data = {}
    const failed = []
    for (const lang of langs) {
      if (!refresh && this.cached(lang, part)) {
        data[lang] = this.cached(lang, part)
        continue
      }
      if (Date.now() >= deadline) {
        failed.push(`${LANGS[lang].server}${PARTS[part].label}：这次时间不够，再调一次接着下`)
        continue
      }
      try {
        data[lang] = await this.get(lang, part, { refresh })
      } catch (error) {
        failed.push(error.message)
      }
    }
    return { data, failed }
  }

  /** 剧情原文：一段一段按需下载并缓存。外服没上的剧情记成 null。 */
  async story(lang, id, format) {
    const file = join(langDir(this.stateDir, lang), 'stories.json')
    const key = `${lang}/stories`
    const cache = this.memo.get(key) ?? readJson(file, {})
    this.memo.set(key, cache)
    if (Object.hasOwn(cache, id)) return cache[id]
    let lines = null
    try {
      lines = parseStory(await fetchGameFile(storyPath(id), { bases: this._bases(lang) }), { format })
    } catch (error) {
      if (!/HTTP 404/.test(String(error.message))) throw error
    }
    cache[id] = lines && lines.length ? lines : null
    mkdirSync(langDir(this.stateDir, lang), { recursive: true })
    writeJson(file, cache)
    return cache[id]
  }
}

// ---------- 对照 ----------

const tag = (lang) => `[${LANGS[lang].label}]`

function dialectNote(texts) {
  const hits = texts.join('').match(CANTONESE_RE)?.length ?? 0
  return hits >= CANTONESE_MIN ? '台词里有粤语用字，像是粤语；游戏数据本身没写是哪种方言' : '游戏数据没写是哪种方言'
}

function voiceMap(list) {
  return new Map((list ?? []).map(([id, title, text]) => [id, { title, text }]))
}

// 拉丁字母的词按词头匹配，免得搜 Ch'en 命中 kitchen；中日韩照旧按子串
const LATIN_TERM = /^[a-z0-9]+$/
function termHit(text, term) {
  if (!LATIN_TERM.test(term)) return norm(text).includes(term)
  return String(text ?? '').normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}'’]+/u).some((word) => norm(word).startsWith(term))
}

export class LangCompare {
  constructor(corpus, stateDir, options = {}) {
    this.corpus = corpus
    this.store = options.store ?? new LangStore(stateDir, options)
  }

  /** 名字/id → charId 列表；会用已下载的各服干员名（能认 Ch'en、チェン 这种外服叫法）。 */
  async resolveChars(value, { allowDownload = true } = {}) {
    const raw = String(value ?? '').trim()
    if (!raw) return { chars: [], name: '' }
    if (/^char_/.test(raw)) return { chars: [raw], name: raw }
    const id = raw.replace(/^op\./, '')
    if (/^char_/.test(id)) return { chars: [id], name: id }
    const corpus = this.corpus
    const entityId = corpus.resolveId(raw)
    if (entityId && corpus.byId?.has(entityId)) {
      const entity = corpus._operatorNamed ? corpus._operatorNamed(corpus.byId.get(entityId)) : corpus.byId.get(entityId)
      const chars = corpus.charsByEntity?.get(entity.id) ?? []
      if (chars.length) return { chars: [...chars], name: entity.name }
      if (entity.id.startsWith('op.char_')) return { chars: [entity.id.slice(3)], name: entity.name }
    }
    // 按名字在各服干员表里找
    const key = norm(raw)
    const search = (table) => Object.entries(table ?? {}).filter(([, row]) => norm(row.name) === key).map(([charId]) => charId)
    for (const lang of ALL_LANGS) {
      const hits = search(this.store.cached(lang, 'chars'))
      if (hits.length) return { chars: hits, name: raw }
    }
    if (allowDownload) {
      // 看名字像哪国文字，就去下那个服的干员表来认
      const guess = /[\uac00-\ud7af]/.test(raw) ? 'ko' : /[\u3040-\u30ff]/.test(raw) ? 'ja' : /^[\x20-\x7e]+$/.test(raw) ? 'en' : 'zh'
      for (const lang of [...new Set([guess, 'zh'])]) {
        if (this.store.cached(lang, 'chars')) continue
        try {
          const hits = search(await this.store.get(lang, 'chars'))
          if (hits.length) return { chars: hits, name: raw }
        } catch {
          // 下不到就算了，下面报没找到
        }
      }
    }
    return { chars: [], name: raw }
  }

  _zhName(charId) {
    return this.corpus.operators?.get(charId)?.name ?? this.store.cached('zh', 'chars')?.[charId]?.name ?? charId
  }

  _names(charId, langs) {
    const names = []
    for (const lang of langs) {
      const name = lang === 'zh' ? this._zhName(charId) : this.store.cached(lang, 'chars')?.[charId]?.name
      if (name && !names.includes(name)) names.push(name)
    }
    return names.join(' / ')
  }

  async run(args = {}) {
    const deadline = Date.now() + (Number(args.budgetMs) || 100000)
    const { langs, dialect, unsupported } = parseLangs(args.langs)
    const maxChars = Math.max(800, Math.min(Number(args.maxChars) || 3200, 12000))
    const note = unsupported.length ? `不支持的语言：${unsupported.join('、')}。目前能对照：简中、英文、日文、韩文，外加中文方言配音。` : ''
    const finish = (text, failed = []) => {
      const tail = []
      if (failed.length) tail.push(`没下成：${failed.join('；')}`)
      if (note) tail.push(note)
      return truncate([text, ...tail].filter(Boolean).join('\n'), maxChars)
    }

    if (args.refresh === true) {
      const failed = []
      const done = []
      const wanted = { voice: ['voices'], cv: ['voices'], records: ['records'], skills: ['chars', 'skills'] }[args.view]
      const parts = wanted ?? LANG_PARTS
      for (const part of parts) {
        const result = await this.store.many(langs, part, { deadline, refresh: true })
        for (const lang of Object.keys(result.data)) done.push(`${LANGS[lang].server}${PARTS[part].label}`)
        failed.push(...result.failed)
      }
      return finish(done.length ? `重新下载了：${done.join('、')}。` : '这次什么都没下成。', failed)
    }

    const view = String(args.view ?? '').trim()
    const query = String(args.query ?? '').trim()
    const rawId = String(args.id ?? '').trim()

    if (!rawId && view === 'cv') return finish(...(await this._cvSearch(query, langs, dialect, deadline)))
    if (!rawId && query) return finish(...(await this._search(query, langs, deadline, args.limit)))
    if (!rawId) return finish('给 id（干员名、剧情 id 或 <剧情id>#<句号>），或者给 query 在各服语音里搜原句。')

    const at = rawId.match(/^(.+?)#(\d+)$/)
    const storyId = at ? at[1] : rawId
    if (this.corpus.storyById?.has(storyId) || /^story\./.test(storyId)) {
      return finish(...(await this._story(storyId, at ? Number(at[2]) : 0, langs, view === 'full', deadline)))
    }

    const { chars, name } = await this.resolveChars(rawId)
    if (!chars.length) return finish(`没找到干员「${rawId}」。先用 ark_find 找一下名字，或者直接给 char_xxx。`)
    const mode = view || 'voice'
    if (mode === 'cv') return finish(...(await this._cv(chars, langs, deadline)))
    if (mode === 'records') return finish(...(await this._records(chars, name, langs, args.title, deadline)))
    if (mode === 'skills') return finish(...(await this._skills(chars, langs, deadline)))
    return finish(...(await this._voices(chars, langs, dialect, args.title, deadline)))
  }

  async _voices(chars, langs, dialect, title, deadline) {
    const { data, failed } = await this.store.many(langs, 'voices', { deadline })
    const zh = data.zh
    if (!zh) return ['国服语音数据没下成，没法对照。', failed]
    const shown = langs.filter((lang) => data[lang])
    const filter = norm(title)
    const parts = [QUOTE_NOTICE]
    for (const charId of chars) {
      const base = voiceMap(zh.words[charId])
      if (!base.size) {
        parts.push(`【${this._zhName(charId)}】没有语音。`)
        continue
      }
      const topolect = dialect ? (zh.langs[charId] ?? []).find((row) => row.type === 'CN_TOPOLECT') : null
      const dialectWords = topolect ? voiceMap(zh.words[topolect.key]) : null
      const header = [`【${this._names(charId, shown)}】语音对照 · ${shown.map((lang) => LANGS[lang].label).join(' / ')}${dialectWords ? ' / 中文方言' : ''}`]
      if (dialect && !topolect) header.push('（这个干员没有中文方言配音）')
      if (topolect) header.push(`（方言配音：${topolect.cv.join('、') || '未署名'}；${dialectNote([...dialectWords.values()].map((row) => row.text))}）`)
      parts.push(header.join(''))
      const missing = {}
      for (const [voiceId, row] of base) {
        if (filter && !norm(row.title).includes(filter)) continue
        parts.push(`· ${row.title}`)
        for (const lang of shown) {
          if (lang === 'zh') {
            parts.push(`  ${tag('zh')} ${row.text}`)
            if (dialectWords?.has(voiceId)) {
              const text = dialectWords.get(voiceId).text
              parts.push(`  [方言] ${text === row.text ? '（文本同普通话）' : text}`)
            }
            continue
          }
          const other = voiceMap(data[lang].words[charId]).get(voiceId)
          if (other) parts.push(`  ${tag(lang)} ${other.text}`)
          else missing[lang] = (missing[lang] ?? 0) + 1
        }
      }
      for (const [lang, count] of Object.entries(missing)) {
        const total = voiceMap(data[lang].words[charId]).size
        parts.push(total
          ? `${LANGS[lang].server}少 ${count} 条对不上（外服版本落后或删改过）。`
          : `${LANGS[lang].server}还没有这个干员（外服进度落后国服）。`)
      }
    }
    parts.push('出处：游戏数据 charword_table（各服）')
    return [parts.join('\n'), failed]
  }

  async _cv(chars, langs, deadline) {
    const { data, failed } = await this.store.many(langs, 'voices', { deadline })
    const zh = data.zh
    if (!zh) return ['国服语音数据没下成，查不了配音。', failed]
    const parts = []
    for (const charId of chars) {
      const list = zh.langs[charId] ?? []
      parts.push(`【${this._names(charId, langs)}】配音语种 ${list.length} 种`)
      if (!list.length) {
        parts.push('  游戏数据里没有配音信息。')
        continue
      }
      for (const row of list) {
        const label = zh.types[row.type] ?? row.type
        let line = `  ${label}：${row.cv.join('、') || '未署名'}`
        if (row.type === 'CN_TOPOLECT') {
          line += `（${dialectNote(voiceMap(zh.words[row.key]).size ? [...voiceMap(zh.words[row.key]).values()].map((v) => v.text) : [])}）`
        } else if (row.key !== charId) {
          const same = voiceMap(zh.words[row.key])
          const main = voiceMap(zh.words[charId])
          const identical = [...same].every(([id, v]) => main.get(id)?.text === v.text)
          if (!identical) line += '（有单独的一套台词文本）'
        }
        const others = []
        for (const lang of langs) {
          if (lang === 'zh' || !data[lang]) continue
          const row2 = (data[lang].langs[charId] ?? []).find((item) => item.type === row.type)
          const names = row2?.cv.join('、')
          if (names && names !== row.cv.join('、')) others.push(`${LANGS[lang].server}数据写作 ${names}`)
        }
        if (others.length) line += `；${others.join('，')}`
        parts.push(line)
      }
    }
    parts.push('出处：游戏数据 charword_table 的 voiceLangDict')
    return [parts.join('\n'), failed]
  }

  /** 不给 id：按声优名找干员，或者 langs=方言 / query=方言 列出全部有方言配音的干员。 */
  async _cvSearch(query, langs, dialect, deadline) {
    const { data, failed } = await this.store.many(['zh'], 'voices', { deadline })
    const zh = data.zh
    if (!zh) return ['国服语音数据没下成，查不了配音。', failed]
    const q = norm(query)
    const wantType = Object.entries(zh.types).find(([type, label]) => q && (norm(label).includes(q) || norm(type) === q))?.[0]
      ?? (dialect || ['方言', '粤语', 'dialect'].includes(q) ? 'CN_TOPOLECT' : '')
    const hits = []
    for (const [charId, list] of Object.entries(zh.langs)) {
      for (const row of list) {
        const byType = wantType && row.type === wantType
        const byCv = !wantType && q && row.cv.some((name) => norm(name).includes(q))
        if (byType || byCv) hits.push({ charId, row })
      }
    }
    if (!wantType && !q) {
      const counts = {}
      for (const list of Object.values(zh.langs)) for (const row of list) counts[row.type] = (counts[row.type] ?? 0) + 1
      const lines = ['配音语种一览（国服数据，按干员数）：']
      for (const [type, count] of Object.entries(counts).sort((a, b) => b[1] - a[1])) lines.push(`  ${zh.types[type] ?? type}（${type}）：${count} 个`)
      lines.push('查某种语种：view=cv query=方言 / 意大利语…；查声优：view=cv query=<声优名>。')
      return [lines.join('\n'), failed]
    }
    if (!hits.length) return [`没找到${wantType ? `「${zh.types[wantType] ?? wantType}」配音` : `声优「${query}」`}。`, failed]
    const title = wantType ? `${zh.types[wantType] ?? wantType}配音 ${hits.length} 个：` : `声优「${query}」配过 ${hits.length} 个：`
    const lines = [title]
    for (const { charId, row } of hits) {
      const extra = wantType ? `：${row.cv.join('、') || '未署名'}` : `（${zh.types[row.type] ?? row.type}）`
      let hint = ''
      if (row.type === 'CN_TOPOLECT') hint = /像是粤语/.test(dialectNote([...voiceMap(zh.words[row.key]).values()].map((v) => v.text))) ? '，像粤语' : ''
      lines.push(`  ${this._zhName(charId)}${extra}${hint}`)
    }
    if (wantType === 'CN_TOPOLECT') lines.push('游戏数据只写「中文-方言」，不写具体哪种；「像粤语」是按台词用字推的。看台词：ark_lang id=<干员> langs=方言。')
    return [lines.join('\n'), failed]
  }

  async _records(chars, name, langs, title, deadline) {
    const { data, failed } = await this.store.many(langs, 'records', { deadline })
    if (!data.zh) return ['国服档案数据没下成，没法对照。', failed]
    const shown = langs.filter((lang) => data[lang])
    const filter = norm(title)
    const parts = [QUOTE_NOTICE]
    for (const charId of chars) {
      const base = data.zh[charId]
      if (!base) {
        parts.push(`【${this._zhName(charId)}】没有干员档案。`)
        continue
      }
      parts.push(`【${this._names(charId, shown)}】档案对照`)
      const counts = shown.map((lang) => [lang, data[lang][charId]?.length ?? 0])
      const off = counts.filter(([lang, count]) => lang !== 'zh' && count !== base.length)
      for (const [lang, count] of off) {
        parts.push(count ? `（${LANGS[lang].server}档案 ${count} 段、国服 ${base.length} 段，按顺序对，后面可能错位）` : `（${LANGS[lang].server}还没有这个干员的档案）`)
      }
      base.forEach(([sectionTitle, text], index) => {
        if (filter && !norm(sectionTitle).includes(filter)) return
        parts.push(`\n【${sectionTitle || `第${index + 1}段`}】`)
        parts.push(`${tag('zh')} ${text}`)
        for (const lang of shown) {
          if (lang === 'zh') continue
          const other = data[lang][charId]?.[index]
          if (other) parts.push(`${tag(lang)}${other[0] ? `（${other[0]}）` : ''} ${other[1]}`)
        }
      })
    }
    if (!filter && parts.join('').length > 4000) parts.push('\n太长了可以加 title=<段名>（比如 档案资料一）只看一段。')
    parts.push('出处：游戏数据 handbook_info_table（各服）')
    return [parts.join('\n'), failed]
  }

  async _skills(chars, langs, deadline) {
    const charsData = await this.store.many(langs, 'chars', { deadline })
    const skillsData = await this.store.many(langs, 'skills', { deadline })
    const failed = [...charsData.failed, ...skillsData.failed]
    if (!charsData.data.zh) return ['国服干员数据没下成，没法对照。', failed]
    const shown = langs.filter((lang) => charsData.data[lang])
    const parts = [QUOTE_NOTICE]
    for (const charId of chars) {
      const row = (lang) => charsData.data[lang]?.[charId]
      if (!row('zh')) {
        parts.push(`【${charId}】国服数据里没有。`)
        continue
      }
      parts.push(`【${this._names(charId, shown)}】技能对照`)
      const absent = shown.filter((lang) => lang !== 'zh' && !row(lang))
      for (const lang of absent) parts.push(`（${LANGS[lang].server}还没有这个干员）`)
      const present = shown.filter((lang) => row(lang))
      parts.push('特性：')
      for (const lang of present) parts.push(`  ${tag(lang)} ${row(lang).trait}`)
      row('zh').talents.forEach((_, index) => {
        parts.push(`天赋${index + 1}：`)
        for (const lang of present) {
          const talent = row(lang).talents[index]
          if (talent) parts.push(`  ${tag(lang)} ${talent[0]}：${talent[1]}`)
        }
      })
      row('zh').skills.forEach((skillId, index) => {
        parts.push(`技能${index + 1}（最高等级描述）：`)
        for (const lang of present) {
          const skill = skillsData.data[lang]?.[skillId]
          if (skill) parts.push(`  ${tag(lang)} ${skill[0]}：${skill[1].replace(/\n/g, ' ')}`)
        }
      })
    }
    parts.push('出处：游戏数据 character_table / skill_table（各服）')
    return [parts.join('\n'), failed]
  }

  async _story(id, at, langs, full, deadline) {
    const story = this.corpus.storyById?.get(id)
    const title = story?.title ?? id
    const format = story?.format ?? 'dialog'
    const failed = []
    const lines = {}
    for (const lang of langs) {
      if (lang === 'zh' && story && !story.pending && story.lines.length) {
        lines.zh = story.lines
        continue
      }
      if (Date.now() >= deadline) {
        failed.push(`${LANGS[lang].server}剧情：这次时间不够`)
        continue
      }
      try {
        lines[lang] = await this.store.story(lang, id, format)
      } catch (error) {
        failed.push(`${LANGS[lang].server}剧情：${error.message}`)
      }
    }
    if (!lines.zh) return [`【${title}】国服原文没拿到，没法对照。`, failed]
    const shown = langs.filter((lang) => lines[lang])
    const parts = [`【${title}】剧情对照 · ${shown.map((lang) => LANGS[lang].label).join(' / ')}`, QUOTE_NOTICE]
    for (const lang of langs) {
      if (lang !== 'zh' && Object.hasOwn(lines, lang) && !lines[lang]) parts.push(`（${LANGS[lang].server}还没上这段剧情）`)
    }
    const total = lines.zh.length
    for (const lang of shown) {
      if (lang !== 'zh' && lines[lang].length !== total) {
        parts.push(`（${LANGS[lang].label}有 ${lines[lang].length} 句、简中 ${total} 句，句数对不上：按顺序硬排，可能错位，拿说话人对一下）`)
      }
    }
    let start = 0
    let end = Math.min(total, full ? total : 12)
    if (at > 0) {
      const index = Math.min(at, total) - 1
      start = Math.max(0, index - 3)
      end = Math.min(total, index + 4)
    }
    for (let i = start; i < end; i += 1) {
      parts.push(`${at > 0 && i === at - 1 ? '→ ' : ''}第${i + 1}句`)
      for (const lang of shown) {
        const line = lines[lang][i]
        if (line) parts.push(`  ${tag(lang)} ${line.speaker}：${line.text}`)
      }
    }
    if (end < total && at <= 0) parts.push(`…共 ${total} 句，view=full 看全文，或 id=${id}#<句号> 看某句前后。`)
    return [parts.join('\n'), failed]
  }

  /** 在各服语音里搜原句（比如拿英文/日文台词反查中文）。 */
  async _search(query, langs, deadline, limit) {
    const terms = query.split(/\s+/).map(norm).filter(Boolean)
    const max = Math.max(1, Math.min(Number(limit) || 8, 30))
    const { data, failed } = await this.store.many(langs, 'voices', { deadline })
    const zh = data.zh
    const hits = []
    for (const lang of langs) {
      if (!data[lang]) continue
      for (const [wordKey, list] of Object.entries(data[lang].words)) {
        for (const [voiceId, title, text] of list) {
          if (!terms.every((term) => termHit(text, term))) continue
          hits.push({ lang, wordKey, voiceId, title, text })
          if (hits.length >= max) break
        }
        if (hits.length >= max) break
      }
      if (hits.length >= max) break
    }
    if (!hits.length) return [`各服语音里没搜到「${query}」。剧情台词的外文版要按段下：ark_lang id=<剧情id>。`, failed]
    const lines = [`语音命中 ${hits.length} 条：`, QUOTE_NOTICE]
    hits.forEach((hit, index) => {
      const charId = hit.wordKey.match(/^(char_[^_]+_[^_#]+)/)?.[1] ?? hit.wordKey
      const zhText = voiceMap(zh?.words[hit.wordKey]).get(hit.voiceId)
      lines.push(`${index + 1}. ${this._zhName(charId)} · ${zhText?.title ?? hit.title} ${tag(hit.lang)} ${oneLine(hit.text, 100)}`)
      if (hit.lang !== 'zh' && zhText) lines.push(`   ${tag('zh')} ${oneLine(zhText.text, 100)}`)
    })
    return [lines.join('\n'), failed]
  }
}

/** ark_lang 工具定义（DSH 和 MCP 共用）。 */
export function createLangTool(corpus, stateDir, options = {}) {
  const compare = new LangCompare(corpus, stateDir, options)
  return {
    name: 'ark_lang',
    description:
      '多语言对照：同一个干员的语音、档案、技能，或同一段剧情台词，并排看国服简中和国际服英文、日服、韩服原文；view=cv 查配音语种和声优（含中文方言配音，比如陈、诗怀雅、年、夕的方言版）。langs 可填 ja,en,ko,方言 或 all。第一次用某个服的数据要联网下载，之后走本地缓存。'
      + ' (Multilingual side-by-side: compare an operator\'s voice lines, records and skills, or a story passage, across CN Simplified Chinese, Global English, Japanese and Korean. view=cv lists voice languages and voice actors, including Chinese regional-dialect dubs. First use of a server\'s data downloads it.)',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '干员名/id（中外文名都行），或剧情 id，或 <剧情id>#<句号>。 (Operator name or id in any language, a story id, or <story id>#<line>.)' },
        view: {
          type: 'string',
          enum: ['voice', 'records', 'skills', 'cv', 'full'],
          description: '干员默认 voice；records 档案，skills 特性天赋技能，cv 配音语种和声优；剧情用 full 看全文。不给 id 只给 query + view=cv 是按声优或语种找干员。 (Default voice for operators; records, skills, cv for voice languages/actors; full for a whole story. view=cv without id searches by voice actor or language.)',
        },
        langs: { type: 'string', description: '要哪些语言，逗号隔开：zh/en/ja/ko/方言/all，默认 all。繁中（台服）暂不支持。 (Languages, comma-separated: zh/en/ja/ko/dialect/all; default all. Traditional Chinese is not supported.)' },
        title: { type: 'string', description: '只看标题里带这个词的语音或档案段，比如 交谈1、档案资料一。 (Only voice lines / record sections whose title contains this.)' },
        query: { type: 'string', description: '不给 id 时：在各服语音里搜原句（能拿外文台词反查中文）；view=cv 时是声优名或语种（如 方言、意大利语）。 (Without id: search voice lines in the chosen languages; with view=cv: a voice actor name or a language.)' },
        limit: { type: 'number', description: 'query 搜索最多列几条，默认 8。 (Max search results, default 8.)' },
        refresh: { type: 'boolean', description: '重新下载这些语言的数据（游戏更新后用）。 (Re-download the data for these languages.)' },
        maxChars: { type: 'number', description: '最多返回多少字，默认 3200。 (Max characters to return, default 3200.)' },
      },
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false },
      render: (_args, value) => [{ type: 'text', text: String(value?.text ?? '') }],
    },
    timeoutMs: 120000,
    isConcurrencySafe: () => true,
    execute: async (args) => {
      try {
        return { text: await compare.run(args ?? {}) }
      } catch (error) {
        return { text: `多语言对照出错：${error.message}。本地数据还能用；别把失败当成查到了。` }
      }
    },
  }
}
