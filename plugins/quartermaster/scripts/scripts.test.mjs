import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

import { inspectPlugins, inspectRulesAndSkills, RULE_BYTE_LIMIT } from './inspect-facts.mjs';
import { mine, OUTPUT_BUDGET_BYTES, renderWithinBudget } from './mine.mjs';

describe('mine.mjs for Antigravity transcripts', () => {
  let root;
  let projectDir;
  let brainDir;

  before(() => {
    root = mkdtempSync(join(tmpdir(), 'qm-mine-'));
    projectDir = join(root, 'my-app');
    brainDir = join(root, 'brain');
    mkdirSync(projectDir, { recursive: true });

    const convA = join(brainDir, 'conv-matching', '.system_generated', 'logs');
    const convB = join(brainDir, 'conv-other', '.system_generated', 'logs');
    mkdirSync(convA, { recursive: true });
    mkdirSync(convB, { recursive: true });

    writeFileSync(join(convA, 'transcript.jsonl'), [
      JSON.stringify({
        step_index: 0,
        source: 'USER_EXPLICIT',
        type: 'USER_INPUT',
        created_at: '2026-11-28T10:00:00Z',
        content: '<USER_REQUEST>\n/plan Fix tests with SECRET_TOKEN=supersecret12345\n</USER_REQUEST>',
      }),
      JSON.stringify({
        step_index: 1,
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        created_at: '2026-11-28T10:00:05Z',
        tool_calls: [
          { name: 'read_file', args: { Path: JSON.stringify(join(projectDir, 'src/index.ts')) } },
          { name: 'read_file', args: { Path: JSON.stringify(join(projectDir, '.agents/skills/deploy/SKILL.md')) } },
          { name: 'run_command', args: { CommandLine: JSON.stringify('npm test -- --grep foo') } },
        ],
      }),
      JSON.stringify({
        step_index: 2,
        source: 'MODEL',
        type: 'GENERIC',
        status: 'DONE',
        created_at: '2026-11-28T10:00:06Z',
        content: 'ok',
      }),
      JSON.stringify({
        step_index: 3,
        source: 'MODEL',
        type: 'GENERIC',
        status: 'DONE',
        created_at: '2026-11-28T10:00:06Z',
        content: 'ok',
      }),
      JSON.stringify({
        step_index: 4,
        source: 'MODEL',
        type: 'GENERIC',
        status: 'DONE',
        created_at: '2026-11-28T10:00:08Z',
        content: 'Command exited with code 1\nTest failed',
      }),
    ].join('\n') + '\n');

    writeFileSync(join(convB, 'transcript.jsonl'), [
      JSON.stringify({
        step_index: 0,
        source: 'USER_EXPLICIT',
        type: 'USER_INPUT',
        created_at: '2026-11-28T11:00:00Z',
        content: '<USER_REQUEST>\nUnrelated project\n</USER_REQUEST>',
      }),
      JSON.stringify({
        step_index: 1,
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        created_at: '2026-11-28T11:00:05Z',
        tool_calls: [{ name: 'read_file', args: { Path: JSON.stringify('/elsewhere/other/file.ts') } }],
      }),
    ].join('\n') + '\n');
  });

  after(() => rmSync(root, { recursive: true, force: true }));

  test('filters by project, tallies commands/skills/failures, and leaks no prompts or secrets', async () => {
    const summary = await mine(projectDir, {
      brainRoots: [brainDir],
      nowMs: Date.parse('2026-11-29T12:00:00Z'),
    });
    assert.equal(summary.sessionsScanned, 2);
    assert.equal(summary.matchedSessions, 1);
    assert.equal(summary.humanSessions, 1);
    assert.deepEqual(summary.commands, [{ name: 'npm test', count: 1, sessions: 1 }]);
    assert.deepEqual(summary.skills, [{ name: 'deploy', count: 1, sessions: 1 }]);
    assert.deepEqual(summary.toolFailures, [{ name: 'run_command', count: 1, sessions: 1 }]);
    assert.deepEqual(summary.slashCommands, [{ name: 'plan', count: 1, sessions: 1 }]);

    const rendered = renderWithinBudget(summary);
    assert.ok(Buffer.byteLength(rendered) <= OUTPUT_BUDGET_BYTES);
    assert.equal(rendered.includes('supersecret12345'), false);
    assert.equal(rendered.includes('Fix tests'), false);
  });
});

describe('inspect-facts.mjs', () => {
  let root;
  let fakeHome;

  before(() => {
    root = mkdtempSync(join(tmpdir(), 'qm-inspect-'));
    fakeHome = join(root, 'home');
    mkdirSync(join(root, '.agents/skills/good-skill'), { recursive: true });
    mkdirSync(join(root, '.agents/skills/bad-skill'), { recursive: true });
    mkdirSync(join(fakeHome, '.gemini/config/plugins/demo-plugin/skills/hello'), { recursive: true });

    writeFileSync(join(root, 'AGENTS.md'), 'x'.repeat(RULE_BYTE_LIMIT + 10));
    writeFileSync(join(root, '.agents/skills/good-skill/SKILL.md'), '---\nname: good-skill\ndescription: Does good things\n---\nBody\n');
    writeFileSync(join(root, '.agents/skills/bad-skill/SKILL.md'), '# Missing frontmatter\n');
    writeFileSync(join(fakeHome, '.gemini/config/plugins/demo-plugin/plugin.json'), JSON.stringify({ name: 'demo-plugin' }));
    writeFileSync(join(fakeHome, '.gemini/config/plugins/demo-plugin/hooks.json'), '{}');
    writeFileSync(join(fakeHome, '.gemini/config/plugins/demo-plugin/skills/hello/SKILL.md'), '---\nname: hello\ndescription: hi\n---\n');
  });

  after(() => rmSync(root, { recursive: true, force: true }));

  test('flags oversize AGENTS.md and invalid SKILL.md frontmatter', () => {
    const report = inspectRulesAndSkills(root);
    assert.equal(report.ruleFiles[0].overCap, true);
    assert.equal(report.skills.find((s) => s.name === 'good-skill').valid, true);
    assert.equal(report.skills.find((s) => s.name === 'bad-skill').valid, false);
  });

  test('discovers plugins and their hooks/skills', () => {
    const report = inspectPlugins(root, fakeHome);
    assert.equal(report.plugins.length, 1);
    assert.equal(report.plugins[0].name, 'demo-plugin');
    assert.equal(report.plugins[0].hasHooks, true);
    assert.deepEqual(report.plugins[0].skills, ['hello']);
  });
});
