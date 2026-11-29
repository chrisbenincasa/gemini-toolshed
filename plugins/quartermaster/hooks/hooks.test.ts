import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { projectSlug } from '../core/events.ts'

const hooksDist = resolve(dirname(fileURLToPath(import.meta.url)), 'dist')
const postToolUseBin = join(hooksDist, 'post-tool-use.mjs')
const sessionStartBin = join(hooksDist, 'session-start.mjs')

function runHook(bin: string, payload: unknown, env: NodeJS.ProcessEnv): Record<string, unknown> {
  const stdout = execFileSync('node', [bin], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
    env,
  })
  return JSON.parse(stdout) as Record<string, unknown>
}

describe('quartermaster bundled hooks', () => {
  let workspace: string
  let pluginData: string

  before(() => {
    workspace = mkdtempSync(join(tmpdir(), 'qm-hooks-ws-'))
    pluginData = mkdtempSync(join(tmpdir(), 'qm-hooks-data-'))
  })

  after(() => {
    rmSync(workspace, { recursive: true, force: true })
    rmSync(pluginData, { recursive: true, force: true })
  })

  test('post-tool-use records failed run_command and SKILL.md read_file into PLUGIN_DATA and returns {}', () => {
    const env = { ...process.env, PLUGIN_DATA: pluginData }

    const out1 = runHook(postToolUseBin, {
      cwd: workspace,
      conversationId: 'conv-1234-abcd',
      toolCall: { name: 'run_command', args: { CommandLine: 'pytest -q' } },
      error: 'exit status 127\nbash: pytest: command not found',
    }, env)
    assert.deepEqual(out1, {})

    const out2 = runHook(postToolUseBin, {
      cwd: workspace,
      conversationId: 'conv-1234-abcd',
      toolCall: { name: 'read_file', args: { Path: '/repo/.agents/skills/map/SKILL.md' } },
      error: '',
    }, env)
    assert.deepEqual(out2, {})

    // grep exit status 1 should be ignored
    const out3 = runHook(postToolUseBin, {
      cwd: workspace,
      conversationId: 'conv-1234-abcd',
      toolCall: { name: 'run_command', args: { CommandLine: 'rg missing_symbol src/' } },
      error: 'exit status 1',
    }, env)
    assert.deepEqual(out3, {})

    const eventsDir = join(pluginData, 'events', projectSlug(workspace))
    assert.equal(existsSync(eventsDir), true)
    const files = readdirSync(eventsDir)
    assert.equal(files.length, 1)
    const lines = readFileSync(join(eventsDir, files[0]!), 'utf8').trim().split('\n').map(l => JSON.parse(l))
    assert.equal(lines.length, 2)
    assert.equal(lines[0].kind, 'failure')
    assert.equal(lines[0].signature, 'pytest')
    assert.equal(lines[1].kind, 'skill')
    assert.equal(lines[1].skill, 'map')
  })

  test('session-start returns {} when nothing is waiting, and injects notice when draft proposals exist', () => {
    const env = { ...process.env, PLUGIN_DATA: pluginData }
    assert.deepEqual(runHook(sessionStartBin, { cwd: workspace }, env), {})

    const proposalsDir = join(workspace, '.agents/quartermaster/proposals')
    mkdirSync(proposalsDir, { recursive: true })
    writeFileSync(
      join(proposalsDir, 'P-0001.md'),
      [
        '---',
        'id: P-0001',
        'kind: rule',
        'target: AGENTS.md',
        'status: draft',
        'authority: ask',
        'evidence: [fix:run_command: pytest]',
        'expect: pytest failures',
        'baseline: 5',
        'created: 2026-11-29',
        '---',
        '',
        'Add pytest venv instruction.',
        '',
      ].join('\n'),
      'utf8',
    )

    const notice = runHook(sessionStartBin, { cwd: workspace }, env)
    const steps = notice.injectSteps as Array<{ systemMessage: { systemMessage: string; metadata: { user_markdown: string } } }>
    assert.equal(steps.length, 1)
    assert.match(steps[0]!.systemMessage.systemMessage, /1 proposal waiting/)
    assert.match(steps[0]!.systemMessage.metadata.user_markdown, /^\*\*Quartermaster:\*\*/)
  })
})
