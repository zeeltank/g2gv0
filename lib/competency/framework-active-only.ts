/**
 * ONLY AN ACTIVE FRAMEWORK CAN BE USED FOR A ROLE (P1, 7 Dec 2026; owner decision 4 - it replaces FO9's "a draft can be adopted too").
 *
 * The back end refuses a draft, an archived or a status-less framework with a plain sentence (FrameworkController::adoptPreview and ::adopt), and its preview then carries no table, so the dialog
 * already says why. This is the screen's half: "Use for a role" is drawn only beside an ACTIVE framework, and beside any other it says what to do instead, in the same words as the server.
 * A framework's status is `draft`, `active` or `archived`; anything else (including nothing) is not active.
 */
export interface AdoptionOffer {
  /** Draw the "Use for a role" action. */
  offered: boolean
  /** Why it is not drawn, in one sentence, or null when it is. */
  reason: string | null
}

export function adoptionOfferFor(status: string | null | undefined): AdoptionOffer {
  switch (String(status ?? '').trim().toLowerCase()) {
    case 'active':
      return { offered: true, reason: null }
    case 'draft':
      return { offered: false, reason: 'This framework is still a draft, so no role can use it yet. Set its status to active first.' }
    case 'archived':
      return { offered: false, reason: 'This framework is archived, so no role can use it. Set its status to active first.' }
    default:
      return { offered: false, reason: 'This framework has no status set, so no role can use it. Set its status to active first.' }
  }
}
