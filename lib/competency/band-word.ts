/**
 * THE WORD OF A TEST-RESULT BAND (Master Setup slice 2 of the Capability scale, D18 and D33, 23 Dec 2026).
 *
 * The server words each band of a test result as "Word - meaning" ("Strategic Leadership - near-complete mastery"): the word is what the organisation calls the level (its own word
 * where it reworded the level on the Levels screen, the default set otherwise) and the meaning is the band's own. The meaning never contains " - ", but the organisation's word may
 * ("Level 4 - Senior"), so the word is everything before the LAST " - ", not before the first. A label with no separator is the word itself.
 *
 * Pure, so the rule is tested without mounting the console.
 */
export function bandWord(label: string | null | undefined): string {
  const text = (label ?? '').trim()
  const at = text.lastIndexOf(' - ')

  return at < 0 ? text : text.slice(0, at).trim()
}
