#!/usr/bin/env node
// MCP 入口：让 Claude Desktop / Claude Code / Cursor 等支持 MCP 的客户端也能用方舟记忆库。
// 用法：npx -y dsh-ark-lore   （或 node mcp.js [--state 目录] [--data 目录]）
// 环境变量 ARK_LORE_STATE、ARK_LORE_DATA 也能设这两个目录。
// --auto-update（或 ARK_LORE_AUTO_UPDATE=1）：启动时距上次检查超过一天就后台追更一次。
import { readFileSync } from 'node:fs'

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'

import { createMcpServer } from './源码/mcp.js'

const args = process.argv.slice(2)
const option = (name) => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
const config = {
  dataDir: option('--data') ?? process.env.ARK_LORE_DATA,
  stateDir: option('--state') ?? process.env.ARK_LORE_STATE,
  autoUpdate: args.includes('--auto-update') || process.env.ARK_LORE_AUTO_UPDATE === '1',
}

// stdout 是 MCP 协议通道，日志只能写 stderr
const logger = {
  info: (message) => process.stderr.write(`${message}\n`),
  warn: (message) => process.stderr.write(`${message}\n`),
}

const { server, corpus } = createMcpServer(config, { version, logger })
const stats = corpus.stats()
logger.info(`[ark-lore] MCP ready: ${stats.entities} entities / ${stats.events} events / ${stats.stories} stories (${stats.storiesPending} not downloaded)`)
await server.connect(new StdioServerTransport())
