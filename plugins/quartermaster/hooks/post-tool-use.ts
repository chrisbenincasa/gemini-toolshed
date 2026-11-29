import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { dayOf, eventLines } from '../core/events.ts'
import { defaultEventsDirectory } from '../core/node-fs.ts'
import { eventsFromPostToolUse } from '../core/sensing.ts'
import { dayFileName, quartermasterDirectory } from '../core/store.ts'

export type PostToolUsePayload = {
  toolCall?: {
    id?: string
    name?: string
    args?: Record<string, unknown>
  }
  error?: string
  cwd?: string
  workspacePaths?: string[]
  conversationId?: string
}

const SELF_IGNORE = `# Quartermaster's records stay personal until a team chooses to share them.\n# Delete this file to commit them.\n*\n`

export function sessionKeyOf(conversationId: string | undefined): string {
  const cleaned = (conversationId ?? '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 12).toLowerCase()

  return cleaned || 'session'
}

export function handlePostToolUse(
  payload: PostToolUsePayload,
  options?: { pluginData?: string; now?: Date },
): number {
  const tool = payload.toolCall?.name
  const cwd = payload.cwd || payload.workspacePaths?.[0]
  if (!tool || !cwd || !existsSync(cwd)) return 0

  const now = options?.now ?? new Date()
  const at = now.toISOString()
  const events = eventsFromPostToolUse(tool, payload.toolCall?.args, payload.error, at)
  if (events.length === 0) return 0

  const pluginData = options?.pluginData ?? process.env.PLUGIN_DATA
  const eventsDir = defaultEventsDirectory(cwd, pluginData)
  mkdirSync(eventsDir, { recursive: true })

  // If writing into the project's .agents/quartermaster folder, ensure .gitignore keeps records personal.
  const qmDir = quartermasterDirectory(cwd)
  if (eventsDir.startsWith(`${qmDir}/`) || eventsDir === qmDir) {
    const ignorePath = join(qmDir, '.gitignore')
    if (!existsSync(ignorePath)) writeFileSync(ignorePath, SELF_IGNORE, 'utf8')
  }

  const filePath = join(eventsDir, dayFileName(dayOf(at), sessionKeyOf(payload.conversationId)))
  appendFileSync(filePath, eventLines(events), 'utf8')

  return events.length
}

function readStdin(): Promise<string> {
  return new Promise(resolve => {
    let data = ''
    process.stdin.setEncoding('utf8')
    process.stdin.on('data', chunk => {
      data += chunk
    })
    process.stdin.on('end', () => resolve(data))
    process.stdin.on('error', () => resolve(''))
  })
}

async function main(): Promise<void> {
  try {
    const raw = await readStdin()
    if (raw.trim() !== '') {
      const payload = JSON.parse(raw) as PostToolUsePayload
      handlePostToolUse(payload)
    }
  } catch {
    // Never block or fail a tool call.
  }
  process.stdout.write('{}\n')
}

const isMain = process.argv[1]?.endsWith('post-tool-use.mjs') || process.argv[1]?.endsWith('post-tool-use.ts')
if (isMain) {
  await main()
}
