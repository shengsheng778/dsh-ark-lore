# 当代码库用：API 说明

方舟记忆库的查询逻辑不依赖 DSH，也不依赖 MCP，在 Node 20 以上的任何脚本、机器人、网站后端里都能直接调。

```bash
npm i dsh-ark-lore
```

包是 ES Module（`import`），自带 TypeScript 类型（`index.d.ts`）。

## 三行上手

```js
import { createArkLore } from 'dsh-ark-lore'

const { corpus } = createArkLore()

const { rows } = corpus.find('黑角')          // 结构化结果
console.log(rows[0])                            // { kind: 'entity', id: 'op.char_500_noirc', name: '黑角', score: 150, line: '…' }
console.log(corpus.read(rows[0].id, 'full'))    // 排好版的设定卡
console.log(corpus.timeline({ from: '1097', to: '1097-02', faction: '龙门' }))
```

## createArkLore(config?, logger?)

加载数据，返回 `{ corpus, tools, dataDir, stateDir }`。

| 配置 | 默认 | 说明 |
| --- | --- | --- |
| `dataDir` | 包里的 `数据/` | 换一套设定数据 |
| `stateDir` | `~/.dsh/ark-lore` | 下载的原文、修正、新梗存哪儿；支持 `~`。和 DSH 插件、MCP、命令行共用 |
| `maxChars` | 1600 | 工具 `ark_read` 默认最多返回多少字 |
| `webMaxChars` | 6000 | 工具 `ark_web` 抓网页最多多少字 |

`logger` 可选，有 `info(message)` / `warn(message)` 就行。

加载是同步的，一次大约几百毫秒；建议整个进程只建一次，反复用。

## corpus：查询

| 方法 | 返回 | 说明 |
| --- | --- | --- |
| `find(query, kind = 'any', limit = 6, { speaker })` | `{ text, rows }` | 按名字、别名、关键词找。`kind` 可选 `entity`、`event`、`meme`、`story`、`enemy`；`line` 在剧情台词和干员语音里搜原句（`speaker` 限定说话人）。`rows` 每条有 `kind`、`id`，普通结果还有 `name`、`score`、`line`，`line` 结果有 `speaker`、`text` |
| `resolveId(value)` | `string \| null` | 名字、别名、id → id |
| `read(idOrName, view = 'summary', maxChars = 1600)` | `string` | 排好版的文字。`view`：`summary` 摘要，`full` 全文，`context` 带前后时间线，`records` 干员档案，`skills` 技能/天赋/模组，`voice` 语音。剧情可以读 `剧情id#句号` 看那句前后 |
| `timeline({ from, to, around, faction, limit })` | `string` | 泰拉历时间线。`from`/`to` 写 `1096`、`1097-01`；`around` 传事件 id |
| `stats()` | 对象 | 实体、事件、梗、剧情、档案各多少，原文还有多少没下载 |
| `lint()` | `{ errors, warnings }` | 数据检查 |

`find` 的 `text` 和 `read`、`timeline` 的返回值是给人或模型读的文字，格式可能随版本微调；程序里要判断东西，用 `rows` 和下面的原始数据。

## corpus：原始数据

都是只读的，别直接改（改了不会重建索引）。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `canon` | `string` | 泰拉常识卡（Markdown） |
| `entities` / `byId` | `Entity[]` / `Map` | 国家、城市、组织、人物、概念 |
| `events` / `eventById` | `LoreEvent[]` / `Map` | 事件，已按泰拉历排好；`time` 是 `{ year, month?, day?, precision }` |
| `memes` / `memeById` | `Meme[]` / `Map` | 社区梗 |
| `stories` / `storyById` | `Story[]` / `Map` | 剧情段落。没下载原文时 `lines` 为空、`pending` 为 `true` |
| `records` | `Map<实体id, { sections }>` | 干员档案，下载原文后才有 |
| `pendingRecords` | `Set<实体id>` | 有档案但还没下载的 |
| `operators` / `voices` / `enemies` | `Map` / `Map` / 数组 | 技能、语音、敌人图鉴，下载后才有；键是游戏内的 charId |

字段的完整定义见 [`index.d.ts`](../index.d.ts)。

例：列出整合运动相关的全部事件。

```js
const reunion = corpus.byId.get(corpus.resolveId('整合运动'))
const events = corpus.events.filter((event) => event.entities.includes(reunion.id))
for (const event of events) console.log(event.time.year, event.title)
```

## 剧情、档案、技能、语音、敌人

这些是游戏的东西，不随包分发。第一次用前下载到 `stateDir`：

```bash
npx -p dsh-ark-lore ark-lore fetch
```

也可以让模型调一次 `ark_web action=fetch_text`（每次 400 段）。下载完重新 `createArkLore()` 就能读到。你的程序如果要把原文给别人看，请自己确认版权问题；本项目只负责帮你下载到自己电脑上。

## 工具：接到你自己的 AI 框架

`tools` 是七个工具（`ark_find`、`ark_read`、`ark_timeline`、`ark_relations`、`ark_compare`、`ark_lang`、`ark_web`），格式通用：

```js
{ name, description, parameters /* JSON Schema */, execute(args) /* → Promise<{ text }> */ }
```

接 OpenAI 风格的 function calling：

```js
const { tools } = createArkLore()
const functions = tools.map((tool) => ({ type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.parameters } }))
// 模型要调用时：
const tool = tools.find((t) => t.name === call.name)
const { text } = await tool.execute(JSON.parse(call.arguments))
```

`ark_web` 会联网、会写 `stateDir`；`ark_lang` 第一次用某个外服语种时会联网下载原文。不想让模型联网可以把它们过滤掉。

## 其他入口

| 导入路径 | 内容 |
| --- | --- |
| `dsh-ark-lore` | `createArkLore`、`migrateState`，以及 DSH 插件的 `apply` |
| `dsh-ark-lore/mcp` | `createMcpServer(config, { version, logger })`：自己托管 MCP 服务 |
| `dsh-ark-lore/dataset` | `snapshot(corpus, { withText })` 纯数据快照（`withText` 时带上 `gamedata`）；`exportDataset(corpus, dir, { format, withText })` 导出文件；`toCsv(rows, columns)` |
| `dsh-ark-lore/relations` | 关系图谱和考据对照：`relationGraph(corpus)` 整张网（`nodes`/`edges`/`adj`，按内容缓存）；`relationsOf(corpus, id, { types })` 某点的邻居；`egoGraph(corpus, id, { depth, types, max, withEvents })` 以某点为中心的局部网；`relationsText(corpus, id, { with, type, limit })` 给 AI 的文字；`compareSources(corpus, idOrKeyword, { topic })` 各出处说法（`groups`、`hints`）；`compareText(...)` 排好版的文字 |
| `dsh-ark-lore/web` | `buildWeb(corpus, dir, { withText })` 生成网页版 |
| `dsh-ark-lore/cli` | `run(argv, { out, err, input })` 命令行本体，方便嵌到别的工具里 |
| `dsh-ark-lore/persona` | `buildPersona(corpus, 名字)` 人设数据；`personaMarkdown(p)`、`personaPrompt(p)`、`personaTavern(p)` 三种输出；`personaCandidates(corpus)` 能做卡的人 |
| `dsh-ark-lore/quiz` | `makeQuiz(corpus, { count, types, seed })` 出一套题（`{ type, prompt, quote, options, answer, explain, ref }`）；`quizTypesAvailable(corpus)`；`quizText(q)` 纯文字版 |
| `dsh-ark-lore/daily` | `dailyPick(corpus, { date, kind, salt })` 挑一档；`dailyGroupText`、`dailyXhsText`、`dailySvg`、`dailyLayout`（图片卡排版，canvas 也能画） |

`snapshot()` 的结果能原样喂回 `new Corpus(...)`，网页版就是这么在浏览器里跑同一套查询的。

## 版本约定

- `createArkLore`、`corpus` 上面列出的方法和字段、`tools` 的名字和参数，按语义化版本走：改了不兼容就升大版本。
- `text` 类返回值（排版文字）的措辞不算接口，可能随时调整。
- 数据本身（条目数量、措辞）随数据版本更新，`stats().dataVersion` 能看到。
