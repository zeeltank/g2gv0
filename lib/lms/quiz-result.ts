export type QuizRatingSummary = {
  ratings_proposed: number
  ratings_applied: number
  ratings_pending?: number
}

/** Only proposal rows still marked pending need a person's review. */
export function pendingRatingCount(result: QuizRatingSummary): number {
  if (typeof result.ratings_pending === 'number') return Math.max(0, result.ratings_pending)
  return Math.max(0, result.ratings_proposed - result.ratings_applied)
}
