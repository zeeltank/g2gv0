'use client'

/**
 * A quote's two new actions (chain effort, W1) and their dialogs: "Convert to order" (or "Open order" once the quote has its order) and "Send quote".
 *
 * The rules are in lib/sales-orders/quote-actions.ts and are tested there without a browser; this draws them and calls the services that already exist: the sales-order conversion
 * (the CreateSalesOrderModal, so a custom field the organisation made required on orders is still asked), the quote's own update, the opportunity's stage change (the one writer of a
 * stage) and the CRM e-mail dialog. Nothing new is written by this file's own endpoint, and no PDF is attached to the e-mail.
 */

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, PackageCheck, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { getLaravelContext } from '@/lib/laravel-context'
import { lostStageOf, wonStageOf } from '@/lib/opportunities/model'
import {
  acceptTick, conversionNotice, convertBlockedReason, movesToSent, quoteEmailDefaults, runFollowUps, sendBlockedReason, sendNotice, stageValue, wonTick,
  type ConvertTick, type DealFacts,
} from '@/lib/sales-orders/quote-actions'
import { crmService } from '@/services/crm'
import type { CrmEmail, CrmPicklistValue, CrmQuote, CrmSalesOrder } from '@/types/crm'
import { CreateSalesOrderModal } from './create-sales-order-modal'
import { menuRightsFrom, useRawMenu } from './people/people-rights'
import { SendEmailDialog } from './send-email-dialog'

/** The menu rows whose rights each action needs: the same rows the server's `platformright:` middleware enforces on the endpoint it calls. */
const QUOTES_LINK = '/module/crm/sales/quotes'
const ORDERS_LINK = '/module/crm/sales/sales-orders'
const OPPORTUNITIES_LINK = '/module/crm/sales/opportunities'
const EMAIL_LINK = '/module/crm/support/email-templates'

interface Props {
  quote: CrmQuote
  /** The quote's stage as the page shows it now (it moves after an Accepted or a Sent, without a reload). */
  stage: string | null
  /** The order the quote has led to, when it has one. */
  orderId: string | null
  quoteStages: CrmPicklistValue[]
  /** How many line items the quote has; null while they are being read. */
  lineCount: number | null
  onNotice: (text: string) => void
  onProblem: (text: string) => void
  onStageChanged: (stage: string | null) => void
  onOrderMade: (orderId: string) => void
}

/** The HTTP status an ApiError carries, read without caring which copy of the class made it. */
const statusOf = (reason: unknown): number => (typeof reason === 'object' && reason !== null && 'status' in reason ? Number((reason as { status: unknown }).status) : 0)

function Tick({ name, tick, checked, onChange }: { name: string; tick: ConvertTick; checked: boolean; onChange: (checked: boolean) => void }) {
  if (!tick.visible) return null
  return (
    <label className="flex items-start gap-2 text-sm" data-convert-tick={name}>
      <input type="checkbox" className="mt-1" checked={tick.disabled ? false : checked} disabled={tick.disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="text-foreground">{tick.label}</span>
        {tick.hint && <span className="block text-xs text-muted-foreground">{tick.hint}</span>}
      </span>
    </label>
  )
}

export function QuoteActionBar({ quote, stage, orderId, quoteStages, lineCount, onNotice, onProblem, onStageChanged, onOrderMade }: Props) {
  const router = useRouter()
  const { resolveAccessLink } = useSidebarNavigation()
  const context = useMemo(() => getLaravelContext(), [])
  const { nodes } = useRawMenu()
  const rights = useMemo(() => ({
    quotes: menuRightsFrom(nodes, [QUOTES_LINK]),
    orders: menuRightsFrom(nodes, [ORDERS_LINK]),
    opportunities: menuRightsFrom(nodes, [OPPORTUNITIES_LINK]),
    emails: menuRightsFrom(nodes, [EMAIL_LINK]),
  }), [nodes])

  const acceptedWord = stageValue(quoteStages, 'Accepted')
  const sentWord = stageValue(quoteStages, 'Sent')

  // ── Convert to order ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
  const [convertOpen, setConvertOpen] = useState(false)
  const [acceptOn, setAcceptOn] = useState(true)
  const [wonOn, setWonOn] = useState(true)
  // undefined: being read; null: could not be read
  const [deal, setDeal] = useState<DealFacts | null | undefined>(undefined)
  const [words, setWords] = useState<{ won: string | null; lost: string | null }>({ won: null, lost: null })

  const wonStage = wonStageOf(words)
  const lostStage = lostStageOf(words)
  const accept = acceptTick({ stage, canEditQuote: rights.quotes.edit, acceptedWord })
  const won = wonTick({ hasOpportunity: Boolean(quote.opportunityId), canEditOpportunity: rights.opportunities.edit, deal, wonStage, lostStage })

  const loadDeal = async (opportunityId: string) => {
    setDeal(undefined)
    try {
      const [opportunity, pipeline] = await Promise.all([
        crmService.getOpportunity(context, opportunityId),
        crmService.getOpportunityPipeline(context).catch(() => null),
      ])
      setWords({ won: pipeline?.data.won ?? null, lost: pipeline?.data.lost ?? null })
      setDeal({ organizationId: opportunity.data.organizationId ?? null, salesStage: opportunity.data.salesStage ?? null })
    } catch {
      setDeal(null)
    }
  }

  const openConvert = () => {
    onNotice('')
    onProblem('')
    setAcceptOn(true)
    setWonOn(true)
    setDeal(undefined)
    setConvertOpen(true)
    if (quote.opportunityId && rights.opportunities.edit) void loadDeal(quote.opportunityId)
  }

  /** Opens the order's own page, unless this person's menu has no Sales Orders page to open it in (the sidebar then falls back to /dashboard, which would be a dead address). */
  const openOrder = (id: string): boolean => {
    const page = resolveAccessLink(ORDERS_LINK)
    if (page === '/dashboard') return false
    router.push(`${page}/${id}`)
    return true
  }

  const afterOrderCreated = async (message: string, order?: CrmSalesOrder) => {
    if (order?.id) onOrderMade(order.id)
    const outcome = await runFollowUps(
      { accept: acceptOn && !accept.disabled, win: wonOn && !won.disabled },
      {
        acceptQuote: async () => {
          const response = await crmService.updateQuote(context, quote.id, { quoteStage: acceptedWord })
          onStageChanged(response.data?.quoteStage ?? acceptedWord)
        },
        winOpportunity: () => crmService.changeOpportunityStage(context, quote.opportunityId as string, { salesStage: wonStage }),
      },
      { acceptedWord, wonStage },
    )
    if (outcome.failed.length > 0) {
      // The order exists, so say so, and say what did not happen: the person stays on the quote (its header now offers "Open order") instead of being sent away from the words.
      onNotice(conversionNotice(message, { done: outcome.done, failed: [] }))
      onProblem(outcome.failed.join(' '))
      return
    }
    if (order?.id && openOrder(order.id)) return
    onNotice(conversionNotice(message, outcome))
  }

  /**
   * The conversion was refused. When the quote already has its order (somebody else made it, or this page is stale; the server answers 422, an older one 409) the answer's body is not readable here,
   * so the quote is read again: its `salesOrderId` is the server's own answer to "which order does it have" (a deleted or cancelled order does not count). Any other refusal (rejected, expired, no
   * lines, no right) leaves the dialog open with the server's words.
   */
  const orderRefused = async (reason: unknown) => {
    const status = statusOf(reason)
    if (status !== 409 && status !== 422) return
    try {
      const fresh = (await crmService.getQuote(context, quote.id)).data
      if (fresh?.salesOrderId) {
        setConvertOpen(false)
        onOrderMade(String(fresh.salesOrderId))
        onNotice('This quote already has a sales order. Use “Open order” to see it.')
        return
      }
    } catch {
      /* the dialog's own words stand */
    }
    if (status === 409) {
      setConvertOpen(false)
      onProblem('This quote already has a sales order, but it could not be found.')
    }
  }

  // ── Send quote ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  const [preparing, setPreparing] = useState(false)
  const [sendOpen, setSendOpen] = useState(false)
  const [draft, setDraft] = useState<{ to: string; subject: string; body: string }>({ to: '', subject: '', body: '' })

  const startSend = async () => {
    if (!quote.contactId) return
    onNotice('')
    onProblem('')
    setPreparing(true)
    try {
      const [contact, lines] = await Promise.all([
        crmService.getContact(context, quote.contactId).then((response) => response.data).catch(() => null),
        crmService.getQuoteLineItems(context, quote.id).then((response) => response.data).catch(() => []),
      ])
      const text = quoteEmailDefaults(quote, quote.contactName, Array.isArray(lines) ? lines : [])
      setDraft({ to: contact?.email ?? '', subject: text.subject, body: text.body })
      setSendOpen(true)
    } finally {
      setPreparing(false)
    }
  }

  const afterSend = async (message: string, email?: CrmEmail) => {
    setSendOpen(false)
    // The quote is marked Sent ONLY when the server says the e-mail was sent: Queued (sending is off), Failed and refused answers also arrive as a normal 201.
    if ((email?.status ?? '').trim().toLowerCase() !== 'sent' || !movesToSent(stage)) {
      onNotice(sendNotice(message, email?.status, 'unchanged', sentWord))
      return
    }
    try {
      const response = await crmService.updateQuote(context, quote.id, { quoteStage: sentWord })
      onStageChanged(response.data?.quoteStage ?? sentWord)
      onNotice(sendNotice(message, 'Sent', 'moved', sentWord))
    } catch (cause) {
      onProblem(sendNotice(message, 'Sent', 'move-failed', sentWord, cause instanceof Error ? cause.message : undefined))
    }
  }

  const convertBlocked = convertBlockedReason(stage, lineCount)
  const sendBlocked = sendBlockedReason(quote.contactId, lineCount)

  return (
    <>
      {rights.emails.add && (
        <Button variant="outline" data-send-quote disabled={preparing || sendBlocked !== null} title={sendBlocked ?? undefined} onClick={() => void startSend()}>
          {preparing ? <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" /> : <Send className="mr-1.5 size-4" aria-hidden="true" />}
          Send quote
        </Button>
      )}
      {orderId
        ? rights.orders.view && (
          <Button
            variant="outline"
            data-open-order
            onClick={() => { if (!openOrder(orderId)) onNotice('This quote has a sales order, but your menu has no Sales Orders page to open it in.') }}
          >
            <PackageCheck className="mr-1.5 size-4" aria-hidden="true" />
            Open order
          </Button>
        )
        : rights.orders.add && (
          <Button variant="outline" data-convert-order disabled={convertBlocked !== null} title={convertBlocked ?? undefined} onClick={openConvert}>
            <PackageCheck className="mr-1.5 size-4" aria-hidden="true" />
            Convert to order
          </Button>
        )}

      <CreateSalesOrderModal
        isOpen={convertOpen}
        onClose={() => setConvertOpen(false)}
        onSaved={(message, order) => { void afterOrderCreated(message, order) }}
        onFailed={(reason) => { void orderRefused(reason) }}
        salesOrder={null}
        soStages={[]}
        prefillFromQuoteId={quote.id}
        extraFields={accept.visible || won.visible ? (
          <fieldset className="space-y-2 rounded-lg border border-border p-3" data-convert-ticks>
            <legend className="px-1 text-sm font-medium text-foreground">When the order is created</legend>
            <Tick name="accept" tick={accept} checked={acceptOn} onChange={setAcceptOn} />
            <Tick name="won" tick={won} checked={wonOn} onChange={setWonOn} />
          </fieldset>
        ) : null}
      />

      <SendEmailDialog
        isOpen={sendOpen}
        onClose={() => setSendOpen(false)}
        onSent={(message, email) => { void afterSend(message, email) }}
        linkedType="CONTACT"
        linkedId={quote.contactId ?? ''}
        alsoLinked={quote.opportunityId ? { linkedType: 'OPPORTUNITY', linkedId: quote.opportunityId } : undefined}
        defaultToAddress={draft.to}
        defaultSubject={draft.subject}
        defaultBody={draft.body}
      />
    </>
  )
}
