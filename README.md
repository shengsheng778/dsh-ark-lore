# dsh-ark-lore · 方舟记忆库

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-ark-lore"><img alt="npm" src="https://img.shields.io/npm/v/dsh-ark-lore?logo=npm&color=cb3837"></a>
  <a href="https://github.com/shengsheng778/dsh-ark-lore/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/shengsheng778/dsh-ark-lore/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-green"></a>
  <img alt="Node 20+" src="https://img.shields.io/badge/node-%E2%89%A520-339933?logo=node.js&logoColor=white">
  <img alt="MCP server" src="https://img.shields.io/badge/MCP-server-6f42c1">
  <a href="https://glama.ai/mcp/servers/shengsheng778/dsh-ark-lore"><img alt="dsh-ark-lore MCP server on Glama" src="https://glama.ai/mcp/servers/shengsheng778/dsh-ark-lore/badges/score.svg"></a>
  <a href="https://mcprush.com/to/arknights-lore-mcp?ref=badge"><img alt="Arknights Lore MCP on mcprush" src="https://mcprush.com/badge/arknights-lore-mcp/score.svg"></a>
</p>

**让 AI 真的懂《明日方舟》：干员档案、剧情台词、泰拉历时间线，问到哪查到哪，不用把设定整本塞进提示词。**

DeepSeek Harness（DSH）插件，同时是 MCP 服务，Claude、Cursor、Cherry Studio 都能直接接。

<p align="center"><img src="screenshots/demo.svg" alt="演示：问「整合运动跟龙门什么关系」，AI 先调 ark_find、ark_timeline、ark_read 查库，再按泰拉历作答" width="760"></p>

## 一行装上

| 用在哪 | 命令 |
| --- | --- |
| DSH（Web profile） | `dsh plugin --profile web add dsh-ark-lore` |
| Claude Code | `claude mcp add ark-lore -- npx -y dsh-ark-lore` |
| Claude Desktop / Cursor / Cherry Studio | MCP 配置里加 `"ark-lore": { "command": "npx", "args": ["-y", "dsh-ark-lore"] }` |

DSH 桌面端用界面装，见下方[装到 DSH](#装到-dsh)。装好后让 AI 跑一次 `ark_web action=fetch_text`，剧情台词和档案原文就下载到你自己电脑上了。

## 功能速览

- **按需取，不占上下文**：常驻只有七个工具定义，三四千 token；查一次几百到一千多字，有硬上限。
- **511 个实体 + 617 个事件**：国家、城市、组织、人物、概念，事件从 1002 年铺到 1099 年，全按泰拉历排，问「后来怎么样了」能顺着时间线往下说。
- **剧情和档案**：2326 段剧情（主线、密录、活动、肉鸽）和 441 名干员、3658 段档案，按标题、章节、别名就能搜到，原文装好后一键下载。
- **70 条社区梗**：单独成库，不混进正史，不参与时间线。
- **多语言对照和方言配音**：同一句台词、档案、技能并排看简中、英文、日文、韩文原文；查干员有哪些配音语种、谁配的，陈、诗怀雅、年、夕等 24 个干员的中文方言配音台词也能和普通话版对着看。
- **新活动追更**：游戏一更新，拉新剧情进库，出一份「本期新增活动、人物、敌人」摘要，可以挂定时任务每天自动跑。
- **库里没有就上 PRTS 查**：`ark_web` 搜 PRTS、读页面，核实后把修正写进本地，下次直接生效；游戏出新活动也能同步。
- **数据和代码分家**：纯 JSON/Markdown，加势力、加事件不用碰代码；自带数据检查和测试。
- **时间线可视化**：一条命令生成单文件 HTML，按年份翻、按势力筛。

## 介绍

给 AI 用的《明日方舟》世界观记忆：DeepSeek Harness（DSH）插件，也能作为 MCP 服务给 Claude、Cursor 等软件用。不是把整本设定塞进提示词，而是拆成势力小文件，模型要用的时候按 id 取，一次只拿需要的那一段。

插件自带：一篇《泰拉世界观总览》、511 个实体、617 个事件、70 条社区梗、一张泰拉常识卡，以及 2326 段剧情（427 主线 + 399 密录 + 1233 活动 + 267 肉鸽）和 441 名干员档案的目录。剧情台词和档案原文不随插件分发，装好后用 `ark_web action=fetch_text` 从游戏数据拉到你自己电脑上（约 38 万句、3658 段档案）。实体覆盖国家、城市、组织、人物、概念；事件从 1002 年铺到 1099 年，全部按泰拉历排。数据是纯 JSON/Markdown，跟插件代码分家，改数据不用碰代码。

有问题请到 GitHub 提交 Issue：[shengsheng778/dsh-ark-lore/issues](https://github.com/shengsheng778/dsh-ark-lore/issues)。装测试版、报错、提数据修正都走这里。

## 包里有什么

```
dsh-ark-lore/
├─ index.js              DSH 插件入口（注册工具和技能）
├─ mcp.js                MCP 入口（Claude、Cursor 等）
├─ cli.js                命令行入口（ark-lore）
├─ index.d.ts            TypeScript 类型
├─ cordis.patch.yml      插进 profile 的补丁
├─ 使用说明书.md         使用说明（中文）
├─ 源码/                  检索、时间线、格式
├─ 数据/
│  ├─ canon.md           常识卡（一页纸）
│  ├─ 势力/*.json    按势力分的实体文件
│  ├─ events.json        人工整理的事件卡（泰拉历）
│  ├─ memes.json         社区梗（不参与时间线）
│  ├─ text-index.json    剧情和干员档案的目录（不含原文）
│  └─ 导入/           批量导入：PRTS 年表、干员档案
├─ 技能/ark-lore/      行为规则（模型按需加载）
├─ 网页/                  网页版模板（ark-lore web 生成）
├─ 脚本/fetch-text.mjs 一次下载全部原文
├─ 脚本/lint.mjs      数据检查
├─ 脚本/query.mjs     命令行查询
├─ 脚本/visualize.mjs 生成时间线 HTML
└─ 测试/                 54 条测试
```

## 装到 DSH

要求：DSH 0.2.x，Node 20 以上。DSH 插件部分不需要装 npm 依赖（MCP 入口才用到官方 MCP SDK）。本地查询不用联网；`ark_web` 要连 prts.wiki 和 fastly.jsdelivr.net（连不上会换 raw.githubusercontent.com）。网页首页和其他视图不发任何外部请求；条目里点开「技能·模组」「语音」「档案」或打开一段剧情时，如果网页没带原文，会从 ArknightsGameData 镜像（fastly.jsdelivr.net，连不上换 raw.githubusercontent.com）在线读对应的游戏数据，抽好的结果存进本机浏览器（IndexedDB，30 天内不重下），原文始终不进仓库和网页文件；打开「关系网」时，会按需取干员头像图片（不打包进仓库）：依次试 PRTS 图片站（media.prts.wiki）、jsDelivr 镜像的 GitHub 头像库、raw.githubusercontent.com、prts.wiki 跳转链接，每个最多等 4.5 秒；全都取不到或没网，节点就照旧画成发光源石。

`dsh-ark-lore-1.1.1.tgz` 用 `npm pack` 在插件目录里打出来；别人拿 zip 的话，解压后按「本地目录」装。

**桌面端（推荐）**

1. 打开「插件」，右上角「＋ 添加插件」。
2. 来源选「本地目录」，指向解压后的 `dsh-ark-lore` 文件夹；或者来源选「本地 .tgz」，指向 `dsh-ark-lore-1.1.1.tgz`。
3. 装完启用，重启一次 DSH（换新模块要重启）。
4. 新建会话，问一句「龙门后来怎么样了」，模型应该会先调 `ark_find`。
5. 想读剧情台词和干员档案，先让模型跑一次 `ark_web action=fetch_text`（每次拉 400 段，跑几次就齐了）；或者在插件目录里跑 `node 脚本/fetch-text.mjs`，一次拉完，大概一分钟。

**命令行**

```bash
dsh plugin --profile <你的 profile> add /绝对路径/dsh-ark-lore-1.1.1.tgz
```

已经发到 npm，Web profile 也可以直接按包名装：`dsh plugin --profile web add dsh-ark-lore`。

Web profile 可以直接加；Electron 桌面的 `desktop` profile 由应用管理，用界面装，别用命令行。

**装完怎么确认**

- 插件列表里有「方舟记忆库」。
- 会话里能看到 `ark_find` / `ark_read` / `ark_timeline` / `ark_relations` / `ark_compare` / `ark_lang` / `ark_web` 七个工具。
- 问「整合运动跟龙门什么关系」，回答里应该带出 1097 年 1 月那次进攻，而不是泛泛而谈。

## 在 Claude、Cursor 等软件里用（MCP）

除了 DSH，凡是支持 MCP 的软件都能用：Claude Desktop、Claude Code、Cursor、Cherry Studio 等。七个工具和 DSH 里一模一样，使用规矩写在服务说明里。要求 Node 20 以上。

**Claude Desktop / Cursor / Cherry Studio**：在 MCP 配置里加一段（Claude Desktop 是 `claude_desktop_config.json`，Cursor 是 `~/.cursor/mcp.json`）：

```json
{
  "mcpServers": {
    "ark-lore": {
      "command": "npx",
      "args": ["-y", "dsh-ark-lore"]
    }
  }
}
```

**Claude Code**：

```bash
claude mcp add ark-lore -- npx -y dsh-ark-lore
```

想换存储位置，在 `args` 后面加 `"--state", "/你的/目录"`，或者设环境变量 `ARK_LORE_STATE`。和 DSH 共用默认的 `~/.dsh/ark-lore`，原文下载一次两边都能用。第一次读剧情前，让模型跑一次 `ark_web action=fetch_text`，或者跑 `npx -p dsh-ark-lore ark-lore-fetch-text` 一次拉完。

### 在 Glama 上先看看

这个服务在 [Glama 收录页](https://glama.ai/mcp/servers/shengsheng778/dsh-ark-lore)上有条目：能浏览七个工具、看质量评分，也能用 [MCP Inspector](https://glama.ai/mcp/inspector) 在线试跑，再决定装不装。

## 不开 AI 也能用

装了 Node 20 以上就行，不用装 DSH，也不用接 MCP。

**命令行**

```bash
npm i -g dsh-ark-lore        # 装一次；不想全局装，就把下面的 ark-lore 换成 npx -p dsh-ark-lore ark-lore

ark-lore 黑角                 # 不写命令就是搜
ark-lore read 龙门 full       # 读一条：summary / full / context / records
ark-lore timeline 1097 1098 龙门
ark-lore around <事件id>
ark-lore relations 阿米娅 塔露拉   # 两人之间：直接关系的出处、共同关联、最短牵连
ark-lore compare 塔露拉 --topic 科西切   # 考据对照
ark-lore fetch               # 下载剧情台词和干员档案原文（要联网，约一分钟）
ark-lore stats               # 数据量、原文下载了多少
ark-lore help                # 全部用法
```

`find`、`read`、`stats` 加 `--json` 输出结构化结果，方便接脚本。

**网页版**

国内访问：<https://189.105.66.141:8444/ark/>（香港服务器，不带原文）

```bash
ark-lore web                 # 生成 ./ark-lore-web/index.html，双击就能开
ark-lore web --with-text     # 带上本机已下载的原文（只给自己看，别上传）
```

顶部搜索，左边分类（干员·人物、势力·地区、概念、时间线、剧情、梗），右边详情卡，档案和相关事件分页签；手机也能看。搜索和 `ark_find` 是同一套逻辑。

左栏下面还有两个工具页：**关系图谱**（以一个人为中心画出关系网，点人换中心、点连线看出处，可切一层/两层、按关系类型开关）和**考据对照**（同一个人在设定卡、时间线、档案、剧情、语音里的说法摆在一起，自动标出说法不一和伏笔候选）。每张人物卡和事件卡上都有直达按钮。不带原文的网页只能连所属、同一事件和设定卡里的提及；剧情同场、档案和语音要带原文生成。

不带 `--with-text` 生成的网页只有插件自带内容和剧情目录，可以直接挂到 GitHub Pages（仓库里有现成的 `.github/workflows/pages.yml`，在 Settings → Pages 把 Source 选成「GitHub Actions」后手动跑一次）。

**玩法：人设卡、剧情问答、每日一档**

先 `ark-lore fetch` 下好原文，下面三样都在本机生成：

```bash
ark-lore persona 能天使                       # 人设卡：口吻、自称、怎么叫博士、口癖、关系、台词样本
ark-lore persona 能天使 --format prompt       # 直接贴给 AI 的扮演指令
ark-lore persona 能天使 --format tavern --out 能天使.json   # 酒馆（SillyTavern 等）角色卡
ark-lore persona --all                       # 有语音或档案的人全做一遍

ark-lore quiz                                # 剧情问答 10 题：猜语音、猜台词、猜档案、泰拉历年份、势力
ark-lore quiz 20 --seed 周五局                # 同一个种子同一套题，拿去跟朋友比分
ark-lore quiz --json                         # 只出题目 JSON，给群机器人用

ark-lore daily                               # 今天的一档：冷门档案 / 语音 / 剧情一句 / 泰拉设定，发群用
ark-lore daily --format xhs                  # 小红书笔记版
ark-lore daily --days 7 --out 每日一档         # 一周份：每天 群.txt、小红书.txt、卡片.svg（1080×1440 竖版）
```

AI 里也能用：`ark_read <干员> view=persona` 直接拿到扮演指令。网页版右上角 **Play** 是同样三样玩法，每日一档能直接下载图片卡。

人设卡、问答里的台词题和原文类的每日一档都摘了游戏原文，只在你电脑上生成，插件和仓库里不带；自己玩没事，发出去请注明出处、别商用。没下载原文时，问答只出年份题和势力题，每日一档只推插件自带的设定、事件和梗。这些只生成，不会替你发到任何地方。

**导出数据集**

```bash
ark-lore export                      # 导出到 ./ark-lore-export
ark-lore export 目录 --format csv     # 只要表格；可选 json、csv、jsonl、all
ark-lore export --with-text          # 连本机已下载的原文一起导出（只供自用）
```

导出实体、事件、梗、剧情目录四张表：`*.csv` Excel 直接打开（多值字段用 `|` 分隔），`*.jsonl` 一行一条方便灌数据库或做向量库，`ark-lore.json` 是全部内容一个文件。默认不含游戏原文。

**当代码库用**

```js
import { createArkLore } from 'dsh-ark-lore'

const { corpus } = createArkLore()
corpus.find('黑角').rows          // [{ kind, id, name, score, line }]
corpus.read('longmen', 'full')    // 排好版的设定卡
corpus.timeline({ from: '1097', to: '1097-02' })
```

完整说明（原始数据字段、接自己的 AI 框架、导出和网页的函数）见 [docs/API.md](docs/API.md)，自带 TypeScript 类型。

## 七个工具

| 工具 | 干什么 | 一次大概多少字 |
| --- | --- | --- |
| `ark_find(query, kind?, speaker?)` | 按名字、别名、关键词找实体、事件、梗、剧情或敌人，返回候选 id；`kind=line` 在剧情台词和干员语音里搜原句 | 200-1200 |
| `ark_read(id, view?, maxChars?)` | 读设定卡、事件卡、梗卡、干员档案或剧情；`summary` 只给摘要/前几句，`full` 给正文/全台词，`context` 连带前后时间线，`records` 只读档案，`skills` 读干员特性/天赋/潜能/技能/模组，`voice` 读干员语音 | 300-6000 |
| `ark_timeline(from?, to?, around?, faction?, limit?)` | 按泰拉历列事件；`around` 看某个事件前后 | 300-1000 |
| `ark_relations(id, with?, type?, limit?)` | 关系网：所属、出身（档案）、同一事件、剧情同场、档案/语音/设定卡里互相提到，每条带出处；`with` 查两人之间（直接关系的证据、共同关联、最短牵连） | 400-2400 |
| `ark_compare(id, topic?, source?, limit?)` | 考据对照：同一人物、事件或关键词在设定卡、时间线、本人档案、别人的档案、剧情（按篇章）、语音里的说法放一起，标出档案字段/年龄说法不一和「登场前就被提到」的伏笔候选；`topic` 缩小话题 | 800-3200 |
| `ark_lang(id?, view?, langs?, title?, query?)` | 多语言对照：干员语音/档案/技能或一段剧情，并排看简中、英文、日文、韩文；`view=cv` 查配音语种和声优，`langs=方言` 看中文方言配音台词 | 500-3200 |
| `ark_web(action, query?, title?, url?, id?, fields?, source?)` | 连 PRTS 搜索/读页面；核实后把修正写进 `corrections.json`；下载剧情和档案原文；`updates` 查游戏更新、出新增摘要 | 400-6000 |

`ark_web` 是给“库里没有/过时/对不上”兜底的：`search` 搜 PRTS，`read` 读页面，`fix` 写修正，`learn_meme` 收新梗，`fetch_text` 下载剧情和档案原文，`sync_stories` 从游戏数据拉新活动剧情，`updates` 查游戏数据有没有更新并出新增摘要（见下方[新活动追更](#新活动追更)）。`fix`/`learn_meme` 必须带 `source` 或 `url`，只改实体、事件、梗的已知字段，不碰剧情原文。这些都写到 `stateDir`（默认 `~/.dsh/ark-lore`）：修正在 `corrections.json`，新梗和新剧情在 `dynamic.json`，下载的原文在 `text/`，下次启动继续生效，插件更新也不会冲掉。

梗库单独放在 `数据/memes.json`，现在 70 条，和实体/事件分开。`ark_find` 的 `kind` 可以传 `meme` 只查梗；梗卡不参与时间线，也不会混进事件搜索结果。

干员档案按实体 id 挂到 441 名干员上，共 3658 段，下载自游戏数据 `handbook_info_table`。`ark_read <干员id> view=records` 单独读档案，不会把整份档案塞进普通摘要。没下载时会提示先跑 `fetch_text`。

```bash
node 脚本/query.mjs read op.char_500_noirc records
```

剧情 2326 段（427 主线 + 399 密录 + 1233 活动 + 267 肉鸽），目录在 `数据/text-index.json`，台词下载自游戏数据的 `story/`。没下载也能按标题、章节、别名搜到；`ark_read <剧情id>` 默认给前 16 句，`view=full` 给整段台词，不会把整章塞进上下文。

```bash
node 脚本/query.mjs read story.obt.main.level_main_01-01_beg summary
```

### 技能、语音、台词搜索、敌人图鉴

这几样也是装好后从游戏数据下载（`fetch_text` 第一次跑会顺带拉，存在 `text/operators.json`、`voices.json`、`enemies.json`），不随插件分发。

- 干员技能：`ark_read <干员> view=skills` 给特性、天赋（最高精英化满潜能的数值）、潜能、每个技能的 7 级和专精 3（技力消耗、初始技力、持续时间）、模组各级效果。441 名干员；库里还没有设定卡的新干员会自动补一张最简卡，`ark_find` 能找到。
- 干员语音：`ark_read <干员> view=voice` 列默认语音，皮肤/异格语音只报有几组。
- 台词全文搜索：`ark_find query=<原句里的词> kind=line`，多个词用空格隔开要全部出现，`speaker=` 只看某人说的。在全部已下载的剧情台词和干员语音里找，结果带 `<剧情id>#<句号>`，传给 `ark_read` 读那句前后文。
- 敌人图鉴：`ark_find query=<名字> kind=enemy`，`ark_read enemy.<id>` 给编号、级别、攻击方式、能力和图鉴描述。图鉴隐藏的条目不收。
- 游戏更新后想刷新技能/语音/敌人：`ark_web action=fetch_text refresh=true`，或 `node 脚本/fetch-text.mjs --refresh`。

阿米娅这种有异格形态的，`view=skills` 和 `view=voice` 会把术师、近卫、医疗三个形态分开列。

### 多语言对照和配音语种（含方言）

`ark_lang` 把国服简中和国际服英文、日服、韩服的原文并排放。各服原文同样不随包，第一次用某个服时按需下载（一个服的全部表要下几十 MB，精简后存下来 6-7MB，在 `text/lang/<服>/`），之后走本地。

- 语音：`ark_lang id=陈 langs=ja,en`，按游戏里的语音编号逐条对齐；`title=交谈1` 只看某几条。
- 档案：`view=records`，按段对齐；`title=档案资料一` 只看一段。
- 技能：`view=skills`，特性、天赋、每个技能的最高等级描述。
- 剧情：`id=<剧情id>` 看开头，`id=<剧情id>#<句号>` 看那句前后，`view=full` 看全文。
- 反查：不给 id 只给 `query`，在各服语音里搜原句，比如拿英文台词查中文原句。
- 名字：中外文都认，`Ch'en`、`チェン`、`첸` 都能找到陈。
- 配音语种：`view=cv` 列这个干员有哪些语种、各是谁配的（普通话、方言、日、韩、英，以及意大利语、俄语、德语等个性化配音和联动配音）。外服数据里声优写法不一样时会一并标出。
- 方言：`langs=方言` 把方言配音的台词和普通话版逐条对着列。不给 id、`view=cv query=方言` 列出全部 24 个有方言配音的干员；`query=<声优名>` 查某位声优配了谁。

对不齐的地方会直接说：外服进度落后国服，新干员、新剧情可能还没上（会写「国际服还没上这段剧情」）；剧情句数对不上时按顺序硬排并提示可能错位。游戏数据只写「中文-方言」，不写是哪种方言；台词里粤语用字多的会提示「像是粤语」，其余照实写「没写」。繁中（台服）没找到公开的游戏数据，暂不支持。

想一次拉完各服数据：`node 脚本/fetch-text.mjs --langs all`（或 `--langs ja,en`）。

### 新活动追更

`ark_web action=updates` 查游戏数据的版本号；变了就列出这期新增的活动和剧情（带开放日期和一句简介）、新干员、新敌人，顺手把新剧情拉进库、刷新干员和敌人数据。摘要存到 `stateDir/updates/<日期>-<版本>.md`，`offline=true` 不联网只看上次的摘要。第一次跑跟库里已有的数据比。

想让它自己跑，三种办法任选：

- 插件配置里打开 `autoUpdate`：启动时距上次检查超过一天，就在后台查一次。MCP 用 `--auto-update` 参数或环境变量 `ARK_LORE_AUTO_UPDATE=1`。
- 挂定时任务：`npx -p dsh-ark-lore ark-lore-update`（或 `node 脚本/check-update.mjs`），Windows 任务计划程序、cron 每天跑一次就行。`--no-sync` 只出摘要不拉剧情，`--force` 版本没变也重新比。
- 想起来就让 AI 跑一次 `ark_web action=updates`。

## 配置

几个可选项，都不填也能用：

- `dataDir`：换一套数据目录，默认用插件自带的 `数据/`。
- `stateDir`：修正、新梗、新剧情和下载的原文存到哪，默认 `~/.dsh/ark-lore`，支持 `~`。老版本存在 `数据/` 里的 `corrections.json` / `dynamic.json`，第一次启动会自动复制过去（原文件不删）。
- `autoUpdate`：设成 `true` 就在启动时自动追更（距上次检查超过 `autoUpdateHours` 小时，默认 20），默认关。

## 时间线可视化

```bash
node 脚本/visualize.mjs --out timeline.html
```

生成一个单文件 HTML，把 617 个事件按泰拉历年份分组；支持搜索标题/摘要/正文/势力，按势力筛选，点事件展开正文。文件不依赖服务器，双击就能开，适合自查和做视频素材。

![时间线可视化](screenshots/timeline.png)

还有个 `ark-lore` 技能，只在模型判断需要时加载，内容是「先 find 再 read、别背年表、按认知字段说话」。

## 数据怎么改

**加一个势力**：在 `数据/势力/` 下新建一个 JSON 数组文件，一条一个实体：

```json
[
  {
    "id": "longmen",
    "type": "city",
    "name": "龙门",
    "aliases": ["龙门市", "龙门城"],
    "faction": "炎",
    "summary": "一句话，给检索用。",
    "body": "正文，给 full 视图用。",
    "tags": ["移动城市", "感染者"],
    "knowledge": "seen",
    "confidence": "high",
    "source": "主线5-6章"
  }
]
```

`type`：`nation` / `city` / `org` / `person`。
`knowledge`：`public` / `rumor` / `rhodes` / `seen`，决定角色该不该装懂。自带数据按一个龙门本地人的视角标注，换成别的角色可以按需改。
`confidence`：`high` / `medium` / `low` / `pending`。

**加一个事件**：往 `数据/events.json` 里追加：

```json
{
  "id": "ev.1097-01.longmen",
  "title": "龙门危机",
  "time": { "year": 1097, "month": 1, "precision": "month" },
  "order": 0,
  "factions": ["炎", "龙门", "整合运动"],
  "entities": ["longmen", "lmd_police", "chen"],
  "summary": "一句话。",
  "body": "正文。",
  "chapter": "主线5-6章",
  "confidence": "high",
  "source": "主线5-6章"
}
```

**时间线规则**：只按泰拉历排，现实上线时间不参与。`month` 可以空，只有年份就写 `"precision": "year"`；同一年里排不出先后的，用 `order` 兜底。官方没给精确日期的，别硬编月份。

**不想改自带文件**：把补丁 JSON 丢进 `数据/导入/`，格式是 `{ "entities": [...], "events": [...] }`，加载时会合并。适合从外部脚本批量导入。

## 数据来源

- 人工整理的势力卡、常识卡、关键事件：`数据/势力/`、`数据/events.json`。
- 事件时间线：PRTS Wiki《泰拉年表》，按泰拉历重新切分，保留 `confidence: medium` 和出处。原表自己标注“时间由游戏内剧情推测”，所以带“约”的条目别当铁案。
- 干员卡：Kengxxiao/ArknightsGameData 的 `character_table.json`，只取姓名、职业、所属、标签和一句简介，标 `background: true`，不参与“必须挂事件”的检查。

重新导入时不要把整份 wiki 原文塞进提示词；按 `数据/导入/` 的格式生成 JSON，再跑 `lint`。

## 检查

```bash
node 脚本/lint.mjs          # 结构检查：id 重复、引用断链、时间非法、超长
node 脚本/query.mjs find 龙门
node 脚本/query.mjs read longmen full
node 脚本/query.mjs timeline 1096 1098
node 脚本/query.mjs around ev.1097-01.longmen 3
node 脚本/fetch-text.mjs --state /tmp/ark-lore   # 下载原文
ARK_LORE_STATE=/tmp/ark-lore npm test   # 语法检查 + lint + 全部测试
```

先跑 `npm install` 装 MCP SDK（测 MCP 入口要用）。原文没下载时，依赖原文的测试会跳过并说明原因；CI 会先下载，缺了就算失败。命令行查询默认读 `~/.dsh/ark-lore` 里的原文，可用 `ARK_LORE_STATE` 换。

`lint` 有错误会返回非零；警告不拦。

## 上下文开销

- 常驻的只有七个工具的定义（中英双语描述）和一句技能描述，约三四千 token。
- 真查的时候一次几百到一千多字，有硬上限。
- 不查就等于不在。对比「每次把世界观整本读一遍」，差两个数量级。

## 边界

- 剧情、档案、技能、语音和敌人图鉴要下载一次（`fetch_text`）；游戏后来出的新活动用 `ark_web action=sync_stories` 拉。
- 时间线停在 1099 年末；再往后没写。
- 梗库是社区口传整理，不是官方设定；有争议的条目带 medium 置信。
- 数据里的年份有推定成分，标注在 `confidence` 和 `precision` 里；别把「约」当「准」。
- 干员卡是数据表生成的，只有基本档案；人物关系和剧情细节靠事件卡补。

## 许可

代码 MIT。自带数据是玩家向的设定摘要和剧情目录，不含游戏台词、档案原文和其他游戏素材；原文由用户自己从 Kengxxiao/ArknightsGameData 下载到本机。《明日方舟》及其角色、名称、设定归鹰角网络 / Yostar 所有。PRTS 年表和 Kengxxiao 数据仓库各有自己的许可/使用约定，再分发前自己核对，别直接商用。
