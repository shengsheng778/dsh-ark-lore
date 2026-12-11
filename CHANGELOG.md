# 更新记录

## 未发布

不开 AI 也能用了。

- 新增命令行 `ark-lore`：`find`、`read`、`timeline`、`around`、`canon`、`stats` 查设定，`fetch` 下载原文；`--json` 输出结构化结果。
- 新增网页版：`ark-lore web` 生成一个自带数据的 `index.html`，双击就能开；搜索和 `ark_find` 是同一套逻辑；深浅两档，手机能看。默认不含游戏原文，可以挂 GitHub Pages（附 `.github/workflows/pages.yml`，手动触发）；`--with-text` 生成带本机原文的自用版。
- 新增数据导出：`ark-lore export` 导出实体、事件、梗、剧情目录（JSON / CSV / JSONL），默认不含原文；`--with-text` 连本机原文一起导出自用。
- 当代码库用：补了 `docs/API.md` 和 TypeScript 类型 `index.d.ts`；新增 `dsh-ark-lore/dataset`、`dsh-ark-lore/web`、`dsh-ark-lore/cli` 三个导入路径。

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
