#!/usr/bin/env node
// 命令行：不用开 AI 也能查方舟设定、下载原文、导出数据、生成网页。
// 用法：ark-lore help   （没全局装就用 npx -p dsh-ark-lore ark-lore ...）
import { run } from './源码/cli.js'

process.exitCode = await run(process.argv.slice(2))
