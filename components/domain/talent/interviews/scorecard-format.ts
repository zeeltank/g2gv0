import type { MyScorecard, RecommendationValue, ScaleWord } from '@/types/my-interviews'

/**
 * The words of the interview scorecard (Talent interviewer programme, wave 2, 26 Dec 2026), kept out of the screens so each can be read and tested on its own.
 *
 * Plain English, sentence case. The rating words are the ORGANISATION's own five levels (they arrive with the form); the overall recommendation is one of four labelled choices; a state is
 * always said in words, never by colour alone.
 */

/** The four overall recommendations, in the order they are offered, with the words the server prints. */
export const RECOMMENDATION_WORDS: Record<RecommendationValue, string> = {
  strong_no: 'Strong no',
  no: 'No',
  yes: 'Yes',
  strong_yes: 'Strong yes',
}

export const RECOMMENDATION_ORDER: readonly RecommendationValue[] = ['strong_no', 'no', 'yes', 'strong_yes']

/** What a recommendation is called; the stored word for one this screen does not know (an older row), and "Not given" for none. */
export function recommendationWords(value: string | null | undefined, label?: string | null): string {
  if (label) return label
  if (!value) return 'Not given'
  return RECOMMENDATION_WORDS[value as RecommendationValue] ?? value
}

/** "Awareness" for level 1 and so on, in the organisation's words; "Level 3" when the scale does not carry it. */
export function levelWords(level: number | null | undefined, scale: ScaleWord[]): string {
  if (level === null || level === undefined) return 'Not assessed'
  return scale.find((entry) => entry.level === level)?.word ?? `Level ${level}`
}

/** "3. Applied Expertise": what the rating box offers for a level. */
export function levelOption(level: number, scale: ScaleWord[]): string {
  return `${level}. ${levelWords(level, scale)}`
}

/** What a person's feedback state is called on a screen. */
export function feedbackStateWords(state: string | null | undefined, overdue = false): string {
  if (overdue) return 'Overdue'
  switch (state) {
    case 'submitted':
      return 'Submitted'
    case 'did_not_attend':
      return 'Did not attend'
    case 'waived':
      return 'Not asked'
    case 'removed':
      return 'Off the panel'
    default:
      return 'Not submitted'
  }
}

/** Why the form cannot be filled in right now, as a sentence: the server's own when it sends one. */
export function unavailableSentence(scorecard: Pick<MyScorecard, 'reason' | 'message'>): string {
  if (scorecard.message) return scorecard.message
  switch (scorecard.reason) {
    case 'not_started':
      return 'The scorecard opens when the interview starts.'
    case 'cancelled':
      return 'This interview was cancelled, so there is nothing to rate.'
    case 'did_not_attend':
      return 'You said you did not attend this interview.'
    case 'waived':
      return 'HR has excused you from giving feedback on this interview.'
    case 'locked':
      return 'This scorecard is locked. Ask HR to send it back if it needs to change.'
    case 'not_ready':
      return 'Scorecards are not available on this server yet.'
    default:
      return 'The scorecard is not open right now.'
  }
}

/** "2 of 3 interviewers have submitted." The count the person sees before their own scorecard is in: no names, no scores. */
export function othersCountWords(submitted: number, total: number): string {
  if (total <= 0) return 'No other interviewer has been asked for a scorecard yet.'
  const noun = total === 1 ? 'interviewer has' : 'interviewers have'
  return `${submitted} of ${total} ${noun} submitted.`
}
