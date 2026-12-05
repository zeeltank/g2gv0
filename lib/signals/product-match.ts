import type { MatchedOffer, Opportunity } from '@/services/signals/opportunities'
import type { ProductFilterOption } from '@/services/signal-review/signal-types'

/**
 * What a saved signal says about the product and offer it relates to, read only from the signal's own stored fields. The product_key is the
 * primary relationship; an older record with no product_key falls back to its business_fit. A signal that names no product has no relationship:
 * nothing is filled in for it.
 */
export type ProductMatchBasis = 'product_key' | 'business_fit' | 'none'

export interface ProductMatchView {
  basis: ProductMatchBasis
  productKey: string | null
  productName: string | null
  offerId: string | null
  offerName: string | null
  matches: { offerId: string; name: string; score: number | null; reason: string | null; needCodes: string[]; status: string | null }[]
  /** Every reason the data gives, in plain words. Empty when there is none. */
  reasons: string[]
}

type Source = Pick<Opportunity, 'product_key' | 'product_match_basis' | 'business_fit' | 'offer_id' | 'relevant_offer_id' | 'relevant_offer_name' | 'matched_offers' | 'product_master_name'> & {
  product_name?: string | null
  product_fit?: unknown
}

const clean = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)

export function productMatchOf(o: Source, products?: readonly ProductFilterOption[] | null): ProductMatchView {
  const key = clean(o.product_key)
  const fit = clean(o.business_fit)
  const catalogFit = fit && fit !== 'multiple' ? (products ?? []).find((p) => p.business_fit === fit) : undefined
  // Prefer the server's own statement of the basis; an older payload without it is read from the fields the same way the server does.
  const basis: ProductMatchBasis = o.product_match_basis ?? (key ? 'product_key' : catalogFit ? 'business_fit' : 'none')
  const productKey = basis === 'none' ? null : key ?? catalogFit?.value ?? null
  const label = productKey ? (products ?? []).find((p) => p.value === productKey)?.label ?? null : null
  const productName = basis === 'none' ? null : label ?? clean(o.product_master_name) ?? clean(o.product_name) ?? productKey

  const offers: MatchedOffer[] = Array.isArray(o.matched_offers) ? o.matched_offers.filter((m) => m && typeof m === 'object') : []
  const matches = offers.map((m) => ({
    offerId: m.offer_id, name: clean(m.offer_name) ?? m.offer_id, score: typeof m.match_score === 'number' ? m.match_score : null,
    reason: clean(m.rationale), needCodes: Array.isArray(m.matched_need_codes) ? m.matched_need_codes : [], status: clean(m.match_status),
  }))
  const offerId = clean(o.offer_id) ?? clean(o.relevant_offer_id)
  const offerName = clean(o.relevant_offer_name) ?? (offerId ? matches.find((m) => m.offerId === offerId)?.name ?? null : null)

  const reasons: string[] = []
  if (basis === 'product_key') reasons.push('The signal was saved for this product.')
  if (basis === 'business_fit') reasons.push('An older record: it carries no product of its own, so it is related through the business fit it was filed under.')
  for (const m of matches) {
    if (m.reason) reasons.push(`${m.name}: ${m.reason}`)
    if (m.needCodes.length > 0) reasons.push(`${m.name} solves the need${m.needCodes.length === 1 ? '' : 's'} ${m.needCodes.join(', ')}.`)
  }
  return { basis, productKey, productName, offerId, offerName, matches, reasons }
}

/** True when there is anything to say. */
export const hasProductMatch = (v: ProductMatchView): boolean => v.basis !== 'none' || v.offerName !== null || v.matches.length > 0
