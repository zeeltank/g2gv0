'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  FileSpreadsheet,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  UserRound,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { DashboardFilters } from '@/components/shared/dashboard/dashboard-filters'
import { KpiCard } from '@/components/shared/dashboard/kpi-card'
import { useConfirm } from '@/components/shared/scaffolds/use-confirm'
import { cn } from '@/lib/utils'
import { recruitmentService } from '@/services/talent/recruitment'
import { CandidateAssessmentBlock } from '@/components/domain/talent/recruitment/candidate-assessment-block'
import { AssessmentPaperEditor } from '@/components/domain/talent/recruitment/assessment-paper-editor'
import { AssessmentPlanCard } from '@/components/domain/talent/recruitment/assessment-plan-card'
import { AssessmentExtendTimeDialog, type ExtendTarget } from '@/components/domain/talent/recruitment/assessment-extend-time-dialog' // slice S7B
import { endTimeText } from '@/components/domain/talent/recruitment/assessment-time-format' // slice S7B
import { AssessmentRanking } from '@/components/domain/talent/recruitment/assessment-ranking'
import { AssessmentTestDialog } from '@/components/domain/talent/recruitment/assessment-test-dialog'
import { FIT_HELP, fitText, pagerText, postingsLine, roleGuidance, templateStrategyLine } from '@/components/domain/talent/recruitment/assessment-format'
import { AssessmentRolePicker } from '@/components/domain/talent/recruitment/assessment-role-picker'
import { AssessmentRoleRequirements } from '@/components/domain/talent/recruitment/assessment-role-requirements'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { roleRequirementsHref } from '@/lib/competency/career-readiness'
import { countActive, moreSelect, selectField } from '@/lib/talent/filter-state'
import type {
  AssessmentBlueprintApi,
  AssessmentBlueprintPayload,
  AssessmentJobRoleApi,
  CandidateAssessmentReportApi,
  CandidateAssessmentRowApi,
  CandidateAssessmentSummaryApi,
  InvitableApplicationApi,
} from '@/types/recruitment'

/** The header cells of the results table in sentence case, not the capitals the shared table head carries. */
const TH = 'normal-case tracking-normal font-medium'

/**
 * HR — CANDIDATE ASSESSMENTS, the whole round on one tab.
 *
 * It lives on the Recruitment screen (the "Candidate assessments" tab), next to the candidates it is sent to. It used to be a tab of Competency Assessments, which is
 * about employees; the server answers it to the administrator, HR and the recruiter only (profile:admin,hr,recruiter).
 *
 * Everything behind this screen already existed and had no way in: the paper
 * generator, the magic-link mint, the AI marking, the pass/fail decision. What
 * was missing was the SETUP. An invitation looks up an "exam template" for the
 * posting's job role and refuses without one, and there was no screen to create
 * one — so the Invite button on the candidate card failed every single time it
 * was pressed, on every organisation.
 *
 * The tab therefore carries two halves and leads with the one that unblocks the
 * other:
 *
 *   Results    — every assessment sent, who sent it, and how it ended.
 *   Templates  — the standing decision per job role: which kinds of question,
 *                how many, out of how many marks, and the mark that qualifies.
 *
 * ── ONE TEMPLATE PER JOB ROLE ───────────────────────────────────────────────
 *
 * A database constraint, not a screen rule, so the form says so up front rather
 * than letting HR fill six fields and then rejecting the save.
 *
 * ── THE TEMPLATE IS NOT THE PAPER ───────────────────────────────────────────
 *
 * A fresh paper is written per invitation, so two candidates for the same role
 * never sit an identical exam they could pass between them. That is why this
 * screen shows a template's SHAPE (types, counts, marks) and never its
 * questions — the questions do not exist until somebody is invited.
 */

/** Rows of the report read at a time. */
const REPORT_PAGE_SIZE = 50

/** The choices of the Outcome filter (the filter row adds "All" in front). */
const OUTCOMES = [
  { value: 'pass', label: 'Qualified' },
  { value: 'fail', label: 'Not qualified' },
  { value: 'pending', label: 'Awaiting result' },
]

/**
 * Why an invite would fail, said before the button is pressed.
 *
 * Only the first two are dead ends. A posting with no job role, or a role with
 * no template, can still be assessed by choosing a template by hand - which
 * matters because not one posting in the installation had a job role recorded
 * against it until this release.
 */
const BLOCKERS: Record<string, { message: string; fatal: boolean }> = {
  no_email: { message: 'No email address on the application', fatal: true },
  no_posting: { message: 'Not linked to a job posting', fatal: true },
  no_jobrole: { message: 'Its posting has no job role — pick an exam below', fatal: false },
  no_blueprint: { message: 'No template for this role — pick one below', fatal: false },
}

const EMPTY_DRAFT: AssessmentBlueprintPayload = {
  jobrole_id: 0,
  title: '',
  test_types: ['aptitude'],
  question_count: 10,
  total_marks: 100,
  qualification_marks: 40,
  time_limit_minutes: 45,
  is_active: true,
}

/** A new test of a plan (a server that has the round-wise tests): a simple test, the first pass mark most organisations start from, a link that works for a week. */
const EMPTY_TEST: AssessmentBlueprintPayload = {
  jobrole_id: 0,
  title: '',
  kind: 'simple',
  test_types: ['aptitude'],
  question_count: 10,
  total_marks: 20,
  pass_percent: 60,
  weight: 1,
  auto_advance: true,
  valid_days: 7,
  time_limit_minutes: 30,
  is_active: true,
}

/** The queue filter: the candidates a person has to decide for. */
const QUEUES = [{ value: 'needs_decision', label: 'Needs a decision' }]

/** The shortlist decision filter. */
const DECISIONS = [
  { value: 'none', label: 'No decision yet' },
  { value: 'advance', label: 'Move to interview' },
  { value: 'hold', label: 'Hold' },
  { value: 'decline', label: 'Do not move forward' },
]

function statusVariant(status: string) {
  switch (status) {
    case 'graded':
      return 'success' as const
    case 'submitted':
      return 'processing' as const
    case 'started':
      return 'active' as const
    default:
      return 'pending' as const
  }
}

/** "invited" is what the database calls it; "Link sent" is what HR calls it. */
function statusLabel(status: string) {
  switch (status) {
    case 'invited':
      return 'Link sent'
    case 'started':
      return 'In progress'
    case 'submitted':
      return 'Awaiting result'
    case 'graded':
      return 'Marked'
    default:
      return status
  }
}

function shortDate(value: string | null) {
  if (!value) return '—'
  const parsed = new Date(value.replace(' ', 'T'))
  if (Number.isNaN(parsed.getTime())) return value.slice(0, 10)
  return parsed.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })
}

export function CmCandidateAssessments() {
  const [view, setView] = useState<'results' | 'templates' | 'ranking'>('results')
  const { confirm, confirmDialog } = useConfirm()

  /* -- Report -- */
  const [rows, setRows] = useState<CandidateAssessmentRowApi[]>([])
  const [summary, setSummary] = useState<CandidateAssessmentSummaryApi | null>(null)
  const [jobs, setJobs] = useState<Array<{ id: number; title: string }>>([])
  const [statuses, setStatuses] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [outcome, setOutcome] = useState('')
  const [jobId, setJobId] = useState('')
  /* Round-wise tests: the three filters that live inside "More filters" (Test, Queue, Decision). */
  const [roundNo, setRoundNo] = useState('')
  const [queue, setQueue] = useState('')
  const [decision, setDecision] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  /* The page of the report. It is kept with the filters it was chosen under, so changing a filter starts again at page 1 without the filter row having to know about it. */
  const [pageState, setPageState] = useState({ key: '', page: 1 })
  const [pagination, setPagination] = useState<CandidateAssessmentReportApi['pagination'] | null>(null)
  const filterKey = [search, status, outcome, jobId, roundNo, queue, decision].join('|')
  const page = pageState.key === filterKey ? pageState.page : 1
  const returnFocus = useReturnFocus()
  const { resolveAccessLink } = useSidebarNavigation()

  /* -- Templates -- */
  const [blueprints, setBlueprints] = useState<AssessmentBlueprintApi[]>([])
  const [testTypes, setTestTypes] = useState<Record<string, string>>({})
  const [blueprintsLoading, setBlueprintsLoading] = useState(true)
  /* A server that has the round-wise tests says so; an older one keeps today's screen exactly. */
  const [roundsReady, setRoundsReady] = useState(false)
  const [maxTests, setMaxTests] = useState(8)
  const [planBusy, setPlanBusy] = useState(false)
  const [planNote, setPlanNote] = useState<{ ok: boolean; text: string } | null>(null)
  const [paperFor, setPaperFor] = useState<AssessmentBlueprintApi | null>(null)
  const [copyFor, setCopyFor] = useState<AssessmentBlueprintApi | null>(null)
  /* What a press on a row of Results did (resend, retake, next test): the sentence, and the link when the e-mail could not go. */
  const [rowBusy, setRowBusy] = useState<number | null>(null)
  const [rowNote, setRowNote] = useState<{ ok: boolean; text: string; url?: string } | null>(null)
  const [openRoundNo, setOpenRoundNo] = useState<number | undefined>(undefined)
  /* slice S7B: the row "Give more time" was pressed on (a server that keeps the clock says which rows can have more time). */
  const [extendFor, setExtendFor] = useState<ExtendTarget | null>(null)

  /* -- Dialogs -- */
  const [openApplicationId, setOpenApplicationId] = useState<number | null>(null)
  const [sendOpen, setSendOpen] = useState(false)
  const [draft, setDraft] = useState<AssessmentBlueprintPayload | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const bump = useCallback(() => setRefreshKey((key) => key + 1), [])
  /* What this server's report carries: the test and attempt of each row, the queue and the decision. */
  const report = {
    rounds: rows.some((row) => row.round_no !== undefined) || (summary !== null && summary.needs_decision !== undefined),
    queue: summary !== null && summary.needs_decision !== undefined,
  }

  /* ── the report ───────────────────────────────────────────────────────── */
  const loadReport = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await recruitmentService.getCandidateAssessments({
        search: search || undefined,
        status: status || undefined,
        outcome: outcome || undefined,
        job_id: jobId || undefined,
        round_no: roundNo || undefined,
        queue: queue || undefined,
        decision: decision || undefined,
        page,
        per_page: REPORT_PAGE_SIZE,
      })
      setRows(response.data)
      setSummary(response.summary)
      setJobs(response.jobs)
      setStatuses(response.statuses)
      // a server that sends no pagination (an older one) has sent everything there is: one page
      setPagination(response.pagination ?? null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The assessment report could not be loaded.')
      setRows([])
      setSummary(null)
      setPagination(null)
    } finally {
      setLoading(false)
    }
  }, [search, status, outcome, jobId, roundNo, queue, decision, page])

  useEffect(() => {
    // Debounced, because the search box drives it on every keystroke.
    const timer = setTimeout(() => {
      void loadReport()
    }, 250)
    return () => clearTimeout(timer)
  }, [loadReport, refreshKey])

  /* ── the templates ────────────────────────────────────────────────────── */
  const loadBlueprints = useCallback(async () => {
    setBlueprintsLoading(true)
    try {
      const response = await recruitmentService.getAssessmentBlueprints()
      setBlueprints(response.data)
      setTestTypes(response.test_types)
      setRoundsReady(response.rounds_ready === true)
      setMaxTests(response.max_tests ?? 8)
    } catch {
      setBlueprints([])
    } finally {
      setBlueprintsLoading(false)
    }
  }, [])

  useEffect(() => {
    // queueMicrotask, because react-hooks/set-state-in-effect is an ERROR in
    // this repo and loadBlueprints sets its loading flag on its first line.
    queueMicrotask(() => {
      void loadBlueprints()
    })
  }, [loadBlueprints, refreshKey])

  const saveDraft = useCallback(async () => {
    if (!draft) return
    setSaving(true)
    setFormError(null)
    try {
      const saved = await recruitmentService.saveAssessmentBlueprint(draft)
      setDraft(null)
      bump()

      // a new simple test needs its paper: open the editor on it, with the test as the server now has it
      if (roundsReady && !draft.id && draft.kind === 'simple' && saved.data?.id) {
        const fresh = await recruitmentService.getAssessmentBlueprints()
        const made = fresh.data.find((blueprint) => blueprint.id === saved.data.id)
        if (made) setPaperFor(made)
      }
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'The template could not be saved.')
    } finally {
      setSaving(false)
    }
  }, [draft, bump, roundsReady])

  const removeBlueprint = useCallback(
    async (blueprint: AssessmentBlueprintApi) => {
      const name = blueprint.title || blueprint.jobrole || 'this template'
      const sent = (blueprint.sittings ?? 0) > 0
      const yes = await confirm(roundsReady
        ? {
            title: sent ? `Pause ${name}?` : `Remove ${name}?`,
            description: sent
              ? 'Candidates have already been sent this test, so it cannot be removed. It is paused instead: nobody new will be sent it, and everything already sat is kept.'
              : 'Candidates for this role will no longer be sent this test.',
            confirmLabel: sent ? 'Pause test' : 'Remove test',
          }
        : {
            title: `Remove ${name}?`,
            description: 'Candidates for this role cannot be sent this exam until you create another template for it.',
            confirmLabel: 'Remove template',
          })
      if (!yes) return
      try {
        const response = await recruitmentService.deleteAssessmentBlueprint(blueprint.id)
        setPlanNote({ ok: true, text: response.message })
      } catch (cause) {
        setPlanNote({ ok: false, text: cause instanceof Error ? cause.message : 'The test could not be removed.' })
      }
      bump()
    },
    [bump, confirm, roundsReady],
  )

  /* ── the plan: pause, move, copy ──────────────────────────────────────────────────────────────────────────── */
  const runPlan = useCallback(
    async (work: () => Promise<{ message: string }>) => {
      setPlanBusy(true)
      setPlanNote(null)
      try {
        const response = await work()
        setPlanNote({ ok: true, text: response.message })
      } catch (cause) {
        setPlanNote({ ok: false, text: cause instanceof Error ? cause.message : 'That could not be done.' })
      } finally {
        setPlanBusy(false)
        bump()
      }
    },
    [bump],
  )

  const pauseTest = useCallback((test: AssessmentBlueprintApi, paused: boolean) => runPlan(() => recruitmentService.pauseAssessmentBlueprint(test.id, paused)), [runPlan])

  const moveTest = useCallback(
    (test: AssessmentBlueprintApi, direction: 'up' | 'down') => {
      const plan = blueprints.filter((other) => other.jobrole_id === test.jobrole_id).sort((a, b) => (a.round_no ?? 1) - (b.round_no ?? 1))
      const at = plan.findIndex((other) => other.id === test.id)
      const to = direction === 'up' ? at - 1 : at + 1
      if (at < 0 || to < 0 || to >= plan.length) return Promise.resolve()
      const order = plan.map((other) => other.id)
      ;[order[at], order[to]] = [order[to], order[at]]

      return runPlan(() => recruitmentService.reorderAssessmentPlan(test.jobrole_id, order))
    },
    [blueprints, runPlan],
  )

  /* ── a press on a row of Results ─────────────────────────────────────────────────────────────────────────── */
  const pressRow = useCallback(
    async (row: CandidateAssessmentRowApi, kind: 'resend' | 'retake' | 'next') => {
      const next = row.actions?.next
      const blueprintId = kind === 'next' ? next?.blueprint_id : (row.blueprint_id ?? undefined)

      if (kind === 'retake') {
        const yes = await confirm({
          title: `Let ${row.candidate} sit Test ${row.round_no ?? 1} again?`,
          description: 'A new attempt is sent. The first attempt, its answers and its result are kept.',
          confirmLabel: 'Send a new attempt',
        })
        if (!yes) return
      }

      setRowBusy(row.id)
      setRowNote(null)
      try {
        const response = await recruitmentService.inviteAssessment(row.application_id, blueprintId ?? undefined, { retake: kind === 'retake' })
        setRowNote({ ok: true, text: response.message, url: response.data?.email_sent ? undefined : response.data?.url })
      } catch (cause) {
        setRowNote({ ok: false, text: cause instanceof Error ? cause.message : 'The test could not be sent.' })
      } finally {
        setRowBusy(null)
        bump()
      }
    },
    [bump, confirm],
  )

  /* the plan of each role, in test order */
  const plans = useMemo(() => {
    const byRole = new Map<number, AssessmentBlueprintApi[]>()
    for (const blueprint of blueprints) byRole.set(blueprint.jobrole_id, [...(byRole.get(blueprint.jobrole_id) ?? []), blueprint])

    return [...byRole.values()].map((tests) => tests.sort((a, b) => (a.round_no ?? 1) - (b.round_no ?? 1)))
  }, [blueprints])
  const testChoices = useMemo(() => {
    const most = blueprints.reduce((highest, blueprint) => Math.max(highest, blueprint.round_no ?? 1), 0)

    return Array.from({ length: most }, (_, index) => ({ value: String(index + 1), label: `Test ${index + 1}` }))
  }, [blueprints])

  const rolesWithoutTemplate = useMemo(
    () => rows.filter((row) => !row.blueprint).length,
    [rows],
  )

  return (
    <div className="flex flex-col gap-5">
      {/* ── Heading ────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold text-foreground">Candidate assessments</h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Set the exam for a job role once, then send it to any candidate applying for that role.
            They sit it from a personal link with no account, and it is marked automatically against
            the qualifying mark you set.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={bump} disabled={loading}>
            <RefreshCw className={cn('mr-1.5 size-3.5', loading && 'animate-spin')} aria-hidden="true" />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={(event) => {
              returnFocus.remember(event.currentTarget)
              setSendOpen(true)
            }}
          >
            <Send className="mr-1.5 size-3.5" aria-hidden="true" />
            Send assessment
          </Button>
        </div>
      </div>

      {/* ── The one thing that stops everything, said once and loudly ───── */}
      {!blueprintsLoading && blueprints.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning-foreground" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-foreground">No exam templates yet</p>
              <p className="text-xs text-muted-foreground">
                An assessment cannot be sent until the job role has a template. It takes about a
                minute to set one up.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            onClick={(event) => {
              returnFocus.remember(event.currentTarget)
              setView('templates')
              setDraft({ ...EMPTY_DRAFT })
            }}
          >
            <Plus className="mr-1.5 size-3.5" aria-hidden="true" />
            Set up the first one
          </Button>
        </div>
      )}

      {/* ── Inner views ────────────────────────────────────────────────── */}
      <div role="group" aria-label="Candidate assessment views" className="flex items-center gap-1 rounded-lg bg-muted/40 p-1 self-start">
        {([
          ['results', 'Results', rows.length],
          ['ranking', 'Ranking', null],
          ['templates', 'Exam templates', blueprints.length],
        ] as const).map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            onClick={() => setView(id)}
            className={cn(
              'flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              view === id
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {label}
            {count !== null && <span className="text-xs font-normal tabular-nums text-muted-foreground">{count}</span>}
          </button>
        ))}
      </div>

      {view === 'ranking' ? (
        <AssessmentRanking />
      ) : view === 'results' ? (
        <>
          {/* ── Tiles. Counted server-side over the SAME filtered set as the
                 table, so narrowing the filters narrows these too. ─────── */}
          <div className={cn('grid grid-cols-2 gap-4 sm:grid-cols-3', summary?.needs_decision !== undefined ? 'xl:grid-cols-7' : 'xl:grid-cols-6')}>
            {([
              ['Sent', String(summary?.total ?? 0), 'assessments sent'],
              ['In progress', String((summary?.invited ?? 0) + (summary?.started ?? 0)), `of ${summary?.total ?? 0} sent`],
              ['Awaiting result', String(summary?.submitted ?? 0), `of ${summary?.total ?? 0} sent`],
              ['Qualified', String(summary?.passed ?? 0), `of ${summary?.total ?? 0} sent`],
              ['Not qualified', String(summary?.failed ?? 0), `of ${summary?.total ?? 0} sent`],
              [
                'Average score',
                summary?.avg_percent === null || summary?.avg_percent === undefined
                  ? '—'
                  : `${summary.avg_percent}%`,
                'across marked assessments',
              ],
              // a candidate a person has to decide for: a test not passed, or a pass whose next test was not sent (round-wise tests only)
              ...(summary?.needs_decision !== undefined ? ([['Needs a decision', String(summary.needs_decision), 'candidates waiting for you']] as const) : []),
            ] as ReadonlyArray<readonly [string, string, string]>).map(([label, value, caption]) => (
              <KpiCard
                key={label}
                label={label}
                value={value}
                caption={caption}
                state={loading && summary === null ? 'loading' : 'ready'}
              />
            ))}
          </div>

          {/* ── Filters: the one filter row. The server filters; the search is sent once typing pauses. ─────────────────────────── */}
          <DashboardFilters
            ariaLabel="Candidate assessment filters"
            search={{ value: search, onSearch: setSearch, placeholder: 'Search candidate, email or position…', label: 'Search candidate, email or position' }}
            fields={[
              selectField({ key: 'stage', label: 'Stage', value: status, options: statuses.map((value) => ({ value, label: statusLabel(value) })), onChange: setStatus }),
              selectField({ key: 'outcome', label: 'Outcome', value: outcome, options: OUTCOMES, onChange: setOutcome }),
              selectField({ key: 'position', label: 'Position', value: jobId, options: jobs.map((job) => ({ value: String(job.id), label: job.title })), onChange: setJobId }),
            ]}
            more={report.rounds ? [
              moreSelect({ key: 'round', label: 'Test', value: roundNo, options: testChoices, onChange: setRoundNo }),
              ...(report.queue ? [moreSelect({ key: 'queue', label: 'Waiting for', value: queue, options: QUEUES, onChange: setQueue, allLabel: 'Everyone' })] : []),
              moreSelect({ key: 'decision', label: 'Decision', value: decision, options: DECISIONS, onChange: setDecision }),
            ] : undefined}
            canReset={(search ? 1 : 0) + countActive([status, outcome, jobId, roundNo, queue, decision]) > 0}
            onReset={() => {
              setSearch('')
              setStatus('')
              setOutcome('')
              setJobId('')
              setRoundNo('')
              setQueue('')
              setDecision('')
            }}
          />

          {error && (
            <p className="flex items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
              <Button variant="outline" size="sm" onClick={bump}>
                Try again
              </Button>
            </p>
          )}

          {rowNote && (
            <div role="status" className={cn('flex flex-col gap-1 rounded-md border px-3 py-2 text-sm', rowNote.ok ? 'border-success/40 bg-card text-foreground' : 'border-destructive/40 bg-card text-foreground')}>
              <span>{rowNote.text}</span>
              {rowNote.url && <code className="break-all rounded bg-muted/60 px-2 py-1 text-xs">{rowNote.url}</code>}
            </div>
          )}

          {/* ── The report ──────────────────────────────────────────────── */}
          <div className="overflow-x-auto rounded-lg border border-border/60 bg-card shadow-sm">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className={TH}>Candidate</TableHead>
                  <TableHead className={TH}>Position</TableHead>
                  <TableHead className={TH}>Exam</TableHead>
                  {report.rounds && <TableHead className={TH}>Test</TableHead>}
                  <TableHead className={TH}>Stage</TableHead>
                  <TableHead className={cn(TH, 'w-[190px]')}>Score</TableHead>
                  <TableHead className={TH}>
                    <span title={FIT_HELP}>Fit</span>
                  </TableHead>
                  <TableHead className={TH}>Outcome</TableHead>
                  <TableHead className={TH}>Sent by</TableHead>
                  <TableHead className={TH}>Sent</TableHead>
                  <TableHead className={TH}>Marked</TableHead>
                  {report.rounds && <TableHead className={TH}>Next step</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading &&
                  rows.length === 0 &&
                  Array.from({ length: 4 }).map((_, index) => (
                    <TableRow key={index}>
                      <TableCell colSpan={report.rounds ? 12 : 10}>
                        <Skeleton className="h-6 w-full" />
                      </TableCell>
                    </TableRow>
                  ))}

                {!loading && rows.length === 0 && (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={report.rounds ? 12 : 10} className="py-14 text-center">
                      <div className="flex flex-col items-center gap-2">
                        <FileSpreadsheet className="size-8 text-muted-foreground/40" aria-hidden="true" />
                        <p className="text-sm font-semibold text-foreground">Nothing sent yet</p>
                        <p className="max-w-sm text-xs text-muted-foreground">
                          {blueprints.length === 0
                            ? 'Set up an exam template for a job role first, then candidates for that role can be invited.'
                            : 'Use Send assessment to invite a candidate. Their score and the marking will appear here.'}
                        </p>
                      </div>
                    </TableCell>
                  </TableRow>
                )}

                {rows.map((row) => {
                  const pct =
                    row.score !== null && row.max_score
                      ? Math.round((row.score / row.max_score) * 100)
                      : null
                  // the pass mark in percent, as it was frozen on THIS sitting; an older server sends marks only
                  const passPct =
                    row.pass_percent !== null && row.pass_percent !== undefined
                      ? Math.round(row.pass_percent)
                      : row.pass_mark !== null && row.max_score
                        ? Math.round((row.pass_mark / row.max_score) * 100)
                        : null

                  return (
                    <TableRow
                      key={row.id}
                      className="cursor-pointer"
                      onClick={() => {
                        setOpenRoundNo(row.round_no)
                        setOpenApplicationId(row.application_id)
                      }}
                    >
                      <TableCell>
                        {/* The click is the row's; this button is what a keyboard reaches, and pressing it clicks the row. */}
                        <button type="button" className="flex flex-col rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          <span className="text-sm font-medium text-foreground">{row.candidate}</span>
                          <span className="text-xs text-muted-foreground">{row.email ?? '—'}</span>
                        </button>
                      </TableCell>
                      <TableCell className="text-sm">{row.job_title ?? '—'}</TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          <span className="text-xs font-medium">{row.blueprint ?? '—'}</span>
                          {row.test_types.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {row.test_types.map((type) => (
                                <span
                                  key={type}
                                  className="rounded-md bg-muted/60 px-1.5 py-0.5 text-xs text-muted-foreground"
                                >
                                  {testTypes[type] ?? type}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </TableCell>
                      {report.rounds && (
                        <TableCell className="text-sm tabular-nums">
                          {`Test ${row.round_no ?? 1} of ${Math.max(row.rounds_total ?? 1, row.round_no ?? 1)}`}
                          {(row.attempt_no ?? 1) > 1 && <span className="block text-xs text-muted-foreground">attempt {row.attempt_no}</span>}
                        </TableCell>
                      )}
                      <TableCell>
                        <StatusBadge variant={statusVariant(row.status)}>
                          {statusLabel(row.status)}
                        </StatusBadge>
                      </TableCell>
                      <TableCell>
                        {row.score === null || !row.max_score ? (
                          <span className="text-xs text-muted-foreground">Not marked</span>
                        ) : (
                          <div className="flex flex-col gap-1">
                            <span className="text-sm font-medium tabular-nums text-foreground">
                              {row.score}
                              <span className="text-xs font-normal text-muted-foreground">
                                {' '}
                                / {row.max_score}
                              </span>
                            </span>
                            {/* The pass mark is drawn ON the bar, so a near miss
                                reads as a near miss rather than a number. */}
                            <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-muted">
                              <div
                                className={cn(
                                  'h-full rounded-full',
                                  row.qualified === false ? 'bg-destructive' : 'bg-success',
                                )}
                                style={{ width: `${Math.min(pct ?? 0, 100)}%` }}
                              />
                              {passPct !== null && (
                                <span
                                  className="absolute top-0 h-full w-px bg-foreground/50"
                                  style={{ left: `${Math.min(passPct, 100)}%` }}
                                  title={row.pass_percent !== null && row.pass_percent !== undefined ? `Pass mark: ${row.pass_percent}%` : `Qualifying mark: ${row.pass_mark}`}
                                />
                              )}
                            </div>
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-sm tabular-nums">{fitText(row.fit_percent)}</TableCell>
                      <TableCell>
                        {/* TRI-STATE. null is "being marked", never a fail. */}
                        {row.qualified === null ? (
                          <span className="text-xs text-muted-foreground">Awaiting result</span>
                        ) : row.qualified ? (
                          <StatusBadge variant="success">Qualified</StatusBadge>
                        ) : (
                          <StatusBadge variant="error">Not qualified</StatusBadge>
                        )}
                        {row.needs_decision && <span className="mt-1 block text-xs font-medium text-foreground">Needs a decision</span>}
                        {row.decision?.value && <span className="mt-1 block text-xs text-muted-foreground">{row.decision.label}</span>}
                      </TableCell>
                      <TableCell>
                        <span className="flex items-center gap-1.5 text-xs">
                          <UserRound className="size-3 text-muted-foreground" aria-hidden="true" />
                          {row.invited_by ?? '—'}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs tabular-nums">{shortDate(row.invited_at)}</TableCell>
                      <TableCell className="text-xs tabular-nums">{shortDate(row.graded_at)}</TableCell>
                      {report.rounds && (
                        <TableCell onClick={(event) => event.stopPropagation()}>
                          <div className="flex flex-wrap items-center gap-1">
                            {row.actions?.next && (
                              <Button type="button" size="sm" variant="outline" disabled={rowBusy !== null} onClick={() => void pressRow(row, 'next')}>
                                {rowBusy === row.id ? 'Sending…' : `Invite to test ${row.actions.next.round_no}`}
                              </Button>
                            )}
                            {row.actions?.resend && (
                              <Button type="button" size="sm" variant="ghost" disabled={rowBusy !== null} onClick={() => void pressRow(row, 'resend')}>
                                Resend
                              </Button>
                            )}
                            {row.actions?.retake && (
                              <Button type="button" size="sm" variant="ghost" disabled={rowBusy !== null} onClick={() => void pressRow(row, 'retake')}>
                                Retake
                              </Button>
                            )}
                            {/* slice S7B: only when the server says this test can have more time (it has started, is timed and was not replaced); an older server sends no such key, so no button. */}
                            {row.can_extend === true && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={rowBusy !== null}
                                onClick={(event) => {
                                  returnFocus.remember(event.currentTarget)
                                  setExtendFor({ id: row.id, candidate: row.candidate, roundNo: row.round_no, deadlineAt: row.deadline_at })
                                }}
                              >
                                Give more time
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>

          {rows.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                {pagerText(page, pagination?.per_page ?? REPORT_PAGE_SIZE, pagination?.total ?? summary?.total ?? rows.length, rows.length) ?? `${rows.length} shown`}.
                {' '}Click any row to read the paper, the marks and the reasoning behind each one.
                {rolesWithoutTemplate > 0 && ' Rows with no exam name were sent before their template changed.'}
              </p>
              {(pagination?.last_page ?? 1) > 1 && (
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={loading || page <= 1}
                    onClick={() => setPageState({ key: filterKey, page: page - 1 })}
                  >
                    Previous
                  </Button>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    Page {page} of {pagination?.last_page}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={loading || page >= (pagination?.last_page ?? 1)}
                    onClick={() => setPageState({ key: filterKey, page: page + 1 })}
                  >
                    Next
                  </Button>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        /* ── Templates ───────────────────────────────────────────────────── */
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="max-w-2xl text-sm text-muted-foreground">
              {roundsReady
                ? 'Give a job role a plan of tests: Test 1, Test 2 and so on, each with its own pass mark. Every candidate of a test sits the same paper. A clear pass starts the next test; anything else waits for you.'
                : 'One template per job role. It decides what a candidate for that role is asked, and the mark they must reach to move on to an interview.'}
            </p>
            <Button
              size="sm"
              onClick={(event) => {
                returnFocus.remember(event.currentTarget)
                setDraft(roundsReady ? { ...EMPTY_TEST } : { ...EMPTY_DRAFT })
              }}
            >
              <Plus className="mr-1.5 size-3.5" aria-hidden="true" />
              {roundsReady ? 'New test' : 'New template'}
            </Button>
          </div>

          {planNote && (
            <p role="status" className={cn('rounded-md border px-3 py-2 text-sm text-foreground', planNote.ok ? 'border-success/40 bg-card' : 'border-destructive/40 bg-card')}>
              {planNote.text}
            </p>
          )}

          {blueprintsLoading && <Skeleton className="h-28 w-full" />}

          {roundsReady && plans.map((tests) => (
            <AssessmentPlanCard
              key={tests[0].jobrole_id}
              jobrole={tests[0].jobrole ?? 'Unknown role'}
              department={tests[0].department_name}
              tests={tests}
              maxTests={maxTests}
              busy={planBusy}
              onAdd={() => setDraft({ ...EMPTY_TEST, jobrole_id: tests[0].jobrole_id, title: '' })}
              onCopy={(test) => setCopyFor(test)}
              onEdit={(test) => setDraft({
                id: test.id,
                department_id: test.department_id,
                jobrole_id: test.jobrole_id,
                title: test.title,
                kind: test.kind ?? 'competency',
                test_types: test.test_types,
                question_count: test.question_count,
                total_marks: test.total_marks,
                pass_percent: test.pass_percent ?? undefined,
                weight: test.weight ?? 1,
                auto_advance: test.auto_advance !== false,
                valid_days: test.valid_days ?? 7,
                time_limit_minutes: test.time_limit_minutes,
                is_active: test.is_active,
              })}
              onPaper={(test) => setPaperFor(test)}
              onPause={(test, paused) => void pauseTest(test, paused)}
              onRemove={(test) => void removeBlueprint(test)}
              onMove={(test, direction) => void moveTest(test, direction)}
            />
          ))}

          {!blueprintsLoading && blueprints.length === 0 && (
            <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border py-14 text-center">
              <Layers className="size-8 text-muted-foreground/40" aria-hidden="true" />
              <p className="text-sm font-semibold text-foreground">No templates yet</p>
              <p className="max-w-sm text-xs text-muted-foreground">
                Pick a job role, choose which kinds of question it should ask, and set the qualifying
                mark. Every candidate for that role can then be assessed.
              </p>
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {!roundsReady && blueprints.map((blueprint) => (
              <div
                key={blueprint.id}
                className="flex flex-col gap-3 rounded-lg border border-border/60 bg-card p-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium text-foreground">
                      {blueprint.title || blueprint.jobrole || 'Untitled template'}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      {blueprint.jobrole ?? 'Unknown role'}
                      {blueprint.department_name ? ` · ${blueprint.department_name}` : ''}
                    </span>
                  </div>
                  <StatusBadge variant={blueprint.is_active ? 'success' : 'inactive'}>
                    {blueprint.is_active ? 'Active' : 'Paused'}
                  </StatusBadge>
                </div>

                <div className="flex flex-wrap gap-1">
                  {blueprint.test_types.map((type) => (
                    <span
                      key={type}
                      className="rounded-md border border-border bg-muted/50 px-2 py-0.5 text-xs text-foreground"
                    >
                      {testTypes[type] ?? type}
                    </span>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2 border-t border-border/60 pt-3 text-xs">
                  <span className="text-muted-foreground">
                    Questions <b className="text-foreground tabular-nums">{blueprint.question_count}</b>
                  </span>
                  <span className="text-muted-foreground">
                    Total marks <b className="text-foreground tabular-nums">{blueprint.total_marks}</b>
                  </span>
                  <span className="text-muted-foreground">
                    Qualifies at{' '}
                    <b className="text-foreground tabular-nums">{blueprint.qualification_marks}</b>
                  </span>
                  <span className="text-muted-foreground">
                    Time{' '}
                    <b className="text-foreground tabular-nums">
                      {blueprint.time_limit_minutes ? `${blueprint.time_limit_minutes} min` : 'Open'}
                    </b>
                  </span>
                </div>

                <TemplateFacts blueprint={blueprint} />

                <div className="flex items-center justify-end gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={(event) => {
                      returnFocus.remember(event.currentTarget)
                      setDraft({
                        id: blueprint.id,
                        department_id: blueprint.department_id,
                        jobrole_id: blueprint.jobrole_id,
                        title: blueprint.title,
                        test_types: blueprint.test_types,
                        question_count: blueprint.question_count,
                        total_marks: blueprint.total_marks,
                        qualification_marks: blueprint.qualification_marks,
                        time_limit_minutes: blueprint.time_limit_minutes,
                        is_active: blueprint.is_active,
                      })
                    }}
                  >
                    <Pencil className="mr-1.5 size-3" aria-hidden="true" />
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    onClick={() => void removeBlueprint(blueprint)}
                  >
                    <Trash2 className="mr-1.5 size-3" aria-hidden="true" />
                    Remove
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── The paper, the marks and the reasoning ────────────────────────
          Reuses the block the candidate card already renders, rather than a
          second copy of the same result view that would drift from it. */}
      <Dialog
        open={openApplicationId !== null}
        onOpenChange={(open) => {
          if (!open) {
            setOpenApplicationId(null)
            bump()
          }
        }}
      >
        <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Assessment detail</DialogTitle>
            <DialogDescription>
              The score, the qualifying mark, and the reasoning recorded for every answer.
            </DialogDescription>
          </DialogHeader>
          {openApplicationId !== null && <CandidateAssessmentBlock applicationId={openApplicationId} roundNo={openRoundNo} />}
        </DialogContent>
      </Dialog>

      <SendAssessmentDialog
        blueprints={blueprints}
        onCloseAutoFocus={returnFocus.onCloseAutoFocus}
        open={sendOpen}
        onOpenChange={(open) => {
          setSendOpen(open)
          if (!open) bump()
        }}
      />

      {confirmDialog}

      {/* slice S7B: give a candidate more time. Mounted only while it is open, so it starts fresh each time; what it did is said in the strip above the table. */}
      {extendFor && (
        <AssessmentExtendTimeDialog
          target={extendFor}
          onClose={() => setExtendFor(null)}
          onStale={bump}
          onDone={(done) => {
            const ends = endTimeText(done.deadlineAt)
            setExtendFor(null)
            setRowNote({ ok: true, text: ends ? `${done.message} The test now ends at ${ends}.` : done.message })
            bump()
          }}
          onCloseAutoFocus={returnFocus.onCloseAutoFocus}
        />
      )}

      <AssessmentPaperEditor
        blueprint={paperFor}
        onClose={() => setPaperFor(null)}
        onChanged={bump}
        onCloseAutoFocus={returnFocus.onCloseAutoFocus}
      />

      <CopyPlanDialog
        source={copyFor}
        onClose={() => setCopyFor(null)}
        onDone={(message) => {
          setCopyFor(null)
          setPlanNote({ ok: true, text: message })
          bump()
        }}
        onCloseAutoFocus={returnFocus.onCloseAutoFocus}
      />

      {roundsReady && (
        <AssessmentTestDialog
          draft={draft}
          testTypes={testTypes}
          position={draft && !draft.id ? { number: (plans.find((tests) => tests[0].jobrole_id === draft.jobrole_id)?.length ?? 0) + 1, total: (plans.find((tests) => tests[0].jobrole_id === draft.jobrole_id)?.length ?? 0) + 1 } : null}
          saving={saving}
          error={formError}
          onChange={setDraft}
          onClose={() => {
            setDraft(null)
            setFormError(null)
          }}
          onSave={() => void saveDraft()}
          onCloseAutoFocus={returnFocus.onCloseAutoFocus}
          resolveAccessLink={resolveAccessLink}
        />
      )}

      {!roundsReady && <TemplateDialog
        draft={draft}
        testTypes={testTypes}
        saving={saving}
        error={formError}
        onChange={setDraft}
        onClose={() => {
          setDraft(null)
          setFormError(null)
        }}
        onSave={() => void saveDraft()}
        onCloseAutoFocus={returnFocus.onCloseAutoFocus}
        resolveAccessLink={resolveAccessLink}
      />}
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * Copy a role's plan to another role
 * ------------------------------------------------------------------ */

/** Pick a role that has no test yet and copy the plan there, papers included (a paper is copied, never shared). */
function CopyPlanDialog({
  source,
  onClose,
  onDone,
  onCloseAutoFocus,
}: {
  source: AssessmentBlueprintApi | null
  onClose: () => void
  onDone: (message: string) => void
  onCloseAutoFocus?: (event: Event) => void
}) {
  const [roles, setRoles] = useState<AssessmentJobRoleApi[]>([])
  const [target, setTarget] = useState('')
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!source) return
    let active = true
    queueMicrotask(() => {
      if (!active) return
      setLoading(true)
      setError(null)
      setTarget('')
      recruitmentService
        .getAssessmentJobRoles()
        .then((response) => {
          if (active) setRoles(response.data ?? [])
        })
        .catch((cause: unknown) => {
          if (active) setError(cause instanceof Error ? cause.message : 'The job roles could not be loaded.')
        })
        .finally(() => {
          if (active) setLoading(false)
        })
    })
    return () => {
      active = false
    }
  }, [source])

  if (!source) return null

  // only a role with no test of its own: a plan is copied whole, never merged into another
  const choices = roles.filter((role) => role.id !== source.jobrole_id && (role.tests ?? (role.has_template ? 1 : 0)) === 0)

  const copy = async () => {
    setBusy(true)
    setError(null)
    try {
      const response = await recruitmentService.copyAssessmentPlan(source.id, Number(target))
      onDone(response.message)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The plan could not be copied.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg" onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>Copy plan to another role</DialogTitle>
          <DialogDescription>
            Copies every test of {source.jobrole ?? 'this role'} with its pass mark and its paper. The papers are copied, not shared, so changing one never changes the other.
          </DialogDescription>
        </DialogHeader>

        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-foreground">Copy to</span>
          <Select
            size="sm"
            value={target}
            placeholder={loading ? 'Loading roles…' : choices.length === 0 ? 'No role without tests' : 'Choose a job role…'}
            disabled={loading || choices.length === 0}
            options={choices.map((role) => ({ value: String(role.id), label: role.jobrole }))}
            onChange={setTarget}
          />
          <span className="text-xs text-muted-foreground">Only roles with no test of their own are listed.</span>
        </label>

        {error && <p className="rounded-md border border-destructive/40 bg-card px-3 py-2 text-xs text-foreground">{error}</p>}

        <div className="flex justify-end gap-2 border-t border-border/60 pt-3">
          <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
          <Button size="sm" disabled={busy || !target} onClick={() => void copy()}>{busy ? 'Copying…' : 'Copy plan'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ *
 * Send an assessment
 * ------------------------------------------------------------------ */

/** What a template stands on today and how many postings can use it, on its card. Says nothing the server did not say. */
function TemplateFacts({ blueprint }: { blueprint: AssessmentBlueprintApi }) {
  const strategy = templateStrategyLine(blueprint.strategy_today, blueprint.competency_count)
  const postings = postingsLine(blueprint.open_postings)
  if (!strategy && !postings) return null

  return (
    <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
      {strategy && <span>{strategy}</span>}
      {postings && <span>{postings}</span>}
    </div>
  )
}

function SendAssessmentDialog({
  open,
  onOpenChange,
  blueprints,
  onCloseAutoFocus,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  blueprints: AssessmentBlueprintApi[]
  onCloseAutoFocus?: (event: Event) => void
}) {
  const [applications, setApplications] = useState<InvitableApplicationApi[]>([])
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [hideDone, setHideDone] = useState(true)
  const [sendingId, setSendingId] = useState<number | null>(null)
  const [result, setResult] = useState<{ ok: boolean; message: string; url?: string } | null>(null)
  /* Template chosen by hand, per candidate, when their posting cannot say. */
  const [chosen, setChosen] = useState<Record<number, string>>({})

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const response = await recruitmentService.getInvitableApplications({
        search: search || undefined,
        without_assessment: hideDone,
      })
      setApplications(response.data)
    } catch {
      setApplications([])
    } finally {
      setLoading(false)
    }
  }, [search, hideDone])

  useEffect(() => {
    if (!open) return
    const timer = setTimeout(() => {
      void load()
    }, 250)
    return () => clearTimeout(timer)
  }, [open, load])

  const send = useCallback(
    async (application: InvitableApplicationApi, blueprintId?: number) => {
      setSendingId(application.id)
      setResult(null)
      try {
        const response = await recruitmentService.inviteAssessment(application.id, blueprintId)
        setResult({
          ok: true,
          message: response.message,
          url: response.data?.url,
        })
        await load()
      } catch (cause) {
        setResult({
          ok: false,
          message: cause instanceof Error ? cause.message : 'The assessment could not be sent.',
        })
      } finally {
        setSendingId(null)
      }
    },
    [load],
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto" onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>Send an assessment</DialogTitle>
          <DialogDescription>
            {blueprints.some((blueprint) => blueprint.round_no !== undefined)
              ? 'Sends the candidate the next test of their job role\'s plan, as a personal link by e-mail. They do not need an account. Everybody sitting a test gets the same paper.'
              : 'A fresh paper is written for the candidate\u2019s job role and emailed to them as a personal link. They do not need an account, and the link expires in seven days.'}
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              className="h-9 pl-8 text-sm"
              placeholder="Search candidates…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <label className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
            <Checkbox checked={hideDone} onCheckedChange={(checked) => setHideDone(checked === true)} />
            Not yet assessed
          </label>
        </div>

        {result && (
          <div
            className={cn(
              'flex flex-col gap-1 rounded-md border px-3 py-2 text-xs',
              result.ok
                ? 'border-success/40 bg-success/10 text-foreground'
                : 'border-destructive/40 bg-destructive/10 text-destructive',
            )}
          >
            <span className="font-semibold">{result.message}</span>
            {result.url && (
              <code className="break-all rounded bg-muted/60 px-2 py-1 text-xs">{result.url}</code>
            )}
          </div>
        )}

        <div className="flex flex-col gap-2">
          {loading && <Skeleton className="h-24 w-full" />}

          {!loading && applications.length === 0 && (
            <p className="py-8 text-center text-xs text-muted-foreground">
              No candidates match. Applications arrive here from the careers page and from
              Recruitment.
            </p>
          )}

          {applications.map((application) => {
            const blocker = application.blocked_reason
              ? BLOCKERS[application.blocked_reason]
              : null
            const needsPick = blocker !== null && !blocker.fatal
            // how the paper for THIS candidate would be written today: from the template their posting names, or the one picked by hand
            const template = blueprints.find((blueprint) => blueprint.id === (application.blueprint_id ?? Number(chosen[application.id] ?? 0)))
            const strategyLine = template ? templateStrategyLine(template.strategy_today, template.competency_count) : null

            return (
            <div
              key={application.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/60 px-3 py-2"
            >
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-semibold text-foreground">{application.name}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {application.job_title ?? 'No posting'}
                  {application.email ? ` · ${application.email}` : ''}
                </span>
                {strategyLine && <span className="truncate text-xs text-muted-foreground">{strategyLine}</span>}
                {application.tests && application.tests.length > 0 && (
                  <span className="truncate text-xs text-muted-foreground">
                    {application.tests.map((test) => `Test ${test.round_no}: ${test.status ? statusLabel(test.status) : 'not sent'}${test.qualified === true ? ' (passed)' : test.qualified === false ? ' (not passed)' : ''}`).join(' · ')}
                  </span>
                )}
              </div>

              {blocker?.fatal ? (
                /* Said BEFORE the button is pressed, not as a 422 afterwards. */
                <span className="flex items-center gap-1.5 text-xs text-warning-foreground">
                  <AlertTriangle className="size-3" aria-hidden="true" />
                  {blocker.message}
                </span>
              ) : (
                <div className="flex items-center gap-2">
                  {application.has_assessment && (
                    <span className="text-xs text-muted-foreground">
                      Already sent · {statusLabel(application.assessment_status ?? '')}
                    </span>
                  )}

                  {/* Only when the posting cannot name the exam itself. Picking
                      one here is what makes a posting with no job role usable
                      without editing it first. */}
                  {needsPick && (
                    <div className="w-[210px]">
                      <Select
                        size="sm"
                        value={chosen[application.id] ?? ''}
                        placeholder={
                          blueprints.length === 0 ? 'No templates yet' : 'Choose an exam…'
                        }
                        disabled={blueprints.length === 0}
                        options={blueprints.map((blueprint) => ({
                          value: String(blueprint.id),
                          label: blueprint.title || blueprint.jobrole || `Template ${blueprint.id}`,
                        }))}
                        onChange={(value) =>
                          setChosen((current) => ({ ...current, [application.id]: value }))
                        }
                      />
                    </div>
                  )}

                  <Button
                    size="sm"
                    disabled={sendingId !== null || (needsPick && !chosen[application.id])}
                    onClick={() =>
                      void send(
                        application,
                        chosen[application.id] ? Number(chosen[application.id]) : undefined,
                      )
                    }
                  >
                    {sendingId === application.id ? (
                      <>
                        <RefreshCw className="mr-1.5 size-3 animate-spin" aria-hidden="true" />
                        Writing questions…
                      </>
                    ) : (
                      <>
                        <Send className="mr-1.5 size-3" aria-hidden="true" />
                        {application.has_assessment ? 'Send again' : 'Send'}
                      </>
                    )}
                  </Button>
                </div>
              )}

              {needsPick && (
                <p className="w-full text-xs text-warning-foreground">
                  <AlertTriangle className="mr-1 inline size-3" aria-hidden="true" />
                  {blocker?.message}
                </p>
              )}
            </div>
            )
          })}
        </div>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ *
 * Create or edit a template
 * ------------------------------------------------------------------ */

function TemplateDialog({
  draft,
  testTypes,
  saving,
  error,
  onChange,
  onClose,
  onSave,
  onCloseAutoFocus,
  resolveAccessLink,
}: {
  draft: AssessmentBlueprintPayload | null
  testTypes: Record<string, string>
  saving: boolean
  error: string | null
  onChange: (draft: AssessmentBlueprintPayload) => void
  onClose: () => void
  onSave: () => void
  onCloseAutoFocus?: (event: Event) => void
  resolveAccessLink: (accessLink: string) => string
}) {
  const [roles, setRoles] = useState<AssessmentJobRoleApi[]>([])
  const [rolesLoading, setRolesLoading] = useState(false)
  /* A failed load is said, with a way to try again: an empty list would read as "this organisation has no job roles". */
  const [rolesError, setRolesError] = useState<string | null>(null)
  const [rolesAttempt, setRolesAttempt] = useState(0)
  /* While the role list is open, Escape closes the list and not the whole dialog. */
  const [pickerOpen, setPickerOpen] = useState(false)

  useEffect(() => {
    if (!draft) return
    let active = true
    queueMicrotask(() => {
      if (!active) return
      setRolesLoading(true)
      setRolesError(null)
      recruitmentService
        .getAssessmentJobRoles()
        .then((response) => {
          if (active) setRoles(response.data ?? [])
        })
        .catch((cause: unknown) => {
          if (!active) return
          setRoles([])
          setRolesError(cause instanceof Error ? cause.message : 'The job roles could not be loaded.')
        })
        .finally(() => {
          if (active) setRolesLoading(false)
        })
    })
    return () => {
      active = false
    }
    // Loaded when the dialog opens (and again on Try again), not on every keystroke in it.
  }, [draft !== null, rolesAttempt]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!draft) return null

  const selectedRole = roles.find((role) => role.id === draft.jobrole_id) ?? null
  const guidance = roleGuidance(selectedRole)

  const set = (patch: Partial<AssessmentBlueprintPayload>) => onChange({ ...draft, ...patch })

  const toggleType = (type: string) => {
    const next = draft.test_types.includes(type)
      ? draft.test_types.filter((value) => value !== type)
      : [...draft.test_types, type]
    set({ test_types: next })
  }

  /* Checked here so the reason is on screen beside the field, not in a toast. */
  const passTooHigh = (draft.qualification_marks ?? 0) > draft.total_marks
  const noTypes = draft.test_types.length === 0
  const noRole = !draft.jobrole_id
  const invalid = passTooHigh || noTypes || noRole

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-h-[85vh] max-w-2xl overflow-y-auto"
        onCloseAutoFocus={onCloseAutoFocus}
        onEscapeKeyDown={(event) => {
          if (pickerOpen) event.preventDefault()
        }}
      >
        <DialogHeader>
          <DialogTitle>{draft.id ? 'Edit exam template' : 'New exam template'}</DialogTitle>
          <DialogDescription>
            This sets the shape of the exam, not its questions — a fresh paper is written for each
            candidate, so two people applying for the same role never sit an identical exam.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-foreground">Job role</span>
            <AssessmentRolePicker
              roles={roles}
              value={draft.jobrole_id ? String(draft.jobrole_id) : ''}
              onChange={(value) => set({ jobrole_id: Number(value) })}
              onOpenChange={setPickerOpen}
              disabled={rolesLoading || Boolean(draft.id)}
              placeholder={rolesLoading ? 'Loading roles…' : 'Search your job roles'}
            />
            <span className="text-xs text-muted-foreground">
              {draft.id
                ? 'The role cannot be changed on an existing template — create a new one instead.'
                : 'Your organisation\'s own job roles. One template per role: if the role already has one, edit that rather than adding a second.'}
            </span>

            {rolesError && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 bg-card px-3 py-2 text-xs text-foreground">
                <span>The job roles could not be loaded. {rolesError}</span>
                <Button type="button" variant="outline" size="sm" onClick={() => setRolesAttempt((value) => value + 1)}>
                  Try again
                </Button>
              </div>
            )}

            {guidance && (
              <p
                className={cn(
                  'flex items-start gap-2 rounded-md px-3 py-2 text-xs',
                  guidance.tone === 'warning' ? 'border border-warning/40 bg-warning/10 text-foreground' : 'bg-muted/40 text-muted-foreground',
                )}
              >
                {guidance.tone === 'warning' && <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning-foreground" aria-hidden="true" />}
                {guidance.text}
              </p>
            )}

            {selectedRole && (
              <AssessmentRoleRequirements
                roleId={selectedRole.id}
                requirementsHref={roleRequirementsHref({ id: selectedRole.id, name: selectedRole.jobrole }, resolveAccessLink)}
              />
            )}
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-foreground">Name (optional)</span>
            <Input
              className="h-9 text-sm"
              placeholder="e.g. Aptitude round — Laravel Engineer"
              value={draft.title ?? ''}
              onChange={(event) => set({ title: event.target.value })}
            />
          </label>

          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-foreground">What the exam asks</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {Object.entries(testTypes).map(([value, label]) => (
                <label
                  key={value}
                  className={cn(
                    'flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-xs transition-colors',
                    draft.test_types.includes(value)
                      ? 'border-primary bg-primary/5 text-foreground'
                      : 'border-border/60 text-muted-foreground hover:border-primary/40',
                  )}
                >
                  <Checkbox
                    checked={draft.test_types.includes(value)}
                    onCheckedChange={() => toggleType(value)}
                  />
                  {label}
                </label>
              ))}
            </div>
            {noTypes && (
              <span className="text-xs text-destructive">Pick at least one kind of question.</span>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-foreground">Questions</span>
              <Input
                type="number"
                min={1}
                max={50}
                className="h-9 text-sm"
                value={draft.question_count}
                onChange={(event) => set({ question_count: Number(event.target.value) })}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-foreground">Total marks</span>
              <Input
                type="number"
                min={1}
                max={1000}
                className="h-9 text-sm"
                value={draft.total_marks}
                onChange={(event) => set({ total_marks: Number(event.target.value) })}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-foreground">Qualifies at</span>
              <Input
                type="number"
                min={0}
                className={cn('h-9 text-sm', passTooHigh && 'border-destructive')}
                value={draft.qualification_marks}
                onChange={(event) => set({ qualification_marks: Number(event.target.value) })}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-foreground">Time limit (min)</span>
              <Input
                type="number"
                min={5}
                max={480}
                className="h-9 text-sm"
                placeholder="Open"
                value={draft.time_limit_minutes ?? ''}
                onChange={(event) =>
                  set({ time_limit_minutes: event.target.value ? Number(event.target.value) : null })
                }
              />
            </label>
          </div>

          {passTooHigh && (
            <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              The qualifying mark is above the total, so nobody could ever reach it. Lower it to{' '}
              {draft.total_marks} or less.
            </p>
          )}

          <p className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            A candidate scoring{' '}
            <b className="text-foreground tabular-nums">
              {draft.qualification_marks} of {draft.total_marks}
            </b>{' '}
            or more moves on to an interview automatically. Below that, they are held for you to
            review — nobody is rejected without a person looking.
          </p>

          <label className="flex items-center gap-2 text-xs text-foreground">
            <Checkbox
              checked={draft.is_active !== false}
              onCheckedChange={(checked) => set({ is_active: checked === true })}
            />
            Active — candidates for this role can be assessed
          </label>

          {error && (
            <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-border/60 pt-3">
            <Button variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button size="sm" disabled={saving || invalid} onClick={onSave}>
              {saving ? 'Saving…' : draft.id ? 'Save changes' : 'Create template'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
