import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { resolve } from 'node:path'

import { answerEvidence } from '../core/evidence-tool.ts'
import {
  defaultEventsDirectory,
  defaultImpressionsPath,
  discoverInstalledSkills,
  nodeFileSystem,
} from '../core/node-fs.ts'
import { runProposalOperation } from '../core/proposal-tool.ts'
import { stringField } from '../core/tool-input.ts'
import type { ToolInput } from '../core/tool-input.ts'
import { EVIDENCE_TOOL, PROPOSAL_TOOL } from '../core/tool-specs.ts'

function dataDirFromEnvOrArgs(argv: readonly string[]): string | undefined {
  for (const arg of argv) {
    if (arg.startsWith('--data-dir=')) return arg.slice('--data-dir='.length)
  }

  return process.env.PLUGIN_DATA || undefined
}

function resolveProjectCwd(input: ToolInput, defaultCwd: string): string {
  const requested = stringField(input, 'cwd')

  return requested ? resolve(requested) : defaultCwd
}

export function createQuartermasterServer(options?: {
  defaultCwd?: string
  pluginData?: string
  now?: () => number
}): Server {
  const files = nodeFileSystem()
  const defaultCwd = options?.defaultCwd ?? process.cwd()
  const pluginData = options?.pluginData ?? dataDirFromEnvOrArgs(process.argv.slice(2))
  const nowFn = options?.now ?? (() => Date.now())

  const server = new Server(
    { name: 'quartermaster', version: '0.1.0' },
    { capabilities: { tools: {} } },
  )

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      {
        name: EVIDENCE_TOOL.name,
        description: EVIDENCE_TOOL.description,
        inputSchema: EVIDENCE_TOOL.inputSchema,
      },
      {
        name: PROPOSAL_TOOL.name,
        description: PROPOSAL_TOOL.description,
        inputSchema: PROPOSAL_TOOL.inputSchema,
      },
    ],
  }))

  server.setRequestHandler(CallToolRequestSchema, async request => {
    const { name } = request.params
    const args: ToolInput = (request.params.arguments as ToolInput | undefined) ?? {}
    const cwd = resolveProjectCwd(args, defaultCwd)
    const now = nowFn()

    if (name === EVIDENCE_TOOL.name) {
      const since = stringField(args, 'since')
      const installedSkills = await discoverInstalledSkills(files, cwd)
      const result = await answerEvidence(
        {
          files,
          cwd,
          eventsDirectory: defaultEventsDirectory(cwd, pluginData),
          pending: [],
          installedSkills,
          now,
        },
        since,
      )

      return 'deny' in result
        ? { isError: true, content: [{ type: 'text', text: result.deny }] }
        : { content: [{ type: 'text', text: result.text }] }
    }

    if (name === PROPOSAL_TOOL.name) {
      const result = await runProposalOperation(args, {
        files,
        cwd,
        impressionsPath: defaultImpressionsPath(cwd, pluginData),
        now,
      })

      return 'deny' in result
        ? { isError: true, content: [{ type: 'text', text: result.deny }] }
        : { content: [{ type: 'text', text: result.text }] }
    }

    return {
      isError: true,
      content: [{ type: 'text', text: `quartermaster: unknown tool ${name}` }],
    }
  })

  return server
}

async function main(): Promise<void> {
  const server = createQuartermasterServer()
  const transport = new StdioServerTransport()
  await server.connect(transport)
}

const isMain = process.argv[1]?.endsWith('server.mjs') || process.argv[1]?.endsWith('server.ts')
if (isMain) {
  main().catch(error => {
    process.stderr.write(`quartermaster MCP server fatal error: ${error instanceof Error ? error.stack : String(error)}\n`)
    process.exit(1)
  })
}
