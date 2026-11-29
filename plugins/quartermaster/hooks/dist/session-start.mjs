#!/usr/bin/env node
// Bundled with esbuild — do not edit directly. Run `npm run build`.


// plugins/quartermaster/hooks/session-start.ts
import { existsSync } from "node:fs";

// plugins/quartermaster/core/tool-input.ts
var stringField = (input, name) => {
  const value = input[name];
  return typeof value === "string" ? value : void 0;
};
var isJsonObject = (value) => typeof value === "object" && value !== null;
var hasStringFields = (value, names) => names.every((name) => stringField(value, name) !== void 0);

// plugins/quartermaster/core/events.ts
var SHELL_TOOLS = ["run_command", "run_shell_command", "Bash", "PowerShell"];
var isShellTool = (tool) => SHELL_TOOLS.includes(tool);
var errorWordsOf = (event) => typeof event.error === "string" ? event.error : "";
var failureLabel = (event) => isShellTool(event.tool) ? [event.tool, event.signature, errorWordsOf(event)].filter((part) => part !== "").join(": ") : `${event.tool}: ${event.signature}`.trim();
var repeatsAnError = (event) => !isShellTool(event.tool) || errorWordsOf(event) !== "";
var projectSlug = (cwd) => cwd.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
var dayOf = (at) => at.slice(0, 10);
var EVENT_KINDS = ["typed", "failure", "denial", "turn", "skill", "compaction"];
var isSensedEvent = (value) => isJsonObject(value) && hasStringFields(value, ["at"]) && EVENT_KINDS.includes(String(value.kind));
var parsedLine = (line) => {
  try {
    return JSON.parse(line);
  } catch {
    return void 0;
  }
};
var jsonLines = (text) => text.split("\n").filter((line) => line.trim() !== "").map(parsedLine);
var parseEventLines = (text) => jsonLines(text).filter(isSensedEvent);

// plugins/quartermaster/core/detectors.ts
var REPEATED_COMMAND_RUNS = 8;
var REPEATED_COMMAND_DAYS = 2;
var REPEATED_FAILURES = 5;
var REPEATED_FAILURE_DAYS = 2;
var REPEATED_DENIALS = 4;
var STILL_HAPPENING_DAYS = 7;
var UNUSED_SKILL_DAYS = 30;
var EVIDENCE_WINDOW_DAYS = UNUSED_SKILL_DAYS;
var DAY_MS = 24 * 60 * 60 * 1e3;
var fingerprintOf = (kind, target) => `${kind}:${target.trim().toLowerCase().replace(/[,[\]]/g, "").replace(/\s+/g, " ")}`;
var groupByTarget = (sightings) => {
  const groups = /* @__PURE__ */ new Map();
  for (const sighting of sightings) {
    const grouped = groups.get(sighting.target);
    if (grouped === void 0) groups.set(sighting.target, [sighting]);
    else grouped.push(sighting);
  }
  return [...groups].map(([target, grouped]) => ({ target, sightings: grouped }));
};
var timesOf = (group) => group.sightings.map((sighting) => sighting.at).sort();
var distinctDays = (group) => new Set(group.sightings.map((sighting) => dayOf(sighting.at))).size;
var candidateFrom = (kind, group, sentence) => {
  const times = timesOf(group);
  return {
    fingerprint: fingerprintOf(kind, group.target),
    kind,
    target: group.target,
    count: times.length,
    firstSeen: times[0] ?? "",
    lastSeen: times[times.length - 1] ?? "",
    sentence
  };
};
var commandSightings = (events) => events.flatMap((event) => event.kind === "typed" ? [{ target: event.prefix, at: event.at }] : []);
var failureSightings = (events) => events.flatMap(
  (event) => event.kind === "failure" && repeatsAnError(event) ? [{ target: failureLabel(event), at: event.at }] : []
);
var denialSightings = (events) => events.flatMap((event) => event.kind === "denial" ? [{ target: `${event.tool}: ${event.target}`, at: event.at }] : []);
var isRepeatedCommand = (group) => group.sightings.length >= REPEATED_COMMAND_RUNS && distinctDays(group) >= REPEATED_COMMAND_DAYS;
var repeatedCommands = (events) => groupByTarget(commandSightings(events)).filter(isRepeatedCommand).map(
  (group) => candidateFrom(
    "script",
    group,
    `ran \`${group.target}\` ${group.sightings.length} times over ${distinctDays(group)} days`
  )
);
var CONNECTOR_TOOL = /^mcp__(?:plugin_[^_]+_)?(.+?)__/;
var withPlainToolName = (target) => target.replace(CONNECTOR_TOOL, "$1 ");
var isRecurringFailure = (group) => group.sightings.length >= REPEATED_FAILURES && distinctDays(group) >= REPEATED_FAILURE_DAYS;
var repeatedFailures = (events) => groupByTarget(failureSightings(events)).filter(isRecurringFailure).map(
  (group) => candidateFrom(
    "fix",
    group,
    `${withPlainToolName(group.target)} failed ${group.sightings.length} times over ${distinctDays(group)} days`
  )
);
var deniedThing = (target) => {
  const [tool = "", ...rest] = target.split(": ");
  const what = rest.join(": ");
  return `\`${withPlainToolName(what === "" || what === tool ? tool : what)}\``;
};
var repeatedDenials = (events) => groupByTarget(denialSightings(events)).filter((group) => group.sightings.length >= REPEATED_DENIALS).map(
  (group) => candidateFrom(
    "permission",
    group,
    `The agent tried ${deniedThing(group.target)} ${group.sightings.length} times and was blocked each time`
  )
);
var exercisedSkillsSince = (events, since) => new Set(events.flatMap((event) => event.kind === "skill" && Date.parse(event.at) >= since ? [event.skill] : []));
var unusedSkillCandidate = (skill, windowStart, now) => ({
  fingerprint: fingerprintOf("retire", skill),
  kind: "retire",
  target: skill,
  count: 0,
  firstSeen: windowStart,
  lastSeen: now,
  sentence: `\`${skill}\` was installed and never used in ${UNUSED_SKILL_DAYS} days`
});
var unusedSkills = (history, installedSkills, now) => {
  const windowStart = now - UNUSED_SKILL_DAYS * DAY_MS;
  const exercised = exercisedSkillsSince(history.events, windowStart);
  if (!history.reachesBeforeWindow || exercised.size === 0) return [];
  return installedSkills.filter((skill) => !exercised.has(skill)).map((skill) => unusedSkillCandidate(skill, new Date(windowStart).toISOString(), new Date(now).toISOString()));
};
var isStillHappening = (candidate, now) => now - Date.parse(candidate.lastSeen) <= STILL_HAPPENING_DAYS * DAY_MS;
var detectCandidates = (history, installedSkills, now) => [
  ...repeatedCommands(history.events),
  ...repeatedFailures(history.events).filter((candidate) => isStillHappening(candidate, now)),
  ...repeatedDenials(history.events).filter((candidate) => isStillHappening(candidate, now)),
  ...unusedSkills(history, installedSkills, now)
];
var withoutRejected = (candidates, rejected) => candidates.filter((candidate) => !rejected.has(candidate.fingerprint));

// plugins/quartermaster/core/evidence.ts
var counted = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`;

// plugins/quartermaster/core/rejections.ts
var REJECTION_LINE = /^- `([^`]+)` (\d{4}-\d{2}-\d{2}): (.*)$/;
var parseRejections = (text) => text.split(/\r?\n/).flatMap((line) => {
  const match = REJECTION_LINE.exec(line);
  return match === null ? [] : [{ fingerprint: match[1] ?? "", date: match[2] ?? "", reason: match[3] ?? "" }];
});
var rejectedFingerprints = (rejections) => new Set(rejections.map((rejection) => rejection.fingerprint));

// plugins/quartermaster/core/proposals.ts
var PROPOSAL_KINDS = [
  "skill",
  "skill-improvement",
  "rule",
  "permission",
  "setting",
  "plugin",
  "routing",
  "script",
  "retire",
  "upstream",
  "docs"
];
var PROPOSAL_STATUSES = [
  "draft",
  "offered",
  "accepted",
  "declined",
  "handled",
  "applied",
  "loaded",
  "exercised",
  "useful",
  "rolled-back",
  "expired"
];
var AUTHORITIES = ["quiet", "ask"];
var DAY_MS2 = 24 * 60 * 60 * 1e3;
var isHandledPastItsWindow = (proposal, now) => proposal.status === "handled" && Date.parse(proposal.answered ?? proposal.created) <= now - EVIDENCE_WINDOW_DAYS * DAY_MS2;
var changeIdFor = (id) => id.replace(/^P-/, "C-");
var proposalNumber = (fileName) => {
  const match = /^P-(\d+)\.md$/.exec(fileName);
  return match?.[1] === void 0 ? void 0 : Number(match[1]);
};
var isOneOf = (values, value) => typeof value === "string" && values.some((member) => member === value);
var isProposalKind = (value) => isOneOf(PROPOSAL_KINDS, value);
var isProposalStatus = (value) => isOneOf(PROPOSAL_STATUSES, value);
var isAuthority = (value) => isOneOf(AUTHORITIES, value);
var UNSAFE_SCALAR = /[\n\r]/;
var UNSAFE_LIST_ITEM = /[\n\r,[\]]/;
var scalarProblem = (name, value) => value.trim() === "" || UNSAFE_SCALAR.test(value) ? [`${name} must be one non-empty line`] : [];
var evidenceProblems = (evidence) => evidence.some((item) => item.trim() === "" || UNSAFE_LIST_ITEM.test(item)) ? ["evidence items are fingerprints: no commas, brackets or line breaks"] : [];
var baselineProblem = (baseline) => Number.isFinite(baseline) && baseline >= 0 ? [] : ["baseline must be a count, zero or more"];
var proposalProblems = (proposal) => [
  .../^P-\d{4,}$/.test(proposal.id) ? [] : ["id must look like P-0007"],
  ...scalarProblem("target", proposal.target),
  ...scalarProblem("expect", proposal.expect),
  ...evidenceProblems(proposal.evidence),
  ...baselineProblem(proposal.baseline),
  .../^\d{4}-\d{2}-\d{2}$/.test(proposal.created) ? [] : ["created must be a date like 2026-11-16"]
];
var frontmatterEntry = (line) => {
  const separator = line.indexOf(":");
  return separator <= 0 ? void 0 : [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
};
var FENCE = "---";
var splitDocument = (text) => {
  const lines = text.replaceAll("\r\n", "\n").split("\n");
  const closingFence = lines.indexOf(FENCE, 1);
  if (lines[0] !== FENCE || closingFence < 0) return void 0;
  const entries = lines.slice(1, closingFence).map(frontmatterEntry);
  return {
    frontmatter: Object.fromEntries(entries.filter((entry) => entry !== void 0)),
    body: lines.slice(closingFence + 1).join("\n").trim()
  };
};
var inlineList = (value) => value.replaceAll("[", "").replaceAll("]", "").split(",").map((item) => item.trim()).filter((item) => item !== "");
var enumProblems = (frontmatter) => [
  ...isProposalKind(frontmatter.kind) ? [] : [`kind must be one of ${PROPOSAL_KINDS.join(", ")}`],
  ...isProposalStatus(frontmatter.status) ? [] : [`status must be one of ${PROPOSAL_STATUSES.join(", ")}`],
  ...isAuthority(frontmatter.authority) ? [] : ["authority must be quiet or ask"]
];
var countFrom = (text) => text.trim() === "" ? Number.NaN : Number(text);
var answerOn = (frontmatter) => ({
  ...frontmatter.answered === void 0 ? {} : { answered: frontmatter.answered },
  ...frontmatter.reason === void 0 ? {} : { reason: frontmatter.reason }
});
var proposalFrom = (frontmatter, body) => {
  const { id = "", kind, target = "", status, authority, evidence = "", expect = "", baseline = "", created = "" } = frontmatter;
  if (!isProposalKind(kind) || !isProposalStatus(status) || !isAuthority(authority)) return void 0;
  return { id, kind, target, status, authority, evidence: inlineList(evidence), expect, baseline: countFrom(baseline), created, body, ...answerOn(frontmatter) };
};
var validated = (proposal) => {
  const problems = proposalProblems(proposal);
  return problems.length === 0 ? { proposal } : { problems };
};
var parseProposal = (text) => {
  const document = splitDocument(text);
  if (document === void 0) return { problems: ["the file has no frontmatter between --- lines"] };
  const proposal = proposalFrom(document.frontmatter, document.body);
  return proposal === void 0 ? { problems: enumProblems(document.frontmatter) } : validated(proposal);
};

// plugins/quartermaster/core/changes.ts
var isTouchedFile = (value) => isJsonObject(value) && hasStringFields(value, ["path"]) && typeof value.existed === "boolean";
var isChangeRecord = (value) => isJsonObject(value) && hasStringFields(value, ["id", "proposal"]) && Array.isArray(value.files) && value.files.every(isTouchedFile);

// plugins/quartermaster/core/impressions.ts
var DAY_MS3 = 24 * 60 * 60 * 1e3;

// plugins/quartermaster/core/standing-due.ts
var ROUND_MIN_SESSIONS = 15;
var ROUND_MIN_DAYS = 7;
var ROUND_MIN_SNAGS = 30;
var REVIEW_MIN_SESSIONS = 3;
var SNAG_KINDS = ["failure", "denial", "typed"];
var isAfterDay = (day, since) => since === void 0 || day > since;
var isOwnSkill = (skill, name) => skill === name || skill === `quartermaster:${name}`;
var hasUsableCreated = (created) => typeof created === "string" && !Number.isNaN(Date.parse(created));
var skillRunDays = (events, name) => events.flatMap((event) => event.kind === "skill" && isOwnSkill(event.skill, name) ? [dayOf(event.at)] : []);
var sessionDaysAfter = (sessionFiles, since) => [...new Set(sessionFiles)].map((name) => name.slice(0, 10)).filter((day) => isAfterDay(day, since)).sort();
var lastRoundDay = (events, proposals) => [...skillRunDays(events, "resupply"), ...proposals.map((proposal) => proposal.created)].sort().pop();
var hasOpenCandidate = (candidates, proposals, now) => {
  const settled = new Set(
    proposals.filter((proposal) => !isHandledPastItsWindow(proposal, now)).flatMap((proposal) => [fingerprintOf(proposal.kind, proposal.target), ...proposal.evidence])
  );
  return candidates.some((candidate) => !settled.has(candidate.fingerprint));
};
var snagsSince = (events, since) => events.filter((event) => SNAG_KINDS.includes(event.kind) && isAfterDay(dayOf(event.at), since)).length;
var isPileEnough = (pile) => pile.sessions >= ROUND_MIN_SESSIONS && pile.days >= ROUND_MIN_DAYS && pile.snags >= ROUND_MIN_SNAGS;
var roundDue = (evidence) => {
  const since = lastRoundDay(evidence.events, evidence.proposals);
  const sessionDays = sessionDaysAfter(evidence.sessionFiles, since);
  const pile = { sessions: sessionDays.length, days: new Set(sessionDays).size, snags: snagsSince(evidence.events, since) };
  if (!isPileEnough(pile) || !hasOpenCandidate(evidence.candidates, evidence.proposals, evidence.now)) return [];
  return [{ kind: "resupply", sessions: pile.sessions, snags: pile.snags, ...since === void 0 ? {} : { since } }];
};
var TRIAL_STATUSES = ["applied", "loaded", "exercised"];
var isInTrial = (proposal) => proposal !== void 0 && TRIAL_STATUSES.includes(proposal.status);
var reviewDue = (change, evidence) => {
  const proposal = evidence.proposals.find((each) => each.id === change.proposal);
  const sessionDays = sessionDaysAfter(evidence.sessionFiles, dayOf(change.created));
  const windowClosedOn = sessionDays[REVIEW_MIN_SESSIONS - 1];
  if (!isInTrial(proposal) || windowClosedOn === void 0) return [];
  if (skillRunDays(evidence.events, "review").some((day) => day >= windowClosedOn)) return [];
  return [{ kind: "review", change: change.id, proposalKind: change.kind, target: change.target, sessions: sessionDays.length, more: 0 }];
};
var reviewsDue = (evidence) => {
  const [first, ...others] = evidence.changes.flatMap((change) => reviewDue(change, evidence));
  return first === void 0 || first.kind !== "review" ? [] : [{ ...first, more: others.length }];
};
var dueOffers = (evidence) => [...reviewsDue(evidence), ...roundDue(evidence)];
var dueOffersOrNone = (evidence) => {
  try {
    return dueOffers(evidence);
  } catch {
    return [];
  }
};

// plugins/quartermaster/core/store.ts
var quartermasterDirectory = (cwd) => `${cwd}/.agents/quartermaster`;
var projectEventsDirectory = (cwd) => `${quartermasterDirectory(cwd)}/events`;
var proposalsDirectory = (cwd) => `${quartermasterDirectory(cwd)}/proposals`;
var rejectedPath = (cwd) => `${quartermasterDirectory(cwd)}/rejected.md`;
var changeDirectory = (cwd, proposal) => `${quartermasterDirectory(cwd)}/changes/${changeIdFor(proposal)}`;
var readIfPresent = async (files, path) => await files.exists(path) ? files.read(path) : void 0;
var fileNamesIn = async (files, directory) => await files.exists(directory) ? (await files.list(directory)).filter((entry) => entry.kind === "file").map((entry) => entry.name) : [];
var isDayFile = (name) => /^\d{4}-\d{2}-\d{2}(\.[a-z0-9_-]+)?\.jsonl$/i.test(name);
var readEventsFrom = async (files, eventsDirectory, firstDay) => {
  const days = (await fileNamesIn(files, eventsDirectory)).filter(isDayFile).sort();
  const inWindow = days.filter((name) => name.slice(0, 10) >= firstDay);
  const texts = await Promise.all(inWindow.map((name) => files.read(`${eventsDirectory}/${name}`)));
  return { events: texts.flatMap(parseEventLines), reachesBeforeWindow: inWindow.length < days.length, sessionFiles: inWindow };
};
var readEventsSince = async (files, eventsDirectories, firstDay) => {
  const histories = await Promise.all(
    [...new Set(eventsDirectories)].map((directory) => readEventsFrom(files, directory, firstDay))
  );
  return {
    events: histories.flatMap((history) => history.events),
    reachesBeforeWindow: histories.some((history) => history.reachesBeforeWindow),
    sessionFiles: histories.flatMap((history) => history.sessionFiles ?? [])
  };
};
var readProposalFile = async (files, cwd, name) => {
  const parsed = parseProposal(await files.read(`${proposalsDirectory(cwd)}/${name}`));
  return "proposal" in parsed ? { proposals: [parsed.proposal], unreadable: [] } : { proposals: [], unreadable: [{ file: name, problems: parsed.problems }] };
};
var proposalFileNames = async (files, cwd) => (await fileNamesIn(files, proposalsDirectory(cwd))).filter((name) => proposalNumber(name) !== void 0).sort();
var readAllProposals = async (files, cwd) => {
  const each = await Promise.all(
    (await proposalFileNames(files, cwd)).map((name) => readProposalFile(files, cwd, name))
  );
  return {
    proposals: each.flatMap((stored) => stored.proposals),
    unreadable: each.flatMap((stored) => stored.unreadable)
  };
};
var readProposals = async (files, cwd) => readAllProposals(files, cwd);
var readRejections = async (files, cwd) => parseRejections(await readIfPresent(files, rejectedPath(cwd)) ?? "");
var readChange = async (files, cwd, proposal) => {
  const text = await readIfPresent(files, `${changeDirectory(cwd, proposal)}/change.json`);
  const value = text === void 0 ? void 0 : JSON.parse(text);
  return isChangeRecord(value) ? value : void 0;
};
var readChangesInTrial = async (files, cwd) => {
  const { proposals } = await readProposals(files, cwd);
  const records = await Promise.all(
    proposals.filter(isInTrial).map(async (proposal) => {
      const record = await readChange(files, cwd, proposal.id).catch(() => void 0);
      return record === void 0 || !hasUsableCreated(record.created) ? [] : [{ id: record.id, proposal: proposal.id, kind: proposal.kind, target: proposal.target, created: record.created }];
    })
  );
  return records.flat();
};

// plugins/quartermaster/core/evidence-tool.ts
var DAY_MS4 = 24 * 60 * 60 * 1e3;
var firstDayOfWindow = (now) => new Date(now - EVIDENCE_WINDOW_DAYS * DAY_MS4).toISOString().slice(0, 10);
var currentEvidence = async (sources) => {
  const stored = await readEventsSince(
    sources.files,
    [sources.eventsDirectory, projectEventsDirectory(sources.cwd)],
    firstDayOfWindow(sources.now)
  );
  const history = { ...stored, events: [...stored.events, ...sources.pending] };
  const rejected = rejectedFingerprints(await readRejections(sources.files, sources.cwd));
  return { history, candidates: withoutRejected(detectCandidates(history, sources.installedSkills, sources.now), rejected) };
};

// plugins/quartermaster/core/node-fs.ts
import { access, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
var nodeFileSystem = () => ({
  async read(path) {
    return readFile(path, "utf8");
  },
  async write(path, text) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, text, "utf8");
  },
  async exists(path) {
    try {
      await access(path);
      return true;
    } catch {
      return false;
    }
  },
  async list(path) {
    try {
      const entries = await readdir(path, { withFileTypes: true });
      return entries.map((entry) => ({
        name: entry.name,
        kind: entry.isDirectory() ? "dir" : entry.isFile() ? "file" : "other"
      }));
    } catch {
      return [];
    }
  }
});
var defaultEventsDirectory = (cwd, pluginData) => {
  const data = pluginData?.trim();
  if (data) return join(data, "events", projectSlug(cwd) || "default");
  return projectEventsDirectory(cwd);
};
var skillNamesIn = async (files, skillsDir, prefix) => {
  if (!await files.exists(skillsDir)) return [];
  const entries = await files.list(skillsDir);
  const names = [];
  for (const entry of entries) {
    if (entry.kind !== "dir") continue;
    if (await files.exists(join(skillsDir, entry.name, "SKILL.md"))) {
      names.push(prefix ? `${prefix}:${entry.name}` : entry.name);
    }
  }
  return names;
};
var pluginSkillNamesIn = async (files, pluginsDir) => {
  if (!await files.exists(pluginsDir)) return [];
  const entries = await files.list(pluginsDir);
  const names = [];
  for (const entry of entries) {
    if (entry.kind !== "dir") continue;
    names.push(...await skillNamesIn(files, join(pluginsDir, entry.name, "skills"), entry.name));
  }
  return names;
};
var discoverInstalledSkills = async (files, cwd, home = homedir()) => {
  const groups = await Promise.all([
    skillNamesIn(files, join(cwd, ".agents", "skills")),
    pluginSkillNamesIn(files, join(cwd, ".agents", "plugins")),
    skillNamesIn(files, join(home, ".gemini", "config", "skills")),
    pluginSkillNamesIn(files, join(home, ".gemini", "config", "plugins"))
  ]);
  return [...new Set(groups.flat())].sort();
};

// plugins/quartermaster/hooks/session-start.ts
async function buildSessionStartOutput(payload, options) {
  const cwd = payload.cwd || payload.workspacePaths?.[0];
  if (!cwd || !existsSync(cwd)) return {};
  const pluginData = options?.pluginData ?? process.env.PLUGIN_DATA;
  const eventsDir = defaultEventsDirectory(cwd, pluginData);
  const qmDir = quartermasterDirectory(cwd);
  if (!existsSync(qmDir) && !existsSync(eventsDir) && !existsSync(projectEventsDirectory(cwd))) {
    return {};
  }
  const files = nodeFileSystem();
  const now = options?.now ?? Date.now();
  const [{ proposals }, changes, installedSkills] = await Promise.all([
    readProposals(files, cwd),
    readChangesInTrial(files, cwd),
    discoverInstalledSkills(files, cwd)
  ]);
  const { history, candidates } = await currentEvidence({
    files,
    cwd,
    eventsDirectory: eventsDir,
    pending: [],
    installedSkills,
    now
  });
  const waitingProposals = proposals.filter((p) => p.status === "draft" || p.status === "offered");
  const due = dueOffersOrNone({
    events: history.events,
    sessionFiles: history.sessionFiles ?? [],
    candidates,
    proposals,
    changes,
    now
  });
  const parts = [];
  if (waitingProposals.length > 0) {
    parts.push(`${counted(waitingProposals.length, "proposal")} waiting (run the quartermaster inbox skill to decide)`);
  }
  for (const offer of due) {
    if (offer.kind === "review") {
      const extra = offer.more > 0 ? ` (+${offer.more} more)` : "";
      parts.push(`change ${offer.change} (${offer.proposalKind}: ${offer.target})${extra} ready for review (run the review skill)`);
    } else if (offer.kind === "resupply") {
      parts.push(`${offer.snags} snags across ${offer.sessions} sessions ready for a resupply round (run the resupply skill)`);
    }
  }
  if (parts.length === 0) return {};
  const summary = parts.join("; ");
  return {
    injectSteps: [
      {
        systemMessage: {
          systemMessage: `Quartermaster notice: ${summary}.`,
          metadata: {
            user_markdown: `**Quartermaster:** ${summary}.`
          }
        }
      }
    ]
  };
}
function readStdin() {
  return new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      data += chunk;
    });
    process.stdin.on("end", () => resolve(data));
    process.stdin.on("error", () => resolve(""));
  });
}
async function main() {
  try {
    const raw = await readStdin();
    const payload = raw.trim() ? JSON.parse(raw) : {};
    const output = await buildSessionStartOutput(payload);
    process.stdout.write(`${JSON.stringify(output)}
`);
  } catch {
    process.stdout.write("{}\n");
  }
}
var isMain = process.argv[1]?.endsWith("session-start.mjs") || process.argv[1]?.endsWith("session-start.ts");
if (isMain) {
  await main();
}
export {
  buildSessionStartOutput
};
