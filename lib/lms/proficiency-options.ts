/**
 * THE "TARGET PROFICIENCY" CHOICES OF THE AI COURSE SHEET (Master Setup slice 2 of the Capability scale, D18 and D33, 23 Dec 2026).
 *
 * The sheet offers the five levels the competency module rates against. It used to carry a set of words of its own (Awareness, Basic, Intermediate, Advanced, Expert), so a course author
 * and a rating screen named one level two ways. Now each level is called what the organisation calls it (`useProficiencyNames`: its own word where it reworded the level on the Levels
 * screen, the default set otherwise) and the meaning after the word is the one the test-result bands carry on the server (`AssessmentScoringService::BAND_MEANINGS`).
 *
 * WHAT THE FORM HOLDS IS THE LEVEL, not the word: the words are read from the server a moment after the sheet opens, and a choice made before they arrive must still mean the same level
 * when they do. The word is looked up when the request is made. What is sent stays one text, `proficiency` (the generator is told it in plain words; the server takes at most 100
 * characters).
 *
 * Pure, so the rule is tested without mounting the sheet.
 */
import { DEFAULT_LEVEL_NAMES, ENGINE_LEVELS } from '@/lib/competency/proficiency-scale'

/** What a result at each level shows, in plain words: the half of a choice after the word. */
export const LEVEL_MEANINGS: Readonly<Record<number, string>> = {
  1: 'aware of it, not yet able',
  2: 'has the foundations',
  3: 'dependable on routine work',
  4: 'solid working command',
  5: 'near-complete mastery',
}

/** The most characters of a word the server takes for the target proficiency. */
export const PROFICIENCY_MAX_LENGTH = 100

export interface ProficiencyOption {
  /** '' for "Not specified", else the level as text: '1' to '5'. */
  value: string
  label: string
}

type Words = Record<number, string> | null | undefined

/** The word of one level: the organisation's, or the default when it has none (never empty). */
function wordOf(names: Words, level: number): string {
  const own = names ? String(names[level] ?? '').trim() : ''

  return own || DEFAULT_LEVEL_NAMES[level]
}

/** "Not specified" and the five levels, lowest first, each as "Word — what it means". */
export function proficiencyOptions(names: Words): ProficiencyOption[] {
  return [
    { value: '', label: 'Not specified' },
    ...ENGINE_LEVELS.map((level) => ({ value: String(level), label: `${wordOf(names, level)} — ${LEVEL_MEANINGS[level]}` })),
  ]
}

/**
 * The text the generator is given for a choice: the organisation's word for the chosen level, cut to what the server takes. Undefined when nothing is chosen (or the choice is not one
 * of the five levels), so the request leaves the field out as it always did.
 */
export function proficiencyToSend(names: Words, chosen: string): string | undefined {
  const level = Number(chosen)
  if (chosen.trim() === '' || !Number.isInteger(level) || !ENGINE_LEVELS.some((known) => known === level)) return undefined

  return Array.from(wordOf(names, level)).slice(0, PROFICIENCY_MAX_LENGTH).join('')
}
