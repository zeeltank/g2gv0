'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { ProductFilterOption } from '@/services/signal-review/signal-types'
import type { ClassifiedContextDetails, ClassifyContextBody, Opportunity } from '@/services/signals/opportunities'

const CUSTOMER_LABEL: Record<string, string> = { b2b: 'B2B Customer Acquisition', b2c: 'B2B Partner Acquisition', b2g: 'B2G - Government' }

/**
 * What a card needs to classify a signal that has no Market Context. The list that owns the cards builds it (it knows the organisation's session and
 * its products), so the card stays a plain component. A change is handed back as the signal's new version.
 */
export interface ContextClassifier {
  products: readonly ProductFilterOption[]
  /** Describes the context that would be saved, and saves nothing. */
  preview(id: number, body: ClassifyContextBody): Promise<ClassifiedContextDetails>
  /** Saves it. Only an unassigned signal can be classified; the server refuses anything else. */
  save(id: number, body: ClassifyContextBody): Promise<Opportunity>
}

const placeLabel = (r: { country: string; state?: string | null; city?: string | null }) => [r.city, r.state, r.country].filter(Boolean).join(', ')

/** The Market Context as words: "B2B Customer Acquisition · Scholar K-12 · India, Maharashtra". */
export function contextSummary(o: Opportunity, products: readonly ProductFilterOption[] = []): string | null {
  const c = o.context
  if (!c || c.status !== 'assigned') return null
  const product = c.product_key ? (products.find((p) => p.value === c.product_key)?.label ?? c.product_key) : 'All Products'
  const regions = c.regions && c.regions.length > 0 ? c.regions.map(placeLabel).join(' / ') : 'All Regions'
  return [CUSTOMER_LABEL[c.customer_model ?? ''] ?? c.customer_model, product, regions].filter(Boolean).join(' · ')
}

/**
 * Source and Market Context of one signal, side by side and kept apart: the source (where it came from) and the context (which market it was found for),
 * or "Unassigned" when it has none. An unassigned signal is never drawn as assigned.
 */
export function SourceAndContextBadges({ o, products }: { o: Opportunity; products?: readonly ProductFilterOption[] }) {
  const summary = contextSummary(o, products)
  const unassigned = o.context?.status === 'unassigned'
  return (
    <>
      {o.source_label && (
        <Badge variant="outline" className="border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300" title={o.source_ref ? `Original reference: ${o.source_ref}` : 'Where this signal came from'} data-testid="card-source">
          {o.source_label}
        </Badge>
      )}
      {summary && (
        <Badge variant="outline" className="max-w-full truncate border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" title={`Market Context: ${summary}`} data-testid="card-context">
          {summary}
        </Badge>
      )}
      {unassigned && (
        <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300" title="No Market Context yet. Assign one to see it under a market." data-testid="card-context">
          Unassigned · Needs classification
        </Badge>
      )}
      {o.possible_duplicate_of ? (
        <Badge variant="outline" className="border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300" title={`Looks like signal #${o.possible_duplicate_of}, but there was not enough evidence to merge them.`} data-testid="card-possible-duplicate">
          Needs review · possible duplicate
        </Badge>
      ) : null}
    </>
  )
}

const refusalText = (e: unknown): string => {
  const x = e as { message?: string; errors?: Record<string, string[]>; status?: number }
  const first = x?.errors ? Object.values(x.errors).flat()[0] : null
  if (x?.status === 403) return 'You are not allowed to classify signals.'
  if (x?.status === 409) return 'This signal already has a Market Context.'
  return first || x?.message || 'The context could not be saved.'
}

/** The "Assign Market Context" action of an unassigned signal: pick, review the details, then confirm. Nothing is assigned by looking. */
export function ClassifyContextAction({ o, classifier, onChanged }: { o: Opportunity; classifier: ContextClassifier; onChanged: (next: Opportunity) => void }) {
  const [open, setOpen] = useState(false)
  const [model, setModel] = useState<'' | 'b2b' | 'b2c' | 'b2g'>('')
  const [product, setProduct] = useState('')
  const [country, setCountry] = useState('')
  const [state, setState] = useState('')
  const [details, setDetails] = useState<ClassifiedContextDetails | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (o.context?.status !== 'unassigned') return null

  const body = (): ClassifyContextBody | null => {
    if (model === '') return null
    return {
      customer_model: model,
      ...(product ? { product } : {}),
      ...(country.trim() ? { regions: [{ country: country.trim(), ...(state.trim() ? { state: state.trim() } : {}) }] } : {}),
    }
  }
  const reset = () => { setDetails(null); setError(null) }
  const close = () => { if (!busy) { setOpen(false); reset() } }

  const review = async () => {
    const b = body()
    if (!b) { setError('Choose a customer type.'); return }
    setBusy(true); setError(null)
    try { setDetails(await classifier.preview(o.id, b)) } catch (e) { setError(refusalText(e)) } finally { setBusy(false) }
  }
  const confirm = async () => {
    const b = body()
    if (!b) return
    setBusy(true); setError(null)
    try {
      const next = await classifier.save(o.id, b)
      setOpen(false); reset()
      onChanged(next)
    } catch (e) { setError(refusalText(e)) } finally { setBusy(false) }
  }

  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)} data-testid="classify-context">Assign Market Context</Button>
      <Dialog open={open} onOpenChange={(next) => { if (!next) close() }}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Assign a Market Context</DialogTitle>
            <DialogDescription>
              {o.company_name} · {o.source_label ?? 'source not recorded'}. The source and its evidence are not changed. Who assigned it, and when, is kept.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor={`ctx-model-${o.id}`} required>Customer type</Label>
              <select id={`ctx-model-${o.id}`} value={model} disabled={busy || details !== null} onChange={(e) => { setModel(e.target.value as typeof model); reset() }}
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
                <option value="">Choose…</option>
                <option value="b2b">{CUSTOMER_LABEL.b2b}</option>
                <option value="b2c">{CUSTOMER_LABEL.b2c}</option>
                <option value="b2g">{CUSTOMER_LABEL.b2g}</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`ctx-product-${o.id}`}>Product</Label>
              <select id={`ctx-product-${o.id}`} value={product} disabled={busy || details !== null} onChange={(e) => { setProduct(e.target.value); reset() }}
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
                <option value="">All Products</option>
                {classifier.products.filter((p) => p.value !== 'all' && p.value !== 'unassigned').map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              </select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={`ctx-country-${o.id}`}>Country (optional)</Label>
                <Input id={`ctx-country-${o.id}`} value={country} maxLength={80} disabled={busy || details !== null} onChange={(e) => { setCountry(e.target.value); reset() }} placeholder="All regions" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`ctx-state-${o.id}`}>State / region (optional)</Label>
                <Input id={`ctx-state-${o.id}`} value={state} maxLength={80} disabled={busy || details !== null || country.trim() === ''} onChange={(e) => { setState(e.target.value); reset() }} />
              </div>
            </div>

            {details && (
              <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm" data-testid="classify-preview">
                <p className="font-medium">This is what will be saved</p>
                <ul className="mt-1 space-y-0.5 text-muted-foreground">
                  <li>Customer type: {CUSTOMER_LABEL[details.customer_model] ?? details.customer_model}</li>
                  <li>Product: {details.product_label}</li>
                  <li>Region: {details.regions && details.regions.length > 0 ? details.regions.map(placeLabel).join(' / ') : 'All Regions'}</li>
                </ul>
              </div>
            )}
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={close} disabled={busy}>Cancel</Button>
            {details === null
              ? <Button type="button" onClick={() => void review()} disabled={busy || model === ''}>{busy && <Loader2 className="mr-2 size-4 animate-spin" />}Review</Button>
              : (
                <>
                  <Button type="button" variant="outline" onClick={reset} disabled={busy}>Change</Button>
                  <Button type="button" onClick={() => void confirm()} disabled={busy}>{busy && <Loader2 className="mr-2 size-4 animate-spin" />}Confirm and save</Button>
                </>
              )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
