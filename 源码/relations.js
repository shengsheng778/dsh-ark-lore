import { norm, oneLine, truncate } from './text.js'
import { QUOTE_NOTICE } from './corpus.js'

// 关系图谱 + 考据对照。都只读 Corpus 里已有的东西，不另存数据：
//   - 关系：势力归属、档案里的出身地、同一事件、剧情同场（同一段剧情里都开口说话）、档案/语音/设定卡里提到对方
//   - 考据：同一个人物（或关键词）在设定卡、时间线、本人和别人的档案、剧情台词、语音里的说法放在一起，顺带提示说法不一和「登场前就被提到」
// 剧情、档案、语音要先下载原文才有；没下载时只用插件自带的设定卡和时间线。
// 网页版会把这个文件和 corpus.js 拼在同一个作用域里，所以顶层名字都带 rel/cmp 前缀，别和 corpus.js 撞。

export const REL_TYPES = {
  member: { label: '所属', out: '属于', in: '成员' },
  origin: { label: '出身', out: '出身于', in: '出身于此的人' },
  event: { label: '同一事件', out: '同一事件', in: '同一事件' },
  story: { label: '剧情同场', out: '剧情同场', in: '剧情同场' },
  mention: { label: '提及', out: '提到了', in: '被提到' },
  inEvent: { label: '参与事件', out: '参与事件', in: '参与者' },
}
const REL_DIRECTED = new Set(['member', 'origin', 'mention', 'inEvent'])
const REL_EVIDENCE_MAX = 4
const REL_TEXT_KINDS = new Set(['person', 'org', 'nation', 'city'])
// 和普通词撞车太多的名字：关系图里不按「提及」连线（考据对照里指名查时照样搜）
const REL_STOP_NAMES = new Set([
  '深海', '北境', '先导', '总辖', '医生', '流星', '红云', '白雪', '松果', '布丁', '泡泡', '跃跃', '红豆', '豆苗',
  '冬时', '霜叶', '慕斯', '刻刀', '石英', '清流', '微风', '凛冬', '苇草', '极境', '万顷', '夜半', '渡桥', '断崖',
  '烈夏', '战车', '铸铁', '赤冬', '海沫', '白金', '四月', '隐现', '陨星', '苦艾', '雪绒', '天火', '惊蛰', '星源',
  '蜜蜡', '和弦', '至简', '折光', '桑葚', '刺玫', '莎草', '可颂', '火神', '暴雨', '极光', '洋灰', '空构', '杏仁',
  '初雪', '真理', '但书', '小满', '双月', '灰烬', '早露', '号角', '国度', '暴行', '空爆', '杰克', '罗兰', '魔王',
  '酒神', '白铁', '电弧', '真言', '水月', '黑键', '异客', '忍冬', '琴柳', '灵知', '闪击', '镜匠', '冰酿', '初旬',
  '响石', '截云', '吉星', '复奏', '薄绿', '时隙', '衡沙', '月禾', '冻河', '旅骨', '雪猎', '熔泉', '子月', '裂响',
  '火哨', '酸糖', '铅踝', '燧石', '角峰', '坚雷', '地灵', '云迹', '骋风', '暗索', '行铃', '褐果', '瑰盐', '青枳',
  '野鬃', '谜图', '寻澜', '鞭刃', '苍苔', '聆音', '慑砂', '寒檀', '星极', '协律', '远山', '夜烟', '斑点', '翎羽',
  '香草', '温米', '暮落', '稀音', '风絮', '明椒', '乌有', '深律', '深巡', '石棉', '火龙', '红', '安全', '整合',
])

// ---------- 小工具 ----------

const relPad = (n) => String(n).padStart(2, '0')
function relDate(time) {
  if (!time?.year) return '时间不明'
  const pre = time.precision === 'circa' ? '约' : ''
  return time.month ? `${pre}${time.year}-${relPad(time.month)}` : `${pre}${time.year}`
}
const relChars = (text) => [...String(text ?? '')].length
const relAscii = (text) => /^[\x00-\x7f]*$/.test(text)
const relWordChar = (ch) => Boolean(ch) && /[A-Za-z0-9]/.test(ch)

/** 多名字扫描器：按首字分桶，长名字优先，不重叠。比上千个名字拼正则快得多。 */
function relMatcher(entries) {
  const buckets = new Map()
  for (const entry of entries) {
    const first = entry.name[0]
    const list = buckets.get(first) ?? []
    list.push(entry)
    buckets.set(first, list)
  }
  for (const list of buckets.values()) list.sort((a, b) => b.name.length - a.name.length)
  return {
    scan(text) {
      const out = []
      const source = String(text ?? '')
      for (let i = 0; i < source.length;) {
        const list = buckets.get(source[i])
        let hit = null
        if (list) {
          for (const entry of list) {
            if (!source.startsWith(entry.name, i)) continue
            if (entry.ascii && (relWordChar(source[i - 1]) || relWordChar(source[i + entry.name.length]))) continue
            hit = entry
            break
          }
        }
        if (hit) {
          out.push({ id: hit.id, name: hit.name, index: i })
          i += hit.name.length
        } else {
          i += 1
        }
      }
      return out
    },
  }
}

/** 一句话里命中位置附近的片段。 */
function relSnippet(text, index, length, radius = 34) {
  const source = String(text ?? '')
  let start = Math.max(0, index - radius)
  let end = Math.min(source.length, index + length + radius)
  // 尽量停在句读上
  const before = source.slice(start, index)
  const cut = Math.max(before.lastIndexOf('。'), before.lastIndexOf('\n'), before.lastIndexOf('！'), before.lastIndexOf('？'))
  if (cut >= 0) start += cut + 1
  const after = source.slice(index + length, end)
  const stop = after.search(/[。！？\n]/)
  if (stop >= 0) end = index + length + stop + 1
  return `${start > 0 ? '…' : ''}${source.slice(start, end).replace(/\s+/g, ' ').trim()}${end < source.length ? '…' : ''}`
}

/** 说话人名字 → 实体 id。去掉括号里的注释（「阿米娅（通讯）」）。 */
function relSpeakerKey(speaker) {
  return norm(String(speaker ?? '').replace(/[（(][^）)]*[）)]/g, ''))
}

function relNameTables(corpus) {
  // 名字 → 实体，同名多个实体时只认主名那个；两个都是主名就算歧义，不用
  const primary = new Map()
  const alias = new Map()
  for (const entity of corpus.entities) {
    if (!REL_TEXT_KINDS.has(entity.type)) continue
    const key = entity.name
    if (primary.has(key) && primary.get(key) !== entity.id) primary.set(key, null)
    else primary.set(key, entity.id)
    for (const name of entity.aliases) {
      if (alias.has(name) && alias.get(name) !== entity.id) alias.set(name, null)
      else alias.set(name, entity.id)
    }
  }
  const byName = new Map()
  for (const [name, id] of alias) if (id) byName.set(name, id)
  for (const [name, id] of primary) {
    if (id) byName.set(name, id)
    else byName.delete(name)
  }
  const speaker = new Map()
  for (const [name, id] of byName) {
    const entity = corpus.byId.get(id)
    const key = norm(name)
    if (!key) continue
    // 说话人优先认人
    const current = speaker.get(key)
    if (!current || (entity.type === 'person' && corpus.byId.get(current)?.type !== 'person')) speaker.set(key, id)
  }
  const textEntries = []
  for (const [name, id] of byName) {
    if (relChars(name) < 2 || REL_STOP_NAMES.has(name)) continue
    if (relAscii(name) && name.length < 3) continue
    textEntries.push({ name, id, ascii: relAscii(name) })
  }
  return { byName, speaker, matcher: relMatcher(textEntries) }
}

/** 势力字符串（「炎-龙门」「罗德岛」「彩虹小队」）→ 节点 id；库里没卡的建一个虚拟节点。 */
function relFactionNode(corpus, name, groups) {
  const raw = String(name ?? '').trim()
  if (!raw) return ''
  const pick = (value) => {
    const id = corpus.aliasToId.get(norm(value))
    const entity = id ? corpus.byId.get(id) : null
    return entity && entity.type !== 'person' && entity.type !== 'concept' ? id : ''
  }
  const direct = pick(raw)
  if (direct) return direct
  const parts = raw.split(/[-·/]/).map((part) => part.trim()).filter(Boolean)
  for (const part of parts.slice().reverse()) {
    const id = pick(part)
    if (id) return id
  }
  const id = `group:${raw}`
  if (!groups.has(id)) groups.set(id, { id, label: raw, kind: 'group', faction: '' })
  return id
}

/** 剧情按上线先后排（text-index 里的 order；没有的放最后，保持原顺序）。 */
function relStorySequence(corpus) {
  return corpus.stories
    .map((story, index) => ({ story, index }))
    .sort((a, b) => (a.story.order ?? Infinity) - (b.story.order ?? Infinity) || a.index - b.index)
    .map((row) => row.story)
}

// ---------- 建图 ----------

const relCache = new WeakMap()

function relSignature(corpus) {
  const stats = [corpus.entities.length, corpus.events.length, corpus.records.size, corpus.voices?.size ?? 0]
  let lines = 0
  for (const story of corpus.stories) lines += story.lines.length
  stats.push(lines)
  return stats.join(':')
}

/**
 * 整张关系网。返回 { nodes: Map<id,{id,label,kind,faction}>, edges: [{type,a,b,weight,evidence:[...]}], adj: Map<id,[edge]> }。
 * 结果按语料内容缓存，下载原文后自动重建。
 */
export function relationGraph(corpus) {
  const signature = relSignature(corpus)
  const cached = relCache.get(corpus)
  if (cached && cached.signature === signature) return cached

  const nodes = new Map()
  const groups = new Map()
  for (const entity of corpus.entities) {
    nodes.set(entity.id, { id: entity.id, label: entity.name, kind: entity.type, faction: entity.faction })
  }
  for (const event of corpus.events) {
    nodes.set(event.id, { id: event.id, label: event.title, kind: 'event', faction: event.factions[0] ?? '', date: relDate(event.time) })
  }

  const edgeMap = new Map()
  const addEdge = (type, a, b, evidence) => {
    if (!a || !b || a === b) return
    let from = a
    let to = b
    if (!REL_DIRECTED.has(type) && from > to) [from, to] = [to, from]
    const key = `${type}|${from}|${to}`
    let edge = edgeMap.get(key)
    if (!edge) {
      edge = { type, a: from, b: to, weight: 0, evidence: [] }
      edgeMap.set(key, edge)
    }
    if (evidence) {
      const ref = evidence.ref ?? ''
      // 同一出处只算一次分量
      if (ref && edge.evidence.some((row) => row.ref === ref)) return
      edge.weight += 1
      if (edge.evidence.length < REL_EVIDENCE_MAX) edge.evidence.push(evidence)
      else edge.more = (edge.more ?? 0) + 1
    } else {
      edge.weight += 1
    }
  }

  // 1. 势力归属
  for (const entity of corpus.entities) {
    if (!entity.faction) continue
    const parent = relFactionNode(corpus, entity.faction, groups)
    if (parent && parent !== entity.id) addEdge('member', entity.id, parent, { kind: 'card', ref: `card:${entity.id}`, where: '设定卡', text: `所属：${entity.faction}` })
  }

  // 2. 事件：参与 + 同一事件
  for (const event of corpus.events) {
    const who = []
    for (const raw of event.entities) {
      const id = corpus.byId.has(raw) ? raw : corpus.aliasToId.get(norm(raw))
      if (id && !who.includes(id)) who.push(id)
    }
    const evidence = { kind: 'event', ref: event.id, where: `${relDate(event.time)} ${event.title}`, text: event.summary }
    for (const id of who) addEdge('inEvent', id, event.id, evidence)
    for (const name of event.factions) {
      const id = relFactionNode(corpus, name, groups)
      if (id && !who.includes(id)) addEdge('inEvent', id, event.id, evidence)
    }
    for (let i = 0; i < who.length; i += 1) {
      for (let j = i + 1; j < who.length; j += 1) addEdge('event', who[i], who[j], evidence)
    }
  }

  const tables = relNameTables(corpus)

  // 3. 设定卡里提到别人
  for (const entity of corpus.entities) {
    if (!REL_TEXT_KINDS.has(entity.type)) continue
    const text = [entity.summary, entity.body].filter(Boolean).join('\n')
    const seen = new Set()
    for (const hit of tables.matcher.scan(text)) {
      if (hit.id === entity.id || seen.has(hit.id)) continue
      seen.add(hit.id)
      addEdge('mention', entity.id, hit.id, { kind: 'card', ref: `card:${entity.id}`, where: `${entity.name} 设定卡`, text: relSnippet(text, hit.index, hit.name.length) })
    }
  }

  // 4. 档案：出身地 + 提到别人
  for (const [id, record] of corpus.records) {
    if (!corpus.byId.has(id)) continue
    const owner = corpus.byId.get(id)
    for (const section of record.sections) {
      const origin = section.text.match(/【出身地】\s*([^\n【]+)/)
      if (origin) {
        const place = origin[1].trim()
        const target = place && !/不明|未知|未公开|保密|\?|？/.test(place) ? relFactionNode(corpus, place, groups) : ''
        if (target && !target.startsWith('group:')) addEdge('origin', id, target, { kind: 'record', ref: `${id}:origin`, where: `${owner.name} 档案 · ${section.title}`, text: `【出身地】${place}` })
      }
      const seen = new Set()
      for (const hit of tables.matcher.scan(section.text)) {
        if (hit.id === id || seen.has(hit.id)) continue
        seen.add(hit.id)
        addEdge('mention', id, hit.id, { kind: 'record', ref: `${id}:${section.title}`, where: `${owner.name} 档案 · ${section.title}`, text: relSnippet(section.text, hit.index, hit.name.length) })
      }
    }
  }

  // 5. 语音里提到别人
  for (const [charId, list] of corpus.voices ?? []) {
    const id = corpus.entityByChar.get(charId) ?? `op.${charId}`
    const owner = corpus.byId.get(id)
    if (!owner) continue
    for (const voice of list) {
      if (voice.set) continue
      const seen = new Set()
      for (const hit of tables.matcher.scan(voice.text)) {
        if (hit.id === id || seen.has(hit.id)) continue
        seen.add(hit.id)
        addEdge('mention', id, hit.id, { kind: 'voice', ref: `${id}:voice:${voice.title}`, where: `${owner.name} 语音 · ${voice.title}`, text: oneLine(voice.text, 90) })
      }
    }
  }

  // 6. 剧情同场：同一段剧情里都开口说话
  for (const story of relStorySequence(corpus)) {
    if (!story.lines.length) continue
    const speakers = new Set()
    for (const line of story.lines) {
      const id = tables.speaker.get(relSpeakerKey(line.speaker))
      if (id && corpus.byId.get(id)?.type === 'person') speakers.add(id)
    }
    const list = [...speakers]
    if (list.length > 24) continue // 群像大合集不算同场，太稀
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        addEdge('story', list[i], list[j], { kind: 'story', ref: story.id, where: story.title, text: '' })
      }
    }
  }

  for (const [id, node] of groups) nodes.set(id, node)
  const edges = [...edgeMap.values()]
  const adj = new Map()
  for (const edge of edges) {
    for (const end of [edge.a, edge.b]) {
      const list = adj.get(end) ?? []
      list.push(edge)
      adj.set(end, list)
    }
  }
  const graph = { signature, nodes, edges, adj, speaker: tables.speaker }
  relCache.set(corpus, graph)
  return graph
}

// ---------- 查关系 ----------

function relResolve(corpus, graph, value) {
  const raw = String(value ?? '').trim()
  if (!raw) return null
  if (graph.nodes.has(raw)) return raw
  if (graph.nodes.has(`group:${raw}`)) return `group:${raw}`
  const id = corpus.resolveId(raw)
  if (id && graph.nodes.has(id)) return id
  return null
}

const REL_ORDER = ['member', 'origin', 'event', 'mention', 'story', 'inEvent']

/**
 * 某个节点的邻居，按关系类型分组、分量排序。
 * 返回 [{ type, dir: 'out'|'in'|'both', other, label, kind, weight, evidence, more }]。
 */
export function relationsOf(corpus, id, { types = null } = {}) {
  const graph = relationGraph(corpus)
  const rows = []
  for (const edge of graph.adj.get(id) ?? []) {
    if (types && !types.includes(edge.type)) continue
    const out = edge.a === id
    const other = out ? edge.b : edge.a
    const node = graph.nodes.get(other)
    if (!node) continue
    rows.push({
      type: edge.type,
      dir: REL_DIRECTED.has(edge.type) ? (out ? 'out' : 'in') : 'both',
      other,
      label: node.label,
      kind: node.kind,
      weight: edge.weight,
      evidence: edge.evidence,
      more: edge.more ?? 0,
    })
  }
  rows.sort((x, y) => REL_ORDER.indexOf(x.type) - REL_ORDER.indexOf(y.type) || y.weight - x.weight || x.label.localeCompare(y.label, 'zh'))
  return rows
}

/** 两点之间的最短路（不走事件节点和虚拟势力，最多 4 步）。 */
function relPath(graph, from, to, maxDepth = 4) {
  if (from === to) return [from]
  const prev = new Map([[from, null]])
  let frontier = [from]
  for (let depth = 0; depth < maxDepth && frontier.length; depth += 1) {
    const next = []
    for (const id of frontier) {
      for (const edge of graph.adj.get(id) ?? []) {
        if (edge.type === 'inEvent') continue
        const other = edge.a === id ? edge.b : edge.a
        if (prev.has(other)) continue
        prev.set(other, { id, edge })
        if (other === to) {
          const path = [{ id: to }]
          let step = prev.get(to)
          while (step) {
            path[0].edge = step.edge
            path.unshift({ id: step.id })
            step = prev.get(step.id)
          }
          return path
        }
        next.push(other)
      }
    }
    frontier = next
  }
  return null
}

const relEvidenceLine = (row) => `${row.where}${row.text ? `：${oneLine(row.text, 80)}` : ''}`

/** 给 AI 看的关系文字。with 给第二个人时讲两人之间。 */
export function relationsText(corpus, value, { with: other = '', type = '', limit = 8, maxChars = 2400 } = {}) {
  const graph = relationGraph(corpus)
  const id = relResolve(corpus, graph, value)
  if (!id) return { text: `没认出「${String(value ?? '').trim()}」。先用 ark_find 找到 id 再查关系。`, rows: [] }
  const node = graph.nodes.get(id)
  const cap = Math.max(1, Math.min(Number(limit) || 8, 30))
  const types = type && REL_TYPES[type] ? [type] : null
  const textPending = corpus.stories.some((story) => story.pending) || !corpus.records.size
  const pendingNote = textPending ? '（剧情和档案原文还没下载，剧情同场、档案提及这两类没算进去；ark_web action=fetch_text 拉一次）' : ''
  let quoted = false

  if (other) {
    const otherId = relResolve(corpus, graph, other)
    if (!otherId) return { text: `没认出「${String(other).trim()}」。先用 ark_find 找到 id。`, rows: [] }
    const otherNode = graph.nodes.get(otherId)
    const direct = relationsOf(corpus, id).filter((row) => row.other === otherId)
    const out = [`【${node.label}】和【${otherNode.label}】：`]
    if (direct.length) {
      for (const row of direct) {
        const info = REL_TYPES[row.type]
        const verb = row.dir === 'out' ? info.out : row.dir === 'in' ? info.in : info.label
        out.push(`· ${verb}${row.weight > 1 ? `（${row.weight} 处）` : ''}`)
        for (const ev of row.evidence.slice(0, 3)) {
          if (ev.kind !== 'card' && ev.kind !== 'event') quoted = true
          out.push(`  - ${relEvidenceLine(ev)}${ev.kind === 'story' ? `（${ev.ref}）` : ''}`)
        }
        if (row.weight > row.evidence.length) out.push(`  - …另有 ${row.weight - row.evidence.length} 处`)
      }
    } else {
      out.push('· 没有直接关系。')
    }
    const mine = new Map(relationsOf(corpus, id).filter((row) => row.type !== 'inEvent').map((row) => [row.other, row]))
    const shared = relationsOf(corpus, otherId)
      .filter((row) => row.type !== 'inEvent' && mine.has(row.other) && row.other !== id)
      .sort((x, y) => (y.weight + mine.get(y.other).weight) - (x.weight + mine.get(x.other).weight))
    const seen = new Set()
    const common = shared.filter((row) => !seen.has(row.other) && seen.add(row.other)).slice(0, cap)
    if (common.length) out.push(`共同关联：${common.map((row) => `${row.label}(${row.other})`).join('、')}`)
    const sharedEvents = relationsOf(corpus, id, { types: ['inEvent'] }).filter((row) => (graph.adj.get(otherId) ?? []).some((edge) => edge.type === 'inEvent' && edge.b === row.other))
    if (sharedEvents.length) out.push(`共同事件：${sharedEvents.slice(0, cap).map((row) => `${row.label}(${row.other})`).join('、')}`)
    if (!direct.length) {
      const path = relPath(graph, id, otherId)
      if (path) {
        const steps = path.map((step, index) => {
          const label = graph.nodes.get(step.id)?.label ?? step.id
          return index === 0 ? label : `—${REL_TYPES[step.edge.type].label}→ ${label}`
        })
        out.push(`最短牵连：${steps.join(' ')}`)
      } else {
        out.push('四步之内连不上。')
      }
    }
    if (quoted) out.splice(1, 0, QUOTE_NOTICE)
    if (pendingNote) out.push(pendingNote)
    out.push('看证据原文：ark_read <剧情id>，或 ark_read <干员id> view=records。')
    return { text: truncate(out.join('\n'), maxChars), rows: direct }
  }

  const rows = relationsOf(corpus, id, { types })
  if (!rows.length) return { text: `【${node.label}】库里暂时没有能连上的关系。${pendingNote}`, rows: [] }
  const out = [`【${node.label}】(${id}) 的关系，共 ${rows.length} 条：`]
  const groupsOut = new Map()
  for (const row of rows) {
    const key = `${row.type}:${row.dir}`
    const list = groupsOut.get(key) ?? []
    list.push(row)
    groupsOut.set(key, list)
  }
  for (const [key, list] of groupsOut) {
    const [kind, dir] = key.split(':')
    const info = REL_TYPES[kind]
    const head = dir === 'out' ? info.out : dir === 'in' ? info.in : info.label
    out.push(`${head}（${list.length}）：`)
    for (const row of list.slice(0, cap)) {
      const ev = row.evidence[0]
      if (ev && ev.kind !== 'card' && ev.kind !== 'event') quoted = true
      const extra = kind === 'story' ? `同场 ${row.weight} 段，如 ${ev?.where ?? ''}`
        : kind === 'member' || kind === 'origin' ? ''
        : ev ? relEvidenceLine(ev) + (row.weight > 1 ? `（共 ${row.weight} 处）` : '') : ''
      out.push(`  · ${row.label}(${row.other})${extra ? ` —— ${extra}` : ''}`)
    }
    if (list.length > cap) out.push(`  …另有 ${list.length - cap} 个`)
  }
  if (quoted) out.splice(1, 0, QUOTE_NOTICE)
  if (pendingNote) out.push(pendingNote)
  out.push('两个人之间的细节：ark_relations id=<甲> with=<乙>。同一人物各处说法对照：ark_compare。')
  return { text: truncate(out.join('\n'), maxChars), rows }
}

/** 以某点为中心的局部网（网页图谱用）。depth 1 或 2，按分量截断。 */
export function egoGraph(corpus, id, { depth = 1, types = null, max = 40, withEvents = false } = {}) {
  const graph = relationGraph(corpus)
  if (!graph.nodes.has(id)) return { nodes: [], edges: [] }
  const allow = (edge) => (types ? types.includes(edge.type) : true) && (withEvents || edge.type !== 'inEvent')
  const score = new Map([[id, Infinity]])
  const layer = new Map([[id, 0]])
  let frontier = [id]
  for (let d = 1; d <= depth; d += 1) {
    const next = new Map()
    for (const from of frontier) {
      for (const edge of graph.adj.get(from) ?? []) {
        if (!allow(edge)) continue
        const other = edge.a === from ? edge.b : edge.a
        if (layer.has(other)) continue
        // 所属、出身一定要上图；其余按各类关系分量加总
        const weight = edge.weight * (d === 1 ? 10 : 1) + (edge.type === 'member' || edge.type === 'origin' ? 1e6 : 0)
        next.set(other, (next.get(other) ?? 0) + weight)
      }
    }
    const picked = [...next.entries()].sort((x, y) => y[1] - x[1]).slice(0, d === 1 ? max : Math.max(0, max - score.size + 1))
    for (const [other, weight] of picked) {
      layer.set(other, d)
      score.set(other, weight)
    }
    frontier = picked.map(([other]) => other)
  }
  const keep = new Set(layer.keys())
  // 连到中心的线全留；外圈之间只留最重的一批，不然一圈罗德岛干员互相同场会糊成一团
  const spoke = []
  const rim = []
  for (const edge of graph.edges) {
    if (!keep.has(edge.a) || !keep.has(edge.b) || !allow(edge)) continue
    if (edge.a === id || edge.b === id || (layer.get(edge.a) !== layer.get(edge.b) && edge.type === 'member')) spoke.push(edge)
    else if (edge.type !== 'story' || edge.weight >= 3) rim.push(edge)
  }
  rim.sort((x, y) => y.weight - x.weight)
  const edges = [...spoke, ...rim.slice(0, Math.round(keep.size * 0.8))]
  const nodes = [...keep].map((key) => ({ ...graph.nodes.get(key), layer: layer.get(key) }))
  return { nodes, edges }
}

// ---------- 考据对照 ----------

export const CMP_GROUPS = {
  card: '设定卡',
  timeline: '时间线',
  record: '本人档案',
  others: '别人的档案',
  cards: '其他设定卡',
  story: '剧情台词',
  voice: '语音',
}

const CMP_FIELDS = ['代号', '性别', '战斗经验', '出身地', '生日', '种族', '身高', '矿石病感染情况']
const CMP_CN_DIGIT = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }

function cmpNumber(text) {
  if (/^\d+$/.test(text)) return Number(text)
  let total = 0
  let current = 0
  for (const ch of text) {
    if (ch === '十') {
      total += (current || 1) * 10
      current = 0
    } else if (ch === '百') {
      total += (current || 1) * 100
      current = 0
    } else if (ch in CMP_CN_DIGIT) {
      current = CMP_CN_DIGIT[ch]
    } else {
      return NaN
    }
  }
  return total + current
}

const cmpSentences = (text) => String(text ?? '').split(/(?<=[。！？!?\n])/).map((part) => part.trim()).filter(Boolean)

/** 同一个人的别的形态：异格（耀骑士临光 ↔ 临光）、阿米娅近卫/医疗这种并在一张卡上的不算。 */
function cmpForms(corpus, entity) {
  if (entity.type !== 'person') return []
  const names = [entity.name, ...entity.aliases].filter((name) => relChars(name) >= 2 && !relAscii(name))
  if (!names.length) return []
  const forms = []
  for (const other of corpus.entities) {
    if (other.id === entity.id || other.type !== 'person') continue
    const theirs = [other.name, ...other.aliases].filter((name) => relChars(name) >= 2 && !relAscii(name))
    // 「耀骑士临光」以「临光」结尾、「浊心斯卡蒂」以「斯卡蒂」结尾：同一个人的异格
    if (theirs.some((name) => names.some((mine) => name !== mine && (name.endsWith(mine) || mine.endsWith(name))))) forms.push(other)
  }
  return forms
}

/**
 * 考据对照：把某个人物（或事件、关键词）在各处的说法收在一起。
 * 返回 { subject, mode, needles, groups: {card:[],...}, hints: [], counts, pending }。
 * 每条 { where, ref, text, order }；ref 能直接喂给 ark_read。
 */
export function compareSources(corpus, value, { topic = '', cap = 400, perChapter = 6 } = {}) {
  const raw = String(value ?? '').trim()
  const topicTerms = String(topic ?? '').split(/\s+/).map(norm).filter(Boolean)
  const hasTopic = (text) => !topicTerms.length || topicTerms.every((term) => norm(text).includes(term))
  const id = raw ? corpus.resolveId(raw) : null
  const entity = id ? corpus.byId.get(id) : null
  const event = id && !entity ? corpus.eventById.get(id) : null
  const groups = Object.fromEntries(Object.keys(CMP_GROUPS).map((key) => [key, []]))
  const hints = []
  const push = (key, row) => {
    if (groups[key].length < cap) groups[key].push(row)
  }

  let mode = 'keyword'
  let subject = raw
  let needles = [raw]
  let self = new Set()
  let speakerKeys = new Set()
  const forms = entity ? cmpForms(corpus, entity) : []

  if (entity) {
    mode = 'entity'
    subject = entity.name
    self = new Set([entity.id, ...forms.map((row) => row.id)])
    needles = [...new Set([entity.name, ...entity.aliases, ...forms.map((row) => row.name)])]
      .filter((name) => relChars(name) >= 2 && !(relAscii(name) && name.length < 3))
    speakerKeys = new Set([entity.name, ...entity.aliases, ...forms.map((row) => row.name)].map(norm).filter(Boolean))
    if (relChars(entity.name) < 2) hints.push({ kind: 'note', text: `「${entity.name}」只有一个字，台词里按说话人和别名（${needles.join('、') || '无'}）找，单字提及没算。` })
  } else if (event) {
    mode = 'event'
    subject = event.title
    needles = [event.title]
  } else if (id && corpus.storyById.has(id)) {
    subject = corpus.storyById.get(id).title
    needles = [raw]
  } else if (id && corpus.memeById.has(id)) {
    const meme = corpus.memeById.get(id)
    subject = meme.term
    needles = [meme.term, ...meme.aliases].filter((name) => relChars(name) >= 2)
  }
  if (!needles.length || !subject) return { subject, mode, needles, groups, hints, counts: {}, pending: [] }
  const mentions = (text) => needles.some((needle) => String(text ?? '').includes(needle))
  const firstHit = (text) => {
    let best = null
    for (const needle of needles) {
      const index = String(text).indexOf(needle)
      if (index >= 0 && (!best || index < best.index)) best = { index, length: needle.length }
    }
    return best
  }

  // 设定卡
  if (entity) {
    for (const row of [entity, ...forms]) {
      const text = [row.summary, row.body].filter(Boolean).join('\n')
      if (text && hasTopic(text)) push('card', { where: `${row.name} 设定卡${row.confidence !== 'high' ? `（置信${row.confidence}）` : ''}${row.asOf ? ` · 截至${row.asOf}` : ''}`, ref: row.id, text, order: 0 })
    }
  } else if (event) {
    const text = [event.summary, event.body !== event.summary ? event.body : ''].filter(Boolean).join('\n')
    push('card', { where: `事件卡 · ${relDate(event.time)}${event.chapter ? ` · ${event.chapter}` : ''}`, ref: event.id, text, order: 0 })
  }

  // 时间线
  for (const row of corpus.events) {
    const involved = entity ? row.entities.some((value2) => self.has(value2)) : event ? row.id === event.id : false
    const text = `${row.title}\n${row.summary}`
    if (!involved && !mentions(text)) continue
    if (event && row.id === event.id) continue
    if (!hasTopic(text)) continue
    push('timeline', { where: `${relDate(row.time)} ${row.title}`, ref: row.id, text: row.summary || row.title, order: row.index, source: row.source })
  }
  if (event) {
    // 同一事件的参与者在别处怎么写
    for (const raw2 of event.entities) {
      const other = corpus.byId.get(raw2)
      if (!other) continue
      const text = [other.summary, other.body].filter(Boolean).join('\n')
      if (text && hasTopic(text)) push('cards', { where: `参与者 ${other.name} 设定卡`, ref: other.id, text: oneLine(text, 160), order: 0 })
    }
  }

  // 其他设定卡
  for (const row of corpus.entities) {
    if (self.has(row.id)) continue
    const text = [row.summary, row.body].filter(Boolean).join('\n')
    const hit = firstHit(text)
    if (!hit) continue
    const snippet = relSnippet(text, hit.index, hit.length, 50)
    if (!hasTopic(snippet)) continue
    push('cards', { where: `${row.name} 设定卡`, ref: row.id, text: snippet, order: 1 })
  }

  // 本人档案 + 别人的档案
  const fieldValues = new Map()
  const ages = []
  for (const [recordId, record] of corpus.records) {
    const owner = corpus.byId.get(recordId)
    const ownerName = owner?.name ?? recordId
    if (self.has(recordId)) {
      for (const section of record.sections) {
        if (section.title === '基础档案') {
          for (const field of CMP_FIELDS) {
            const match = section.text.match(new RegExp(`【${field}】\\s*([^\\n【]*)`))
            if (!match) continue
            const list = fieldValues.get(field) ?? []
            list.push({ value: match[1].trim() || '（空）', where: `${ownerName} 档案` })
            fieldValues.set(field, list)
          }
        }
        for (const part of section.text.split(/\n{2,}|\n(?=【)/)) {
          const text = part.trim()
          if (!text || !hasTopic(text)) continue
          if (!topicTerms.length && section.title !== '基础档案' && section.title !== '客观履历' && !/档案资料/.test(section.title)) continue
          push('record', { where: `${ownerName} 档案 · ${section.title}`, ref: `${recordId} view=records`, text, order: 0 })
        }
      }
      continue
    }
    for (const section of record.sections) {
      for (const sentence of cmpSentences(section.text)) {
        if (!mentions(sentence) || !hasTopic(sentence)) continue
        push('others', { where: `${ownerName} 档案 · ${section.title}`, ref: `${recordId} view=records`, text: sentence, order: 0 })
      }
    }
  }

  // 剧情台词
  const chapters = new Map()
  let firstSpeak = null
  let firstMention = null
  let storyHits = 0
  const sequence = relStorySequence(corpus)
  sequence.forEach((story, storyIndex) => {
    if (!story.lines.length) return
    let spoke = false
    let mentioned = false
    story.lines.forEach((line, index) => {
      const isSelf = speakerKeys.size && speakerKeys.has(relSpeakerKey(line.speaker))
      const said = mentions(line.text)
      if (isSelf) spoke = true
      if (said && !isSelf) mentioned = true
      // 没给 topic 时只收「别人提到他」和「他自己说的话里带自己名字以外的东西」太多，只收提及；给了 topic 才收本人台词
      if (!(said || (isSelf && topicTerms.length))) return
      if (!hasTopic(line.text)) return
      storyHits += 1
      const chapter = story.chapter || '其他'
      const list = chapters.get(chapter) ?? []
      if (list.length < perChapter) list.push({ where: `${story.title} 第${index + 1}句 · ${line.speaker}`, ref: `${story.id}#${index + 1}`, text: line.text, order: storyIndex * 1e5 + index, self: isSelf })
      chapters.set(chapter, list)
    })
    if (spoke && !firstSpeak) firstSpeak = { story, storyIndex }
    if (mentioned && !firstMention) firstMention = { story, storyIndex }
  })
  for (const [chapter, list] of chapters) {
    for (const row of list) push('story', { ...row, chapter })
  }

  // 语音
  for (const [charId, list] of corpus.voices ?? []) {
    const ownerId = corpus.entityByChar.get(charId) ?? `op.${charId}`
    const owner = corpus.byId.get(ownerId)
    const ownName = owner?.name ?? corpus.operators.get(charId)?.name ?? charId
    const mine = self.has(ownerId)
    for (const voice of list) {
      if (voice.set) continue
      if (mine ? !topicTerms.length || !hasTopic(voice.text) : !mentions(voice.text) || !hasTopic(voice.text)) continue
      push('voice', { where: `${ownName} 语音 · ${voice.title}`, ref: `${ownerId} view=voice`, text: voice.text, order: mine ? 0 : 1, self: mine })
    }
  }

  // ---------- 线索 ----------
  for (const [field, list] of fieldValues) {
    const values = [...new Set(list.map((row) => row.value))]
    if (values.length > 1) hints.push({ kind: 'conflict', text: `【${field}】各档案写法不同：${list.map((row) => `${row.where}「${row.value}」`).join('，')}。` })
  }
  // 年龄：只看点名道姓那句
  const ageSources = [
    ...groups.card.map((row) => ({ where: row.where, text: row.text })),
    ...groups.record.map((row) => ({ where: row.where, text: row.text, self: true })),
    ...groups.others.map((row) => ({ where: row.where, text: row.text })),
    ...groups.timeline.map((row) => ({ where: row.where, text: row.text })),
  ]
  for (const source of ageSources) {
    for (const sentence of cmpSentences(source.text)) {
      if (!source.self && !mentions(sentence)) continue
      for (const match of sentence.matchAll(/([0-9]{1,3}|[零〇一二两三四五六七八九十百]{1,4})\s*岁/g)) {
        const age = cmpNumber(match[1])
        if (Number.isFinite(age) && age > 0 && age < 1000) ages.push({ age, where: source.where })
      }
    }
  }
  const ageValues = [...new Set(ages.map((row) => row.age))]
  if (ageValues.length > 1) hints.push({ kind: 'conflict', text: `年龄说法不止一种：${ages.slice(0, 6).map((row) => `${row.age}岁（${row.where}）`).join('，')}。可能是时间推移，也可能是说的别人，回原文核对。` })
  if (mode === 'entity' && firstSpeak && firstMention && firstMention.storyIndex < firstSpeak.storyIndex) {
    hints.push({ kind: 'foreshadow', text: `登场前就被提到：最早在「${firstMention.story.title}」被人说起（${firstMention.story.id}），到「${firstSpeak.story.title}」才开口。` })
  } else if (mode === 'entity' && firstSpeak) {
    hints.push({ kind: 'first', text: `剧情里最早开口：「${firstSpeak.story.title}」（${firstSpeak.story.id}）。` })
  } else if (firstMention) {
    hints.push({ kind: 'first', text: `剧情里最早出现：「${firstMention.story.title}」（${firstMention.story.id}）。` })
  }
  if (mode === 'entity') {
    // 章节里先被提到、后才登场的（伏笔候选）
    const chapterFirst = new Map()
    sequence.forEach((story, storyIndex) => {
      if (!story.lines.length || !story.chapter) return
      const row = chapterFirst.get(story.chapter) ?? { mention: null, speak: null }
      for (const line of story.lines) {
        const isSelf = speakerKeys.has(relSpeakerKey(line.speaker))
        if (isSelf && !row.speak) row.speak = { story, storyIndex }
        if (!isSelf && !row.mention && mentions(line.text)) row.mention = { story, storyIndex }
      }
      chapterFirst.set(story.chapter, row)
    })
    const early = [...chapterFirst.entries()].filter(([, row]) => row.mention && row.speak && row.mention.storyIndex < row.speak.storyIndex
      && !(firstMention && firstSpeak && row.mention.story === firstMention.story && row.speak.story === firstSpeak.story)
      // 同一关的行动前/行动后不算
      && row.mention.story.title.replace(/（[^）]*）$/, '') !== row.speak.story.title.replace(/（[^）]*）$/, ''))
    if (early.length) {
      hints.push({ kind: 'foreshadow', text: `这些篇章里先被提到、后才登场（伏笔候选）：${early.slice(0, 6).map(([chapter, row]) => `${chapter}（${row.mention.story.title} → ${row.speak.story.title}）`).join('；')}${early.length > 6 ? ` 等 ${early.length} 处` : ''}。` })
    }
  }
  const pending = []
  const storyPending = corpus.stories.filter((story) => story.pending).length
  if (storyPending) pending.push(`${storyPending} 段剧情`)
  if (corpus.pendingRecords.size) pending.push(`${corpus.pendingRecords.size} 份档案`)
  if (!corpus.voices?.size) pending.push('干员语音')
  const counts = Object.fromEntries(Object.entries(groups).map(([key, list]) => [key, list.length]))
  counts.storyHits = storyHits
  counts.storyChapters = chapters.size
  return { subject, mode, id: entity?.id ?? event?.id ?? '', needles, topic: String(topic ?? '').trim(), groups, hints, counts, pending }
}

/** 给 AI 看的考据对照。 */
export function compareText(corpus, value, { topic = '', source = '', limit = 6, maxChars = 3200 } = {}) {
  const result = compareSources(corpus, value, { topic })
  if (!result.subject) return { text: '要对照谁？给个人名、事件或关键词。', result }
  const cap = Math.max(1, Math.min(Number(limit) || 6, 30))
  const keys = source && CMP_GROUPS[source] ? [source] : Object.keys(CMP_GROUPS)
  const total = keys.reduce((sum, key) => sum + result.groups[key].length, 0)
  const head = `【${result.subject}】${result.topic ? `关于「${result.topic}」` : ''}的说法对照（${result.mode === 'entity' ? '人物/势力' : result.mode === 'event' ? '事件' : '关键词'}，按出处分组，共 ${total} 条）：`
  const out = [head]
  if (result.hints.length) {
    out.push('线索：')
    for (const hint of result.hints) out.push(`  ! ${hint.text}`)
  }
  let quoted = false
  for (const key of keys) {
    const list = result.groups[key]
    if (!list.length) continue
    if (key !== 'card' && key !== 'timeline' && key !== 'cards') quoted = true
    out.push(`${CMP_GROUPS[key]}（${list.length}${key === 'story' && result.counts.storyHits > list.length ? `，共 ${result.counts.storyHits} 句分布在 ${result.counts.storyChapters} 个篇章，每篇列前几句` : ''}）：`)
    if (key === 'story') {
      // 按篇章各列一两句，看不同篇章怎么说
      const byChapter = new Map()
      for (const row of list) {
        const rows = byChapter.get(row.chapter) ?? []
        rows.push(row)
        byChapter.set(row.chapter, rows)
      }
      let shown = 0
      for (const [chapter, rows] of byChapter) {
        if (shown >= cap) break
        out.push(`  [${chapter}]`)
        for (const row of rows.slice(0, 2)) out.push(`    · ${row.where}：${oneLine(row.text, 90)}（${row.ref}）`)
        shown += 1
      }
      if (byChapter.size > cap) out.push(`  …另有 ${byChapter.size - cap} 个篇章，加 source=story limit=30 或换 topic 缩小`)
      continue
    }
    for (const row of list.slice(0, cap)) out.push(`  · ${row.where}：${oneLine(row.text, key === 'record' ? 140 : 100)}${key === 'timeline' ? `（${row.ref}）` : ''}`)
    if (list.length > cap) out.push(`  …另有 ${list.length - cap} 条（source=${key} limit=30 看更多）`)
  }
  if (!total) out.push(`没找到。${result.topic ? '换个 topic 试试。' : ''}`)
  if (quoted) out.splice(1, 0, QUOTE_NOTICE)
  if (result.pending.length) out.push(`（${result.pending.join('、')}原文还没下载，没比进去；ark_web action=fetch_text 拉一次）`)
  out.push('线索是按文字自动比出来的，只是提示，结论回原文核对：ark_read <出处 id>。')
  return { text: truncate(out.join('\n'), maxChars), result }
}
