import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'

import { createMcpServer } from '../源码/mcp.js'

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'ark-lore-mcp-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

async function connect(t) {
  const { server } = createMcpServer({ stateDir: tempDir(t) }, { version: 'test' })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  t.after(() => client.close())
  return client
}

test('MCP：列出五个工具，带使用说明', async (t) => {
  const client = await connect(t)
  const { tools } = await client.listTools()
  assert.deepEqual(tools.map((tool) => tool.name).sort(), ['ark_compare', 'ark_find', 'ark_lang', 'ark_read', 'ark_relations', 'ark_timeline', 'ark_web'])
  const find = tools.find((tool) => tool.name === 'ark_find')
  assert.equal(find.inputSchema.type, 'object')
  assert.deepEqual(find.inputSchema.required, ['query'])
  assert.equal(find.annotations.readOnlyHint, true)
  assert.equal(tools.find((tool) => tool.name === 'ark_web').annotations.openWorldHint, true)
  assert.match(client.getInstructions(), /ark_find/)
  assert.doesNotMatch(client.getInstructions(), /^---/)
})

test('MCP：调用工具能查能读', async (t) => {
  const client = await connect(t)
  const found = await client.callTool({ name: 'ark_find', arguments: { query: '霜星' } })
  assert.match(found.content[0].text, /霜星/)
  const card = await client.callTool({ name: 'ark_read', arguments: { id: 'longmen' } })
  assert.match(card.content[0].text, /龙门/)
  const timeline = await client.callTool({ name: 'ark_timeline', arguments: { from: '1097', to: '1097' } })
  assert.match(timeline.content[0].text, /1097/)
})

test('MCP：不认识的工具返回错误', async (t) => {
  const client = await connect(t)
  const result = await client.callTool({ name: 'nope', arguments: {} })
  assert.equal(result.isError, true)
})

test('MCP：命令行入口走 stdio 能连上', async (t) => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../mcp.js', import.meta.url)), '--state', tempDir(t)],
    stderr: 'pipe',
  })
  const client = new Client({ name: 'test', version: '1.0.0' })
  await client.connect(transport)
  t.after(() => client.close())
  assert.equal(client.getServerVersion().name, 'ark-lore')
  const { tools } = await client.listTools()
  assert.equal(tools.length, 7)
  const found = await client.callTool({ name: 'ark_find', arguments: { query: '龙门' } })
  assert.match(found.content[0].text, /龙门/)
})
