/**
 * HOW A LEVEL IS SHOWN, HONESTLY (FO7, 7 Dec 2026; owner points 6 and 19; gap GAP4).
 *
 * Two things live here, both pure so the rule is tested without mounting a screen.
 *
 * 1. A DECIMAL LEVEL. A competency's level is a weighted mean of its ratings, so it is often 2.8. Every requirement is a whole number from 1 to 5, and the engine compares the raw 2.8
 *    with a bar of 3 - it is a gap. A screen that rounded 2.8 to "3" (or to "L3") told the reader the opposite of the engine. `describeLevel` shows a fraction with ONE decimal and the two
 *    level words it lies between, and it never lets rounding reach the next whole level: 4.96 reads "4.9 - between Advanced Practice and Strategic Leadership", never "5.0". A whole
 *    number reads "3 - Applied Expertise". Nothing is ever rounded UP into a level it has not reached.
 *    `levelBand` is the whole level a value has REACHED (2.8 has reached 2): use it to pick which level's description to mark "now".
 *
 * 2. "WHAT LEVEL 3 LOOKS LIKE". The limit for one description (the same 500 characters the server refuses above, ProficiencyDescriptions::LIMIT) and the one quiet line the rating screens
 *    print under a control: "Level 3 - Applied Expertise: Works alone and teaches the people around them."
 *
 * The level WORDS come from the caller (`useProficiencyNames`, QF18: the organisation's own, or Awareness, Working Knowledge, Applied Expertise, Advanced Practice, Strategic Leadership).
 */
import { DEFAULT_LEVEL_NAMES } from '@/lib/competency/proficiency-scale'

/** The longest description kept for one level, in characters. Mirrors App\Support\Competency\ProficiencyDescriptions::LIMIT; the server is the one that refuses. */
export const DESCRIPTION_LIMIT = 500

type Words = Record<number, string>

const word = (names: Words, level: number): string => names[level] || DEFAULT_LEVEL_NAMES[level] || `Level ${level}`

/** A rounding error in the engine's own arithmetic (2.9999999999) must not move a value into the level below. */
const EPSILON = 1e-9

export interface LevelText {
  /** The number as it is printed: "3" for a whole level, "2.8" (one decimal) for a fraction. Never rounded up into a level the value has not reached. */
  number: string
  /** True when the value is a whole level. */
  whole: boolean
  /** The whole level the value has reached (2.8 -> 2), or null below level 1. */
  band: number | null
  /** The full sentence: "3 - Applied Expertise" or "2.8 - between Working Knowledge and Applied Expertise". */
  text: string
}

/** The whole level a value has reached: the floor, within 1 to 5. Null for nothing measured, a value that is not a number, or one below level 1. */
export function levelBand(value: number | string | null | undefined): number | null {
  const v = toNumber(value)
  if (v === null) return null
  const band = Math.floor(v + EPSILON)
  if (band < 1) return null
  return Math.min(band, 5)
}

function toNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null
  const v = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(v) ? v : null
}

/** One decimal, rounded to nearest, but never up to the next whole level while the value is still below it (4.96 -> "4.9"). */
function oneDecimal(v: number): string {
  const lower = Math.floor(v)
  let r = Math.round(v * 10) / 10
  if (r >= lower + 1) r = lower + 0.9
  return r.toFixed(1)
}

/**
 * A level as words. Null when nothing is measured (the caller prints its own "not measured" - never a 0).
 *
 *   2.0  -> "2 - Working Knowledge"
 *   2.8  -> "2.8 - between Working Knowledge and Applied Expertise"
 *   4.96 -> "4.9 - between Advanced Practice and Strategic Leadership"
 *   5    -> "5 - Strategic Leadership"
 */
export function describeLevel(value: number | string | null | undefined, names: Words = DEFAULT_LEVEL_NAMES): LevelText | null {
  const v = toNumber(value)
  if (v === null || v <= 0) return null

  const nearest = Math.round(v)
  if (Math.abs(v - nearest) < EPSILON) {
    if (nearest < 1) return null
    if (nearest > 5) return { number: String(nearest), whole: true, band: 5, text: `${nearest} - above ${word(names, 5)}` }
    return { number: String(nearest), whole: true, band: nearest, text: `${nearest} - ${word(names, nearest)}` }
  }

  const number = oneDecimal(v)
  if (v < 1) return { number, whole: false, band: null, text: `${number} - below ${word(names, 1)}` }
  if (v > 5) return { number, whole: false, band: 5, text: `${number} - above ${word(names, 5)}` }
  const lower = Math.floor(v)
  return { number, whole: false, band: lower, text: `${number} - between ${word(names, lower)} and ${word(names, lower + 1)}` }
}

/** "Level 3 - Applied Expertise" for a whole level, for a heading or a tooltip. */
export function levelTitle(level: number, names: Words = DEFAULT_LEVEL_NAMES): string {
  return `Level ${level} - ${word(names, level)}`
}

/** The quiet line under a rating control, or null when this level has no description (a competency with none shows nothing new). */
export function descriptionLine(level: number | null | undefined, text: string | null | undefined, names: Words = DEFAULT_LEVEL_NAMES): string | null {
  if (level === null || level === undefined || !Number.isInteger(level) || level < 1 || level > 5) return null
  const body = (text ?? '').trim()
  if (body === '') return null
  return `${levelTitle(level, names)}: ${body}`
}

/** What the batch read answers: competency id -> level -> the description typed for it. Only described levels are present. */
export type LevelDescriptions = Record<number, Record<number, string>>

/** The description of one competency at one level, or null. Ids arrive as numbers in the app and as strings off the wire, so both are looked up. */
export function descriptionFor(descriptions: LevelDescriptions | null | undefined, competencyId: number | string | null | undefined, level: number | null | undefined): string | null {
  if (!descriptions || competencyId === null || competencyId === undefined || level === null || level === undefined) return null
  const byLevel = (descriptions as Record<string, Record<string, string> | undefined>)[String(competencyId)]
  const text = byLevel?.[String(level)]
  return typeof text === 'string' && text.trim() !== '' ? text : null
}

/** Every description one competency has, level -> text, or null when it has none. */
export function textsOf(descriptions: LevelDescriptions | null | undefined, competencyId: number | string | null | undefined): Record<number, string> | null {
  if (!descriptions || competencyId === null || competencyId === undefined) return null
  const byLevel = (descriptions as Record<string, Record<number, string> | undefined>)[String(competencyId)]
  return byLevel && Object.keys(byLevel).length > 0 ? byLevel : null
}

/**
 * Which rows of ONE competency print the description line.
 *
 * The self-rating panel rates the items inside a competency one by one, and the description belongs to the competency's level, not to an item. Four items all rated 3 would print the
 * same sentence four times, so the line is printed once per level inside a competency: under the FIRST item that carries it. Returns the index (in `ratings`) -> description.
 */
export function linesToPrint(ratings: Array<number | null | undefined>, byLevel: Record<number, string> | null | undefined): Record<number, string> {
  const out: Record<number, string> = {}
  const seen = new Set<number>()
  ratings.forEach((rating, index) => {
    if (rating === null || rating === undefined || seen.has(rating)) return
    const text = byLevel?.[rating]
    if (typeof text !== 'string' || text.trim() === '') return
    seen.add(rating)
    out[index] = text
  })
  return out
}

/** How many characters a description will count for: the length the server checks (surrounding spaces do not count; an accented letter is one character). */
export function descriptionLength(text: string): number {
  return Array.from(text.trim()).length
}

/** The sentence for a description over the limit; null when it fits. Said as the server says it, so the same words appear whichever side refuses first. */
export function overLimitSentence(level: number, text: string): string | null {
  const length = descriptionLength(text)
  if (length <= DESCRIPTION_LIMIT) return null
  return `Level ${level}: the description is ${length} characters and the limit is ${DESCRIPTION_LIMIT}. Shorten it and save again; nothing was saved.`
}
