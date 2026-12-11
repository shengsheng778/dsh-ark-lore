# 更新记录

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
