'use client'

import { Badge } from '@/components/ui/badge'
import { hasProductMatch, productMatchOf, type ProductMatchView } from '@/lib/signals/product-match'
import type { Opportunity } from '@/services/signals/opportunities'
import type { ProductFilterOption } from '@/services/signal-review/signal-types'

const BASIS_WORDS = { product_key: 'Product', business_fit: 'Business fit (older record)', none: 'Not matched' } as const

/**
 * The expandable "Product match" of a signal: the product, the offer, how the relationship is known (the signal's product_key, or the older business_fit) and
 * the reasons. A signal that names no product says so plainly; no match is ever filled in for it.
 */
export function ProductMatchPanel({ o, products }: { o: Opportunity; products?: readonly ProductFilterOption[] }) {
  const v = productMatchOf(o, products)
  return (
    <details className="group rounded-lg border border-border/60 px-3 py-2 text-xs" data-testid="product-match">
      <summary className="cursor-pointer font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Product match</summary>
      {!hasProductMatch(v) ? (
        <p className="mt-2 text-muted-foreground" data-testid="product-match-none">This signal is not matched to a product yet. It names no product and no offer.</p>
      ) : (
        <div className="mt-2 space-y-1.5">
          <dl className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
            <div className="contents"><dt className="font-medium text-foreground">Product</dt><dd className="text-muted-foreground" data-testid="product-match-product">{v.productName ?? 'Not stated'}</dd></div>
            <div className="contents"><dt className="font-medium text-foreground">Offer</dt><dd className="text-muted-foreground" data-testid="product-match-offer">{v.offerName ?? v.offerId ?? 'No offer matched'}</dd></div>
            <div className="contents"><dt className="font-medium text-foreground">Matched by</dt><dd className="text-muted-foreground" data-testid="product-match-basis">{BASIS_WORDS[v.basis]}</dd></div>
          </dl>
          {v.reasons.length > 0 ? (
            <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground" data-testid="product-match-reasons">{v.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
          ) : <p className="text-muted-foreground">No reason was stored.</p>}
        </div>
      )}
    </details>
  )
}

/** One small line for a saved-signal card: the product and, when stored, the offer and the first reason. Renders nothing when the signal names no product. */
export function ProductMatchBadge({ o, products }: { o: Opportunity; products?: readonly ProductFilterOption[] }) {
  const v: ProductMatchView = productMatchOf(o, products)
  if (!hasProductMatch(v)) return null
  const reason = v.matches.find((m) => m.reason)?.reason ?? null
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground" data-testid="product-match-badge">
      {v.productName && <Badge variant="outline" className="text-[10px]">{v.productName}</Badge>}
      {(v.offerName ?? v.offerId) && <span>Offer: <strong className="text-foreground">{v.offerName ?? v.offerId}</strong></span>}
      {v.basis === 'business_fit' && <span>(older record, matched by business fit)</span>}
      {reason && <span className="line-clamp-2">· {reason}</span>}
    </div>
  )
}
