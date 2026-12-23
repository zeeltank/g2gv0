/**
 * Master setup: the server's sentences, set next to each other. Pure.
 *
 * The server writes every sentence ("Everyone gets 21 days on 1 April each year.") and its short part ("21 days a year"). History and the preview never write their own: they
 * only say which of those sentences changed, so the list row, the preview, the save bar and history all read in one grammar.
 */

import type { PolicySentence } from '@/types/master-setup'

export interface SentenceChange {
  key: string
  label: string
  /** The short part before, or null when the sentence is new. */
  before: string | null
  /** The short part after, or null when the sentence is gone. */
  after: string | null
}

/** What differs between two lists of sentences, in the order of the newer list and then the ones that went away. */
export function changedSentences(previous: readonly PolicySentence[] | null | undefined, next: readonly PolicySentence[]): SentenceChange[] {
  const before = new Map((previous ?? []).map((sentence) => [sentence.key, sentence]))
  const changes: SentenceChange[] = []

  for (const sentence of next) {
    const old = before.get(sentence.key)
    if (!old) changes.push({ key: sentence.key, label: sentence.label, before: null, after: sentence.short })
    else if (old.short !== sentence.short) changes.push({ key: sentence.key, label: sentence.label, before: old.short, after: sentence.short })
    before.delete(sentence.key)
  }

  for (const gone of before.values()) changes.push({ key: gone.key, label: gone.label, before: gone.short, after: null })

  return changes
}

/** The sentence lines to show first and the count of the rest: a long list is cut, not hidden. */
export function firstSentences<T>(items: readonly T[], limit: number): { shown: T[]; rest: number } {
  return { shown: items.slice(0, limit), rest: Math.max(0, items.length - limit) }
}
