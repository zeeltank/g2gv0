'use client'

/**
 * Leave encashment: the page where a person asks to be paid for days of leave they have not used, and where an approver decides the requests of others.
 *
 * `/module/hrit-solutions/leave-management/leave-encashment`, for everyone who can open it: the server decides who sees what. The page asks two things, what this person can cash
 * in (`/options`) and the requests they may see (`/`), and shows:
 *
 *  - the "Cash in leave" card, only when there is something to cash in; when there is not, the server's own reason is the page (never a blank card);
 *  - "Your requests", with Cancel on a waiting one;
 *  - "Waiting for you", only when other people's requests are waiting and this person may decide them.
 *
 * States, each written: a skeleton while the first read is out, a sentence and "Try again" (or "Sign in again") when it fails, the server's reason when there is nothing to cash
 * in, a line when there are no requests, and "Sending…" / "Working…" on the button that is busy. One column on a phone.
 */

import { useId } from 'react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { COPY } from '@/components/domain/master-setup/copy'
import { Notice, SignInAgain } from '@/components/domain/master-setup/notice'
import { useLeaveEncashment } from '@/hooks/use-leave-encashment'
import { CashInCard } from './components/CashInCard'
import { WaitingForYou, YourRequests } from './components/RequestLists'

export default function LeaveEncashmentPage() {
  const uid = useId()
  const state = useLeaveEncashment()
  const { phase, options, rows, myId, work, notice } = state

  const header = (
    <div className="space-y-1">
      <h1 className="text-2xl font-bold text-foreground">{COPY.cashTitle}</h1>
      <p className="text-sm text-muted-foreground">{COPY.cashIntro}</p>
    </div>
  )

  if (phase === 'loading') {
    return (
      <div className="flex max-w-3xl flex-col gap-6">
        {header}
        <div role="status" aria-label={COPY.cashLoading} className="space-y-3">
          {[0, 1].map((index) => (
            <Skeleton key={index} className="h-28 rounded-lg motion-reduce:animate-none" />
          ))}
        </div>
      </div>
    )
  }

  if (phase === 'error' || options === null) {
    const kind = state.failure?.kind

    return (
      <div className="flex max-w-3xl flex-col gap-6">
        {header}
        <h2 className="sr-only">{COPY.cashFailedTitle}</h2>
        <Notice tone="error">
          <span className="min-w-0 break-words">{state.failure?.sentence ?? COPY.failure.other}</span>
          {kind === 'signed_out' ? (
            <SignInAgain />
          ) : (
            kind !== 'forbidden' && (
              <Button type="button" variant="outline" className="h-10" onClick={state.reload}>
                {COPY.retry}
              </Button>
            )
          )}
        </Notice>
      </div>
    )
  }

  const mine = rows.filter((row) => String(row.user_id) === myId).sort((a, b) => b.id - a.id)
  const waiting = rows.filter((row) => row.status === 'pending' && String(row.user_id) !== myId).sort((a, b) => b.id - a.id)
  const canCashIn = options.leave_types.length > 0

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      {header}

      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}

      {canCashIn ? (
        <CashInCard options={options} sending={state.sending} onSend={state.send} />
      ) : (
        <EmptyState className="py-8" title={COPY.cashEmptyTitle} description={options.reason ?? COPY.cashEmptyReason} />
      )}

      {(canCashIn || mine.length > 0) && <YourRequests rows={mine} work={work} onCancel={state.cancel} titleId={`${uid}-mine`} />}

      {waiting.length > 0 && <WaitingForYou rows={waiting} work={work} onDecide={state.decide} titleId={`${uid}-waiting`} />}
    </div>
  )
}
