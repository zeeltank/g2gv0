/**
 * "Awaiting assessment" — what a learner sees after finishing the lessons of a course that has no valid assessment yet (Track EV-B, 7 Dec 2026).
 *
 * The server (Track EV-A) answers `awaiting_assessment` / `awaiting_since` / `certificate_blocked_reason` on the course payload and on the progress save. The learner's
 * progress is kept; nothing is issued; the Claim button must not be offered, or it would come back 422. Every field is optional: an older server sends none of them and the
 * screen then behaves exactly as it did.
 */

export const AWAITING_BADGE_TEXT = 'Awaiting assessment'

export interface AwaitingFields {
  awaiting_assessment?: boolean | null
  awaiting_since?: string | null
  certificate_blocked_reason?: string | null
}

export function isAwaitingAssessment(detail: AwaitingFields | null | undefined): boolean {
  return detail?.awaiting_assessment === true
}

/** The sentence under the banner: the server's own words when it sent them. */
export function awaitingSentence(detail: AwaitingFields | null | undefined): string {
  const said = (detail?.certificate_blocked_reason ?? '').trim()
  if (said) return said
  return 'You have finished the lessons. The assessment for this course is not ready yet; we will tell you when it is. Your progress is saved.'
}

/**
 * Should the "Claim certificate" / "Download certificate" action be offered?
 * A certificate already held is always downloadable. Otherwise it is offered once the lessons are done and the server says a certificate is available — and never while the
 * learner is awaiting an assessment.
 */
export function canOfferCertificate(input: { hasCertificate: boolean; courseComplete: boolean; certificateAvailable: boolean; awaiting: boolean }): boolean {
  if (input.hasCertificate) return true
  if (input.awaiting) return false
  return input.courseComplete || input.certificateAvailable
}
