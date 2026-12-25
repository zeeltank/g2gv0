'use client'

/**
 * A ticket's side of the Customer Portal: whether the customer sees it, which of their products it is about, and the files they sent with it.
 * Drawn only for a back end that sends `portalVisible` (one that has not run the portal migration sends nothing, and the page stays as it was).
 */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'
import { SectionCard } from '@/components/shared/business/shared'
import { Field, NativeSelect, useConfirm } from '@/components/shared/scaffolds'
import { Switch } from '@/components/ui/switch'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import type { LaravelContext } from '@/lib/laravel-context'
import { errorMessage, isForbidden, productLabel, shownDay } from '@/lib/customer-products/format'
import { crmService } from '@/services/crm'
import { customerProductsService } from '@/services/crm/customer-products'
import type { CrmTicket } from '@/types/crm'
import type { CustomerProduct } from '@/types/customer-products'
import { Notice, type NoticeValue } from './states'
import { TicketFileList } from './ticket-files'
import { organizationProductHref } from './use-organization-link'

type Products =
  | { phase: 'loading' }
  | { phase: 'ready'; rows: CustomerProduct[] }
  | { phase: 'forbidden' }
  | { phase: 'error'; message: string }

export function TicketPortalCard({ context, ticket, onChanged }: { context: LaravelContext; ticket: CrmTicket; onChanged: (next: CrmTicket) => void }) {
  const { resolveAccessLink } = useSidebarNavigation()
  const { confirm, confirmDialog } = useConfirm()
  const organizationId = ticket.organizationId
  const shown = ticket.portalVisible === true
  const raisedInPortal = ticket.source === 'portal'

  const [products, setProducts] = useState<Products>({ phase: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState<'shown' | 'product' | null>(null)
  const [notice, setNotice] = useState<NoticeValue | null>(null)

  useEffect(() => {
    if (!organizationId) return
    let current = true
    queueMicrotask(async () => {
      if (!current) return
      setProducts({ phase: 'loading' })
      try {
        const response = await customerProductsService.list(context, { organizationId, perPage: 100 })
        if (current) setProducts({ phase: 'ready', rows: response.data.items })
      } catch (reason) {
        if (!current) return
        setProducts(isForbidden(reason) ? { phase: 'forbidden' } : { phase: 'error', message: errorMessage(reason, 'Could not load this customer’s products.') })
      }
    })
    return () => { current = false }
  }, [context, organizationId, attempt])

  const save = async (kind: 'shown' | 'product', changes: { portalVisible?: boolean; customerProductId?: number | null }, done: string) => {
    setSaving(kind)
    setNotice(null)
    try {
      const response = await crmService.updateTicketPortal(context, ticket.id, changes)
      onChanged(response.data)
      setNotice({ tone: 'success', text: done })
    } catch (reason) {
      setNotice({ tone: 'error', text: errorMessage(reason, 'Unable to save that.') })
    } finally {
      setSaving(null)
    }
  }

  const changeShown = async (next: boolean) => {
    // A ticket staff raised was written for the team: showing it shows its title and description too.
    if (next && !raisedInPortal) {
      const agreed = await confirm({
        title: 'Show this ticket to the customer?',
        description: 'They will see its title, description, status and the replies you send them. Check that the title and description have nothing internal. Internal notes stay private.',
        confirmLabel: 'Show to customer',
      })
      if (!agreed) return
    }
    await save('shown', { portalVisible: next }, next ? 'The customer can now see this ticket.' : 'The customer no longer sees this ticket.')
  }

  const rows = products.phase === 'ready' ? products.rows : []
  const currentId = ticket.customerProductId ?? ''
  const currentName = ticket.customerProductName ? productLabel(ticket.customerProductName) : null
  // The one already chosen stays in the list even when the list cannot be read or does not reach it.
  const missingCurrent = currentId !== '' && !rows.some((row) => row.id === currentId)
  const productHref = organizationId && currentId ? organizationProductHref(resolveAccessLink, organizationId, currentId) : null

  const explanation = !organizationId
    ? 'Give the ticket an organisation before showing it to the customer.'
    : shown
      ? 'The customer sees its title, description, status and the replies you send them. Internal notes stay private.'
      : 'Turned on, the customer sees its title, description, status and the replies you send them. Internal notes stay private.'

  return (
    <SectionCard title="Customer portal">
      <div className="space-y-4">
        <Notice notice={notice} />

        <div className="flex items-start gap-3">
          <Switch
            id="ticket-portal-visible"
            checked={shown}
            disabled={saving !== null || (!organizationId && !shown)}
            aria-describedby="ticket-portal-visible-help"
            onChange={(event) => void changeShown(event.target.checked)}
          />
          <div className="min-w-0">
            <label htmlFor="ticket-portal-visible" className="flex items-center gap-2 text-sm font-medium text-foreground">
              Show this ticket to the customer
              {saving === 'shown' && <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-label="Saving" />}
            </label>
            <p id="ticket-portal-visible-help" className="mt-0.5 text-pretty text-xs text-muted-foreground">{explanation}</p>
            {raisedInPortal && <p className="mt-0.5 text-xs text-muted-foreground">The customer raised this ticket in the portal.</p>}
            {ticket.lastCustomerReplyAt && <p className="mt-0.5 text-xs text-muted-foreground">Customer last replied {shownDay(ticket.lastCustomerReplyAt)}.</p>}
          </div>
        </div>

        {!organizationId ? null : (
          <div className="max-w-md space-y-1">
            <Field
              label="About this product"
              hint={products.phase === 'forbidden' ? 'You do not have access to this customer’s products.' : products.phase === 'ready' && rows.length === 0 ? 'This customer has no products yet.' : undefined}
            >
              {(control) => (
                <NativeSelect
                  {...control}
                  value={currentId}
                  disabled={saving !== null || products.phase !== 'ready'}
                  onChange={(event) => void save('product', { customerProductId: event.target.value ? Number(event.target.value) : null }, event.target.value ? 'Product linked.' : 'Product removed from this ticket.')}
                >
                  <option value="">{products.phase === 'loading' ? 'Loading products…' : 'No product'}</option>
                  {missingCurrent && <option value={currentId}>{currentName ?? `Product ${currentId}`}</option>}
                  {rows.map((row) => <option key={row.id} value={row.id}>{productLabel(row.productName)}</option>)}
                </NativeSelect>
              )}
            </Field>
            {products.phase === 'error' && (
              <p role="alert" className="text-xs text-destructive">
                {products.message}{' '}
                <button type="button" className="font-medium underline" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
              </p>
            )}
            {productHref && <Link href={productHref} className="inline-block text-xs font-medium text-primary hover:underline">Open this product</Link>}
          </div>
        )}

        {ticket.files && ticket.files.length > 0 && (
          <div className="space-y-1">
            <h3 className="text-sm font-medium text-foreground">Files sent with the ticket</h3>
            <TicketFileList context={context} ticketId={ticket.id} files={ticket.files} />
          </div>
        )}
      </div>
      {confirmDialog}
    </SectionCard>
  )
}
