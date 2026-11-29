import { existsSync } from 'node:fs'

import { currentEvidence } from '../core/evidence-tool.ts'
import { counted } from '../core/evidence.ts'
import { defaultEventsDirectory, discoverInstalledSkills, nodeFileSystem } from '../core/node-fs.ts'
import { dueOffersOrNone } from '../core/standing-due.ts'
import { projectEventsDirectory, quartermasterDirectory, readChangesInTrial, readProposals } from '../core/store.ts'

export type SessionStartPayload = {
  cwd?: string
  workspacePaths?: string[]
  conversationId?: string
}

export async function buildSessionStartOutput(
  payload: SessionStartPayload,
  options?: { pluginData?: string; now?: number },
): Promise<Record<string, unknown>> {
  const cwd = payload.cwd || payload.workspacePaths?.[0]
  if (!cwd || !existsSync(cwd)) return {}

  const pluginData = options?.pluginData ?? process.env.PLUGIN_DATA
  const eventsDir = defaultEventsDirectory(cwd, pluginData)
  const qmDir = quartermasterDirectory(cwd)
  if (!existsSync(qmDir) && !existsSync(eventsDir) && !existsSync(projectEventsDirectory(cwd))) {
    return {}
  }

  const files = nodeFileSystem()
  const now = options?.now ?? Date.now()
  const [{ proposals }, changes, installedSkills] = await Promise.all([
    readProposals(files, cwd),
    readChangesInTrial(files, cwd),
    discoverInstalledSkills(files, cwd),
  ])

  const { history, candidates } = await currentEvidence({
    files,
    cwd,
    eventsDirectory: eventsDir,
    pending: [],
    installedSkills,
    now,
  })

  const waitingProposals = proposals.filter(p => p.status === 'draft' || p.status === 'offered')
  const due = dueOffersOrNone({
    events: history.events,
    sessionFiles: history.sessionFiles ?? [],
    candidates,
    proposals,
    changes,
    now,
  })

  const parts: string[] = []
  if (waitingProposals.length > 0) {
    parts.push(`${counted(waitingProposals.length, 'proposal')} waiting (run the quartermaster inbox skill to decide)`)
  }
  for (const offer of due) {
    if (offer.kind === 'review') {
      const extra = offer.more > 0 ? ` (+${offer.more} more)` : ''
      parts.push(`change ${offer.change} (${offer.proposalKind}: ${offer.target})${extra} ready for review (run the review skill)`)
    } else if (offer.kind === 'resupply') {
      parts.push(`${offer.snags} snags across ${offer.sessions} sessions ready for a resupply round (run the resupply skill)`)
    }
  }

  if (parts.length === 0) return {}

  const summary = parts.join('; ')

  return {
    injectSteps: [
      {
        systemMessage: {
          systemMessage: `Quartermaster notice: ${summary}.`,
          metadata: {
            user_markdown: `**Quartermaster:** ${summary}.`,
          },
        },
      },
    ],
  }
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
    const payload = raw.trim() ? (JSON.parse(raw) as SessionStartPayload) : {}
    const output = await buildSessionStartOutput(payload)
    process.stdout.write(`${JSON.stringify(output)}\n`)
  } catch {
    process.stdout.write('{}\n')
  }
}

const isMain = process.argv[1]?.endsWith('session-start.mjs') || process.argv[1]?.endsWith('session-start.ts')
if (isMain) {
  await main()
}
