import { dayOf, failureLabel, repeatsAnError } from './events.ts'
import type { SensedEvent } from './events.ts'
import type { QuartermasterCandidate, QuartermasterCandidateKind } from './types.ts'

export const REPEATED_COMMAND_RUNS = 8
export const REPEATED_COMMAND_DAYS = 2
export const REPEATED_FAILURES = 5
export const REPEATED_FAILURE_DAYS = 2
export const REPEATED_DENIALS = 4
export const STILL_HAPPENING_DAYS = 7
export const UNUSED_SKILL_DAYS = 30

export const EVIDENCE_WINDOW_DAYS = UNUSED_SKILL_DAYS

const DAY_MS = 24 * 60 * 60 * 1000

export type CandidateKind = QuartermasterCandidateKind
export type Candidate = QuartermasterCandidate

export const fingerprintOf = (kind: string, target: string): string =>
  `${kind}:${target.trim().toLowerCase().replace(/[,[\]]/g, '').replace(/\s+/g, ' ')}`

type Sighting = { target: string; at: string }
type Group = { target: string; sightings: Sighting[] }

const groupByTarget = (sightings: readonly Sighting[]): Group[] => {
  const groups = new Map<string, Sighting[]>()
  for (const sighting of sightings) {
    const grouped = groups.get(sighting.target)
    if (grouped === undefined) groups.set(sighting.target, [sighting])
    else grouped.push(sighting)
  }

  return [...groups].map(([target, grouped]) => ({ target, sightings: grouped }))
}

const timesOf = (group: Group): string[] => group.sightings.map(sighting => sighting.at).sort()

const distinctDays = (group: Group): number => new Set(group.sightings.map(sighting => dayOf(sighting.at))).size

const candidateFrom = (kind: CandidateKind, group: Group, sentence: string): Candidate => {
  const times = timesOf(group)

  return {
    fingerprint: fingerprintOf(kind, group.target),
    kind,
    target: group.target,
    count: times.length,
    firstSeen: times[0] ?? '',
    lastSeen: times[times.length - 1] ?? '',
    sentence,
  }
}

const commandSightings = (events: readonly SensedEvent[]): Sighting[] =>
  events.flatMap(event => (event.kind === 'typed' ? [{ target: event.prefix, at: event.at }] : []))

const failureSightings = (events: readonly SensedEvent[]): Sighting[] =>
  events.flatMap(event =>
    event.kind === 'failure' && repeatsAnError(event) ? [{ target: failureLabel(event), at: event.at }] : [],
  )

const denialSightings = (events: readonly SensedEvent[]): Sighting[] =>
  events.flatMap(event => (event.kind === 'denial' ? [{ target: `${event.tool}: ${event.target}`, at: event.at }] : []))

const isRepeatedCommand = (group: Group): boolean =>
  group.sightings.length >= REPEATED_COMMAND_RUNS && distinctDays(group) >= REPEATED_COMMAND_DAYS

export const repeatedCommands = (events: readonly SensedEvent[]): Candidate[] =>
  groupByTarget(commandSightings(events))
    .filter(isRepeatedCommand)
    .map(group =>
      candidateFrom(
        'script',
        group,
        `ran \`${group.target}\` ${group.sightings.length} times over ${distinctDays(group)} days`,
      ),
    )

const CONNECTOR_TOOL = /^mcp__(?:plugin_[^_]+_)?(.+?)__/

export const withPlainToolName = (target: string): string => target.replace(CONNECTOR_TOOL, '$1 ')

const isRecurringFailure = (group: Group): boolean =>
  group.sightings.length >= REPEATED_FAILURES && distinctDays(group) >= REPEATED_FAILURE_DAYS

export const repeatedFailures = (events: readonly SensedEvent[]): Candidate[] =>
  groupByTarget(failureSightings(events))
    .filter(isRecurringFailure)
    .map(group =>
      candidateFrom(
        'fix',
        group,
        `${withPlainToolName(group.target)} failed ${group.sightings.length} times over ${distinctDays(group)} days`,
      ),
    )

const deniedThing = (target: string): string => {
  const [tool = '', ...rest] = target.split(': ')
  const what = rest.join(': ')

  return `\`${withPlainToolName(what === '' || what === tool ? tool : what)}\``
}

export const repeatedDenials = (events: readonly SensedEvent[]): Candidate[] =>
  groupByTarget(denialSightings(events))
    .filter(group => group.sightings.length >= REPEATED_DENIALS)
    .map(group =>
      candidateFrom(
        'permission',
        group,
        `The agent tried ${deniedThing(group.target)} ${group.sightings.length} times and was blocked each time`,
      ),
    )

export type SensedHistory = {
  events: readonly SensedEvent[]
  reachesBeforeWindow: boolean
  sessionFiles?: readonly string[]
}

const exercisedSkillsSince = (events: readonly SensedEvent[], since: number): Set<string> =>
  new Set(events.flatMap(event => (event.kind === 'skill' && Date.parse(event.at) >= since ? [event.skill] : [])))

const unusedSkillCandidate = (skill: string, windowStart: string, now: string): Candidate => ({
  fingerprint: fingerprintOf('retire', skill),
  kind: 'retire',
  target: skill,
  count: 0,
  firstSeen: windowStart,
  lastSeen: now,
  sentence: `\`${skill}\` was installed and never used in ${UNUSED_SKILL_DAYS} days`,
})

export const unusedSkills = (history: SensedHistory, installedSkills: readonly string[], now: number): Candidate[] => {
  const windowStart = now - UNUSED_SKILL_DAYS * DAY_MS
  const exercised = exercisedSkillsSince(history.events, windowStart)
  if (!history.reachesBeforeWindow || exercised.size === 0) return []

  return installedSkills
    .filter(skill => !exercised.has(skill))
    .map(skill => unusedSkillCandidate(skill, new Date(windowStart).toISOString(), new Date(now).toISOString()))
}

const isStillHappening = (candidate: Candidate, now: number): boolean =>
  now - Date.parse(candidate.lastSeen) <= STILL_HAPPENING_DAYS * DAY_MS

export const detectCandidates = (
  history: SensedHistory,
  installedSkills: readonly string[],
  now: number,
): Candidate[] => [
  ...repeatedCommands(history.events),
  ...repeatedFailures(history.events).filter(candidate => isStillHappening(candidate, now)),
  ...repeatedDenials(history.events).filter(candidate => isStillHappening(candidate, now)),
  ...unusedSkills(history, installedSkills, now),
]

export const withoutRejected = (candidates: readonly Candidate[], rejected: ReadonlySet<string>): Candidate[] =>
  candidates.filter(candidate => !rejected.has(candidate.fingerprint))
