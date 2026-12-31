'use client'

/**
 * The Calls view of the Outreach tab: a calendar of the 15-minute calls people booked from the Outreach e-mail, with a panel for the details of one and a Cancel call button.
 *
 * It owns what is chosen (Month, Week or Day; the day it is on; whether cancelled calls are drawn; the call that is open). The reading is `useRefreshingRequest` (the Social calendar's
 * own: it asks again when the period changes, when the person comes back to the tab and every minute while the view is open, keeps the previous answer on screen while the next one
 * loads, and drops a slow answer to an old question); the rules and the words are in lib/signals/outreach-calls-model.ts; the grid is outreach-calls-grid.tsx.
 *
 * The service is given in as a prop, like the other Outreach views, so a test can hand in a fake.
 */
import { useRef, useState } from 'react'
import { ErrorState } from '@/components/ui/error-state'
import { useIsPhone, useNow, useRememberedChoice } from '@/components/domain/crm/social/social-workspace-browser'
import { CalendarSkeleton } from '@/components/domain/crm/social/social-workspace-states'
import { useRefreshingRequest } from '@/components/domain/crm/social/use-social-data'
import { useReturnFocus } from '@/hooks/use-return-focus'
import {
  bookedCount, CALLS_REFRESH_MS, CALLS_VIEWS, callsInRange, DEFAULT_CALLS_VIEW, normaliseCalls, periodAnnouncement, periodLabel, shownCalls, stepAnchor, todayIn, visibleRange, type CallsView,
} from '@/lib/signals/outreach-calls-model'
import { outreachCallsService, type CallsData, type OutreachCall, type OutreachCallsApi } from '@/services/signals/outreach-calls'
import { CallsGrid } from './outreach-calls-grid'
import { CallPanel } from './outreach-calls-panel'
import { CallsRefreshProblem, CallsToolbar, NoCalls, OfficeLine, OnlyCancelled } from './outreach-calls-parts'

export interface OutreachCallsProps {
  service?: OutreachCallsApi
  /** The day the calendar opens on (`YYYY-MM-DD`). Without it the calendar opens on today in the organisation's time zone. */
  initialDay?: string
  /** How often the view asks the server again while it is open. */
  refreshMs?: number
}

export function OutreachCalls({ service: callsApi = outreachCallsService, initialDay, refreshMs = CALLS_REFRESH_MS }: OutreachCallsProps) {
  const now = useNow()
  const phone = useIsPhone()
  const viewChoice = useRememberedChoice('g2g.outreach.calls.view', DEFAULT_CALLS_VIEW, CALLS_VIEWS)
  const view: CallsView = phone ? 'day' : viewChoice.value
  // null = "today", which follows the clock of the organisation once the server has said which zone that is.
  const [pickedDay, setPickedDay] = useState<string | null>(initialDay ?? null)
  const [showCancelled, setShowCancelled] = useState(false)
  const [opened, setOpened] = useState<OutreachCall | null>(null)
  const [panelOpen, setPanelOpen] = useState(false)
  const region = useRef<HTMLDivElement>(null)
  const openerElement = useRef<Element | null>(null)
  const returnFocus = useReturnFocus()

  const [loadedZone, setLoadedZone] = useState<string | null>(null)
  const anchor = pickedDay ?? todayIn(now, loadedZone)
  const range = visibleRange(view, anchor)

  // An answer that says what the last one said is dropped for the last one, so a refresh that changed nothing does not make the calendar draw every call again.
  const lastAnswer = useRef<CallsData | null>(null)

  const request = useRefreshingRequest<CallsData>({
    key: `${range.from}|${range.to}`,
    enabled: viewChoice.restored,
    refreshMs,
    failure: 'The calls could not be loaded.',
    load: async () => {
      const answer = normaliseCalls((await callsApi.calls(range)).data)
      // The organisation's zone decides which day "today" is, so it is remembered as soon as it is known.
      setLoadedZone(answer.office.timezone || null)
      const before = lastAnswer.current
      if (before && JSON.stringify(before) === JSON.stringify(answer)) return before
      lastAnswer.current = answer
      return answer
    },
  })

  const data = request.data
  const timezone = data?.office.timezone || loadedZone
  const label = periodLabel(view, anchor)
  const inPeriod = data ? callsInRange(data.calls, range, timezone) : []
  const cancelledInPeriod = inPeriod.length - bookedCount(inPeriod)
  const visibleInPeriod = shownCalls(inPeriod, showCancelled)
  const current = opened ? (data?.calls.find((call) => call.id === opened.id) ?? opened) : null

  const openCall = (call: OutreachCall, opener: Element | null) => {
    openerElement.current = opener
    returnFocus.remember(opener)
    setOpened(call)
    setPanelOpen(true)
  }

  // Focus goes back to the chip the person came from. The grid may have drawn that chip again since (a refresh), so it is looked for by the call's id first; a call that is no longer
  // drawn (it was cancelled and cancelled calls are hidden) hands focus to the calendar itself, never to the top of the page.
  const restoreFocus = (event: Event) => {
    const chip = opened ? document.querySelector<HTMLElement>(`[data-outreach-call-id="${opened.id}"]`) : null
    if (chip) {
      event.preventDefault()
      chip.focus()
      return
    }
    const remembered = openerElement.current
    if (remembered?.isConnected) {
      returnFocus.onCloseAutoFocus(event)
      return
    }
    event.preventDefault()
    region.current?.focus()
  }

  const cancelCall = async (call: OutreachCall, reason: string): Promise<OutreachCall> => {
    const answer = await callsApi.cancelCall(call.id, reason)
    const next: OutreachCall = answer.data?.call ?? { ...call, status: 'cancelled' }
    // The calendar shows the answer at once; what the server holds is read again straight after.
    request.patch((held) => ({ ...held, calls: held.calls.map((entry) => (entry.id === next.id ? next : entry)) }))
    setOpened(next)
    void request.reload()
    return next
  }

  if (request.denied && !data) {
    return <ErrorState title="You do not have access to the Outreach calls" description="Ask an administrator to give your role access to Outreach." />
  }

  return (
    <div className="space-y-4" data-outreach-calls>
      {data && <OfficeLine data={data} />}

      <CallsToolbar
        view={view}
        onView={viewChoice.choose}
        phone={phone}
        label={label}
        busy={request.loading}
        onStep={(direction) => setPickedDay(stepAnchor(view, anchor, direction))}
        onToday={() => setPickedDay(null)}
        showCancelled={showCancelled}
        onShowCancelled={setShowCancelled}
        cancelledCount={cancelledInPeriod}
      />

      {data && request.error && <CallsRefreshProblem message={request.error} onRetry={() => void request.retry()} />}

      {!data ? (
        request.error
          ? <ErrorState title="The calls could not be loaded" description={request.error} retry={() => void request.retry()} />
          : <div aria-busy="true" aria-label="Loading the calls"><CalendarSkeleton /></div>
      ) : (
        <>
          {!request.loading && inPeriod.length === 0 && <NoCalls />}
          {!request.loading && inPeriod.length > 0 && visibleInPeriod.length === 0 && <OnlyCancelled count={cancelledInPeriod} />}
          <CallsGrid view={view} anchor={anchor} calls={data.calls} office={data.office} timezone={timezone} showCancelled={showCancelled} onOpenCall={openCall} regionRef={region} />
        </>
      )}

      {/* What changed, said once and quietly: the period that was opened and how many calls it holds. It says the same words again only when they change. */}
      <p role="status" aria-live="polite" className="sr-only">{data && !request.loading ? periodAnnouncement(label, inPeriod) : ''}</p>

      <CallPanel
        open={panelOpen}
        call={current}
        timezone={timezone}
        onClose={() => setPanelOpen(false)}
        onCancel={cancelCall}
        onCloseAutoFocus={restoreFocus}
      />
    </div>
  )
}
