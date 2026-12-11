import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// 剧情和干员档案原文不随插件分发：插件只带 数据/text-index.json（标题、章节、路径），
// 原文装好后从 Kengxxiao/ArknightsGameData 拉到 stateDir/text/ 里。
export const GAMEDATA_BASES = [
  'https://fastly.jsdelivr.net/gh/Kengxxiao/ArknightsGameData@master/zh_CN/gamedata/',
  'https://raw.githubusercontent.com/Kengxxiao/ArknightsGameData/master/zh_CN/gamedata/',
]

const LINE_RE = /^\[name="([^"]*)"\]\s*(.*)$/
const TAG_RE = /\[[^\]]*\]/
const USER_AGENT = 'dsh-ark-lore (game data fetch)'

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

/** 依次试几个镜像，第一个通的就用。 */
export async function fetchGameFile(path, { bases = GAMEDATA_BASES, as = 'text', timeoutMs = 30000 } = {}) {
  let lastError = null
  for (const base of bases) {
    try {
      const response = await fetch(base + path, {
        headers: { 'user-agent': USER_AGENT },
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (!response.ok) {
        lastError = new Error(`HTTP ${response.status}`)
        continue
      }
      return as === 'json' ? await response.json() : await response.text()
    } catch (error) {
      lastError = error
    }
  }
  throw lastError ?? new Error('没有可用的下载地址')
}

/** handbook_info_table → { 'op.<charId>': { name, sections, source } }，只取 wanted 里的干员。 */
export function recordsFromHandbook(table, wanted) {
  const dict = table?.handbookDict ?? {}
  const out = {}
  for (const id of wanted) {
    const entry = dict[String(id).replace(/^op\./, '')]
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

export function textDir(stateDir) {
  return join(stateDir, 'text')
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

export function readTextCache(stateDir) {
  const dir = textDir(stateDir)
  const stories = readJson(join(dir, 'stories.json'), [])
  const records = readJson(join(dir, 'records.json'), {})
  return {
    stories: Array.isArray(stories) ? stories : [],
    records: records && typeof records === 'object' && !Array.isArray(records) ? records : {},
  }
}

async function pool(items, size, worker) {
  let next = 0
  const runners = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const index = next++
      await worker(items[index], index)
    }
  })
  await Promise.all(runners)
}

/**
 * 把还没下载的原文拉下来，存进 stateDir/text/。可以分几次跑：每次最多 limit 段剧情，
 * 到 deadline（毫秒时间戳）就停，下次接着拉。
 */
export async function downloadText({ corpus, stateDir, limit = Infinity, deadline = Infinity, concurrency = 8, bases, onProgress }) {
  const dir = textDir(stateDir)
  mkdirSync(dir, { recursive: true })
  const cache = readTextCache(stateDir)
  const result = { stories: 0, records: 0, failed: [], remainingStories: 0, remainingRecords: 0 }

  const pendingRecords = [...corpus.pendingRecords]
  if (pendingRecords.length && Date.now() < deadline) {
    try {
      const table = await fetchGameFile('excel/handbook_info_table.json', { bases, as: 'json', timeoutMs: 120000 })
      const fresh = recordsFromHandbook(table, pendingRecords)
      Object.assign(cache.records, fresh)
      writeJson(join(dir, 'records.json'), cache.records)
      result.records = corpus.addRecords(fresh)
    } catch (error) {
      result.failed.push(`干员档案：${error.message}`)
    }
  }

  const pending = corpus.stories.filter((story) => story.pending).slice(0, limit)
  let sinceSave = 0
  const save = () => {
    writeJson(join(dir, 'stories.json'), cache.stories)
    sinceSave = 0
  }
  await pool(pending, concurrency, async (story) => {
    if (Date.now() >= deadline) return
    try {
      const text = await fetchGameFile(storyPath(story.id), { bases })
      const lines = parseStory(text, { format: story.format })
      if (!lines.length) {
        result.failed.push(`${story.title}：正文是空的`)
        return
      }
      cache.stories.push({ id: story.id, lines })
      corpus.fillStory(story.id, lines)
      result.stories++
      if (++sinceSave >= 100) save()
      onProgress?.(result.stories, pending.length)
    } catch (error) {
      result.failed.push(`${story.title}：${error.message}`)
    }
  })
  save()
  corpus.reindex()

  result.remainingStories = corpus.stories.filter((story) => story.pending).length
  result.remainingRecords = corpus.pendingRecords.size
  return result
}
