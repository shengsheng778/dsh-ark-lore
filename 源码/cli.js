// 命令行的实现。入口在根目录 cli.js；测试直接调 run()。
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { resolve } from 'node:path'

import { createArkLore } from '../index.js'
import { FUN_COMMANDS, FUN_FLAG_OPTIONS, FUN_HELP, FUN_VALUE_OPTIONS, runFun } from './cli-fun.js'
import { exportDataset } from './dataset.js'
import { downloadText } from './fulltext.js'
import { compareText, relationsText } from './relations.js'
import { buildWeb } from './web.js'

const HELP = `方舟记忆库 · 命令行

用法：ark-lore <命令> [参数] [选项]
      ark-lore <问句>              不写命令就是 find

查询
  find <问句>                    按名字、别名、关键词找，返回候选 id
      --kind any|entity|event|meme|story|enemy|line
                                 限定类型；line 在剧情台词和干员语音里搜原句
      --speaker <名字>             配合 --kind line，只看某人说的
  read <id|名字> [summary|full|context|records|skills|voice]
                                 读一条：设定、事件、梗、剧情、敌人、干员档案/技能/语音
  timeline [起] [止] [势力]       按泰拉历查，例：timeline 1097 1098 龙门
  around <事件id> [条数]         看某个事件前后
  relations <名字> [和谁]         关系网：所属、出身、同一事件、剧情同场、互相提到；给两个名字看两人之间
      --type member|origin|event|story|mention|inEvent  只看一种关系
  compare <名字|事件|关键词>     考据对照：设定卡、时间线、档案、剧情、语音里的说法放一起，提示说法不一和伏笔
      --topic <话题>               只看提到这个话题的说法
      --source card|timeline|record|others|cards|story|voice  只看一种出处
      --limit <条数>               每种出处列几条，默认 6
  canon                          泰拉常识卡
  stats                          数据量、原文下载了多少

原文和数据
  fetch                          下载剧情台词和干员档案原文到本机（要联网，约一分钟）
  export [目录]                  导出数据集，默认 ./ark-lore-export
      --format json|csv|jsonl|all  默认 all
      --with-text                  连本机已下载的原文一起导出（只供自用）
  web [目录]                     生成网页版，默认 ./ark-lore-web，双击 index.html 就能看
      --with-text                  带上本机原文（只给自己看，别上传）

${FUN_HELP}

通用选项
  --state <目录>                 原文和修正存哪儿，默认 ~/.dsh/ark-lore（也可设 ARK_LORE_STATE）
  --data <目录>                  换一套设定数据（也可设 ARK_LORE_DATA）
  --json                         find / read / stats 输出 JSON，方便接脚本
  -h, --help                     看这份说明
  -v, --version                  版本号`

const VALUE_OPTIONS = new Set(['--state', '--data', '--format', '--kind', '--speaker', '--type', '--topic', '--source', '--limit', ...FUN_VALUE_OPTIONS])
const FLAG_OPTIONS = new Set(['--json', '--with-text', '-h', '--help', '-v', '--version', ...FUN_FLAG_OPTIONS])

export function parseArgs(argv) {
  const positional = []
  const options = {}
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (VALUE_OPTIONS.has(arg)) {
      if (i + 1 >= argv.length) throw new Error(`${arg} 后面要跟一个值`)
      options[arg.slice(2)] = argv[i + 1]
      i += 1
    } else if (arg.startsWith('--') && arg.includes('=') && VALUE_OPTIONS.has(arg.slice(0, arg.indexOf('=')))) {
      options[arg.slice(2, arg.indexOf('='))] = arg.slice(arg.indexOf('=') + 1)
    } else if (FLAG_OPTIONS.has(arg)) {
      options[arg.replace(/^-+/, '')] = true
    } else if (arg.startsWith('-') && arg.length > 1 && !/^-\d/.test(arg)) {
      throw new Error(`不认识的选项：${arg}（ark-lore help 看用法）`)
    } else {
      positional.push(arg)
    }
  }
  return { positional, options }
}

const FIND_KINDS = ['any', 'entity', 'event', 'meme', 'story', 'enemy', 'line']
const READ_VIEWS = ['summary', 'full', 'context', 'records', 'skills', 'voice']

// 核心返回的提示是写给模型的（ark_read …），命令行里换成对应命令
function cliText(text) {
  return String(text)
    .replace(/ark_web action=fetch_text/g, 'ark-lore fetch')
    .replace(/ark_read <id>/g, 'ark-lore read <id>')
    .replace(/ark_timeline around=<id>/g, 'ark-lore around <id>')
    .replace(/ark_relations id=<甲> with=<乙>/g, 'ark-lore relations <甲> <乙>')
    .replace(/ark_compare/g, 'ark-lore compare')
    .replace(/source=(\w+) limit=(\d+)/g, '--source $1 --limit $2')
    .replace(/ark_read (\S+) view=(\w+)/g, 'ark-lore read $1 $2')
    .replace(/ark_read (\S+)/g, 'ark-lore read $1')
    .replace(/（view=(\w+) ([^）]*)）/g, '（加 $1 参数$2）')
    .replace(/view=(\w+)/g, '加 $1 参数')
}

const COMMANDS = new Set(['find', 'read', 'timeline', 'around', 'relations', 'compare', 'canon', 'stats', 'fetch', 'export', 'web', 'help', ...FUN_COMMANDS])
const expandHome = (value) => resolve(String(value).replace(/^~(?=$|[\\/])/, homedir()))

/** 跑一条命令。out/err 是写字符串的函数，返回退出码。测试直接调它。 */
export async function run(argv, { out = (text) => process.stdout.write(`${text}\n`), err = (text) => process.stderr.write(`${text}\n`), env = process.env, input = process.stdin } = {}) {
  let parsed
  try {
    parsed = parseArgs(argv)
  } catch (error) {
    err(error.message)
    return 2
  }
  const { positional, options } = parsed
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

  if (options.v || options.version) {
    out(version)
    return 0
  }
  let [command, ...rest] = positional
  if (options.h || options.help || !command || command === 'help') {
    out(HELP)
    return 0
  }
  if (!COMMANDS.has(command)) {
    rest = positional
    command = 'find'
  }

  const logger = { info: (message) => err(message), warn: (message) => err(message) }
  const { corpus, stateDir } = createArkLore({
    dataDir: options.data ?? env.ARK_LORE_DATA,
    stateDir: options.state ?? env.ARK_LORE_STATE,
  }, logger)
  const text = rest.join(' ').trim()

  if (FUN_COMMANDS.has(command)) return runFun(command, rest, options, { corpus, out, err, version, input, expandHome })

  switch (command) {
    case 'find': {
      if (!text) {
        err('要查什么？例：ark-lore find 黑角')
        return 2
      }
      const kind = options.kind ?? 'any'
      if (!FIND_KINDS.includes(kind)) {
        err(`--kind 只能是 ${FIND_KINDS.join('、')}，不认识「${kind}」`)
        return 2
      }
      const result = corpus.find(text, kind, 10, { speaker: options.speaker })
      out(options.json
        ? JSON.stringify(result.rows.map(({ line, ...row }) => ({ ...row, ...(row.score != null ? { score: Math.round(row.score * 10) / 10 } : {}) })), null, 2)
        : cliText(result.text))
      return result.rows.length ? 0 : 1
    }
    case 'read': {
      const [id, view = 'summary'] = rest
      if (!id) {
        err('读哪一条？例：ark-lore read longmen')
        return 2
      }
      if (!READ_VIEWS.includes(view)) {
        err(`view 只能是 ${READ_VIEWS.join('、')}，不认识「${view}」`)
        return 2
      }
      const resolved = corpus.resolveId(id)
      const body = corpus.read(id, view, 1e6)
      if (options.json) out(JSON.stringify({ id: resolved, view, text: body }, null, 2))
      else out(cliText(body))
      return resolved ? 0 : 1
    }
    case 'timeline': {
      const [from, to, ...faction] = rest
      out(corpus.timeline({ from, to, faction: faction.join(' ') || undefined, limit: 30 }))
      return 0
    }
    case 'around': {
      if (!rest[0]) {
        err('要看哪个事件？例：ark-lore around <事件id>')
        return 2
      }
      out(corpus.timeline({ around: rest[0], limit: Number(rest[1]) || 4 }))
      return 0
    }
    case 'canon':
      out(corpus.read('canon', 'full', 1e6))
      return 0
    case 'stats': {
      const stats = corpus.stats()
      if (options.json) {
        out(JSON.stringify({ ...stats, stateDir, version }, null, 2))
      } else {
        out([
          `dsh-ark-lore ${version}  数据版本 ${stats.dataVersion || '未知'}`,
          `实体 ${stats.entities} · 事件 ${stats.events} · 梗 ${stats.memes}`,
          `剧情 ${stats.stories} 段（未下载 ${stats.storiesPending}）· 干员档案 ${stats.records} 份（未下载 ${stats.recordsPending}）`,
          `原文目录：${stateDir}`,
          stats.storiesPending || stats.recordsPending ? '想读原文先跑：ark-lore fetch' : '',
        ].filter(Boolean).join('\n'))
      }
      return 0
    }
    case 'fetch': {
      const before = corpus.stats()
      out(`原文存到：${stateDir}`)
      if (!before.storiesPending && !before.recordsPending) {
        out('都下载过了。')
        return 0
      }
      out(`待下载：剧情 ${before.storiesPending} 段，干员档案 ${before.recordsPending} 份`)
      let last = 0
      const result = await downloadText({
        corpus,
        stateDir,
        onProgress: (done, total) => {
          if (done - last >= 200 || done === total) {
            last = done
            out(`  剧情 ${done}/${total}`)
          }
        },
      })
      out(`下载完成：剧情 ${result.stories} 段，干员档案 ${result.records} 份。`)
      if (result.failed.length) {
        err(`失败 ${result.failed.length} 条，再跑一次 ark-lore fetch 会补：`)
        for (const line of result.failed.slice(0, 20)) err(`  ${line}`)
        return 1
      }
      return 0
    }
    case 'export': {
      const dir = expandHome(rest[0] ?? 'ark-lore-export')
      const withText = Boolean(options['with-text'])
      const stats = corpus.stats()
      if (withText && stats.storiesPending === stats.stories && !stats.records) {
        err('本机还没下载原文，--with-text 没东西可带。先跑 ark-lore fetch。')
        return 1
      }
      let files
      try {
        files = exportDataset(corpus, dir, { format: options.format ?? 'all', withText, version })
      } catch (error) {
        err(error.message)
        return 2
      }
      out(`导出到 ${dir}：${files.join('、')}`)
      if (withText) out('注意：stories-text.jsonl、records.json 是游戏原文，只供自用，别公开发布。')
      return 0
    }
    case 'relations': {
      if (!rest.length) {
        err('查谁的关系？例：ark-lore relations 阿米娅，或 ark-lore relations 阿米娅 塔露拉')
        return 2
      }
      // 名字里一般没空格；两个词就当「甲 和 乙」
      const [first, second] = rest.length >= 2 ? [rest[0], rest.slice(1).join(' ')] : [rest[0], '']
      const result = relationsText(corpus, first, { with: second, type: options.type, limit: options.limit ? Number(options.limit) : 12, maxChars: 8000 })
      out(options.json ? JSON.stringify(result.rows, null, 2) : cliText(result.text))
      return result.rows.length ? 0 : 1
    }
    case 'compare': {
      if (!text) {
        err('对照谁？例：ark-lore compare 塔露拉 --topic 科西切')
        return 2
      }
      const result = compareText(corpus, text, { topic: options.topic, source: options.source, limit: options.limit ? Number(options.limit) : 6, maxChars: 12000 })
      out(options.json ? JSON.stringify(result.result, null, 2) : cliText(result.text))
      const total = Object.keys(result.result.groups ?? {}).reduce((sum, key) => sum + result.result.groups[key].length, 0)
      return total ? 0 : 1
    }
    case 'web': {
      const dir = expandHome(rest[0] ?? 'ark-lore-web')
      const withText = Boolean(options['with-text'])
      const result = buildWeb(corpus, dir, { withText, version })
      out(`网页生成在 ${dir}（${(result.bytes / 1024 / 1024).toFixed(1)} MB），用浏览器打开 index.html 就行。`)
      if (withText) out('这份带着游戏原文（text.js），只给自己看，别上传到网上。')
      else out('这份不含游戏原文，可以直接放到 GitHub Pages 之类的地方。')
      return 0
    }
    default:
      out(HELP)
      return 0
  }
}
