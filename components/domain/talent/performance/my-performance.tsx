'use client'

/**
 * Talent Management -> Performance and Compensation, as an employee sees them: "My performance" and "My compensation".
 *
 * An employee reads their own record here, and writes one thing on it: their own self-review. One screen, two tabs, because the two menu rows (Performance,
 * Compensation) open the same component: the address says which tab to open, exactly as the management centre does (performance-route.ts).
 *
 *   My performance    my reviews (where each stands, my rating, the final rating once it is final), my goals with their progress, my appraisals.
 *   My compensation   my current pay, my pay history, my bonuses. Read only the moment the tab opens: pay is not requested for someone who only opened Performance.
 *
 * The self-review (my-self-review-sheet.tsx): a review that says `can_self_review` (the server's word: it is the caller's own, at the self-review stage) has one button,
 * "Write your self-review" ("Edit your self-review" once a rating or comments are saved), which opens a side sheet for the rating and the comments. A review that does not
 * say so, a review past the self-review stage, and every review from an older server that sends no flag offer nothing and show "Your rating" and "Your comments" read only,
 * as before. The sheet saves the words (the row then says "Saved, not sent to your manager yet") and, with "Send to my manager", hands the review to the manager. After a save the
 * row shows what the server stored at once, and the list is asked again behind it without being blanked, so the button that opened the sheet is still there to take focus back.
 * After a send the row is patched at once to what the server says (the manager has it: the row shows the review read only, as any review past the self-review stage), the list is
 * asked again behind it, and focus goes to the review's heading, because the button that opened the sheet is gone.
 *
 * What is NOT here, on purpose:
 *   - HR's tabs, calibration, force-close, the nine-box, the activity feed, and anyone else's name or figure;
 *   - anything not decided yet. An appraisal that is a draft or waiting for approval shows only where it stands; a pay revision or bonus that is not approved is
 *     not drawn at all (lib/talent/my-pay.ts). The calibrated rating, the potential rating and the manager's own rating a review row carries are never drawn, and the
 *     final rating and the manager's comments appear only once the review is completed;
 *   - an "Acknowledge" button: the server accepts no write from an employee on an appraisal, so there is nothing to acknowledge against;
 *   - any other write. The self-review sends the rating and the comments of the person's own review and nothing else (no manager rating, no status, no draft flag), and handing
 *     it to the manager is a request with no body.
 *
 * Every figure is one the server sent (money in the currency the row carries, through the same formatter the management centre uses).
 */

import * as React from 'react'
import { usePathname } from 'next/navigation'

import { Button } from '@/components/ui/button'
import { ProgressBar } from '@/components/ui/progress-bar'
import { useMyAppraisals, useMyBonuses, useMyGoals, useMyPayRevisions, useMyReviews } from '@/hooks/use-my-performance'
import { useReturnFocus } from '@/hooks/use-return-focus'
import {
  appraisalIsSettled,
  appraisalWords,
  bonusWords,
  formatDay,
  formatRating,
  goalStatusWords,
  todayIso,
} from '@/lib/talent/my-format'
import { revisionInForce } from '@/lib/talent/my-pay'
import {
  SAVED_NOTICE,
  SENT_NOTICE,
  canSelfReview,
  reviewPillWords,
  selfReviewButtonWords,
  type SelfReviewPayload,
  type SentReview,
} from '@/lib/talent/my-self-review'
import type { PerfAppraisal, PerfBonus, PerfCompensation, PerfGoal, PerfReview } from '@/services/talent/performance'
import { MyBadge, MyEmpty, MyFacts, MySection, MyState, MyTabPanel, MyTabs } from '../my-parts'
import { ScreenLoadError } from '../onboarding/screen-access'
import { MySelfReviewSheet } from './my-self-review-sheet'
import { formatMoney, formatPct } from './performance-shared'
import { tabForPathname } from './performance-route'

type TabId = 'performance' | 'compensation'

const PREFIX = 'my-performance'

function tabFor(pathname: string | null | undefined): TabId | null {
  const requested = tabForPathname(pathname)
  if (requested === null) return null
  return requested === 'compensation' ? 'compensation' : 'performance'
}

/** "Q3 2026 · Annual": the parts a row has, in order. */
function joinParts(...parts: Array<string | null | undefined>): string {
  return parts.map((part) => String(part ?? '').trim()).filter((part) => part !== '').join(' · ')
}

export function MyPerformance() {
  const pathname = usePathname()
  const [tab, setTab] = React.useState<TabId>(() => tabFor(pathname) ?? 'performance')
  // The shell can keep this screen mounted while the person moves between the Performance and Compensation rows, so a CHANGE of address re-selects the tab.
  const [seenPathname, setSeenPathname] = React.useState(pathname)
  if (seenPathname !== pathname) {
    setSeenPathname(pathname)
    const requested = tabFor(pathname)
    if (requested) setTab(requested)
  }

  return (
    <div className="flex flex-col gap-4 pb-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold text-foreground">{tab === 'compensation' ? 'My compensation' : 'My performance'}</h1>
        <p className="max-w-prose text-sm text-muted-foreground">
          {tab === 'compensation'
            ? 'Your current pay, the revisions behind it and your bonuses. These are your own figures.'
            : 'Your reviews, your goals and your appraisals, as they stand today.'}
        </p>
      </header>

      <MyTabs
        label="My performance sections"
        prefix={PREFIX}
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'performance', label: 'My performance' },
          { id: 'compensation', label: 'My compensation' },
        ]}
      />

      <MyTabPanel prefix={PREFIX} id={tab}>
        {tab === 'performance' ? (
          <>
            <Reviews />
            <Goals />
            <Appraisals />
          </>
        ) : (
          <Compensation />
        )}
      </MyTabPanel>
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * Reviews
 * ------------------------------------------------------------------ */

function Reviews() {
  const load = useMyReviews()

  // The list on screen. Each answer of the server replaces it. The row of a review that was just saved is patched with what the server stored, and while the list is asked
  // again behind it the rows stay where they are instead of turning into a skeleton: the button that opened the sheet must still be there to take focus back.
  const [listed, setListed] = React.useState<PerfReview[] | null>(null)
  const [seen, setSeen] = React.useState<PerfReview[] | null>(null)
  if (load.data !== seen) {
    setSeen(load.data)
    if (load.data !== null) setListed(load.data)
  }
  const rows = listed ?? []

  // The review whose sheet is open, as it was when the person pressed the button: the row of the list is preferred, this is only what is left if the list no longer holds it.
  const [open, setOpen] = React.useState<PerfReview | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)
  // The sheet is opened from state, so Radix has no trigger to give focus back to: the button that opened it is remembered here.
  const sheetFocus = useReturnFocus()
  const list = React.useRef<HTMLUListElement>(null)
  const current = open === null ? null : (rows.find((row) => row.id === open.id) ?? open)

  const write = (review: PerfReview, opener: Element) => {
    setNotice(null)
    sheetFocus.remember(opener)
    setOpen(review)
  }

  // What the server just said about a review goes onto its row at once, so the row is right before the list is back.
  const patchRow = (review: PerfReview, change: Partial<PerfReview>) => {
    setListed((now) => now && now.map((row) => (row.id === review.id ? { ...row, ...change } : row)))
  }

  const saved = (review: PerfReview, words: SelfReviewPayload) => {
    patchRow(review, words)
    setNotice(SAVED_NOTICE)
    setOpen(null)
    load.retry()
  }

  const sent = (review: PerfReview, patch: SentReview) => {
    patchRow(review, patch)
    setNotice(SENT_NOTICE)
    setOpen(null)
    load.retry()
  }

  const giveFocusBack = (event: Event) => {
    sheetFocus.onCloseAutoFocus(event)
    if (event.defaultPrevented || open === null) return
    // The button that opened the sheet is gone (the review has moved on, so the list no longer offers it): focus goes to that review's heading, never to the page.
    const heading = list.current?.querySelector<HTMLElement>(`[data-review-heading="${open.id}"]`)
    if (heading) {
      event.preventDefault()
      heading.focus()
    }
  }

  // Until the first answer the list is the screen's own: a skeleton, then the rows or the failure with Try again. After it, a failed refresh is a strip above the rows.
  const answered = { loading: false, error: null, retry: load.retry }

  return (
    <MySection id={`${PREFIX}-reviews`} title="Reviews" hint="One review for each cycle: where it stands and your rating.">
      {notice ? (
        <p role="status" className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm text-foreground">
          {notice}
        </p>
      ) : null}
      {listed !== null && load.error ? (
        <ScreenLoadError compact screen="your reviews" message={`Your reviews could not be refreshed. ${load.error}`} onRetry={load.retry} />
      ) : null}
      <MyState what="your reviews" load={listed === null ? load : answered}>
        {rows.length === 0 ? (
          <MyEmpty title="You have no performance review yet">
            When HR starts a review cycle for you, the review appears here with its due date.
          </MyEmpty>
        ) : (
          <ul ref={list} className="flex flex-col gap-2">
            {rows.map((review) => (
              <ReviewRow key={review.id} review={review} onWrite={write} />
            ))}
          </ul>
        )}
      </MyState>
      {current ? (
        <MySelfReviewSheet
          key={current.id}
          review={current}
          onClose={() => setOpen(null)}
          onSaved={(words) => saved(current, words)}
          onStored={(words) => patchRow(current, words)}
          onSent={(patch) => sent(current, patch)}
          onRefused={load.retry}
          onCloseAutoFocus={giveFocusBack}
        />
      ) : null}
    </MySection>
  )
}

function ReviewRow({ review, onWrite }: { review: PerfReview; onWrite: (review: PerfReview, opener: Element) => void }) {
  const headingId = React.useId()
  // The final rating, the manager's comments and the manager's rating are the employee's to read once the review is completed, not while it is still moving.
  const completed = review.stage === 'completed'
  const due = formatDay(review.due_date)
  const finalNumber = completed ? formatRating(review.overall_rating) : null
  const finalLabel = String(review.overall_rating_label ?? '').trim()
  const finalRating = finalNumber === null ? null : finalLabel !== '' ? `${finalLabel} (${finalNumber})` : finalNumber

  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border bg-card px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3
            id={headingId}
            data-review-heading={review.id}
            tabIndex={-1}
            className="rounded-sm text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {review.cycle ?? 'Performance review'}
          </h3>
          {!completed && due ? (
            <p className="text-sm text-muted-foreground">
              Due {due}
              {review.is_overdue ? ' (overdue)' : ''}
            </p>
          ) : null}
        </div>
        <MyBadge words={reviewPillWords(review)} />
      </div>
      <MyFacts
        items={[
          { label: 'Your manager', value: review.manager },
          { label: 'Your rating', value: formatRating(review.self_rating) },
          { label: 'Final rating', value: finalRating },
        ]}
      />
      {review.self_comments ? (
        <p className="whitespace-pre-wrap text-sm text-foreground"><span className="text-muted-foreground">Your comments: </span>{review.self_comments}</p>
      ) : null}
      {completed && review.manager_comments ? (
        <p className="whitespace-pre-wrap text-sm text-foreground"><span className="text-muted-foreground">Your manager&apos;s comments: </span>{review.manager_comments}</p>
      ) : null}
      {canSelfReview(review) ? (
        <div>
          <Button type="button" variant="outline" size="sm" aria-haspopup="dialog" aria-describedby={headingId} onClick={(event) => onWrite(review, event.currentTarget)}>
            {selfReviewButtonWords(review)}
          </Button>
        </div>
      ) : null}
    </li>
  )
}

/* ------------------------------------------------------------------ *
 * Goals
 * ------------------------------------------------------------------ */

function Goals() {
  const load = useMyGoals()
  const rows = load.data ?? []
  return (
    <MySection id={`${PREFIX}-goals`} title="Goals" hint="What you are working towards, and how far along each goal is.">
      <MyState what="your goals" load={load}>
        {rows.length === 0 ? (
          <MyEmpty title="You have no goals yet">
            When a goal is set for you, it appears here with its progress.
          </MyEmpty>
        ) : (
          <ul className="flex flex-col gap-2">
            {rows.map((goal) => (
              <GoalRow key={goal.id} goal={goal} />
            ))}
          </ul>
        )}
      </MyState>
    </MySection>
  )
}

function GoalRow({ goal }: { goal: PerfGoal }) {
  const due = formatDay(goal.due_date)
  const progress = Math.min(100, Math.max(0, Math.round(Number(goal.progress) || 0)))
  const unit = String(goal.unit ?? '').trim()
  const withUnit = (value: string | null) => (value === null || value === '' ? null : unit === '' ? value : `${value} ${unit}`)

  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border bg-card px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="text-sm font-semibold text-foreground">{goal.title}</h3>
          <p className="text-sm text-muted-foreground">
            {joinParts(goal.category_label, due ? `Due ${due}${goal.is_overdue ? ' (overdue)' : ''}` : null)}
          </p>
        </div>
        <MyBadge words={goalStatusWords(goal.status)} />
      </div>
      <div role="group" aria-label={`Progress on ${goal.title}`} className="flex items-center gap-3">
        <ProgressBar value={progress} className="flex-1" />
        <span className="w-10 text-right text-sm text-foreground">{progress}%</span>
      </div>
      <MyFacts
        items={[
          { label: 'Measure', value: goal.metric },
          { label: 'Target', value: withUnit(goal.target_value) },
          { label: 'Achieved so far', value: withUnit(goal.achieved_value) },
          { label: 'Weight', value: goal.weightage === null || goal.weightage === undefined ? null : `${goal.weightage}%` },
        ]}
      />
    </li>
  )
}

/* ------------------------------------------------------------------ *
 * Appraisals
 * ------------------------------------------------------------------ */

function Appraisals() {
  const load = useMyAppraisals()
  const rows = load.data ?? []
  return (
    <MySection id={`${PREFIX}-appraisals`} title="Appraisals" hint="The outcome of a review cycle. It appears here once it is approved.">
      <MyState what="your appraisals" load={load}>
        {rows.length === 0 ? (
          <MyEmpty title="You have no appraisal yet">
            Once your appraisal is approved, it appears here.
          </MyEmpty>
        ) : (
          <ul className="flex flex-col gap-2">
            {rows.map((appraisal) => (
              <AppraisalRow key={appraisal.id} appraisal={appraisal} />
            ))}
          </ul>
        )}
      </MyState>
    </MySection>
  )
}

function AppraisalRow({ appraisal }: { appraisal: PerfAppraisal }) {
  const words = appraisalWords(appraisal.status)
  const settled = appraisalIsSettled(appraisal.status)
  const number = formatRating(appraisal.final_rating)
  const label = String(appraisal.final_rating_label ?? '').trim()
  const designation = String(appraisal.proposed_designation ?? '').trim()
  const grade = String(appraisal.proposed_grade ?? '').trim()

  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border bg-card px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">{appraisal.cycle ?? 'Appraisal'}</h3>
        <MyBadge words={words} />
      </div>
      {settled ? (
        <MyFacts
          items={[
            { label: 'Final rating', value: number === null ? null : label !== '' ? `${label} (${number})` : number },
            { label: 'Recommendation', value: appraisal.recommendation_label },
            { label: 'New designation', value: designation !== '' && designation !== String(appraisal.current_designation ?? '').trim() ? designation : null },
            { label: 'New grade', value: grade !== '' && grade !== String(appraisal.current_grade ?? '').trim() ? grade : null },
            { label: 'Takes effect', value: formatDay(appraisal.effective_date) },
          ]}
        />
      ) : (
        <p className="text-sm text-muted-foreground">The result appears here once it is approved.</p>
      )}
    </li>
  )
}

/* ------------------------------------------------------------------ *
 * Compensation
 * ------------------------------------------------------------------ */

function Compensation() {
  return (
    <>
      <Pay />
      <Bonuses />
    </>
  )
}

function Pay() {
  const load = useMyPayRevisions()
  // The hook returns this person's APPROVED revisions only, newest first (lib/talent/my-pay.ts).
  const revisions = load.data ?? []
  const today = todayIso()
  const inForce = revisionInForce(revisions, today)

  return (
    <MySection id={`${PREFIX}-pay`} title="Pay" hint="Cost to company (CTC), from the pay revisions that have been approved.">
      <MyState what="your pay" load={load}>
        {revisions.length === 0 ? (
          <MyEmpty title="No approved pay revision on your record yet">
            When a revision is approved, your pay and the history behind it appear here.
          </MyEmpty>
        ) : (
          <div className="flex flex-col gap-4">
            {inForce ? <CurrentPay revision={inForce} /> : <p className="text-sm text-muted-foreground">No pay revision has taken effect yet.</p>}
            <div className="flex flex-col gap-2">
              <h3 className="text-sm font-medium text-foreground">History</h3>
              <ul className="flex flex-col gap-2">
                {revisions.map((revision) => (
                  <RevisionRow key={revision.id} revision={revision} today={today} />
                ))}
              </ul>
            </div>
          </div>
        )}
      </MyState>
    </MySection>
  )
}

function CurrentPay({ revision }: { revision: PerfCompensation }) {
  const amount = revision.proposed_ctc ?? revision.current_ctc
  const since = formatDay(revision.effective_date)
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border border-border bg-card px-4 py-3">
      <p className="text-sm text-muted-foreground">Your current cost to company</p>
      <p className="text-2xl font-semibold text-foreground">{amount === null || amount === undefined ? 'Not recorded' : formatMoney(amount, revision.currency)}</p>
      {since || revision.revision_type_label ? <p className="text-sm text-muted-foreground">{joinParts(since ? `In force since ${since}` : null, revision.revision_type_label)}</p> : null}
    </div>
  )
}

function RevisionRow({ revision, today }: { revision: PerfCompensation; today: string }) {
  const day = formatDay(revision.effective_date)
  const future = Boolean(revision.effective_date) && String(revision.effective_date).slice(0, 10) > today
  const from = revision.current_ctc === null || revision.current_ctc === undefined ? null : formatMoney(revision.current_ctc, revision.currency)
  const to = revision.proposed_ctc === null || revision.proposed_ctc === undefined ? null : formatMoney(revision.proposed_ctc, revision.currency)
  const pct = revision.increment_pct
  const change =
    pct === null || pct === undefined ? null : pct > 0 ? `Up ${formatPct(pct)}` : pct < 0 ? `Down ${formatPct(Math.abs(pct))}` : 'No change'

  return (
    <li className="flex flex-col gap-0.5 rounded-lg border border-border bg-card px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h4 className="text-sm font-semibold text-foreground">{revision.revision_type_label || 'Pay revision'}</h4>
        <p className="text-sm text-foreground">{from && to ? `${from} to ${to}` : to ?? from}</p>
      </div>
      <p className="text-sm text-muted-foreground">{joinParts(day ? `${future ? 'Takes effect' : 'Effective'} ${day}` : null, change)}</p>
    </li>
  )
}

function Bonuses() {
  const load = useMyBonuses()
  // The hook returns this person's approved or paid bonuses only.
  const rows = load.data ?? []

  return (
    <MySection id={`${PREFIX}-bonuses`} title="Bonuses" hint="Bonuses that have been approved or paid.">
      <MyState what="your bonuses" load={load}>
        {rows.length === 0 ? (
          <MyEmpty title="No approved bonus on your record yet">
            A bonus appears here once it is approved.
          </MyEmpty>
        ) : (
          <ul className="flex flex-col gap-2">
            {rows.map((bonus) => (
              <BonusRow key={bonus.id} bonus={bonus} />
            ))}
          </ul>
        )}
      </MyState>
    </MySection>
  )
}

function BonusRow({ bonus }: { bonus: PerfBonus }) {
  const payout = formatDay(bonus.payout_date) ?? (String(bonus.payout_label ?? '').trim() || null)
  return (
    <li className="flex flex-col gap-0.5 rounded-lg border border-border bg-card px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h4 className="text-sm font-semibold text-foreground">{bonus.bonus_type_label || 'Bonus'}</h4>
        <p className="text-sm text-foreground">{bonus.amount === null || bonus.amount === undefined ? null : formatMoney(bonus.amount, bonus.currency)}</p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{joinParts(bonus.cycle, payout ? `Payout ${payout}` : null, bonus.pct_of_ctc === null || bonus.pct_of_ctc === undefined ? null : `${formatPct(bonus.pct_of_ctc)} of CTC`)}</p>
        <MyBadge words={bonusWords(bonus.status)} />
      </div>
    </li>
  )
}
