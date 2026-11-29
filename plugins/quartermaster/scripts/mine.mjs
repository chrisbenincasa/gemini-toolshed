#!/usr/bin/env node
// Install-day hindsight: one bounded, prompt-free aggregate of a project's past Antigravity sessions.
// Usage: node mine.mjs [project path] [--brains <dir>]
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { homedir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const WINDOW_DAYS = 90;
const SESSION_LIMIT = 60;
const MINIMUM_HUMAN_PROMPTS = 1;
const LIST_LIMIT = 25;
const NAME_LIMIT = 60;
export const OUTPUT_BUDGET_BYTES = 8192;
const DAY_MS = 86400000;

const SHELL_TOOLS = new Set(['run_command', 'run_shell_command', 'Bash', 'PowerShell']);
const FILE_READ_TOOLS = new Set(['read_file', 'view_file']);
const FILE_WRITE_TOOLS = new Set(['write_file', 'edit_file', 'replace_file_content', 'multi_replace_file_content']);
const SKILL_PATH = /(?:^|[\\/])(?:plugins[\\/]([^\\/]+)[\\/])?skills[\\/]([^\\/]+)[\\/]SKILL\.md$/i;
const LEADING_CD = /^cd\s+(?:"[^"]*"|'[^']*'|\S+)\s*(?:&&|;)\s*/;
const ENVIRONMENT_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
const SUBCOMMAND = /^[A-Za-z][A-Za-z0-9_-]*$/;
const GENERATED_IDENTIFIER = /(?=[0-9a-f]*\d)[0-9a-f]{8,}/i;
const PLAIN_NAME = /^[\w:.@/-]+$/;
const SLASH_COMMAND = /<USER_REQUEST>\s*\/([\w:.-]+)/;
const NONZERO_EXIT = /Command exited with code ([1-9]\d*)/;

export function projectSlug(projectPath) {
  return path.resolve(projectPath).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export function defaultBrainRoots(environment = process.env, home = homedir()) {
  if (environment.AGY_BRAIN_ROOT) return [environment.AGY_BRAIN_ROOT];
  const geminiRoot = path.join(home, '.gemini');
  return [
    path.join(geminiRoot, 'antigravity-cli', 'brain'),
    path.join(geminiRoot, 'antigravity', 'brain'),
    path.join(geminiRoot, 'antigravity-ide', 'brain'),
  ].filter((dir) => existsSync(dir));
}

function directoryEntries(directory) {
  try {
    return readdirSync(directory, { withFileTypes: true });
  } catch {
    return [];
  }
}

function transcriptAt(file) {
  try {
    return { file, modifiedMs: statSync(file).mtimeMs };
  } catch {
    return null;
  }
}

export function selectTranscripts(brainRoots, nowMs) {
  const cutoffMs = nowMs - WINDOW_DAYS * DAY_MS;
  const found = [];
  for (const root of brainRoots) {
    for (const entry of directoryEntries(root)) {
      if (!entry.isDirectory()) continue;
      const transcriptPath = path.join(root, entry.name, '.system_generated', 'logs', 'transcript.jsonl');
      const info = transcriptAt(transcriptPath);
      if (info && info.modifiedMs >= cutoffMs) found.push(info);
    }
  }
  return found.sort((a, b) => b.modifiedMs - a.modifiedMs).slice(0, SESSION_LIMIT);
}

function unquoteArg(value) {
  if (typeof value !== 'string') return '';
  if (value.startsWith('"') && value.endsWith('"')) {
    try {
      const parsed = JSON.parse(value);
      if (typeof parsed === 'string') return parsed;
    } catch {
      return value.slice(1, -1);
    }
  }
  return value;
}

function leadingWords(command) {
  const words = String(command ?? '').trim().replace(LEADING_CD, '').split(/\s+/).filter(Boolean);
  const start = words.findIndex((word) => !ENVIRONMENT_ASSIGNMENT.test(word));
  return start < 0 ? [] : words.slice(start, start + 2);
}

function executableName(word) {
  return word.replace(/["']/g, '').replace(/\\/g, '/').split('/').pop().toLowerCase().replace(/\.(?:exe|cmd|bat|ps1)$/, '');
}

function isSubcommand(word) {
  return SUBCOMMAND.test(word) && !GENERATED_IDENTIFIER.test(word);
}

export function commandPrefix(command) {
  const [first, second] = leadingWords(command);
  const executable = first ? executableName(first) : '';
  if (!executable) return null;
  return second && isSubcommand(second) ? `${executable} ${second}` : executable;
}

function plainName(value) {
  const name = String(value ?? '');
  return PLAIN_NAME.test(name) ? name.slice(0, NAME_LIMIT) : null;
}

function bump(counts, key) {
  if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
}

function matchesProjectPath(text, normalizedProject) {
  if (!text || !normalizedProject) return false;
  const hay = text.replace(/\\/g, '/');
  const idx = hay.indexOf(normalizedProject);
  if (idx === -1) return false;
  const after = hay[idx + normalizedProject.length];
  return after === undefined || after === '/' || after === '"' || after === "'" || /\s/.test(after);
}

function relativeAreaOf(filePath, normalizedProject) {
  const normalizedFile = filePath.replace(/\\/g, '/');
  const prefix = normalizedProject.endsWith('/') ? normalizedProject : `${normalizedProject}/`;
  if (!normalizedFile.startsWith(prefix)) return null;
  const rel = normalizedFile.slice(prefix.length);
  const segments = rel.split('/').filter(Boolean);
  if (segments.length === 0) return null;
  return segments.length === 1 ? segments[0] : segments.slice(0, 2).join('/');
}

function skillFromPath(filePath) {
  const match = SKILL_PATH.exec(filePath);
  if (!match) return null;
  const [, plugin, skill] = match;
  if (!skill) return null;
  return plugin ? `${plugin}:${skill}` : skill;
}

export function createSessionTally() {
  return {
    matchesProject: false,
    humanPrompts: 0,
    firstMs: null,
    lastMs: null,
    pendingTools: [],
    commands: new Map(),
    toolFailures: new Map(),
    skills: new Map(),
    slashCommands: new Map(),
    activeAreas: new Map(),
  };
}

function noteTimestamp(tally, timestamp) {
  const timestampMs = Date.parse(timestamp ?? '');
  if (!Number.isFinite(timestampMs)) return;
  tally.firstMs = Math.min(tally.firstMs ?? timestampMs, timestampMs);
  tally.lastMs = Math.max(tally.lastMs ?? timestampMs, timestampMs);
}

export function readRecord(tally, record, normalizedProject) {
  if (!record || typeof record !== 'object') return;
  noteTimestamp(tally, record.created_at ?? record.timestamp);

  if (record.type === 'USER_INPUT' && record.source === 'USER_EXPLICIT') {
    tally.humanPrompts += 1;
    const content = String(record.content ?? '');
    if (matchesProjectPath(content, normalizedProject)) tally.matchesProject = true;
    const slash = SLASH_COMMAND.exec(content)?.[1];
    if (slash) bump(tally.slashCommands, plainName(slash));
    return;
  }

  if (record.type === 'PLANNER_RESPONSE' && Array.isArray(record.tool_calls)) {
    for (const call of record.tool_calls) {
      const tool = plainName(call?.name) ?? 'unknown';
      tally.pendingTools.push(tool);
      const args = call?.args && typeof call.args === 'object' ? call.args : {};

      if (SHELL_TOOLS.has(tool)) {
        const cmd = unquoteArg(args.CommandLine ?? args.command ?? args.cmd ?? '');
        if (matchesProjectPath(cmd, normalizedProject)) tally.matchesProject = true;
        bump(tally.commands, commandPrefix(cmd));
      }

      const filePath = unquoteArg(args.Path ?? args.path ?? args.AbsolutePath ?? args.file_path ?? '');
      if (filePath) {
        if (matchesProjectPath(filePath, normalizedProject)) {
          tally.matchesProject = true;
          if (FILE_READ_TOOLS.has(tool) || FILE_WRITE_TOOLS.has(tool)) {
            bump(tally.activeAreas, relativeAreaOf(filePath, normalizedProject));
          }
        }
        if (FILE_READ_TOOLS.has(tool)) {
          bump(tally.skills, skillFromPath(filePath));
        }
      }
    }
    return;
  }

  if (record.type === 'GENERIC' && record.source === 'MODEL') {
    const tool = tally.pendingTools.shift() ?? 'unknown';
    const content = String(record.content ?? '');
    const failed = record.status === 'ERROR' || NONZERO_EXIT.test(content);
    if (failed) bump(tally.toolFailures, tool);
  }
}

function parseRecord(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

async function tallyTranscript(file, normalizedProject) {
  const tally = createSessionTally();
  try {
    const lines = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
    for await (const line of lines) readRecord(tally, parseRecord(line), normalizedProject);
  } catch {
    // Skip unreadable or rotating transcripts.
  }
  return tally;
}

const COUNTED_LISTS = ['commands', 'toolFailures', 'skills', 'slashCommands', 'activeAreas'];

export function createAggregate() {
  const aggregate = { sessionsScanned: 0, matchedSessions: 0, humanSessions: 0, firstMs: null, lastMs: null };
  for (const list of COUNTED_LISTS) aggregate[list] = new Map();
  return aggregate;
}

function mergeCounts(target, source) {
  for (const [name, count] of source) {
    const entry = target.get(name) ?? { count: 0, sessions: 0 };
    target.set(name, { count: entry.count + count, sessions: entry.sessions + 1 });
  }
}

function mergeSpan(aggregate, tally) {
  if (tally.firstMs === null) return;
  aggregate.firstMs = Math.min(aggregate.firstMs ?? tally.firstMs, tally.firstMs);
  aggregate.lastMs = Math.max(aggregate.lastMs ?? tally.lastMs, tally.lastMs);
}

export function addSession(aggregate, tally) {
  aggregate.sessionsScanned += 1;
  if (!tally.matchesProject) return;
  aggregate.matchedSessions += 1;
  if (tally.humanPrompts < MINIMUM_HUMAN_PROMPTS) return;
  aggregate.humanSessions += 1;
  mergeSpan(aggregate, tally);
  for (const list of COUNTED_LISTS) mergeCounts(aggregate[list], tally[list]);
}

function rankedEntries(counts) {
  return [...counts]
    .map(([name, entry]) => ({ name, count: entry.count, sessions: entry.sessions }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

function isoDate(ms) {
  return ms === null ? null : new Date(ms).toISOString().slice(0, 10);
}

export function summarize(aggregate, slug) {
  const summary = {
    slug,
    window: { days: WINDOW_DAYS, sessionLimit: SESSION_LIMIT },
    sessionsScanned: aggregate.sessionsScanned,
    matchedSessions: aggregate.matchedSessions,
    humanSessions: aggregate.humanSessions,
    from: isoDate(aggregate.firstMs),
    to: isoDate(aggregate.lastMs),
  };
  for (const list of COUNTED_LISTS) summary[list] = rankedEntries(aggregate[list]);
  return summary;
}

function withListLimit(summary, limit) {
  const limited = { ...summary };
  for (const list of COUNTED_LISTS) limited[list] = summary[list].slice(0, limit);
  return limited;
}

export function renderWithinBudget(summary, budgetBytes = OUTPUT_BUDGET_BYTES) {
  let limit = LIST_LIMIT;
  let text = JSON.stringify(withListLimit(summary, limit));
  while (Buffer.byteLength(text) > budgetBytes && limit > 1) {
    limit = Math.floor(limit / 2);
    text = JSON.stringify({ ...withListLimit(summary, limit), truncated: true });
  }
  return text;
}

export async function mine(projectPath, options = {}) {
  const resolved = path.resolve(projectPath).replace(/\\/g, '/');
  const slug = projectSlug(resolved);
  const nowMs = options.nowMs ?? Date.now();
  const brainRoots = options.brainRoots ?? defaultBrainRoots(options.environment ?? process.env, options.home ?? homedir());
  const aggregate = createAggregate();
  for (const transcript of selectTranscripts(brainRoots, nowMs)) {
    addSession(aggregate, await tallyTranscript(transcript.file, resolved));
  }
  return summarize(aggregate, slug);
}

function parseCliArgs(argv) {
  const brainsIdx = argv.indexOf('--brains');
  const brainRoots = brainsIdx !== -1 && argv[brainsIdx + 1] ? [path.resolve(argv[brainsIdx + 1])] : undefined;
  const positional = argv.filter((arg, i) => arg !== '--brains' && i !== brainsIdx + 1 && !arg.startsWith('--'));
  return { projectPath: positional[0] ?? process.cwd(), brainRoots };
}

function isEntryPoint() {
  return Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
}

if (isEntryPoint()) {
  const { projectPath, brainRoots } = parseCliArgs(process.argv.slice(2));
  const summary = await mine(projectPath, { brainRoots });
  process.stdout.write(`${renderWithinBudget(summary)}\n`);
}
