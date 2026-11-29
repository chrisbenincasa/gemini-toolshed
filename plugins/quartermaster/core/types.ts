export type QuartermasterCandidateKind = 'script' | 'fix' | 'permission' | 'retire'

/**
 * A detector crossed its threshold. `fingerprint` is `<kind>:<target>` and is
 * what a proposal's evidence and rejected.md refer to.
 */
export type QuartermasterCandidate = {
  fingerprint: string
  kind: QuartermasterCandidateKind
  target: string
  count: number
  firstSeen: string
  lastSeen: string
  sentence: string
}

/**
 * Something Quartermaster may offer once the evidence allows it. A round waits for sessions and snags since the
 * last one (`since` is that round's day, absent when none is on record); a review waits for the sessions since an
 * applied change, and `more` counts the other changes due beside the one named.
 */
export type QuartermasterDue =
  | { kind: 'resupply'; sessions: number; snags: number; since?: string }
  | { kind: 'review'; change: string; proposalKind: string; target: string; sessions: number; more: number }
