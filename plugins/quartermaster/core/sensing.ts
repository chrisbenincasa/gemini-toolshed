import { commandPrefix, failureSignature, isShellTool, skillFromPath } from './events.ts'
import type { DenialEvent, SensedEvent } from './events.ts'
import { errorWordsOf, failedCommandName, wasCutShort, wasRejectedByPerson } from './shell-failure.ts'

export type ToolOutcome = { tool: string; command?: unknown; isError: boolean; errorText: string }

const shellPrefixOf = (command: unknown): string => (typeof command === 'string' ? commandPrefix(command) : '')

export const commandFromArgs = (args: unknown): string | undefined => {
  if (typeof args !== 'object' || args === null) return undefined
  const record = args as Record<string, unknown>
  for (const key of ['CommandLine', 'command', 'cmd']) {
    if (typeof record[key] === 'string') return record[key]
  }

  return undefined
}

export const pathFromArgs = (args: unknown): string | undefined => {
  if (typeof args !== 'object' || args === null) return undefined
  const record = args as Record<string, unknown>
  for (const key of ['Path', 'path', 'AbsolutePath', 'file_path']) {
    if (typeof record[key] === 'string') return record[key]
  }

  return undefined
}

export const typedShellEvents = (commandText: string, at: string): SensedEvent[] => {
  const prefix = shellPrefixOf(commandText)

  return prefix === '' ? [] : [{ kind: 'typed', at, prefix }]
}

const shellFailureEvents = (outcome: ToolOutcome, at: string): SensedEvent[] => {
  const command = typeof outcome.command === 'string' ? outcome.command : ''
  const signature = failedCommandName(command, outcome.errorText)

  return signature === undefined
    ? []
    : [{ kind: 'failure', at, tool: outcome.tool, signature, error: errorWordsOf(outcome.errorText) }]
}

const failureEventsOf = (outcome: ToolOutcome, at: string): SensedEvent[] => {
  if (!outcome.isError || wasRejectedByPerson(outcome.errorText) || wasCutShort(outcome.errorText)) return []
  if (isShellTool(outcome.tool)) return shellFailureEvents(outcome, at)

  return [{ kind: 'failure', at, tool: outcome.tool, signature: failureSignature(outcome.errorText) }]
}

export type PermissionVerdict = 'denied' | 'nobody-to-ask'

export const toolCallEvents = (outcome: ToolOutcome, at: string, verdict?: PermissionVerdict): SensedEvent[] => {
  if (verdict === 'denied') return []
  if (verdict === 'nobody-to-ask' && outcome.isError) return [denialEvent(outcome.tool, { command: outcome.command }, at)]

  return failureEventsOf(outcome, at)
}

export const denialEvent = (tool: string, input: unknown, at: string): DenialEvent => ({
  kind: 'denial',
  at,
  tool,
  target: isShellTool(tool) ? shellPrefixOf(commandFromArgs(input)) : tool,
})

const PERMISSION_DENIED_TOOL_ERROR = /\b(?:permission denied by policy|denied by rule|blocked by hook|not permitted by policy)\b/i

/**
 * Extracts compact, secret-free sensed events from an Antigravity PostToolUse payload.
 */
export const eventsFromPostToolUse = (
  tool: string,
  args: unknown,
  errorText: string | undefined,
  at: string,
): SensedEvent[] => {
  const events: SensedEvent[] = []
  const isError = typeof errorText === 'string' && errorText.trim() !== ''
  const command = commandFromArgs(args)

  // Track skill activations when read_file / view_file loads a SKILL.md
  if (tool === 'read_file' || tool === 'view_file') {
    const filePath = pathFromArgs(args)
    const skill = filePath ? skillFromPath(filePath) : undefined
    if (skill && !isError) {
      events.push({ kind: 'skill', at, skill })
    }
  }

  // Record shell command prefixes (sanitized 2-word prefix) on successful shell calls
  // so repeated command patterns can surface as script candidates.
  if (isShellTool(tool) && command && !isError) {
    events.push(...typedShellEvents(command, at))
  }

  if (isError) {
    if (PERMISSION_DENIED_TOOL_ERROR.test(errorText)) {
      events.push(denialEvent(tool, args, at))
    } else {
      events.push(...toolCallEvents({ tool, command, isError: true, errorText }, at))
    }
  }

  return events
}
