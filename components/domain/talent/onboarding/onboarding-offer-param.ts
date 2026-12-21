/**
 * The `?offerId=` handoff from Recruitment to Onboarding, as pure functions.
 *
 * Recruitment sends a person here with `?offerId=<id>` so the "Start onboarding
 * from an accepted offer" dialog opens already pointing at that offer. The id is
 * a one-shot instruction, not state: left in the URL it re-selected a stale offer
 * every time the dialog was opened again, and after a successful create the
 * dialog was left with a placeholder in the select but an enabled button.
 *
 * So: read it once, remember it, and take it out of the address bar.
 */

import type { OfferOption } from '@/services/talent/onboarding'

export const OFFER_ID_PARAM = 'offerId'

export interface OfferParamStep {
  /** The offer id to open the dialog on, or null when there is nothing new to consume. */
  offerId: string | null
  /** The id remembered as already handled; pass it back in on the next call. */
  consumed: string | null
}

/**
 * Given what the URL carries now and what was handled before, say what to do.
 * The same id is never returned twice in a row; a DIFFERENT id (a second
 * handoff in the same visit) is returned once as well.
 */
export function consumeOfferParam(current: string | null | undefined, consumed: string | null): OfferParamStep {
  const value = (current ?? '').trim()
  if (!value || value === consumed) return { offerId: null, consumed }
  return { offerId: value, consumed: value }
}

/** The address to replace the current one with: same path and query, minus `offerId`. */
export function withoutOfferParam(pathname: string, search: URLSearchParams | string): string {
  const query = new URLSearchParams(typeof search === 'string' ? search : search.toString())
  query.delete(OFFER_ID_PARAM)
  const rest = query.toString()
  return rest ? `${pathname}?${rest}` : pathname
}

/** The id to preselect: only when it is genuinely one of the offers still waiting. */
export function preselectableOffer(offerId: string | null | undefined, offers: OfferOption[]): string {
  if (!offerId) return ''
  return offers.some((offer) => offer.value === offerId) ? offerId : ''
}
