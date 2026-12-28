'use client'

/**
 * Talent Management -> My Interviews: the interviews an employee is on, and the brief of each (Talent interviewer programme, wave 1, 26 Dec 2026).
 *
 * Two groups, "Upcoming" (soonest first) and "Earlier" (newest first). A row is the candidate, the role, the day and time, "Interview N" and a status chip that always carries its word. A row
 * opens that interview's brief inside this same screen, with a Back button: there is no second address. A search box (the shared filter row) narrows the rows by candidate or role.
 *
 * Every part is its own answer: loading, a failure that offers "Try again", "You are not on any interview yet.", and a server that does not have the screen yet.
 * Nothing here changes an interview. Wave 2: a row says where the person stands on the scorecard in WORDS ("Scorecard due", "Scorecard overdue", "Scorecard submitted"), and the line under
 * the heading says how many are due; the scorecard itself is filled in inside the brief.
 */

import * as React from 'react'
import { useSearchParams } from 'next/navigation'

import { DashboardFilters, Panel, RowShell } from '@/components/shared/dashboard'
import { StatusBadge } from '@/components/ui/status-badge'
import type { MyInterviewList, MyInterviewRow } from '@/types/my-interviews'
import { MyScreenHeader } from '../my-talent-shared'
import { InterviewBrief } from './interview-brief'
import { STATUS_VARIANT, countWords, interviewWords, matchesSearch, whenWords } from './interview-format'
import { useMyInterviews } from './use-my-interviews'

export const NO_INTERVIEWS = 'You are not on any interview yet.'
export const LIST_FAILED = 'Could not load your interviews. Try again.'

/** One row of the list. The accessible name says who, which interview, when and what state, so a screen reader hears the whole row and not three loose words. */
function InterviewRow({ row, onOpen }: { row: MyInterviewRow; onOpen: (interviewId: number) => void }) {
  const when = whenWords(row.date, row.time)
  const detail = [row.job_title, interviewWords(row.interview_no)].filter(Boolean).join(', ')

  return (
    <li data-interview-id={row.interview_id}>
      <RowShell onSelect={() => onOpen(row.interview_id)} ariaLabel={`${row.candidate_name}, ${detail}, ${when}, ${row.status}${row.overdue ? ', scorecard overdue' : row.feedback_due ? ', scorecard due' : ''}. Open the brief.`}>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-foreground">{row.candidate_name}</p>
            <p className="truncate text-xs text-muted-foreground">{detail}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-xs tabular-nums text-muted-foreground">{when}</span>
            <StatusBadge variant={STATUS_VARIANT[row.status_key]}>{row.status}</StatusBadge>
            {row.overdue ? <StatusBadge variant="warning">Scorecard overdue</StatusBadge> : row.feedback_due ? <StatusBadge variant="primary">Scorecard due</StatusBadge> : row.feedback_state === 'submitted' ? <StatusBadge variant="success">Scorecard submitted</StatusBadge> : null}
          </div>
        </div>
      </RowShell>
    </li>
  )
}

function Group({ title, rows, emptyText, onOpen }: { title: string; rows: MyInterviewRow[]; emptyText: string; onOpen: (interviewId: number) => void }) {
  return (
    <Panel title={title} description={rows.length > 0 ? countWords(rows.length) : undefined} state={rows.length === 0 ? 'empty' : 'ready'} emptyText={emptyText}>
      <ul className="-mx-3 divide-y divide-border">
        {rows.map((row) => (
          <InterviewRow key={row.interview_id} row={row} onOpen={onOpen} />
        ))}
      </ul>
    </Panel>
  )
}

function List({ list, onOpen }: { list: MyInterviewList; onOpen: (interviewId: number) => void }) {
  const [query, setQuery] = React.useState('')
  const rows = list.interviews.filter((row) => matchesSearch(row, query))
  const upcoming = rows.filter((row) => row.group === 'upcoming')
  const earlier = rows.filter((row) => row.group === 'earlier')
  const searching = query.trim() !== ''

  return (
    <div className="space-y-4">
      {list.counts.feedback_due ? (
        <p role="status" className="rounded-lg border border-border bg-card px-4 py-2 text-sm text-foreground" data-testid="feedback-due">
          {list.counts.feedback_due === 1 ? 'You still owe 1 scorecard.' : `You still owe ${list.counts.feedback_due} scorecards.`}
        </p>
      ) : null}
      <DashboardFilters
        fields={[]}
        ariaLabel="Search my interviews"
        search={{ value: query, onSearch: setQuery, placeholder: 'Search by candidate or role', label: 'Search interviews' }}
        canReset={searching}
        onReset={() => setQuery('')}
      />

      {searching && rows.length === 0 ? (
        <Panel title="No match" state="empty" emptyText="No interview matches that search. Check the spelling or clear the search." />
      ) : (
        <>
          <Group title="Upcoming" rows={upcoming} emptyText="Nothing is coming up." onOpen={onOpen} />
          <Group title="Earlier" rows={earlier} emptyText="No earlier interviews." onOpen={onOpen} />
        </>
      )}

      {list.truncated ? <p className="text-xs text-muted-foreground">Showing the first {list.interviews.length} interviews. Search to find the others.</p> : null}
    </div>
  )
}

function ListScreen({ onOpen, comeBackToRef }: { onOpen: (interviewId: number) => void; comeBackToRef: React.RefObject<number | null> }) {
  const interviews = useMyInterviews()
  const { data, loading, failure, retry } = interviews

  // A brief that was closed leaves its row to take focus back, so a keyboard user carries on where they were and does not start again from the top of the page. Done once the list is there.
  React.useEffect(() => {
    const interviewId = comeBackToRef.current
    if (interviewId === null || !data) return
    comeBackToRef.current = null
    document.querySelector<HTMLElement>(`[data-interview-id="${interviewId}"] button`)?.focus()
  }, [comeBackToRef, data])

  const header = <MyScreenHeader title="My interviews" description="The interviews you are on. Open one to read about the candidate before you meet them." />

  // a server that does not have the screen yet (an older back end) is "not available", not an error to try again
  if (failure && data === undefined && failure.kind === 'missing') {
    return (
      <div className="w-full max-w-3xl pb-12">
        {header}
        <Panel title="My interviews" state="empty" emptyText="My interviews is not available on this server yet." />
      </div>
    )
  }

  if (failure && data === undefined) {
    return (
      <div className="w-full max-w-3xl pb-12">
        {header}
        <Panel title="My interviews" state="error" errorText={failure.kind === 'session' ? failure.message : LIST_FAILED} onRetry={failure.kind === 'session' || failure.kind === 'refused' ? undefined : retry} />
      </div>
    )
  }

  if (loading || !data) {
    return (
      <div className="w-full max-w-3xl pb-12">
        {header}
        <Panel title="My interviews" state="loading" />
      </div>
    )
  }

  if (data.interviews.length === 0) {
    return (
      <div className="w-full max-w-3xl pb-12">
        {header}
        <Panel title="My interviews" state="empty" emptyText={NO_INTERVIEWS} />
      </div>
    )
  }

  return (
    <div className="w-full max-w-3xl pb-12">
      {header}
      <List list={data} onOpen={onOpen} />
      {failure ? <p role="alert" className="mt-4 rounded-lg border border-border bg-card px-4 py-2 text-sm text-foreground">{LIST_FAILED}</p> : null}
    </div>
  )
}

/** The interview a link names (`?interview=12`, the address a notice will carry), or null. Read once, when the screen opens. */
function interviewFromAddress(value: string | null | undefined): number | null {
  const text = (value ?? '').trim()
  return /^\d{1,12}$/.test(text) && Number(text) > 0 ? Number(text) : null
}

export function MyInterviews() {
  const params = useSearchParams()
  const [openId, setOpenId] = React.useState<number | null>(() => interviewFromAddress(params?.get('interview')))
  // the interview whose brief was closed last: its row takes focus back when the list is on the page again
  const comeBackToRef = React.useRef<number | null>(null)
  const brief = React.useRef<HTMLDivElement>(null)

  // The list is replaced by the brief, so the button that was pressed leaves the page and focus would fall to the page behind: the brief takes it, and the next Tab is its Back button.
  React.useEffect(() => {
    if (openId !== null) brief.current?.focus()
  }, [openId])

  if (openId !== null) {
    return (
      <div ref={brief} tabIndex={-1} className="focus-visible:outline-none">
        <InterviewBrief
          key={openId}
          interviewId={openId}
          onBack={() => {
            comeBackToRef.current = openId
            setOpenId(null)
          }}
        />
      </div>
    )
  }

  return <ListScreen onOpen={setOpenId} comeBackToRef={comeBackToRef} />
}
