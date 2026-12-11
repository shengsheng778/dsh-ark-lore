import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'

import { createArkLore } from '../index.js'
import { loadSkill } from './skill.js'

// 只读工具标 readOnlyHint；ark_web 会联网、会写本地文件
const ANNOTATIONS = {
  ark_find: { title: '找设定 / 台词 / 敌人', readOnlyHint: true, openWorldHint: false },
  ark_read: { title: '读设定 / 剧情 / 档案 / 技能语音', readOnlyHint: true, openWorldHint: false },
  ark_timeline: { title: '泰拉时间线', readOnlyHint: true, openWorldHint: false },
  ark_relations: { title: '关系图谱', readOnlyHint: true, openWorldHint: false },
  ark_compare: { title: '考据对照', readOnlyHint: true, openWorldHint: false },
  ark_lang: { title: '多语言对照 / 配音语种', readOnlyHint: true, openWorldHint: true },
  ark_web: { title: '联网查 PRTS / 下载原文 / 写修正', readOnlyHint: false, destructiveHint: false, openWorldHint: true },
}

function stripFrontmatter(text) {
  return String(text ?? '').replace(/^---\n[\s\S]*?\n---\n?/, '').trim()
}

/** 把七个工具包成 MCP 服务。config 同插件配置：dataDir、stateDir、webMaxChars。 */
export function createMcpServer(config = {}, { version = '0.0.0', logger } = {}) {
  const { corpus, tools } = createArkLore(config, logger)
  const byName = new Map(tools.map((tool) => [tool.name, tool]))
  const skill = loadSkill()

  const server = new Server(
    { name: 'ark-lore', title: '方舟记忆库', version },
    {
      capabilities: { tools: {} },
      instructions: `${skill.description}\n\n${stripFrontmatter(skill.content)}`,
    },
  )

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.parameters,
      annotations: ANNOTATIONS[tool.name],
    })),
  }))

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const tool = byName.get(request.params.name)
    if (!tool) {
      return { content: [{ type: 'text', text: `没有这个工具：${request.params.name}` }], isError: true }
    }
    try {
      const result = await tool.execute(request.params.arguments ?? {})
      return { content: [{ type: 'text', text: String(result?.text ?? '') }] }
    } catch (error) {
      return { content: [{ type: 'text', text: `出错了：${error.message}` }], isError: true }
    }
  })

  return { server, corpus }
}
