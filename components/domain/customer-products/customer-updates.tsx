'use client'

/**
 * What the team tells the customer, for the whole account or about one product. A draft is only ours; a published one is in the portal, and an edit of it is
 * seen at once.
 */

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/ui/error-state'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field, NativeSelect, useConfirm } from '@/components/shared/scaffolds'
import { SectionCard } from '@/components/shared/business/shared'
import { errorMessage, isForbidden, productLabel, shownDay } from '@/lib/customer-products/format'
import { customerProductsService } from '@/services/crm/customer-products'
import type { LaravelContext } from '@/lib/laravel-context'
import type { CustomerProduct, CustomerUpdate } from '@/types/customer-products'
import { Chip, ListSkeleton, NoRight, Notice, type NoticeValue } from './states'

type Loaded =
  | { phase: 'loading' }
  | { phase: 'ready'; updates: CustomerUpdate[] }
  | { phase: 'forbidden' }
  | { phase: 'error'; message: string }

export function CustomerUpdates({ context, organizationId, products, canEdit, reloadKey = 0 }: {
  context: LaravelContext
  organizationId: string
  products: CustomerProduct[]
  canEdit: boolean
  /** Changes when something else published an update (a new expected date), so the list is read again. */
  reloadKey?: number
}) {
  const [state, setState] = useState<Loaded>({ phase: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [notice, setNotice] = useState<NoticeValue | null>(null)
  const [composing, setComposing] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const { confirm, confirmDialog } = useConfirm()

  useEffect(() => {
    let current = true
    customerProductsService.updates(context, organizationId)
      .then((response) => { if (current) setState({ phase: 'ready', updates: response.data }) })
      .catch((error: unknown) => {
        if (current) setState(isForbidden(error) ? { phase: 'forbidden' } : { phase: 'error', message: errorMessage(error, 'The updates could not be loaded.') })
      })
    return () => { current = false }
  }, [context, organizationId, attempt, reloadKey])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])

  const about = (update: CustomerUpdate) => {
    if (!update.customerProductId) return 'The whole account'
    const product = products.find((row) => row.id === update.customerProductId)
    return product ? productLabel(product.productName) : 'A product that was removed'
  }

  const act = async (id: string, run: () => Promise<{ message: string }>, fallback: string) => {
    setBusyId(id)
    try {
      const response = await run()
      setNotice({ tone: 'success', text: response.message || 'Saved.' })
      reload()
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error, fallback) })
    } finally {
      setBusyId(null)
    }
  }

  const remove = async (update: CustomerUpdate) => {
    const agreed = await confirm({
      title: 'Delete this update?',
      description: update.publishedAt ? `“${update.title}” leaves the customer’s portal.` : `The draft “${update.title}” is deleted.`,
      confirmLabel: 'Delete update',
    })
    if (agreed) await act(update.id, () => customerProductsService.removeUpdate(context, update.id), 'The update could not be deleted.')
  }

  return (
    <SectionCard
      title="Updates to the customer"
      actions={canEdit && !composing && state.phase === 'ready' ? <Button size="sm" variant="outline" onClick={() => { setComposing(true); setEditingId(null) }}><Plus className="mr-1 size-4" aria-hidden="true" />New update</Button> : undefined}
    >
      <div className="space-y-3">
        <Notice notice={notice} />
        {composing && (
          <UpdateForm
            context={context}
            organizationId={organizationId}
            products={products}
            onDone={(message) => { setComposing(false); setNotice({ tone: 'success', text: message }); reload() }}
            onCancel={() => setComposing(false)}
          />
        )}
        {state.phase === 'loading' && <ListSkeleton label="Loading updates" rows={2} />}
        {state.phase === 'forbidden' && <NoRight title="You cannot see the updates" body="Your role does not include View on Organizations." />}
        {state.phase === 'error' && <ErrorState title="Updates not loaded" description={state.message} retry={() => { setState({ phase: 'loading' }); reload() }} />}
        {state.phase === 'ready' && state.updates.length === 0 && !composing && (
          <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No updates yet. A published update appears in the customer’s portal.</p>
        )}
        {state.phase === 'ready' && state.updates.length > 0 && (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {state.updates.map((update) => (
              <li key={update.id} data-update={update.id} className="px-3 py-3">
                {editingId === update.id ? (
                  <UpdateForm
                    context={context}
                    organizationId={organizationId}
                    products={products}
                    update={update}
                    onDone={(message) => { setEditingId(null); setNotice({ tone: 'success', text: message }); reload() }}
                    onCancel={() => setEditingId(null)}
                  />
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="min-w-0 break-words text-sm font-semibold text-foreground">{update.title}</p>
                      {update.publishedAt ? <Chip tone="positive">Published {shownDay(update.publishedAt)}</Chip> : <Chip tone="muted">Draft</Chip>}
                      {update.kind === 'date_change' && <Chip tone="info">New date</Chip>}
                    </div>
                    <p className="text-xs text-muted-foreground">{about(update)}{update.authorName ? ` · ${update.authorName}` : ''}</p>
                    <p className="whitespace-pre-line break-words text-sm text-foreground">{update.body}</p>
                    {canEdit && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {update.publishedAt ? (
                          <Button size="sm" variant="outline" disabled={busyId === update.id} onClick={() => void act(update.id, () => customerProductsService.updateUpdate(context, update.id, { publish: false }), 'The update could not be withdrawn.')}>Withdraw</Button>
                        ) : (
                          <Button size="sm" disabled={busyId === update.id} onClick={() => void act(update.id, () => customerProductsService.updateUpdate(context, update.id, { publish: true }), 'The update could not be published.')}>Publish to customer</Button>
                        )}
                        <Button size="sm" variant="ghost" disabled={busyId === update.id} onClick={() => { setEditingId(update.id); setComposing(false) }}>Edit</Button>
                        <Button size="sm" variant="ghost" disabled={busyId === update.id} onClick={() => void remove(update)}>Delete</Button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {confirmDialog}
    </SectionCard>
  )
}

/** A new update, or the words of one that exists (what it is about is fixed once it is made). */
function UpdateForm({ context, organizationId, products, update, onDone, onCancel }: {
  context: LaravelContext
  organizationId: string
  products: CustomerProduct[]
  update?: CustomerUpdate
  onDone: (message: string) => void
  onCancel: () => void
}) {
  const [productId, setProductId] = useState(update?.customerProductId ?? '')
  const [title, setTitle] = useState(update?.title ?? '')
  const [body, setBody] = useState(update?.body ?? '')
  const [problem, setProblem] = useState('')
  const [saving, setSaving] = useState(false)

  const send = async (publish: boolean | undefined) => {
    if (!title.trim() || !body.trim()) { setProblem('Give the update a title and a message.'); return }
    setProblem('')
    setSaving(true)
    try {
      const response = update
        ? await customerProductsService.updateUpdate(context, update.id, { title: title.trim(), body: body.trim() })
        : await customerProductsService.createUpdate(context, organizationId, { title: title.trim(), body: body.trim(), publish: publish === true, ...(productId ? { customerProductId: productId } : {}) })
      onDone(response.message || 'Saved.')
    } catch (error) {
      setProblem(errorMessage(error, 'The update could not be saved.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      onSubmit={(event: FormEvent) => { event.preventDefault(); void send(update ? undefined : true) }}
      className="space-y-3 rounded-lg border border-border p-3"
      aria-label={update ? 'Edit update' : 'New update'}
    >
      {!update && (
        <Field label="About">
          {(control) => (
            <NativeSelect {...control} value={productId} onChange={(event) => setProductId(event.target.value)}>
              <option value="">The whole account</option>
              {products.map((product) => <option key={product.id} value={product.id}>{productLabel(product.productName)}</option>)}
            </NativeSelect>
          )}
        </Field>
      )}
      <Field label="Title" required>{(control) => <Input {...control} value={title} maxLength={191} onChange={(event) => setTitle(event.target.value)} />}</Field>
      <Field label="Message" required hint={update?.publishedAt ? 'The customer sees the change.' : undefined}>
        {(control) => <Textarea {...control} rows={4} maxLength={5000} value={body} onChange={(event) => setBody(event.target.value)} />}
      </Field>
      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
        {!update && <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => void send(false)}>Save draft</Button>}
        <Button type="submit" size="sm" disabled={saving}>{saving ? 'Saving…' : update ? 'Save' : 'Publish to customer'}</Button>
      </div>
    </form>
  )
}
