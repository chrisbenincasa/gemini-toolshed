import { jsonLines } from './events.ts'
import { hasStringFields, isJsonObject } from './tool-input.ts'

export type ImpressionKind = 'shown' | 'review' | 'not-now' | 'never' | 'ignored'

export type Impression = { at: string; fingerprint: string; kind: ImpressionKind }

export const FIRST_BACKOFF_DAYS = 3

const DAY_MS = 24 * 60 * 60 * 1000

const IMPRESSION_KINDS: readonly string[] = ['shown', 'review', 'not-now', 'never', 'ignored']

export type OfferTiming = { kind: 'now' } | { kind: 'after'; at: number } | { kind: 'never' }

const isPushback = (impression: Impression): boolean => impression.kind === 'not-now' || impression.kind === 'ignored'

export const nextOffer = (fingerprint: string, impressions: readonly Impression[]): OfferTiming => {
  const own = impressions.filter(impression => impression.fingerprint === fingerprint)
  if (own.some(impression => impression.kind === 'never')) return { kind: 'never' }
  const pushbacks = own.filter(isPushback).map(impression => Date.parse(impression.at))
  if (pushbacks.length === 0) return { kind: 'now' }
  const waitDays = FIRST_BACKOFF_DAYS * 2 ** (pushbacks.length - 1)

  return { kind: 'after', at: Math.max(...pushbacks) + waitDays * DAY_MS }
}

export const mayOfferNow = (fingerprint: string, impressions: readonly Impression[], now: number): boolean => {
  const timing = nextOffer(fingerprint, impressions)

  return timing.kind === 'now' || (timing.kind === 'after' && now >= timing.at)
}

export const isSetAsideForNow = (fingerprint: string, impressions: readonly Impression[], now: number): boolean =>
  impressions.some(impression => impression.fingerprint === fingerprint && impression.kind === 'not-now') &&
  !mayOfferNow(fingerprint, impressions, now)

const isImpression = (value: unknown): value is Impression =>
  isJsonObject(value) && hasStringFields(value, ['fingerprint', 'at']) && IMPRESSION_KINDS.includes(String(value.kind))

export const parseImpressions = (text: string): Impression[] => jsonLines(text).filter(isImpression)

export const impressionLine = (impression: Impression): string => `${JSON.stringify(impression)}\n`

export const waitEndsOn = (fingerprint: string, impressions: readonly Impression[]): string | undefined => {
  const timing = nextOffer(fingerprint, impressions)

  return timing.kind === 'after' ? new Date(timing.at).toISOString().slice(0, 10) : undefined
}
