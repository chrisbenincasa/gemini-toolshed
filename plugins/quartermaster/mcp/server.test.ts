import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const serverBundle = resolve(dirname(fileURLToPath(import.meta.url)), 'dist/server.mjs')

function textOf(result: unknown): string {
  const content = (result as { content?: Array<{ type: string; text?: string }> }).content ?? []
  return content.map(item => item.text ?? '').join('\n')
}

describe('quartermaster bundled stdio MCP server', () => {
  let workspace: string
  let pluginData: string
  let client: Client
  let transport: StdioClientTransport

  before(async () => {
    workspace = mkdtempSync(join(tmpdir(), 'qm-mcp-ws-'))
    pluginData = mkdtempSync(join(tmpdir(), 'qm-mcp-data-'))
    writeFileSync(join(workspace, 'AGENTS.md'), '# Original Rules\n', 'utf8')

    transport = new StdioClientTransport({
      command: 'node',
      args: [serverBundle],
      cwd: workspace,
      env: { ...process.env, PLUGIN_DATA: pluginData },
    })
    client = new Client({ name: 'test-client', version: '0.0.1' }, { capabilities: {} })
    await client.connect(transport)
  })

  after(async () => {
    await client.close()
    rmSync(workspace, { recursive: true, force: true })
    rmSync(pluginData, { recursive: true, force: true })
  })

  test('exposes evidence and proposal tools', async () => {
    const { tools } = await client.listTools()
    const names = tools.map(t => t.name).sort()
    assert.deepEqual(names, ['evidence', 'proposal'])
  })

  test('full proposal lifecycle: create -> approve -> record-change -> edit -> applied -> rollback', async () => {
    const created = await client.callTool({
      name: 'proposal',
      arguments: {
        operation: 'create',
        kind: 'rule',
        target: 'AGENTS.md',
        evidence: ['fix:run_command: pytest: command not found'],
        expect: 'pytest failures per 5 sessions',
        baseline: 6,
        body: 'Document virtualenv activation in AGENTS.md.',
      },
    })
    assert.match(textOf(created), /P-0001 created, status draft\./)
    assert.equal(existsSync(join(workspace, '.agents/quartermaster/.gitignore')), true)

    const listed = await client.callTool({ name: 'proposal', arguments: { operation: 'list', status: 'draft' } })
    assert.match(textOf(listed), /P-0001 draft rule: AGENTS\.md/)

    // Refuses record-change before approval
    const premature = await client.callTool({
      name: 'proposal',
      arguments: { operation: 'record-change', id: 'P-0001', files: ['AGENTS.md'] },
    })
    assert.equal(premature.isError, true)
    assert.match(textOf(premature), /only an accepted proposal is applied/)

    const approved = await client.callTool({
      name: 'proposal',
      arguments: { operation: 'decide', id: 'P-0001', decision: 'approve' },
    })
    assert.match(textOf(approved), /P-0001 approved, status accepted\./)

    const recorded = await client.callTool({
      name: 'proposal',
      arguments: { operation: 'record-change', id: 'P-0001', files: ['AGENTS.md', '.agents/notes.md'] },
    })
    assert.match(textOf(recorded), /C-0001 saved 2 files/)

    // Simulate applying the change
    writeFileSync(join(workspace, 'AGENTS.md'), '# Original Rules\n\nActivate .venv before pytest.\n', 'utf8')
    mkdirSync(join(workspace, '.agents'), { recursive: true })
    writeFileSync(join(workspace, '.agents/notes.md'), 'Helper note.\n', 'utf8')

    const applied = await client.callTool({
      name: 'proposal',
      arguments: { operation: 'update', id: 'P-0001', status: 'applied' },
    })
    assert.match(textOf(applied), /P-0001 updated, status applied\./)

    // Roll back and verify exact restoration of AGENTS.md and deletion notice for .agents/notes.md
    const rolled = await client.callTool({
      name: 'proposal',
      arguments: { operation: 'rollback', id: 'P-0001' },
    })
    assert.match(textOf(rolled), /P-0001 rolled back, 1 file restored \(AGENTS\.md\)\. Delete these files the change created: \.agents\/notes\.md\./)
    assert.equal(readFileSync(join(workspace, 'AGENTS.md'), 'utf8'), '# Original Rules\n')
  })

  test('reject writes rejected.md and blocks re-proposing the same target', async () => {
    await client.callTool({
      name: 'proposal',
      arguments: {
        operation: 'create',
        kind: 'script',
        target: 'npm run deploy',
        evidence: ['script:npm run'],
        expect: 'manual deploys',
        baseline: 10,
        body: 'Wrap deploy script.',
      },
    })
    const rejected = await client.callTool({
      name: 'proposal',
      arguments: { operation: 'decide', id: 'P-0002', decision: 'reject', reason: 'Deploy must stay manual' },
    })
    assert.match(textOf(rejected), /P-0002 rejected and kept in rejected\.md/)

    const duplicate = await client.callTool({
      name: 'proposal',
      arguments: {
        operation: 'create',
        kind: 'script',
        target: 'npm run deploy',
        evidence: ['script:npm run'],
        expect: 'manual deploys',
        baseline: 10,
        body: 'Try again.',
      },
    })
    assert.equal(duplicate.isError, true)
    assert.match(textOf(duplicate), /already rejected/)
  })

  test('evidence tool summarizes events stored in workspace', async () => {
    const eventsDir = join(workspace, '.agents/quartermaster/events')
    mkdirSync(eventsDir, { recursive: true })
    const today = new Date().toISOString().slice(0, 10)
    writeFileSync(
      join(eventsDir, `${today}.abc123.jsonl`),
      JSON.stringify({ kind: 'skill', at: new Date().toISOString(), skill: 'deploy' }) + '\n',
      'utf8',
    )
    const ev = await client.callTool({ name: 'evidence', arguments: {} })
    assert.match(textOf(ev), /Skills exercised: deploy 1/)
  })
})
