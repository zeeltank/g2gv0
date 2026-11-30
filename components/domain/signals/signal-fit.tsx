'use client'

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { fitScoreModel, type FitModel, type FitScoreSignal, type OfferView, type ScoreModel } from '@/lib/signals/fit-score'
import type { ProductFilterOption } from '@/services/signal-review/signal-types'
import { Fact, SignalProductChip } from './signal-parts'

const HEADING = 'text-xs font-semibold uppercase tracking-wide text-muted-foreground'
const NOT_RECORDED = <span className="text-muted-foreground">Not recorded</span>

function FitParts({ fit, hideEmpty }: { fit: FitModel; hideEmpty: boolean }) {
  if (fit.parts.length === 0) return hideEmpty ? null : <p className="text-sm text-muted-foreground">The parts of this fit were not recorded.</p>
  return (
    <ul className="space-y-2.5 text-sm" aria-label="The parts of the fit">
      {fit.parts.map((part) => (
        <li key={part.key} className="space-y-1">
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-medium">{part.label}</span>
            <span className="tabular-nums">{part.score} of {part.max}</span>
          </div>
          {part.max > 0 && (
            <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-muted">
              <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, (part.score / part.max) * 100))}%` }} />
            </span>
          )}
          {part.why && <p className="text-muted-foreground">{part.why}</p>}
        </li>
      ))}
    </ul>
  )
}

function ScoreParts({ score, hideEmpty }: { score: ScoreModel; hideEmpty: boolean }) {
  const shown = hideEmpty ? score.parts.filter((part) => part.value !== null) : score.parts
  return (
    <div className="space-y-2">
      <p className="text-sm"><span className="text-2xl font-semibold tabular-nums">{score.total}</span> <span className="text-muted-foreground">total score</span></p>
      {shown.length > 0 && <ul className="divide-y divide-border rounded-lg border border-border text-sm" aria-label="The parts of the score">
        {shown.map((part) => (
          <li key={part.key} className="flex items-baseline justify-between gap-3 px-3 py-1.5">
            <span>{part.label}</span>
            {part.value === null ? NOT_RECORDED : <span className="font-medium tabular-nums">{part.value}</span>}
          </li>
        ))}
      </ul>}
      {!hideEmpty && score.recorded === 0 && <p className="text-sm text-muted-foreground">Only the total was recorded; the parts it is made of were not.</p>}
      {!hideEmpty && score.recorded > 0 && score.recorded < score.parts.length && <p className="text-sm text-muted-foreground">The parts marked “Not recorded” were not stored with this signal.</p>}
    </div>
  )
}

function OfferItem({ offer, hideEmpty }: { offer: OfferView; hideEmpty: boolean }) {
  return (
    <li className="space-y-1 rounded-lg border border-border p-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <span className="font-medium">{offer.name}</span>
        {(!hideEmpty || offer.score !== null) && <span className="tabular-nums text-muted-foreground">{offer.score === null ? 'Match score not recorded' : `Match score ${offer.score}`}</span>}
      </div>
      {offer.category && <p className="text-muted-foreground">{offer.category}</p>}
      {(!hideEmpty || offer.rationale) && <p className={cn(!offer.rationale && 'text-muted-foreground')}>{offer.rationale ?? 'No reason was stored for this match.'}</p>}
      {offer.needCodes.length > 0 && <p className="text-muted-foreground">Shared needs: {offer.needCodes.join(', ')}</p>}
    </li>
  )
}

/** Whether the signal records anything at all for fit, score, needs or offers (the expanded card hides the whole block when it does not). */
export function hasFitScoreContent(signal: FitScoreSignal, products?: readonly ProductFilterOption[]): boolean {
  const m = fitScoreModel(signal, products)
  return Boolean(m.product || m.offerName || m.businessFit || m.fit || m.claim || m.confidence || m.score || m.reasoning || m.needCodes.length > 0 || m.offers.length > 0)
}

/**
 * "Fit and score": why this signal fits the product and how it scored. Every line comes from a field the API sends; a part the server did not record says
 * so, and no strength word is invented (the band shown is the server's own). It sits in the Signal Review drawer's "Fit and score" tab and in the
 * "Evidence and details" of a Company Opportunities card. `idPrefix` makes the headings' ids unique where several of these are on one page (one per card).
 * `hideEmpty` (the expanded signal card only) leaves out every part, line and sentence that has nothing recorded, and a sub-block with nothing at all.
 */
export function SignalFitScore({ signal, products, idPrefix = 'sr', hideEmpty = false }: { signal: FitScoreSignal; products?: readonly ProductFilterOption[]; idPrefix?: string; hideEmpty?: boolean }) {
  const m = fitScoreModel(signal, products)
  const miss = (node: ReactNode) => (hideEmpty ? null : node)
  const hasFitBlock = !hideEmpty || Boolean(m.product || m.offerName || m.businessFit || m.fit || m.claim || m.confidence)
  const hasScoreBlock = !hideEmpty || Boolean(m.score || m.reasoning)
  const hasNeedsBlock = !hideEmpty || m.needCodes.length > 0 || m.offers.length > 0

  return (
    <div className="space-y-5">
      {hasFitBlock && (
      <section aria-labelledby={`${idPrefix}-fit-heading`} className="space-y-2">
        <h3 id={`${idPrefix}-fit-heading`} className={HEADING}>Fit with the product</h3>
        <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
          {(!hideEmpty || m.product || m.offerName) && (
            <Fact label="Product">
              {m.product || !hideEmpty ? <SignalProductChip name={m.product} /> : null}
              {m.offerName && <span className="ml-2 text-muted-foreground">matched offer: {m.offerName}</span>}
            </Fact>
          )}
          {(!hideEmpty || m.businessFit) && <Fact label="Business fit">{m.businessFit ?? NOT_RECORDED}</Fact>}
          {(!hideEmpty || m.fit) && (
            <Fact label="Fit total">
              {m.fit
                ? (
                  <span>
                    <span className="font-medium tabular-nums">{m.fit.total}{m.fit.max !== null ? ` of ${m.fit.max}` : ''}</span>
                    {m.fit.band && <span className="ml-2 text-muted-foreground">band: {m.fit.band}</span>}
                  </span>
                )
                : NOT_RECORDED}
            </Fact>
          )}
          {(!hideEmpty || m.claim) && <Fact label="How sure">{m.claim ?? NOT_RECORDED}</Fact>}
          {(!hideEmpty || m.confidence) && <Fact label="Confidence">{m.confidence ?? NOT_RECORDED}</Fact>}
        </dl>
        {m.fit ? <FitParts fit={m.fit} hideEmpty={hideEmpty} /> : miss(<p className="text-sm text-muted-foreground">No fit assessment was recorded for this signal.</p>)}
      </section>
      )}

      {hasScoreBlock && (
      <section aria-labelledby={`${idPrefix}-score-heading`} className="space-y-2">
        <h3 id={`${idPrefix}-score-heading`} className={HEADING}>Score</h3>
        {m.score ? <ScoreParts score={m.score} hideEmpty={hideEmpty} /> : miss(<p className="text-sm text-muted-foreground">This signal was not scored.</p>)}
        {(!hideEmpty || m.reasoning) && <p className={cn('text-sm', !m.reasoning && 'text-muted-foreground')}>{m.reasoning ?? 'No reasoning was recorded for the score.'}</p>}
      </section>
      )}

      {hasNeedsBlock && (
      <section aria-labelledby={`${idPrefix}-needs-heading`} className="space-y-2">
        <h3 id={`${idPrefix}-needs-heading`} className={HEADING}>Needs and matched offers</h3>
        {(!hideEmpty || m.needCodes.length > 0) && (
          <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
            <Fact label="Need codes">{m.needCodes.length > 0 ? m.needCodes.join(', ') : NOT_RECORDED}</Fact>
          </dl>
        )}
        {m.offers.length > 0
          ? <ul className="space-y-2" aria-label="Matched offers">{m.offers.map((offer) => <OfferItem key={offer.key} offer={offer} hideEmpty={hideEmpty} />)}</ul>
          : miss(<p className="text-sm text-muted-foreground">No product offer was matched to this signal.</p>)}
      </section>
      )}
    </div>
  )
}
