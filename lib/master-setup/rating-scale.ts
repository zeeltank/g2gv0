/**
 * Master setup: "Performance rating scale" as its form edits it. Pure, so what counts as a change and what is sent can be tested without a browser.
 *
 * The area stores one number and nothing else (the server refuses any other key): `default_points`, how many points a NEW review cycle is rated on (a whole number from 3 to 10,
 * 5 until the organisation says otherwise). A cycle can still choose its own scale, and a review that was already made keeps the scale it was made on. What the server says is
 * wrong with the number comes back as a sentence for its field and is shown under that field, so nothing here limits a number: a 2 or an 11 is sent and refused in the server's words.
 *
 * ── NO SECOND SCALE ─────────────────────────────────────────────────────────
 *
 * The words of a rating ("Meets", "Outstanding") belong to the server, to the one function every screen words a rating with. This file only READS the worked examples the server
 * sends ("a rating of 4 out of 7 is Meets") and hands them on: nothing here turns a rating into a word.
 *
 * ── A RULE THAT HAS NOT BEEN SAVED YET ──────────────────────────────────────
 *
 * Before the first save the starting number (5) is the one every new cycle already gets, so a form that has not been touched is "the same" as nothing saved and Save would stay off.
 * That would leave an organisation unable to save this number as its own rule. So a draft carries `fromDefaults`: true until the person changes the number or says "Use these
 * values", and it counts as a difference.
 */

import type { AreaSetting, PolicyPayload, PreviewRatingExample, PreviewResult } from '@/types/master-setup'

/** The key the server gives this area. */
export const RATING_SCALE_KEY = 'performance.rating_scale'

/** The path the server uses for the box (its sentence comes back under it). */
export const POINTS_PATH = 'default_points'

/** The fewest and most points a cycle can be rated on, and what a new cycle gets until an organisation says otherwise. The server decides what is allowed; these are where the form starts. */
export const POINTS_MIN = 3
export const POINTS_MAX = 10
export const POINTS_DEFAULT = 5

export interface RatingScaleDraft {
  default_points: number
  /** Nothing is saved yet: the number is where the form starts, not a choice. */
  fromDefaults: boolean
  /** The settings the server lists. A box the server does not list is not drawn and not sent. */
  listed: { points: boolean }
  /** The fewest and most points the server says it takes, for the hint beside the box. Not sent, not compared. */
  bounds: { min: number; max: number }
}

/** A whole number from what the server sent (a number or a numeric string), or null. */
function whole(value: unknown): number | null {
  if (typeof value === 'number') return Number.isInteger(value) && value >= 0 ? value : null
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value.trim())

  return null
}

/** A number of points or a rating from what the server sent (halves and other decimals included), or null. A rating may be 0. */
function ratingOf(value: unknown): number | null {
  const found = typeof value === 'number' ? value : typeof value === 'string' && /^\d+(\.\d+)?$/.test(value.trim()) ? Number(value.trim()) : Number.NaN

  return Number.isFinite(found) && found >= 0 ? found : null
}

function settingOf(settings: readonly AreaSetting[]): AreaSetting | undefined {
  return settings.find((setting) => setting.key === POINTS_PATH)
}

/** Which of the boxes the server lists: the one number. */
export function listedSettings(settings: readonly AreaSetting[]): RatingScaleDraft['listed'] {
  return { points: settingOf(settings) !== undefined }
}

/** The fewest and most points the server says it takes when it says so, else 3 and 10. */
export function pointsBounds(settings: readonly AreaSetting[]): RatingScaleDraft['bounds'] {
  const setting = settingOf(settings)
  const min = whole(setting?.min)
  const max = whole(setting?.max)

  return min !== null && max !== null && min > 0 && min <= max ? { min, max } : { min: POINTS_MIN, max: POINTS_MAX }
}

/** The number a rule starts from: the server's own default when it gives a whole number the server would take, else 5. */
export function pointsDefault(settings: readonly AreaSetting[]): number {
  const found = whole(settingOf(settings)?.default)
  const { min, max } = pointsBounds(settings)

  return found !== null && found >= min && found <= max ? found : POINTS_DEFAULT
}

/** The form's copy of a rule the server sent, or of nothing (the starting number). */
export function readDraft(raw: PolicyPayload | null, settings: readonly AreaSetting[]): RatingScaleDraft {
  const listed = listedSettings(settings)
  const bounds = pointsBounds(settings)
  const start = pointsDefault(settings)

  if (raw === null) return { default_points: start, fromDefaults: true, listed, bounds }

  return { default_points: whole(raw.default_points) ?? start, fromDefaults: false, listed, bounds }
}

/** What is sent to the server and compared with what was saved: the listed setting and nothing else. */
export function cleanDraft(draft: RatingScaleDraft): PolicyPayload {
  return draft.listed.points ? { default_points: draft.default_points } : {}
}

/** True when two drafts say the same thing and neither is a starting form the other is not. */
export function sameDraft(a: RatingScaleDraft, b: RatingScaleDraft): boolean {
  return JSON.stringify(cleanDraft(a)) === JSON.stringify(cleanDraft(b)) && a.fromDefaults === b.fromDefaults
}

/** The number changed. Whatever is typed is a choice, so the draft is no longer where the form started. */
export function withPoints(draft: RatingScaleDraft, points: number): RatingScaleDraft {
  return { ...draft, default_points: points, fromDefaults: false }
}

/** "Use these values": the number on screen is the rule, as it is. */
export function acceptDefaults(draft: RatingScaleDraft): RatingScaleDraft {
  return { ...draft, fromDefaults: false }
}

/**
 * The number of points a review cycle is rated on, from what the server sent for it (`rating_scale_max` of a cycle, `default_rating_scale_max` of the options a new cycle starts
 * from): a whole number from 3 to 10, else 5, which is what every cycle has always been rated on. The Performance screens read the server's numbers through this one function.
 */
export function scaleOf(value: unknown): number {
  const found = whole(value)

  return found !== null && found >= POINTS_MIN && found <= POINTS_MAX ? found : POINTS_DEFAULT
}

// ── What the server's preview says ─────────────────────────────────────────

export interface RatingExamples {
  /** The worked examples the server sent, in its order, only those that could be read. */
  examples: PreviewRatingExample[]
  /** The number of points the server worked the examples on, or null when it did not say. */
  points: number | null
}

/** The examples of a preview, read defensively: a member the server did not send, or sent in a shape that is not a rating and a word, is simply not an example. */
export function readPreview(result: PreviewResult): RatingExamples {
  const source = result.person
  const list: unknown = source.examples
  const examples: PreviewRatingExample[] = []

  if (Array.isArray(list)) {
    for (const entry of list) {
      if (typeof entry !== 'object' || entry === null) continue

      const row = entry as Record<string, unknown>
      const rating = ratingOf(row.rating)
      const label = typeof row.label === 'string' ? row.label.trim() : ''

      if (rating === null || label === '') continue

      examples.push({ rating, label })
    }
  }

  const points = whole(source.points)

  return { examples, points: points !== null && points > 0 ? points : null }
}

// ── Words for a rating ─────────────────────────────────────────────────────

/** "4", "3.5": at most two decimals, no trailing zeros. */
export function ratingText(value: number): string {
  return String(Math.round(value * 100) / 100)
}
