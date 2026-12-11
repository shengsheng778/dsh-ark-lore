// 新活动追更：游戏数据一更新，就拉新剧情、刷新干员/敌人数据，出一份「本期新增人物和事件」摘要。
// 摘要和上次看到的清单存在 stateDir/updates/ 下：snapshot.json 记已见过的东西，每次的摘要另存一份 .md。
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { downloadGameData, fetchGameFile, parseStory } from './fulltext.js'
import { PROFESSION_LABEL, stripRich } from './gamedata.js'

const ENTRY_LABEL = {
  ACTIVITY: '活动',
  MINI_ACTIVITY: '故事集',
  MAINLINE: '主线',
  NONE: '其他剧情',
}

function readJson(file, fallback) {
  if (!existsSync(file)) return fallback
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

function writeJson(file, value, pretty = false) {
  const tmp = `${file}.tmp`
  writeFileSync(tmp, pretty ? `${JSON.stringify(value, null, 2)}\n` : JSON.stringify(value), 'utf8')
  renameSync(tmp, file)
}

export function updatesDir(stateDir) {
  return join(stateDir, 'updates')
}

function loadDynamic(stateDir) {
  const doc = readJson(join(stateDir, 'dynamic.json'), {})
  return {
    ...doc,
    memes: Array.isArray(doc?.memes) ? doc.memes : [],
    stories: Array.isArray(doc?.stories) ? doc.stories : [],
  }
}

function saveDynamic(stateDir, dynamic) {
  mkdirSync(stateDir, { recursive: true })
  writeFileSync(join(stateDir, 'dynamic.json'), `${JSON.stringify(dynamic, null, 2)}\n`, 'utf8')
}

/** data_version.txt → { version, change, date } */
export function parseDataVersion(text) {
  const source = String(text ?? '')
  const version = source.match(/VersionControl:\s*([^\s]+)/)?.[1] ?? ''
  const change = source.match(/Change:\s*(\d+)/)?.[1] ?? ''
  const date = source.match(/on\s+(\d{4}\/\d{2}\/\d{2})/)?.[1]?.replaceAll('/', '-') ?? ''
  return { version, change, date }
}

function storyIdOf(txt) {
  return `story.${String(txt).replaceAll('/', '.')}`
}

function infoPath(storyInfo) {
  // 剧情简介在 story/[uc]info/... 下，方括号要转义
  return `story/%5Buc%5D${String(storyInfo).replace(/^info\//, 'info/')}.txt`
}

/** story_review_table → [{ id, name, type, start, stories: [{ id, txt, code, name, tag, info }] }]，按开始时间排。 */
export function listActivities(table) {
  const out = []
  for (const [key, entry] of Object.entries(table ?? {})) {
    if (!entry || typeof entry !== 'object') continue
    const stories = []
    for (const item of entry.infoUnlockDatas ?? []) {
      const txt = String(item?.storyTxt ?? '').trim()
      if (!txt) continue
      stories.push({
        id: storyIdOf(txt),
        txt,
        code: String(item.storyCode ?? '').trim(),
        name: String(item.storyName ?? txt.split('/').pop()).trim(),
        tag: String(item.avgTag ?? '').trim(),
        info: String(item.storyInfo ?? '').trim(),
      })
    }
    out.push({
      id: String(entry.id ?? key),
      name: String(entry.name ?? '活动').trim(),
      type: String(entry.entryType ?? 'NONE'),
      start: Number(entry.startTime) > 0 ? Number(entry.startTime) : 0,
      stories,
    })
  }
  out.sort((a, b) => a.start - b.start || a.id.localeCompare(b.id))
  return out
}

function storyTitle(activity, story) {
  return `${activity.name}${story.code ? ` ${story.code}` : ''} · ${story.name}${story.tag ? `（${story.tag}）` : ''}`
}

/**
 * 把库里还没有的剧情拉下来，写进 stateDir/dynamic.json 并入库。
 * 返回 { added: [标题（句数）], fresh: 待拉总数, failed: [文字] }。
 */
export async function syncStories({ corpus, stateDir, limit = 40, table, bases, deadline = Infinity }) {
  const activities = listActivities(table ?? await fetchGameFile('excel/story_review_table.json', { bases, as: 'json' }))
  const seen = new Set()
  const fresh = []
  for (const activity of activities) {
    for (const story of activity.stories) {
      if (seen.has(story.id) || corpus.storyById.has(story.id)) continue
      seen.add(story.id)
      fresh.push({ activity, story })
    }
  }
  const added = []
  const failed = []
  let empty = 0
  for (const { activity, story } of fresh.slice(0, limit)) {
    if (Date.now() >= deadline) {
      failed.push('时间不够，剩下的下次再拉')
      break
    }
    let text = ''
    try {
      text = await fetchGameFile(`story/${story.txt}.txt`, { bases })
    } catch (error) {
      failed.push(`${storyTitle(activity, story)}：${error.message}`)
      continue
    }
    const lines = parseStory(text)
    if (!lines.length) {
      empty++
      continue
    }
    const raw = {
      id: story.id,
      title: storyTitle(activity, story),
      chapter: activity.name,
      file: story.txt.split('/').pop(),
      lines,
      source: `游戏数据 ${story.txt}`,
    }
    const dynamic = loadDynamic(stateDir)
    dynamic.stories.push(raw)
    saveDynamic(stateDir, dynamic)
    corpus.addStory(raw, false)
    added.push(`${raw.title}（${lines.length} 句）`)
  }
  if (added.length) corpus.reindex()
  // left：还没拉的（没台词的空剧情不算，免得每次都喊没拉完）
  return { added, fresh: fresh.length, left: Math.max(0, fresh.length - added.length - empty), failed }
}

function operatorRows(character) {
  const out = []
  for (const [charId, row] of Object.entries(character ?? {})) {
    if (!charId.startsWith('char_') || !row?.name || row.isNotObtainable) continue
    if (!PROFESSION_LABEL[row.profession]) continue
    const rarity = typeof row.rarity === 'number' ? row.rarity + 1 : Number(String(row.rarity ?? '').match(/(\d)/)?.[1] ?? 0)
    out.push({
      id: charId,
      name: String(row.name).trim(),
      rarity,
      profession: PROFESSION_LABEL[row.profession],
      usage: stripRich(row.itemUsage),
      desc: stripRich(row.itemDesc),
    })
  }
  return out
}

function enemyRows(table) {
  const out = []
  for (const row of Object.values(table?.enemyData ?? {})) {
    if (!row?.enemyId || !row.name || row.hideInHandbook) continue
    out.push({ id: `enemy.${row.enemyId}`, name: String(row.name).trim(), level: String(row.enemyLevel ?? '') })
  }
  return out
}

function dateOf(seconds) {
  if (!seconds) return ''
  return new Date(seconds * 1000).toISOString().slice(0, 10)
}

/** 最近一份摘要（不联网）。 */
export function latestDigest(stateDir) {
  const dir = updatesDir(stateDir)
  if (!existsSync(dir)) return null
  const files = readdirSync(dir).filter((name) => name.endsWith('.md')).sort()
  if (!files.length) return null
  const file = join(dir, files[files.length - 1])
  return { file, text: readFileSync(file, 'utf8') }
}

/**
 * 查游戏数据有没有更新；有就出摘要（新活动/剧情、新干员、新敌人），sync=true 时顺手把新剧情拉进库、刷新干员和敌人数据。
 * force=true 时版本号没变也重新比一遍。
 */
export async function checkUpdates({ corpus, stateDir, bases, sync = true, force = false, storyLimit = 80, deadline = Infinity, summaries = 6, now = new Date() }) {
  const dir = updatesDir(stateDir)
  mkdirSync(dir, { recursive: true })
  const snapshotFile = join(dir, 'snapshot.json')
  const snapshot = readJson(snapshotFile, null)
  const data = parseDataVersion(await fetchGameFile('excel/data_version.txt', { bases }))
  const versionLabel = [data.version && `v${data.version}`, data.date && `（${data.date}）`].filter(Boolean).join('')

  if (snapshot && !force && snapshot.change && snapshot.change === data.change && snapshot.version === data.version) {
    const notes = [`游戏数据没更新，还是 ${versionLabel || '上次的版本'}。`]
    // 上次没拉完的新剧情接着拉
    if (sync && snapshot.pendingSync > 0) {
      const synced = await syncStories({ corpus, stateDir, limit: storyLimit, bases, deadline })
      snapshot.pendingSync = synced.left
      notes.push(synced.added.length ? `接着把上次没拉完的新剧情拉进库 ${synced.added.length} 段${snapshot.pendingSync ? `，还剩 ${snapshot.pendingSync} 段` : '，拉完了'}。` : '上次剩下的剧情这次也没拉下来。')
    }
    snapshot.checkedAt = now.toISOString()
    writeJson(snapshotFile, snapshot, true)
    const last = latestDigest(stateDir)
    if (last) notes.push(`上次的摘要：${last.file}`)
    return { changed: false, text: notes.join('') }
  }

  const failed = []
  const table = await fetchGameFile('excel/story_review_table.json', { bases, as: 'json' })
  const activities = listActivities(table)
  let character = null
  let enemyTable = null
  try {
    character = await fetchGameFile('excel/character_table.json', { bases, as: 'json', timeoutMs: 180000 })
  } catch (error) {
    failed.push(`干员表：${error.message}`)
  }
  try {
    enemyTable = await fetchGameFile('excel/enemy_handbook_table.json', { bases, as: 'json', timeoutMs: 180000 })
  } catch (error) {
    failed.push(`敌人表：${error.message}`)
  }
  const operators = character ? operatorRows(character) : []
  const enemies = enemyTable ? enemyRows(enemyTable) : []

  // 基线：有上次的清单就跟它比；第一次跑就跟库里已有的比（随包的剧情目录 + 下载过的干员/敌人）
  const first = !snapshot
  const knownStories = new Set(snapshot?.stories ?? corpus.stories.map((story) => story.id))
  const knownOps = snapshot?.operators ? new Set(snapshot.operators) : (corpus.operators.size ? new Set(corpus.operators.keys()) : null)
  const knownEnemies = snapshot?.enemies ? new Set(snapshot.enemies) : (corpus.enemies.length ? new Set(corpus.enemies.map((row) => row.id)) : null)

  const newActivities = []
  for (const activity of activities) {
    const fresh = activity.stories.filter((story) => !knownStories.has(story.id))
    if (fresh.length) newActivities.push({ ...activity, fresh })
  }
  const newOps = knownOps ? operators.filter((row) => !knownOps.has(row.id)) : []
  const newEnemies = knownEnemies ? enemies.filter((row) => !knownEnemies.has(row.id)) : []

  // 剧情简介：每个新活动取第一段的简介，最多 summaries 个
  const blurbs = new Map()
  for (const activity of newActivities.filter((row) => row.type !== 'NONE').slice(-summaries)) {
    const story = activity.fresh.find((row) => row.info)
    if (!story || Date.now() >= deadline) continue
    try {
      const text = stripRich(await fetchGameFile(infoPath(story.info), { bases })).replace(/\s+/g, ' ').trim()
      if (text) blurbs.set(activity.id, text)
    } catch {
      // 简介拿不到不影响摘要
    }
  }

  let synced = null
  let refreshed = null
  if (sync) {
    synced = await syncStories({ corpus, stateDir, limit: storyLimit, table, bases, deadline })
    failed.push(...synced.failed)
    const parts = []
    if (newOps.length || (!corpus.operators.size && operators.length)) parts.push('operators', 'voices')
    if (newEnemies.length) parts.push('enemies')
    if (parts.length && corpus.operators.size + corpus.enemies.length > 0 && Date.now() < deadline) {
      refreshed = await downloadGameData({ corpus, stateDir, parts, bases, deadline })
      failed.push(...refreshed.failed)
    }
  }

  const day = now.toISOString().slice(0, 10)
  const lines = [`# 方舟记忆库 · 本期更新摘要`, '', `游戏数据 ${versionLabel || '版本未知'}，检查时间 ${day}。`]
  if (first) lines.push('', '第一次检查：跟库里已有的数据比，下面列的是库里还没有的；以后每次只列新增的。')
  const storyCount = newActivities.reduce((sum, row) => sum + row.fresh.length, 0)
  lines.push('', `## 新剧情（${newActivities.length} 个条目、${storyCount} 段）`)
  if (!newActivities.length) lines.push('', '没有新剧情。')
  const shownActivities = newActivities.filter((row) => row.type !== 'NONE')
  const others = newActivities.filter((row) => row.type === 'NONE')
  for (const activity of shownActivities.slice(-20)) {
    const when = dateOf(activity.start)
    lines.push('', `- **${activity.name}**（${ENTRY_LABEL[activity.type] ?? activity.type}${when ? `，${when} 开放` : ''}）：${activity.fresh.length} 段剧情`)
    if (blurbs.has(activity.id)) lines.push(`  - 简介：${blurbs.get(activity.id)}`)
    const sample = activity.fresh.slice(0, 4).map((story) => `${story.code ? `${story.code} ` : ''}${story.name}${story.tag ? `（${story.tag}）` : ''}`)
    lines.push(`  - 章节：${sample.join('、')}${activity.fresh.length > 4 ? ` 等 ${activity.fresh.length} 段` : ''}`)
  }
  if (shownActivities.length > 20) lines.push('', `…较早的还有 ${shownActivities.length - 20} 个条目没列。`)
  if (others.length) {
    lines.push('', `- 其他剧情（干员密录等）${others.reduce((sum, row) => sum + row.fresh.length, 0)} 段：${others.slice(0, 6).map((row) => row.name).join('、')}${others.length > 6 ? ' 等' : ''}`)
  }
  lines.push('', `## 新干员（${knownOps ? newOps.length : '这次没法比'}）`)
  if (!knownOps) lines.push('', '库里还没下载干员数据，这次没法比；先跑 ark_web action=fetch_text，下次就能列。')
  else if (!newOps.length) lines.push('', '没有新干员。')
  for (const op of newOps.slice(0, 30)) {
    lines.push(`- **${op.name}** ${op.rarity}★ ${op.profession}${op.usage ? `：${op.usage}` : ''}`)
  }
  if (newOps.length > 30) lines.push(`- …还有 ${newOps.length - 30} 个`)
  lines.push('', `## 新敌人（${knownEnemies ? newEnemies.length : '这次没法比'}）`)
  if (!knownEnemies) lines.push('', '库里还没下载敌人图鉴，这次没法比。')
  else if (!newEnemies.length) lines.push('', '没有新敌人。')
  if (newEnemies.length) lines.push('', newEnemies.slice(0, 40).map((row) => row.name).join('、') + (newEnemies.length > 40 ? ` 等 ${newEnemies.length} 个` : ''))
  if (sync) {
    lines.push('', '## 入库情况', '')
    lines.push(synced?.added.length ? `- 新剧情已拉进库 ${synced.added.length} 段${synced.left ? `（还剩 ${synced.left} 段，再跑一次 updates 或 sync_stories 接着拉）` : ''}。` : '- 没有要拉的新剧情。')
    if (refreshed?.done.length) lines.push(`- 刷新了：${refreshed.done.join('，')}。`)
    lines.push('- 新干员的配音语种、日英韩原文：ark_lang id=<干员名> view=cv。')
  }
  if (failed.length) lines.push('', `没成的：${failed.slice(0, 5).join('；')}`)
  const markdown = `${lines.join('\n')}\n`

  const file = join(dir, `${day}-${data.version || 'unknown'}.md`)
  writeFileSync(file, markdown, 'utf8')
  const allStories = new Set([...knownStories, ...activities.flatMap((activity) => activity.stories.map((story) => story.id))])
  writeJson(snapshotFile, {
    version: data.version,
    change: data.change,
    date: data.date,
    checkedAt: now.toISOString(),
    stories: [...allStories],
    operators: character ? operators.map((row) => row.id) : snapshot?.operators,
    enemies: enemyTable ? enemies.map((row) => row.id) : snapshot?.enemies,
    pendingSync: synced ? synced.left : 0,
  }, true)
  return { changed: true, text: markdown, file, newActivities, newOps, newEnemies, synced }
}

/** 距上次检查超过 hours 小时就后台查一次（插件 / MCP 启动时用）。返回 Promise 或 null。 */
export function autoCheck({ corpus, stateDir, hours = 20, logger, ...rest }) {
  const snapshot = readJson(join(updatesDir(stateDir), 'snapshot.json'), null)
  const last = Date.parse(snapshot?.checkedAt ?? '') || 0
  if (Date.now() - last < hours * 3600 * 1000) return null
  return checkUpdates({ corpus, stateDir, deadline: Date.now() + 10 * 60 * 1000, ...rest })
    .then((result) => {
      if (result.changed) logger?.info?.(`[ark-lore] 游戏数据有更新，摘要写到 ${result.file}`)
      return result
    })
    .catch((error) => {
      logger?.warn?.(`[ark-lore] 自动追更没成：${error.message}`)
      return null
    })
}
