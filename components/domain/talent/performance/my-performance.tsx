'use client'

/**
 * Talent Management -> Performance and Compensation, as an employee sees them: "My performance" and "My compensation".
 *
 * An employee reads their own record here and changes nothing. One screen, two tabs, because the two menu rows (Performance, Compensation) open the same
 * component: the address says which tab to open, exactly as the management centre does (performance-route.ts).
 *
 *   My performance    my reviews (where each stands, my rating, the final rating once it is final), my goals with their progress, my appraisals.
 *   My compensation   my current pay, my pay history, my bonuses. Read only the moment the tab opens: pay is not requested for someone who only opened Performance.
 *
 * What is NOT here, on purpose:
 *   - HR's tabs, calibration, force-close, the nine-box, the activity feed, and anyone else's name or figure;
 *   - anything not decided yet. An appraisal that is a draft or waiting for approval shows only where it stands; a pay revision or bonus that is not approved is
 *     not drawn at all (lib/talent/my-pay.ts). The calibrated rating, the potential rating and the manager's own rating a review row carries are never drawn, and the
 *     final rating and the manager's comments appear only once the review is completed;
 *   - an "Acknowledge" button: the server accepts no write from an employee on an appraisal, so there is nothing to acknowledge against.
 *   - the self-review form. The server lets an employee write their own self rating and comments on a review (PUT /performance/reviews/{id}), but the contract for this
 *     screen is a read-only view, so completing a self-review is not offered here yet.
 *
 * Every figure is one the server sent (money in the currency the row carries, through the same formatter the management centre uses).
 */

import * as React from 'react'
import { usePathname } from 'next/navigation'

import { ProgressBar } from '@/components/ui/progress-bar'
import { useMyAppraisals, useMyBonuses, useMyGoals, useMyPayRevisions, useMyReviews } from '@/hooks/use-my-performance'
import {
  appraisalIsSettled,
  appraisalWords,
  bonusWords,
  formatDay,
  formatRating,
  goalStatusWords,
  reviewStageWords,
  todayIso,
} from '@/lib/talent/my-format'
import { revisionInForce } from '@/lib/talent/my-pay'
import type { PerfAppraisal, PerfBonus, PerfCompensation, PerfGoal, PerfReview } from '@/services/talent/performance'
import { MyBadge, MyEmpty, MyFacts, MySection, MyState, MyTabPanel, MyTabs } from '../my-parts'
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
  const rows = load.data ?? []
  return (
    <MySection id={`${PREFIX}-reviews`} title="Reviews" hint="One review for each cycle: where it stands and your rating.">
      <MyState what="your reviews" load={load}>
        {rows.length === 0 ? (
          <MyEmpty title="You have no performance review yet">
            When HR starts a review cycle for you, the review appears here with its due date.
          </MyEmpty>
        ) : (
          <ul className="flex flex-col gap-2">
            {rows.map((review) => (
              <ReviewRow key={review.id} review={review} />
            ))}
          </ul>
        )}
      </MyState>
    </MySection>
  )
}

function ReviewRow({ review }: { review: PerfReview }) {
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
          <h3 className="text-sm font-semibold text-foreground">{review.cycle ?? 'Performance review'}</h3>
          {!completed && due ? (
            <p className="text-sm text-muted-foreground">
              Due {due}
              {review.is_overdue ? ' (overdue)' : ''}
            </p>
          ) : null}
        </div>
        <MyBadge words={reviewStageWords(review.stage)} />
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
    <MySection id={`${PREFIX}-appraisals`} title="Appraisals" hint="The outcome of a review cycle. The result shows once it is approved.">
      <MyState what="your appraisals" load={load}>
        {rows.length === 0 ? (
          <MyEmpty title="You have no appraisal yet">
            When HR prepares one for you, where it stands appears here.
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
