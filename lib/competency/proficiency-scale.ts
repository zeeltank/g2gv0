/**
 * THE FIVE PROFICIENCY LEVELS THE SYSTEM USES, AND THEIR WORDS (QF18, 5 Dec 2026; owner points 6 and 19; decision DEC4 = A, answered 4 Dec).
 *
 * Every number the system computes is 1 to 5: a rating is 1-5, a requirement is 1-5, a competency's level is a weighted mean of ratings. The Proficiency tab, though, listed a
 * SIX-level tenant scale (Awareness ... Ecosystem Influence) that no calculation reads, so "Level 6" could be shown but never rated or required; and the rating panels and the Role
 * Requirements picker printed bare numbers, while the Employee Profile used a third set of words (Beginner ... Expert).
 *
 * The decision: the words are Awareness, Working Knowledge, Applied Expertise, Advanced Practice, Strategic Leadership. "Ecosystem Influence" stays in the data and is hidden;
 * nothing is deleted. Words and descriptions come from the organisation's own scale when it has them (HR may reword), and fall back to these five when it does not.
 *
 * Pure, so the rule is tested without mounting a screen.
 */
export const ENGINE_LEVELS = [1, 2, 3, 4, 5] as const

export const DEFAULT_LEVEL_NAMES: Record<number, string> = {
  1: 'Awareness',
  2: 'Working Knowledge',
  3: 'Applied Expertise',
  4: 'Advanced Practice',
  5: 'Strategic Leadership',
}

/** One row as `GET /competency/studio/proficiency-scale` returns it (a missing scale is handed in as an empty list). */
export interface ScaleRow {
  id?: number | null
  level: number
  label?: string | null
  name?: string | null
  description?: string | null
}

export interface ScaleLevel {
  level: number
  /** The organisation's word for the level, or the default. Never empty. */
  name: string
  description: string | null
  /** The stored row, when there is one - the id is what an edit needs. Absent for a level the organisation has not stored. */
  id: number | null
}

export interface EngineScale {
  /** Always the five levels 1 to 5, in order. */
  levels: ScaleLevel[]
  /** Stored levels outside 1-5 (today: level 6, "Ecosystem Influence"). Kept in the data, not shown as a level. */
  hidden: ScaleRow[]
}

const clean = (s: string | null | undefined) => (typeof s === 'string' ? s.trim() : '')

export function engineScale(rows: ScaleRow[] | null | undefined): EngineScale {
  const list = rows ?? []
  const levels = ENGINE_LEVELS.map((n): ScaleLevel => {
    const row = list.find((r) => Number(r.level) === n)
    return {
      level: n,
      name: clean(row?.name) || DEFAULT_LEVEL_NAMES[n],
      description: clean(row?.description) || null,
      id: row?.id ?? null,
    }
  })
  const inRange = new Set<number>(ENGINE_LEVELS)
  return { levels, hidden: list.filter((r) => !inRange.has(Number(r.level))) }
}

/** { 1: 'Awareness', ... } for a legend, a tooltip or a select option. */
export function levelNames(scale: EngineScale): Record<number, string> {
  return Object.fromEntries(scale.levels.map((l) => [l.level, l.name]))
}

/** "1 Awareness · 2 Working Knowledge · ..." - one line for under a rating control. */
export function scaleLegend(names: Record<number, string>): string {
  return ENGINE_LEVELS.map((n) => `${n} ${names[n] ?? DEFAULT_LEVEL_NAMES[n]}`).join(' · ')
}

/** The sentence under the Proficiency tab when the organisation's stored scale goes beyond level 5; null when nothing is hidden. */
export function hiddenLevelsNote(scale: EngineScale): string | null {
  if (scale.hidden.length === 0) return null
  const which = scale.hidden
    .map((r) => `Level ${r.level}${clean(r.name) ? ` (${clean(r.name)})` : ''}`)
    .join(', ')
  return `${which} ${scale.hidden.length === 1 ? 'is' : 'are'} kept in your data but not shown: every rating and every requirement runs from 1 to 5.`
}
