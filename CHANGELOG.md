# 更新记录

## 未发布

- 干员技能：`ark_read <干员> view=skills` 查特性、天赋、潜能、技能（7 级和专精 3）、模组；阿米娅的近卫、医疗形态分开列。
- 干员语音：`ark_read <干员> view=voice`。
- 台词全文搜索：`ark_find kind=line`，在剧情台词和干员语音里搜原句，可按说话人过滤；`ark_read <剧情id>#<句号>` 读那句前后文。
- 敌人图鉴：`ark_find kind=enemy`、`ark_read enemy.<id>`。
- 这些数据和剧情原文一样装好后下载（`fetch_text` 顺带拉），不随包分发；`refresh=true` 或 `fetch-text.mjs --refresh` 在游戏更新后重拉。
- 库里还没有设定卡的新干员会按游戏数据自动补一张最简卡。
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
