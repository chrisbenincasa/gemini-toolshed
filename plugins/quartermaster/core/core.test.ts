import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { planRollback, touchedFiles, withWrittenFiles } from './changes.ts'
import { detectCandidates, repeatedCommands, repeatedFailures, unusedSkills, withoutRejected } from './detectors.ts'
import { commandPrefix, errorLineWords, failureLabel, failureSignature, isShellTool, skillFromPath } from './events.ts'
import { canMove, nextProposalId, parseProposal, serializeProposal } from './proposals.ts'
import { parseRejections, rejectedFingerprints, serializeRejections, withRejections } from './rejections.ts'
import { eventsFromPostToolUse } from './sensing.ts'
import { errorWordsOf, failedCommandName, wasRejectedByPerson } from './shell-failure.ts'
import { dueOffers } from './standing-due.ts'

describe('events & redaction', () => {
  test('commandPrefix strips env vars, quoted strings, flags, and token-like words', () => {
    assert.equal(commandPrefix('NODE_ENV=test npm run build --watch'), 'npm run')
    assert.equal(commandPrefix('curl -H "Authorization: Bearer abc123def456ghi789" https://api.example.com'), 'curl')
    assert.equal(commandPrefix('git status && echo ok'), 'git status')
  })

  test('errorLineWords strips hostnames and words after secret keywords', () => {
    assert.equal(errorLineWords('auth failed for token mysecretword on api.example.com'), 'auth failed for token on')
    assert.equal(failureSignature('ENOENT: no such file "/tmp/a/b.ts" line 42'), 'enoent: no such file line')
  })

  test('isShellTool recognizes Antigravity and Claude shell tool names', () => {
    assert.equal(isShellTool('run_command'), true)
    assert.equal(isShellTool('run_shell_command'), true)
    assert.equal(isShellTool('Bash'), true)
    assert.equal(isShellTool('read_file'), false)
  })

  test('skillFromPath extracts workspace and plugin skill names', () => {
    assert.equal(skillFromPath('/repo/.agents/skills/deploy/SKILL.md'), 'deploy')
    assert.equal(skillFromPath('/home/u/.gemini/config/plugins/quartermaster/skills/inbox/SKILL.md'), 'quartermaster:inbox')
    assert.equal(skillFromPath('/repo/README.md'), undefined)
  })
})

describe('shell-failure & Antigravity PostToolUse sensing', () => {
  test('ignores grep/rg/diff/git diff exit 1 answers and user rejections', () => {
    assert.equal(failedCommandName('rg foo src/', 'exit status 1\n'), undefined)
    assert.equal(failedCommandName('git diff --quiet', 'Exit code 1\n'), undefined)
    assert.equal(wasRejectedByPerson('The user rejected this tool call'), true)
  })

  test('extracts environment error words for failing shell commands', () => {
    assert.equal(failedCommandName('cd app && pytest -q', 'exit status 127\nbash: pytest: command not found'), 'pytest')
    assert.equal(errorWordsOf('exit status 127\nbash: pytest: command not found'), 'bash: pytest: command not found')
    assert.equal(errorWordsOf('exit status 1\nFAIL src/foo.test.ts\nAssertionError: expected 1 to be 2'), '')
  })

  test('eventsFromPostToolUse senses failures, commands, skills, and policy denials', () => {
    const at = '2026-11-29T12:00:00.000Z'
    const fail = eventsFromPostToolUse('run_command', { CommandLine: 'pytest -q' }, 'exit status 127\npytest: command not found', at)
    assert.equal(fail.length, 1)
    assert.equal(fail[0]?.kind, 'failure')
    if (fail[0]?.kind === 'failure') {
      assert.equal(failureLabel(fail[0]), 'run_command: pytest: pytest: command not found')
    }

    const okCmd = eventsFromPostToolUse('run_command', { CommandLine: 'npm run build' }, '', at)
    assert.deepEqual(okCmd, [{ kind: 'typed', at, prefix: 'npm run' }])

    const skillRead = eventsFromPostToolUse('read_file', { Path: '/repo/.agents/skills/release/SKILL.md' }, '', at)
    assert.deepEqual(skillRead, [{ kind: 'skill', at, skill: 'release' }])

    const denied = eventsFromPostToolUse('run_command', { CommandLine: 'git push origin main' }, 'Blocked by hook: not allowed', at)
    assert.deepEqual(denied, [{ kind: 'denial', at, tool: 'run_command', target: 'git push' }])
  })
})

describe('detectors & rejections', () => {
  test('detects repeated commands, recurring environment failures, and unused skills', () => {
    const now = Date.parse('2026-11-29T12:00:00.000Z')
    const events = [
      ...Array.from({ length: 4 }, (_, i) => ({ kind: 'typed' as const, at: `2026-11-27T10:0${i}:00.000Z`, prefix: 'npm run' })),
      ...Array.from({ length: 4 }, (_, i) => ({ kind: 'typed' as const, at: `2026-11-28T10:0${i}:00.000Z`, prefix: 'npm run' })),
      ...Array.from({ length: 3 }, (_, i) => ({ kind: 'failure' as const, at: `2026-11-27T11:0${i}:00.000Z`, tool: 'run_command', signature: 'pytest', error: 'command not found' })),
      ...Array.from({ length: 2 }, (_, i) => ({ kind: 'failure' as const, at: `2026-11-28T11:0${i}:00.000Z`, tool: 'run_command', signature: 'pytest', error: 'command not found' })),
      { kind: 'skill' as const, at: '2026-11-28T12:00:00.000Z', skill: 'used-skill' },
    ]
    assert.equal(repeatedCommands(events).length, 1)
    assert.equal(repeatedFailures(events).length, 1)
    assert.equal(unusedSkills({ events, reachesBeforeWindow: true }, ['used-skill', 'stale-skill'], now).length, 1)

    const all = detectCandidates({ events, reachesBeforeWindow: true }, ['used-skill', 'stale-skill'], now)
    assert.equal(all.length, 3)

    const filtered = withoutRejected(all, rejectedFingerprints(parseRejections(serializeRejections(withRejections([], [
      { fingerprint: 'retire:stale-skill', date: '2026-11-29', reason: 'needed quarterly' },
    ])))))
    assert.equal(filtered.length, 2)
  })
})

describe('proposals, changes & rollback planning', () => {
  test('serializes and parses proposals round-trip and enforces status transitions', () => {
    assert.equal(nextProposalId(['P-0001.md', 'P-0009.md']), 'P-0010')
    assert.equal(canMove('draft', 'accepted'), true)
    assert.equal(canMove('draft', 'applied'), false)

    const proposal = {
      id: 'P-0001',
      kind: 'script' as const,
      target: 'npm run build',
      status: 'draft' as const,
      authority: 'ask' as const,
      evidence: ['script:npm run'],
      expect: 'manual build runs per 5 sessions',
      baseline: 8,
      created: '2026-11-29',
      body: 'Add a helper script.',
    }
    const parsed = parseProposal(serializeProposal(proposal))
    assert.ok('proposal' in parsed)
    assert.deepEqual(parsed.proposal, proposal)
  })

  test('planRollback restores unchanged files, deletes created files, and leaves human-edited files alone', () => {
    const rec = withWrittenFiles(
      { id: 'C-0001', proposal: 'P-0001', created: '2026-11-29T00:00:00Z', files: touchedFiles(['a.txt', 'b.txt', 'c.txt'], [true, false, true]) },
      ['a-after', 'b-created', 'c-after'],
    )
    assert.equal(rec.files[0]?.after, 'after/0.txt')

    const steps = planRollback([
      { path: 'a.txt', existed: true, prior: 'a-before', written: 'a-after', current: 'a-after' },
      { path: 'b.txt', existed: false, written: 'b-created', current: 'b-created' },
      { path: 'c.txt', existed: true, prior: 'c-before', written: 'c-after', current: 'c-human-edit' },
    ])
    assert.equal(steps[0]?.action, 'restore')
    assert.equal(steps[1]?.action, 'delete')
    assert.equal(steps[2]?.action, 'leave')
  })

  test('dueOffers flags applied change after 3 sessions', () => {
    const due = dueOffers({
      events: [],
      sessionFiles: ['2026-11-26.s1.jsonl', '2026-11-27.s2.jsonl', '2026-11-28.s3.jsonl'],
      candidates: [],
      proposals: [{
        id: 'P-0001',
        kind: 'rule',
        target: 'AGENTS.md',
        status: 'applied',
        authority: 'ask',
        evidence: [],
        expect: 'fewer failures',
        baseline: 5,
        created: '2026-11-25',
        body: 'body',
      }],
      changes: [{ id: 'C-0001', proposal: 'P-0001', kind: 'rule', target: 'AGENTS.md', created: '2026-11-25T10:00:00Z' }],
      now: Date.parse('2026-11-29T10:00:00Z'),
    })
    assert.equal(due.length, 1)
    assert.equal(due[0]?.kind, 'review')
  })
})
