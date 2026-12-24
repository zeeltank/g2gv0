/**
 * Master setup: "Capability scale and scoring" as its form edits it. Pure, so what counts as a change and what is sent can be tested without a browser.
 *
 * The area stores two things and nothing else (the server refuses any other key): `bands`, the lowest percent that gives each of Levels 5, 4, 3 and 2 (strictly descending, 1 to 100,
 * and Level 1 is everything below Level 2), and `min_questions`, how many scored questions are needed before a level is proposed (1 to 10). The scale is five levels and that is
 * fixed: the organisation sets the scores, not the number of levels, and the level WORDS are set elsewhere (the Levels tab of Frameworks and requirements). What the server says is
 * wrong with a box (a band that is not below the one above it, a minimum of 0) comes back as a sentence for its field and is shown under that field, so nothing here limits a
 * number: a 0 or a 101 is sent and refused in the server's words.
 *
 * ── NO SECOND SCALE ─────────────────────────────────────────────────────────
 *
 * Which level a score is belongs to the server, to the one function every test is scored with. This file only READS the worked examples the server sends ("95 percent is Level 5")
 * and turns them into words: nothing here turns a percent into a level.
 *
 * ── A RULE THAT HAS NOT BEEN SAVED YET ──────────────────────────────────────
 *
 * Before the first save the starting values (90, 75, 60 and 40 percent, 2 questions) are the ones every test is already scored with, so a form that has not been touched is "the
 * same" as nothing saved and Save would stay off. That would leave an organisation unable to save these values as its own rule. So a draft carries `fromDefaults`: true until the
 * person changes a value or says "Use these values", and it counts as a difference.
 */

import { COMPETENCY_FRAMEWORK_ACCESS_LINK } from '@/lib/gtg-navigation'
import type { AreaSetting, CapabilityBandLevel, PolicyPayload, PreviewCapabilityExample, PreviewResult } from '@/types/master-setup'

/** The key the server gives this area. */
export const CAPABILITY_SCALE_KEY = 'capability.scale'

/** The four levels that have a band, highest first. Fixed: the organisation sets the scores for them, not how many levels there are. */
export const BAND_LEVELS: readonly CapabilityBandLevel[] = [5, 4, 3, 2]

/** The scores every test is scored with until an organisation says otherwise. */
export const BAND_DEFAULTS: Readonly<Record<CapabilityBandLevel, number>> = { 5: 90, 4: 75, 3: 60, 2: 40 }

export const MIN_QUESTIONS_DEFAULT = 2

/**
 * Where the level WORDS are set: the Levels tab of Frameworks and requirements. This area never copies them (a second place to rename a level would disagree with the first).
 * It is the screen's own access link, which is also its address: a person who cannot see that screen lands where the shell says so.
 */
export const LEVEL_NAMES_HREF = `${COMPETENCY_FRAMEWORK_ACCESS_LINK}?tab=proficiency`

export interface CapabilityScaleDraft {
  bands: Record<CapabilityBandLevel, number>
  min_questions: number
  /** Nothing is saved yet: the values are where the form starts, not a choice. */
  fromDefaults: boolean
  /** The settings the server lists. A box the server does not list is not drawn and not sent. */
  listed: { bands: Record<CapabilityBandLevel, boolean>; minQuestions: boolean }
}

/** The path the server uses for the box of one level (its sentences come back under it). */
export const bandPath = (level: CapabilityBandLevel): string => `bands.${level}`

export const MIN_QUESTIONS_PATH = 'min_questions'

/** A number of percent from what the server sent (a number or a numeric string, halves and other decimals included), or null. A band is above 0; an example score may be 0. */
function percentOf(value: unknown, allowZero = false): number | null {
  const found = typeof value === 'number' ? value : typeof value === 'string' && /^\d+(\.\d+)?$/.test(value.trim()) ? Number(value.trim()) : Number.NaN

  if (!Number.isFinite(found)) return null

  return found > 0 || (allowZero && found === 0) ? found : null
}

/** A whole number from what the server sent (a number or a numeric string), or null. */
function whole(value: unknown): number | null {
  if (typeof value === 'number') return Number.isInteger(value) && value >= 0 ? value : null
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value.trim())

  return null
}

/** Which of the boxes the server lists: the four bands and the minimum. */
export function listedSettings(settings: readonly AreaSetting[]): CapabilityScaleDraft['listed'] {
  const has = (key: string) => settings.some((setting) => setting.key === key)

  return {
    bands: { 5: has(bandPath(5)), 4: has(bandPath(4)), 3: has(bandPath(3)), 2: has(bandPath(2)) },
    minQuestions: has(MIN_QUESTIONS_PATH),
  }
}

/** True when the server lists at least one of the four bands. */
export function anyBandListed(listed: CapabilityScaleDraft['listed']): boolean {
  return BAND_LEVELS.some((level) => listed.bands[level])
}

/** The score a band starts from: the server's own default when it gives a number, else the scale every test already uses. */
export function bandDefault(settings: readonly AreaSetting[], level: CapabilityBandLevel): number {
  return percentOf(settings.find((setting) => setting.key === bandPath(level))?.default) ?? BAND_DEFAULTS[level]
}

/** The number of questions a rule starts from: the server's own default when it gives one, else 2. */
export function minQuestionsDefault(settings: readonly AreaSetting[]): number {
  const found = whole(settings.find((setting) => setting.key === MIN_QUESTIONS_PATH)?.default)

  return found !== null && found > 0 ? found : MIN_QUESTIONS_DEFAULT
}

/** The score of one band in a saved rule: `bands.<level>`, whatever shape surrounds it. */
function savedBand(raw: PolicyPayload, level: CapabilityBandLevel): number | null {
  const bands = raw.bands

  if (typeof bands !== 'object' || bands === null) return null

  return percentOf((bands as Record<string, unknown>)[String(level)])
}

/** The form's copy of a rule the server sent, or of nothing (the starting values). */
export function readDraft(raw: PolicyPayload | null, settings: readonly AreaSetting[]): CapabilityScaleDraft {
  const listed = listedSettings(settings)
  const start: Record<CapabilityBandLevel, number> = { 5: bandDefault(settings, 5), 4: bandDefault(settings, 4), 3: bandDefault(settings, 3), 2: bandDefault(settings, 2) }
  const minimum = minQuestionsDefault(settings)

  if (raw === null) return { bands: start, min_questions: minimum, fromDefaults: true, listed }

  return {
    bands: { 5: savedBand(raw, 5) ?? start[5], 4: savedBand(raw, 4) ?? start[4], 3: savedBand(raw, 3) ?? start[3], 2: savedBand(raw, 2) ?? start[2] },
    min_questions: whole(raw.min_questions) ?? minimum,
    fromDefaults: false,
    listed,
  }
}

/** What is sent to the server and compared with what was saved: the listed settings and nothing else. */
export function cleanDraft(draft: CapabilityScaleDraft): PolicyPayload {
  const bands: Record<string, number> = {}

  for (const level of BAND_LEVELS) {
    if (draft.listed.bands[level]) bands[String(level)] = draft.bands[level]
  }

  return {
    ...(anyBandListed(draft.listed) ? { bands } : {}),
    ...(draft.listed.minQuestions ? { min_questions: draft.min_questions } : {}),
  }
}

/** True when two drafts say the same thing and neither is a starting form the other is not. */
export function sameDraft(a: CapabilityScaleDraft, b: CapabilityScaleDraft): boolean {
  return JSON.stringify(cleanDraft(a)) === JSON.stringify(cleanDraft(b)) && a.fromDefaults === b.fromDefaults
}

/** A value changed. Whatever is typed is a choice, so the draft is no longer where the form started. */
export function withBand(draft: CapabilityScaleDraft, level: CapabilityBandLevel, percent: number): CapabilityScaleDraft {
  return { ...draft, bands: { ...draft.bands, [level]: percent }, fromDefaults: false }
}

export function withMinQuestions(draft: CapabilityScaleDraft, count: number): CapabilityScaleDraft {
  return { ...draft, min_questions: count, fromDefaults: false }
}

/** "Use these values": the values on screen are the rule, as they are. */
export function acceptDefaults(draft: CapabilityScaleDraft): CapabilityScaleDraft {
  return { ...draft, fromDefaults: false }
}

// ── What the server's preview says ─────────────────────────────────────────

export interface CapabilityExamples {
  /** The worked examples the server sent, in its order, only those that could be read. */
  examples: PreviewCapabilityExample[]
  /** The minimum the server worked the examples with, or null when it did not say. */
  minQuestions: number | null
}

/** The examples of a preview, read defensively: a member the server did not send, or sent in a shape that is not a percent and a level from 1 to 5, is simply not an example. */
export function readPreview(result: PreviewResult): CapabilityExamples {
  const source = result.person
  const list: unknown = source.examples
  const examples: PreviewCapabilityExample[] = []

  if (Array.isArray(list)) {
    for (const entry of list) {
      if (typeof entry !== 'object' || entry === null) continue

      const row = entry as Record<string, unknown>
      const percent = percentOf(row.percent, true)
      const level = whole(row.level)

      if (percent === null || level === null || level < 1 || level > 5) continue

      examples.push({ percent, level })
    }
  }

  const minimum = whole(source.min_questions)

  return { examples, minQuestions: minimum !== null && minimum > 0 ? minimum : null }
}

// ── Words for a percent ────────────────────────────────────────────────────

/** "95%", "87.5%": at most two decimals, no trailing zeros. */
export function percentText(value: number): string {
  return `${Math.round(value * 100) / 100}%`
}
