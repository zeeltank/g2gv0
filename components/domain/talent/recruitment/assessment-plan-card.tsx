'use client'

import { ArrowDown, ArrowUp, Copy, FileText, Pause, Pencil, Play, Plus, Trash2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/status-badge'
import { cn } from '@/lib/utils'
import type { AssessmentBlueprintApi } from '@/types/recruitment'

/**
 * A JOB ROLE'S PLAN OF TESTS (Recruitment > Candidate assessments > Exam templates).
 *
 * One card per role. Inside it, its tests in order: "Test 1 of 3", "Test 2 of 3" ... Each test is a row with its own pass mark in percent, weight, how long the link works, whether a clear pass
 * moves the candidate on by itself, and what its one paper looks like. A paper is the same for every candidate of the test.
 *
 * WHAT THE CARD NEVER DOES ITSELF: it calls nothing. Every button reports to the screen, which talks to the server; the card only draws what it is given, so what it shows cannot differ from
 * what the server said. The rules it states in words are the server's, never invented here:
 *   - once ANY candidate was sent ANY test of the plan, the order is locked ("Test 2" must keep meaning the same test) and a test that was sent can be paused but not removed;
 *   - a plan has at most `maxTests` tests;
 *   - nobody is rejected automatically.
 */

export interface AssessmentPlanCardProps {
  /** The role's name, and its department when it has one. */
  jobrole: string
  department?: string | null
  /** The role's tests, in test order. */
  tests: AssessmentBlueprintApi[]
  maxTests: number
  /** A request is running: every button waits. */
  busy?: boolean
  onAdd: () => void
  onCopy: (test: AssessmentBlueprintApi) => void
  onEdit: (test: AssessmentBlueprintApi) => void
  onPaper: (test: AssessmentBlueprintApi) => void
  onPause: (test: AssessmentBlueprintApi, paused: boolean) => void
  onRemove: (test: AssessmentBlueprintApi) => void
  onMove: (test: AssessmentBlueprintApi, direction: 'up' | 'down') => void
}

export const ORDER_LOCKED = 'Candidates have already been sent a test of this plan, so the order can no longer change.'

/** "Test 2 of 3" in sentence case. */
export function testLabel(roundNo: number, total: number): string {
  return `Test ${roundNo} of ${Math.max(total, roundNo)}`
}

/** What the test's paper looks like, in one plain line. */
export function paperLine(test: AssessmentBlueprintApi): string {
  const paper = test.paper

  if (test.kind === 'simple') {
    if (!paper) return 'No paper yet. Write it before candidates can be sent this test.'
    const questions = `${paper.question_count} ${paper.question_count === 1 ? 'question' : 'questions'}`
    if (!paper.published) return `Draft: ${questions}, ${marks(paper.total_marks)} of ${marks(test.total_marks)}. Not sent to anybody until it is published.`

    return `${questions}, ${marks(paper.total_marks)}. Published${paper.locked ? ' and sent' : ''}.`
  }

  if (!paper) return 'Written from the role\'s competencies once, when the first candidate is sent this test.'

  return `Written from the role\'s competencies: ${paper.question_count} ${paper.question_count === 1 ? 'question' : 'questions'}, ${marks(paper.total_marks)}.`
}

function marks(value: number): string {
  const text = Number.isInteger(value) ? String(value) : value.toFixed(1)

  return `${text} ${value === 1 ? 'mark' : 'marks'}`
}

function percentText(value: number | null | undefined): string {
  if (value === null || value === undefined) return 'not set'

  return `${Number.isInteger(value) ? value : value.toFixed(1)}%`
}

export function AssessmentPlanCard({ jobrole, department, tests, maxTests, busy = false, onAdd, onCopy, onEdit, onPaper, onPause, onRemove, onMove }: AssessmentPlanCardProps) {
  const total = tests.length
  const locked = tests.some((test) => (test.sittings ?? 0) > 0)
  const full = total >= maxTests

  return (
    <section aria-label={`Tests for ${jobrole}`} className="flex flex-col gap-3 rounded-lg border border-border/60 bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <h3 className="truncate text-sm font-medium text-foreground">{jobrole}</h3>
          <span className="text-xs text-muted-foreground">
            {total === 1 ? '1 test set up' : `${total} tests set up`}
            {department ? ` · ${department}` : ''}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <Button type="button" variant="outline" size="sm" disabled={busy || full} title={full ? `A plan has at most ${maxTests} tests.` : undefined} onClick={onAdd}>
            <Plus className="mr-1.5 size-3.5" aria-hidden="true" />
            Add a test
          </Button>
          <Button type="button" variant="ghost" size="sm" disabled={busy || total === 0} onClick={() => onCopy(tests[0])}>
            <Copy className="mr-1.5 size-3.5" aria-hidden="true" />
            Copy plan to another role
          </Button>
        </div>
      </div>

      {locked && <p className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">{ORDER_LOCKED}</p>}

      <ol className="flex flex-col gap-2">
        {tests.map((test, index) => {
          const label = testLabel(test.round_no ?? index + 1, total)
          const sent = test.sittings ?? 0
          const paused = test.is_active === false

          return (
            <li key={test.id} aria-label={label} className={cn('flex flex-col gap-2 rounded-md border border-border/60 p-3', paused && 'bg-muted/30')}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 flex-col">
                  <span className="text-sm font-medium text-foreground">
                    {label}
                    {test.title ? <span className="font-normal text-muted-foreground"> · {test.title}</span> : null}
                  </span>
                  <span className="text-xs text-muted-foreground">{test.kind === 'simple' ? 'Simple test: you write the paper' : 'Competency test: written from the role\'s competencies'}</span>
                </div>
                <StatusBadge variant={paused ? 'inactive' : 'success'}>{paused ? 'Paused' : 'Active'}</StatusBadge>
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
                <div><dt className="text-muted-foreground">Pass mark</dt><dd className="font-medium tabular-nums text-foreground">{percentText(test.pass_percent)}</dd></div>
                <div><dt className="text-muted-foreground">Weight</dt><dd className="font-medium tabular-nums text-foreground">{test.weight ?? 1}</dd></div>
                <div><dt className="text-muted-foreground">Link works for</dt><dd className="font-medium tabular-nums text-foreground">{test.valid_days ?? 7} days</dd></div>
                <div><dt className="text-muted-foreground">Moves on</dt><dd className="font-medium text-foreground">{test.auto_advance === false ? 'You decide' : 'Automatically'}</dd></div>
              </dl>

              <p className="text-xs text-muted-foreground">{paperLine(test)}</p>
              {sent > 0 && <p className="text-xs text-muted-foreground">{sent === 1 ? 'Sent to 1 candidate.' : `Sent to ${sent} candidates.`}</p>}

              <div className="flex flex-wrap items-center gap-1">
                <Button type="button" variant="ghost" size="sm" aria-label={`Move ${label} up`} disabled={busy || locked || index === 0} title={locked ? ORDER_LOCKED : undefined} onClick={() => onMove(test, 'up')}>
                  <ArrowUp className="size-3.5" aria-hidden="true" />
                  <span className="ml-1">Up</span>
                </Button>
                <Button type="button" variant="ghost" size="sm" aria-label={`Move ${label} down`} disabled={busy || locked || index === total - 1} title={locked ? ORDER_LOCKED : undefined} onClick={() => onMove(test, 'down')}>
                  <ArrowDown className="size-3.5" aria-hidden="true" />
                  <span className="ml-1">Down</span>
                </Button>
                <Button type="button" variant="ghost" size="sm" aria-label={`Edit ${label}`} disabled={busy} onClick={() => onEdit(test)}>
                  <Pencil className="mr-1.5 size-3" aria-hidden="true" />
                  Edit
                </Button>
                <Button type="button" variant="ghost" size="sm" aria-label={`${test.kind === 'simple' ? 'Write the paper of' : 'See the paper of'} ${label}`} disabled={busy} onClick={() => onPaper(test)}>
                  <FileText className="mr-1.5 size-3" aria-hidden="true" />
                  {test.kind === 'simple' ? 'Paper' : 'See paper'}
                </Button>
                <Button type="button" variant="ghost" size="sm" aria-label={`${paused ? 'Resume' : 'Pause'} ${label}`} disabled={busy} onClick={() => onPause(test, !paused)}>
                  {paused ? <Play className="mr-1.5 size-3" aria-hidden="true" /> : <Pause className="mr-1.5 size-3" aria-hidden="true" />}
                  {paused ? 'Resume' : 'Pause'}
                </Button>
                <Button type="button" variant="ghost" size="sm" aria-label={`Remove ${label}`} title={sent > 0 ? 'Candidates have been sent this test, so it is paused instead of removed.' : undefined} disabled={busy} className="text-destructive hover:text-destructive" onClick={() => onRemove(test)}>
                  <Trash2 className="mr-1.5 size-3" aria-hidden="true" />
                  Remove
                </Button>
              </div>
            </li>
          )
        })}
      </ol>

      <p className="text-xs text-muted-foreground">A clear pass starts the next test. Anything else waits for you. Nobody is rejected automatically.</p>
    </section>
  )
}
