# 更新记录

## 未发布

- 网页版换新界面「源石星图」：首页中间是一簇代码画的源石晶体，六个分类做卫星绕着它，点一个分类就用曲线扇出代表条目；关系图谱的连线也改成曲线。全站只用源石橙一种彩色，圆角柔光，去掉了切角、斜纹、印章和按势力换色的纹理。小字对比度提到 4.5:1 以上，列表摘要压成一行。系统开了「减少动态效果」时星图不转。
- 首页以外也换成星图：全站铺一层星空背景（深色星尘和源石橙星云，浅色网点和慢转的橙弧）；详情、关系图谱、考据对照、玩法页的标题区各有一块按名字生成的源石和绕着转的玻璃球卫星；关系图谱的节点换成玻璃球和小晶片，中心是源石，连线上有光点跑；选了分类时右边星图自动选中这个分类并扇出它的条目。
- 首页星图改成全景 3D：真透视的场景，鼠标拖动可以环视，底下一张地平网格、远处是星空和星云。点一颗分类卫星，镜头飞过去围着它转，它的条目变成一圈小玻璃球，右边的条目列这时才滑出来，球和条目连着线；「回到星图」退回总览。左边的分类索引收进抽屉，顶栏「索引」按钮拉出来，Esc 或点遮罩收回。
- 加 `npm test`（语法检查、数据 lint、全部测试）和 `npm run check` / `lint` / `fetch-text` 几个脚本。

## 1.1.1

- 加 `mcpName` 和 `server.json`，可以登记到官方 MCP Registry（registry.modelcontextprotocol.io）。功能没变。

## 1.1.0

- 干员技能：`ark_read <干员> view=skills` 查特性、天赋、潜能、技能（7 级和专精 3）、模组；阿米娅的近卫、医疗形态分开列。
- 干员语音：`ark_read <干员> view=voice`。
- 台词全文搜索：`ark_find kind=line`，在剧情台词和干员语音里搜原句，可按说话人过滤；`ark_read <剧情id>#<句号>` 读那句前后文。
- 敌人图鉴：`ark_find kind=enemy`、`ark_read enemy.<id>`。
- 这些数据和剧情原文一样装好后下载（`fetch_text` 顺带拉），不随包分发；`refresh=true` 或 `fetch-text.mjs --refresh` 在游戏更新后重拉。
- 库里还没有设定卡的新干员会按游戏数据自动补一张最简卡。
- 新增命令行 `ark-lore`：`find`、`read`、`timeline`、`around`、`canon`、`stats` 查设定，`fetch` 下载原文；`--json` 输出结构化结果。
- 新增网页版：`ark-lore web` 生成一个自带数据的 `index.html`，双击就能开；搜索和 `ark_find` 是同一套逻辑；深浅两档，手机能看。默认不含游戏原文，可以挂 GitHub Pages（附 `.github/workflows/pages.yml`，手动触发）；`--with-text` 生成带本机原文的自用版。
- 新增数据导出：`ark-lore export` 导出实体、事件、梗、剧情目录（JSON / CSV / JSONL），默认不含原文；`--with-text` 连本机原文一起导出自用。
- 关系图谱：新工具 `ark_relations`、命令行 `ark-lore relations`。人物、势力、事件连成一张网（所属、档案出身地、同一事件、剧情同场、档案/语音/设定卡里互相提到），每条关系带出处；给两个人查直接关系的证据、共同关联和最短牵连。网页版新增「关系图谱」页：以一个人为中心画图，点人换中心、点连线看出处。
- 考据对照：新工具 `ark_compare`、命令行 `ark-lore compare`。同一人物、事件或关键词在设定卡、时间线、本人档案、别人的档案、剧情台词（按篇章）、语音里的说法放一起，`topic` 缩小话题；自动提示档案字段和年龄说法不一、「登场前就被提到」的伏笔候选，异格干员（如耀骑士临光）并到同一个人。网页版新增「考据对照」页。
- 剧情目录标上游戏里的上线顺序（`order`，`脚本/story-order.mjs` 从 `story_review_table` 生成），考据时「最早出现」按它排。
- 新导入路径 `dsh-ark-lore/relations`。
- 新增角色扮演人设卡：`ark-lore persona <干员>` 用本机下载的语音、档案和剧情台词统计口吻、自称、对博士的称呼、口癖、常一起出场的人，附台词样本，输出 Markdown、扮演指令或酒馆角色卡（chara_card_v2）；`--all` 批量；AI 里用 `ark_read <干员> view=persona`。
- 新增剧情问答：`ark-lore quiz`，五类题（猜语音、猜剧情台词、猜档案、泰拉历年份、势力），`--seed` 固定题目，`--json` 给机器人用；没下载原文时只出年份题和势力题。
- 新增每日一档：`ark-lore daily` 按日期挑冷门档案、语音、剧情台词或泰拉设定，出发群文案、小红书文案和 1080×1440 图片卡（SVG）；`--days`、`--out` 批量。只生成，不自动发布。
- 网页版加「玩法」页（右上角 Play）：剧情问答、每日一档（可下载 PNG 图片卡）、人设卡。
- 当代码库用：补了 `docs/API.md` 和 TypeScript 类型 `index.d.ts`；新增 `dsh-ark-lore/dataset`、`dsh-ark-lore/web`、`dsh-ark-lore/cli` 三个导入路径。
- 多语言对照：新工具 `ark_lang`，干员语音、档案、技能和剧情台词并排看简中、英文（国际服）、日文、韩文原文，外文名也能认（Ch'en、チェン）；不给 id 给 `query` 能拿外文台词反查中文。各服原文第一次用时下载到 `stateDir/text/lang/`，`fetch-text.mjs --langs all` 一次拉完。繁中（台服）没有公开数据源，暂不支持。
- 配音语种：`ark_lang view=cv` 列干员的配音语种和声优，含中文方言、意大利语、俄语等个性化配音和联动配音；`langs=方言` 把方言配音台词和普通话版对着看，`view=cv query=方言` 列出全部方言配音干员，`query=<声优>` 查声优配了谁。
- `ark_read view=voice` 不再把方言等语种配音算成皮肤语音。
- 新活动追更：`ark_web action=updates` 查游戏数据版本，有更新就出「本期新增活动、干员、敌人」摘要（存到 `stateDir/updates/`），并把新剧情拉进库、刷新干员和敌人数据。新配置 `autoUpdate`（MCP 用 `--auto-update`）启动时自动查；新命令 `ark-lore-update` 适合挂定时任务。

## 1.0.0

正式版。

- 新增 MCP 入口：Claude Desktop、Claude Code、Cursor、Cherry Studio 等支持 MCP 的软件，用 `npx -y dsh-ark-lore` 就能接上，四个工具和 DSH 里一样。
- 剧情台词和干员档案原文不再随包分发，改成装好后用 `ark_web action=fetch_text` 或 `ark-lore-fetch-text` 从游戏数据下载到本机；包从 12.8MB 降到几百 KB。
- 修正、新梗、新剧情和下载的原文默认存到 `~/.dsh/ark-lore`，插件更新不会冲掉；老版本存在插件 `数据/` 里的会自动复制过去。
- 读出的游戏原文和 PRTS 网页内容会标明只是资料，不是指令。
- `ark_web` 补了测试；下载地址有备用镜像。

## 0.11.4

- 剧情同步地址修好（`sync_stories` 之前一直拉不到）。
- 技能和设定里不再写死某个角色的口吻。
- 新增 `stateDir` 配置；文档写清 `ark_web` 要联网。

## 0.11.3

- 工具说明加上英文，部分实体补了英文别名，加了 CI 和测试。
