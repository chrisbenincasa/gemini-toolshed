#!/usr/bin/env node
// Deterministic workspace configuration inspection for Antigravity projects.
// Usage: node inspect-facts.mjs [all|rules|plugins] [--project <path>]
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const RULE_BYTE_LIMIT = 24_000;
export const AGGREGATE_TOKEN_BUDGET = 20_000;
const CHARS_PER_TOKEN = 4;

function readJsonOrNull(filePath) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function listDirs(directory) {
  try {
    return readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
}

function listFiles(directory, extension) {
  try {
    return readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isFile() && (!extension || entry.name.endsWith(extension)))
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
}

function inspectRuleFile(project, absolutePath) {
  const bytes = statSync(absolutePath).size;
  const estTokens = Math.ceil(bytes / CHARS_PER_TOKEN);
  return {
    path: relative(project, absolutePath) || absolutePath,
    bytes,
    estTokens,
    overCap: bytes > RULE_BYTE_LIMIT,
  };
}

function parseSkillFrontmatter(text) {
  const match = text.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---/);
  if (!match) return { valid: false, problems: ['missing YAML frontmatter'] };
  const body = match[1];
  const hasName = /^name:\s*\S+/m.test(body);
  const hasDesc = /^description:\s*/m.test(body);
  const problems = [];
  if (!hasName) problems.push('missing name');
  if (!hasDesc) problems.push('missing description');
  return { valid: problems.length === 0, problems };
}

export function inspectRulesAndSkills(project) {
  const ruleFiles = [];
  for (const name of ['AGENTS.md', 'GEMINI.md']) {
    const filePath = join(project, name);
    if (existsSync(filePath)) ruleFiles.push(inspectRuleFile(project, filePath));
  }
  const agentsRulesDir = join(project, '.agents', 'rules');
  for (const file of listFiles(agentsRulesDir, '.md')) {
    ruleFiles.push(inspectRuleFile(project, join(agentsRulesDir, file)));
  }
  const codebaseMap = join(project, '.agents', 'codebase-map.md');
  if (existsSync(codebaseMap)) {
    ruleFiles.push(inspectRuleFile(project, codebaseMap));
  }

  const totalTokens = ruleFiles.reduce((sum, r) => sum + r.estTokens, 0);

  const skillsDir = join(project, '.agents', 'skills');
  const skills = [];
  for (const name of listDirs(skillsDir)) {
    const skillPath = join(skillsDir, name, 'SKILL.md');
    if (!existsSync(skillPath)) {
      skills.push({ name, valid: false, problems: ['missing SKILL.md'] });
      continue;
    }
    const text = readFileSync(skillPath, 'utf8');
    const parsed = parseSkillFrontmatter(text);
    skills.push({ name, bytes: Buffer.byteLength(text, 'utf8'), ...parsed });
  }

  return {
    ruleFiles,
    totalRuleTokensEst: totalTokens,
    overAggregateBudget: totalTokens > AGGREGATE_TOKEN_BUDGET,
    skills,
    hasHooksJson: existsSync(join(project, '.agents', 'hooks.json')),
    hasMcpConfig: existsSync(join(project, '.agents', 'mcp_config.json')),
    hasCodebaseMapCards: existsSync(join(project, '.agents', 'map')),
  };
}

function inspectPluginFolder(pluginsDir, scope, disabledMap) {
  const rows = [];
  for (const dirName of listDirs(pluginsDir)) {
    const pluginDir = join(pluginsDir, dirName);
    const manifestPath = join(pluginDir, 'plugin.json');
    if (!existsSync(manifestPath)) continue;
    const manifest = readJsonOrNull(manifestPath) ?? {};
    const configOverride = disabledMap?.[dirName]?.enabled;
    const enabled = typeof configOverride === 'boolean' ? configOverride : manifest.disabled !== true;
    const skills = listDirs(join(pluginDir, 'skills')).filter((s) => existsSync(join(pluginDir, 'skills', s, 'SKILL.md')));
    rows.push({
      dirName,
      name: manifest.name ?? dirName,
      scope,
      enabled,
      hasHooks: existsSync(join(pluginDir, 'hooks.json')),
      hasMcp: existsSync(join(pluginDir, 'mcp_config.json')),
      skills,
    });
  }
  return rows;
}

export function inspectPlugins(project, home = homedir()) {
  const globalConfig = readJsonOrNull(join(home, '.gemini', 'config', 'config.json'));
  const disabledMap = globalConfig?.plugins ?? {};
  const workspacePlugins = inspectPluginFolder(join(project, '.agents', 'plugins'), 'workspace', disabledMap);
  const globalPlugins = inspectPluginFolder(join(home, '.gemini', 'config', 'plugins'), 'global', disabledMap);
  const declaredGlobal = readJsonOrNull(join(home, '.gemini', 'config', 'plugins.json'));
  const declaredWorkspace = readJsonOrNull(join(project, '.agents', 'plugins.json'));

  return {
    plugins: [...workspacePlugins, ...globalPlugins],
    hasWorkspacePluginsJson: declaredWorkspace !== null,
    hasGlobalPluginsJson: declaredGlobal !== null,
  };
}

export function formatRulesLines(report) {
  const lines = [];
  lines.push(`Rule files (${report.ruleFiles.length}, ~${report.totalRuleTokensEst} tokens est / ${AGGREGATE_TOKEN_BUDGET} budget${report.overAggregateBudget ? ' OVER BUDGET' : ''}):`);
  for (const r of report.ruleFiles) {
    lines.push(`  - ${r.path}: ${r.bytes} bytes (~${r.estTokens} tokens)${r.overCap ? ' [OVER 24KB CAP]' : ''}`);
  }
  lines.push(`Workspace skills (${report.skills.length}):`);
  for (const s of report.skills) {
    lines.push(`  - ${s.name}: ${s.valid ? `ok (${s.bytes} bytes)` : `INVALID (${s.problems.join(', ')})`}`);
  }
  lines.push(`Workspace hooks.json: ${report.hasHooksJson ? 'yes' : 'no'}, mcp_config.json: ${report.hasMcpConfig ? 'yes' : 'no'}, .agents/map/: ${report.hasCodebaseMapCards ? 'yes' : 'no'}`);
  return lines;
}

export function formatPluginLines(report) {
  const lines = [`Discovered plugins (${report.plugins.length}):`];
  for (const p of report.plugins) {
    const flags = [p.scope, p.enabled ? 'enabled' : 'disabled', p.hasHooks ? 'hooks' : null, p.hasMcp ? 'mcp' : null, p.skills.length ? `skills:[${p.skills.join(',')}]` : null].filter(Boolean);
    lines.push(`  - ${p.name} (${flags.join(', ')})`);
  }
  if (report.hasWorkspacePluginsJson) lines.push('  + .agents/plugins.json present');
  if (report.hasGlobalPluginsJson) lines.push('  + ~/.gemini/config/plugins.json present');
  return lines;
}

function valueAfter(argv, flag) {
  const idx = argv.indexOf(flag);
  return idx === -1 ? undefined : argv[idx + 1];
}

export function runInspectFacts(argv, cwd = process.cwd(), home = homedir()) {
  const project = resolve(valueAfter(argv, '--project') ?? cwd);
  const topic = argv[0] && !argv[0].startsWith('--') ? argv[0] : 'all';
  if (topic === 'rules') return formatRulesLines(inspectRulesAndSkills(project));
  if (topic === 'plugins') return formatPluginLines(inspectPlugins(project, home));
  if (topic === 'all') {
    return [
      ...formatRulesLines(inspectRulesAndSkills(project)),
      '',
      ...formatPluginLines(inspectPlugins(project, home)),
    ];
  }
  return ['usage: inspect-facts.mjs [all|rules|plugins] [--project <path>]'];
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log(runInspectFacts(process.argv.slice(2)).join('\n'));
}
