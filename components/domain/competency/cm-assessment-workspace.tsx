'use client'

import React, { useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { CheckCircle2, ChevronDown, Clock, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import { KpiCard } from '@/components/shared/dashboard/kpi-card'
import { PageTabs, TabPanel } from '@/components/shared/scaffolds/page-tabs'
import { useUrlTab } from '@/components/shared/scaffolds/use-url-tab'
import { cn } from '@/lib/utils'
import { useAssessmentWorkspace } from '@/hooks/use-assessment-workspace'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { TALENT_RECRUITMENT_ACCESS_LINK } from '@/lib/gtg-navigation'
// AI generation, hand-writing, review and publish. Opened from "New assessment" in the page header and drawn above the assessment list, so the lists are what
// the screen opens on and a form is there only when somebody asked for one.
import { CmAssessmentGenerator } from './cm-assessment-generator'
import { CmAssessmentAuthor } from './cm-assessment-author'
import { CmAssessmentConsole } from './cm-assessment-console'
import { useCompetencyStudio } from '@/hooks/use-competency-studio'
import { CampaignDetailTabs } from './campaign-detail-tabs'
import type { CampaignDetailTab } from './campaign-detail-tabs'
import { RecordReadersOnly } from './record-readers-only'
import { useRecordReadersGate } from '@/hooks/use-record-readers-gate'
import { MY_ASSESSMENT_LINK } from '@/lib/competency/record-readers'
import { CustomFieldsSection } from '@/components/domain/fields/custom-fields-section'
import { ManageFieldsLink } from '@/components/domain/fields/manage-fields-link'
import { useCustomFields } from '@/lib/fields/use-custom-fields'

/**
 * THE SIX TABS, IN PLAIN WORDS. The `help` line is shown under the strip for the open tab, so nobody has to guess what a tab holds.
 *
 * What each one really is (hp_erp AssessmentCycleController):
 *   Ratings        every participant assessment of every review cycle, newest first, at most 300 (participantRatings)
 *   Rating review  completed assessments flagged `pending_review`; "Mark reviewed" sets review_status = reviewed (calibration)
 *   Approvals      completed assessments with no review decision yet; "Approve" sets review_status = reviewed (approvals)
 * Neither decision changes a proficiency rating: the server says so in reviewAssessment().
 */
export const WORKSPACE_TABS = [
  { id: 'cycles', label: 'Review cycles', help: 'Rounds in which managers rate their team against a framework over a set period. Select one to see its people and ratings.' },
  { id: 'assessments', label: 'Assessments', help: 'Written tests that people sit themselves. Create one, read the draft, publish it, assign it, mark the answers and decide what each result means for a rating.' },
  { id: 'ratings', label: 'Ratings', help: 'Every rating from every review cycle, newest first.' },
  { id: 'rating-review', label: 'Rating review', help: 'Completed assessments flagged for a second look (sometimes called calibration). Mark one as reviewed once its rating has been checked. This records the decision only; it does not change anyone’s proficiency level.' },
  { id: 'approvals', label: 'Approvals', help: 'Completed assessments waiting for a manager’s sign-off. Approving records the decision only; it does not change anyone’s proficiency level.' },
  { id: 'closed', label: 'Closed cycles', help: 'Review cycles that have ended, and how many people finished.' },
] as const

export type WorkspaceTab = (typeof WORKSPACE_TABS)[number]['id']

/** Module-level, because useUrlTab takes it as a dependency; the first id is the one the plain address opens. */
const TAB_IDS: readonly string[] = WORKSPACE_TABS.map((tab) => tab.id)

/** The organisation-wide lists load through the hook under these keys. */
const LIST_KEY: Partial<Record<WorkspaceTab, 'participant' | 'calibration' | 'approvals' | 'closed'>> = {
  ratings: 'participant',
  'rating-review': 'calibration',
  approvals: 'approvals',
  closed: 'closed',
}

/** The server sends at most this many rows to the three organisation-wide queues, so a full list is said to be cut. */
const SERVER_LIMIT = 300
/** Rows drawn before "Show more": a long list is not drawn in one go. */
const PAGE_SIZE = 50

/**
 * WHERE THE OLD "CANDIDATE ASSESSMENTS" TAB LIVES NOW.
 *
 * It is the recruitment side (exam templates and invitations for job candidates), not a competency assessment of employees, so it moved to the Recruitment screen
 * (?tab=candidate-assessments). An old address that asked for it here (?tab=candidates on this screen) is sent there.
 */
export const CANDIDATE_ASSESSMENTS_TAB = 'candidate-assessments'

type BuilderMode = 'ai' | 'hand'

function sentenceCase(value: string) {
  const text = String(value).replace(/_/g, ' ').trim().toLowerCase()
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** What a participant assessment is waiting for, in words a person would use. */
function ratingState(row: { status: string; review_status: string | null }) {
  if (row.review_status === 'reviewed') return { variant: 'success' as const, label: 'Reviewed' }
  if (row.review_status === 'pending_review') return { variant: 'warning' as const, label: 'Awaiting review' }
  if (row.status === 'completed') return { variant: 'processing' as const, label: 'Awaiting sign-off' }
  return { variant: 'default' as const, label: row.status === 'open' ? 'Not started' : sentenceCase(row.status) }
}

/** The status the participants list carries, from AssessmentCycleController::participants(): Not Started, In Progress, Pending Manager, Completed, Overdue. */
function participantState(status: string) {
  if (status === 'Completed') return { variant: 'success' as const, label: 'Completed' }
  if (status === 'Overdue') return { variant: 'error' as const, label: 'Overdue' }
  if (status === 'Pending Manager') return { variant: 'warning' as const, label: 'Waiting for manager' }
  if (status === 'In Progress') return { variant: 'processing' as const, label: 'In progress' }
  return { variant: 'default' as const, label: sentenceCase(status) }
}

const TH = 'h-9 px-3 normal-case tracking-normal font-medium'
const TD = 'px-3 py-2'

function Person({ name, initials, empId }: { name: string; initials: string; empId?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
        {initials}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-foreground">{name}</span>
        {empId ? <span className="block text-xs text-muted-foreground">{empId}</span> : null}
      </span>
    </div>
  )
}

/** Done or waiting. The icon is drawn for the eye; the words are for a screen reader and for anyone who cannot tell the two colours apart. */
function Step({ done, date }: { done: boolean; date?: string | null }) {
  return (
    <span className="inline-flex flex-col items-center gap-0.5">
      {done
        ? <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
        : <Clock className="size-4 text-muted-foreground" aria-hidden="true" />}
      <span className="sr-only">{done ? 'Done' : 'Waiting'}</span>
      {date ? <span className="text-xs text-muted-foreground">{date}</span> : null}
    </span>
  )
}

function ShowMore({ shown, total, noun, onMore }: { shown: number; total: number; noun: string; onMore: () => void }) {
  if (total <= shown) return null
  return (
    <div className="flex items-center justify-between gap-2 border-t border-border px-3 py-2 text-xs text-muted-foreground">
      <span className="tabular-nums">Showing {shown} of {total} {noun}</span>
      <Button variant="outline" size="sm" onClick={onMore}>Show {Math.min(PAGE_SIZE, total - shown)} more</Button>
    </div>
  )
}

function Quiet({ role, children }: { role?: 'status' | 'alert'; children: React.ReactNode }) {
  return <div role={role} className="px-4 py-10 text-center text-sm text-muted-foreground">{children}</div>
}

/**
 * The form a person opens from "New assessment": the AI generator or the hand-written one.
 *
 * Both stay mounted once opened and are only hidden, so a half-written paper is still there when the panel is closed and opened again or when somebody looks at
 * another tab and comes back. Neither fetches anything until it has been asked for.
 */
function BuilderPanel({ mode, opened, visible, onMode, onClose, onChanged }: {
  mode: BuilderMode
  opened: BuilderMode[]
  visible: boolean
  onMode: (mode: BuilderMode) => void
  onClose: () => void
  onChanged: () => void
}) {
  return (
    <div hidden={!visible}>
      <Card className="flex flex-col gap-4 p-4" role="region" aria-label="New assessment">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-medium text-foreground">New assessment</h2>
            <p className="text-xs text-muted-foreground">It is saved as a draft. Nothing reaches anyone until you publish it.</p>
          </div>
          <div className="flex items-center gap-2">
            <div role="group" aria-label="How to create it" className="flex gap-1 rounded-lg bg-muted p-1">
              {([['ai', 'Generate with AI'], ['hand', 'Write by hand']] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={mode === id}
                  onClick={() => onMode(id)}
                  className={cn(
                    'rounded-md px-3 py-1 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    mode === id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close the new assessment form" title="Close">
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        {opened.includes('ai') && (
          <div hidden={mode !== 'ai'}><CmAssessmentGenerator embedded onChanged={onChanged} /></div>
        )}
        {opened.includes('hand') && (
          <div hidden={mode !== 'hand'}><CmAssessmentAuthor embedded onChanged={onChanged} /></div>
        )}
      </Card>
    </div>
  )
}

/**
 * Asks whether this address is an old one for the Candidate assessments tab, and where it lives now.
 *
 * `moving` is true while a person is about to be sent (or while the menu that says where Recruitment is has not arrived), so the review screen is not drawn and its
 * requests are not made for somebody who is only passing through. `blocked` is true when the menu has arrived and this role cannot open Recruitment: they stay here and
 * are told where the tab went.
 */
function useCandidateAssessmentsMove() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { resolveAccessLink, loaded, error } = useSidebarNavigation()

  const asked = searchParams.get('tab') === 'candidates'
  const recruitment = loaded ? resolveAccessLink(TALENT_RECRUITMENT_ACCESS_LINK) : null
  const target = recruitment && recruitment !== '/dashboard' ? `${recruitment}?tab=${CANDIDATE_ASSESSMENTS_TAB}` : null

  useEffect(() => {
    if (asked && target) router.replace(target)
  }, [asked, target, router])

  return {
    moving: asked && !error && (target !== null || !loaded),
    blocked: asked && loaded && target === null,
  }
}

function AssessmentWorkspaceScreen() {
  const [tab, setTab] = useUrlTab(TAB_IDS) as readonly [WorkspaceTab, (id: string) => void]
  const { blocked: candidatesBlocked } = useCandidateAssessmentsMove()

  // Frameworks come from the studio hook so the picker offers exactly what the framework screen publishes.
  const { frameworks } = useCompetencyStudio()
  const frameworkOptions = useMemo(
    () => [
      { label: 'No framework (ad-hoc)', value: '' },
      ...frameworks.map((framework) => ({ label: framework.name, value: String(framework.id) })),
    ],
    [frameworks],
  )
  // Opens on Overview: it answers "how is this cycle going" without scanning a table.
  const [campaignTab, setCampaignTab] = useState<'overview' | 'participants' | 'ratings' | 'calibration' | 'audit'>('overview')

  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [newCampaignName, setNewCampaignName] = useState('')
  // Was a hardcoded value="self" with a no-op onChange, so the picker looked real but every cycle was created with whatever the server defaulted to.
  const [newCampaignType, setNewCampaignType] = useState('self')
  // Which framework the cycle assesses against - every assessment row already carried a framework_id, the cycle that groups them did not.
  const [newCampaignFramework, setNewCampaignFramework] = useState('')
  const [newCampaignStartDate, setNewCampaignStartDate] = useState('')
  const [newCampaignEndDate, setNewCampaignEndDate] = useState('')
  // The organisation's own questions for this dialog (Platform Services > Field settings): loaded while it is open, sent with the save, where the server checks every one.
  const customFields = useCustomFields({ entity: 's_competency_assessment_cycles', surface: 'create', enabled: createDialogOpen })
  // What the server said about the answers of a cycle it did make (they could not be written): shown on the screen, because the dialog has closed by then.
  const [createNotice, setCreateNotice] = useState<string | null>(null)

  const [builder, setBuilder] = useState<{ mode: BuilderMode; opened: BuilderMode[]; open: boolean } | null>(null)
  // Changes when a draft is saved or published, so the list under the form is read again and shows it.
  const [consoleKey, setConsoleKey] = useState(0)
  const [reviewError, setReviewError] = useState<string | null>(null)
  const [limits, setLimits] = useState<Record<string, number>>({})

  const {
    metrics,
    metricsLoading,
    campaigns,
    campaignsLoading,
    participants,
    participantsLoading,
    selectedCycleId,
    loadParticipants,
    clearSelectedCycle,
    createCampaign,
    creating,
    error,
    tabLoading,
    tabRows,
    closedCampaigns,
    loadTab,
    reviewAssessment,
    reviewing,
  } = useAssessmentWorkspace()

  const limitOf = (key: string) => limits[key] ?? PAGE_SIZE
  const showMore = (key: string) => setLimits((current) => ({ ...current, [key]: (current[key] ?? PAGE_SIZE) + PAGE_SIZE }))

  // ── FILTER OPTIONS COME FROM THE DATA ──────────────────────────────────────
  // Both of these were hardcoded lists. Deriving them means a status that exists can always be filtered for, and a type that does not exist is never offered.
  //
  // `type` is null on every cycle today, so typeOptions correctly collapses to "All types" plus "Not set". THAT IS THE HONEST VIEW - the backend stopped substituting
  // a default for it, and the screen must not reintroduce one.
  const statusOptions = useMemo(() => {
    const seen = Array.from(new Set((campaigns ?? []).map((c) => c.status).filter(Boolean)))
    return [
      { label: 'All statuses', value: 'all' },
      ...seen.map((s) => ({ label: sentenceCase(String(s)), value: String(s) })),
    ]
  }, [campaigns])

  const typeOptions = useMemo(() => {
    const seen = Array.from(new Set((campaigns ?? []).map((c) => c.type).filter(Boolean)))
    const hasUnset = (campaigns ?? []).some((c) => !c.type)
    return [
      { label: 'All types', value: 'all' },
      ...seen.map((t) => ({ label: String(t), value: String(t) })),
      // Named, not hidden. A cycle with no type is a real state, and the only state any cycle is currently in.
      ...(hasUnset ? [{ label: 'Not set', value: '__unset' }] : []),
    ]
  }, [campaigns])

  // The three organisation-wide queues and the closed cycles load when their tab is opened.
  const listKey = LIST_KEY[tab]
  useEffect(() => {
    if (listKey) queueMicrotask(() => loadTab(listKey))
  }, [listKey, loadTab])

  const handleCampaignClick = (id: string) => {
    loadParticipants(id)
  }

  const handleReview = async (id: string, action: 'approve' | 'calibrate' | 'reject') => {
    setReviewError(null)
    const res = await reviewAssessment(id, action)
    if (res.ok) {
      if (listKey) loadTab(listKey)
    } else {
      setReviewError(res.message ?? 'That decision could not be saved.')
    }
  }

  const datesBackwards = Boolean(newCampaignStartDate && newCampaignEndDate && newCampaignEndDate < newCampaignStartDate)

  const handleCreateSubmit = async () => {
    if (!newCampaignName.trim() || datesBackwards || customFields.loading || !customFields.validate()) return
    setCreateError(null)
    const res = await createCampaign({
      name: newCampaignName,
      type: newCampaignType,
      framework_id: newCampaignFramework ? Number(newCampaignFramework) : undefined,
      start_date: newCampaignStartDate || undefined,
      end_date: newCampaignEndDate || undefined,
      ...(Object.keys(customFields.payload).length > 0 ? { custom_fields: customFields.payload } : {}),
    })
    if (res.ok) {
      setCreateNotice(res.message || null)
      setCreateDialogOpen(false)
      setNewCampaignName('')
      setNewCampaignType('self')
      setNewCampaignFramework('')
      setNewCampaignStartDate('')
      setNewCampaignEndDate('')
      setTab('cycles')
    } else {
      customFields.applyServerErrors(res.error)
      setCreateError(res.message ?? 'The review cycle could not be created.')
    }
  }

  const openBuilder = (mode: BuilderMode) => {
    setTab('assessments')
    setBuilder((current) => ({ mode, open: true, opened: Array.from(new Set([...(current?.opened ?? []), mode])) }))
  }

  const openCreateDialog = () => {
    setCreateError(null)
    setCreateDialogOpen(true)
  }

  /*
   * THE FILTERS THAT WERE NEVER WIRED.
   *
   * statusOptions and typeOptions above are carefully DERIVED from the data, with a long comment explaining why a hardcoded list was wrong - and then neither Select
   * was given a `value` or an `onChange`, and neither search box was given either. All four opened, accepted a choice, and did nothing.
   *
   * A filter that visibly accepts input and does not filter is worse than none: the reader believes the list in front of them is the filtered one.
   */
  const [cycleSearch, setCycleSearch] = useState('')
  const [cycleStatus, setCycleStatus] = useState('all')
  const [cycleType, setCycleType] = useState('all')
  const [participantSearch, setParticipantSearch] = useState('')

  const visibleCampaigns = useMemo(() => {
    const term = cycleSearch.trim().toLowerCase()
    return (campaigns ?? []).filter((c) => {
      if (cycleStatus !== 'all' && String(c.status) !== cycleStatus) return false
      // '__unset' is the sentinel typeOptions emits for a cycle with no type - which is every cycle today. It matches a null, not a string.
      if (cycleType === '__unset' && c.type) return false
      if (cycleType !== 'all' && cycleType !== '__unset' && String(c.type ?? '') !== cycleType) return false
      if (term && !String(c.name ?? '').toLowerCase().includes(term)) return false
      return true
    })
  }, [campaigns, cycleSearch, cycleStatus, cycleType])

  const visibleParticipants = useMemo(() => {
    const term = participantSearch.trim().toLowerCase()
    if (!term) return participants ?? []
    return (participants ?? []).filter((person) =>
      String(person.name ?? '').toLowerCase().includes(term)
      || String(person.role ?? '').toLowerCase().includes(term),
    )
  }, [participants, participantSearch])

  const activeCampaign = campaigns.find((c) => c.id === selectedCycleId)
  const help = WORKSPACE_TABS.find((t) => t.id === tab)?.help ?? ''
  const completed = metrics?.completed_assessments ?? 0
  const figure = (value: number | undefined) => (metrics ? String(value ?? 0) : '—')

  const cycleRows = visibleCampaigns.slice(0, limitOf('cycles'))
  const participantRows = visibleParticipants.slice(0, limitOf('participants'))
  const queueRows = tabRows.slice(0, limitOf(tab))
  const closedRows = closedCampaigns.slice(0, limitOf('closed'))
  const queueNoun = tab === 'ratings' ? 'ratings' : tab === 'rating-review' ? 'ratings awaiting review' : 'assessments awaiting sign-off'

  return (
    <div className="flex flex-col gap-4 p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Competency Assessments</h1>
          <p className="text-sm text-muted-foreground">Run review cycles, publish assessments and check how people were rated.</p>
        </div>
        {/* ONE way to start anything new. The three forms that used to be stacked above the list are behind it. There was a second button beside it, "View
            Configuration", disabled for good: the settings it was meant to open are stored by the server and read by nothing, so it was removed rather than
            dressed up as a screen of switches that change nothing. */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button>
              New assessment
              <ChevronDown className="size-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72">
            <DropdownMenuItem onSelect={() => openBuilder('ai')} className="flex-col items-start gap-0.5">
              <span className="font-medium">Generate with AI</span>
              <span className="text-xs text-muted-foreground">Draft questions for a job role. Uses an AI model.</span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => openBuilder('hand')} className="flex-col items-start gap-0.5">
              <span className="font-medium">Write by hand</span>
              <span className="text-xs text-muted-foreground">You write the questions. No AI, no cost.</span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={openCreateDialog} className="flex-col items-start gap-0.5">
              <span className="font-medium">Review cycle</span>
              <span className="text-xs text-muted-foreground">Managers rate their team over a set period.</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      {candidatesBlocked && (
        <p role="status" className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          Candidate assessments now live on the Recruitment screen, which your role cannot open.
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard
          label="Active review cycles"
          value={metrics ? String(metrics.active_campaigns ?? 0) : '—'}
          caption={`of ${campaigns.length} in total`}
          state={metricsLoading ? 'loading' : 'ready'}
        />
        <KpiCard
          label="Overall completion"
          value={metrics ? `${metrics.overall_completion_percent ?? 0}%` : '—'}
          caption={`${completed} of ${metrics?.total_assessments ?? 0} assessments completed`}
          state={metricsLoading ? 'loading' : 'ready'}
        />
        <KpiCard
          label="Waiting for sign-off"
          value={figure(metrics?.pending_manager_ratings)}
          caption={`of ${completed} completed assessments`}
          state={metricsLoading ? 'loading' : 'ready'}
        />
        <KpiCard
          label="Waiting for rating review"
          value={figure(metrics?.pending_calibration)}
          caption={`of ${completed} completed assessments`}
          state={metricsLoading ? 'loading' : 'ready'}
        />
      </div>

      <PageTabs
        tabs={WORKSPACE_TABS}
        active={tab}
        onChange={(id) => { setTab(id); clearSelectedCycle() }}
        label="Competency Assessments sections"
        idPrefix="cawk"
      />
      <p className="text-sm text-muted-foreground">
        {help}
        {listKey && listKey !== 'closed' && tabRows.length >= SERVER_LIMIT ? ` Showing the latest ${SERVER_LIMIT}.` : ''}
      </p>

      {createNotice && (
        <p role="status" className="flex items-start justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          The review cycle was created.{' '}{createNotice}
          <button type="button" onClick={() => setCreateNotice(null)} aria-label="Dismiss this message" className="shrink-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <X className="size-4" aria-hidden="true" />
          </button>
        </p>
      )}

      {reviewError && (
        <p role="alert" className="flex items-start justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {reviewError}
          <button type="button" onClick={() => setReviewError(null)} aria-label="Dismiss this message" className="shrink-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <X className="size-4" aria-hidden="true" />
          </button>
        </p>
      )}

      {/* The form stays mounted (hidden) while another tab is open, so what was typed is still there on the way back. */}
      {builder && (
        <BuilderPanel
          mode={builder.mode}
          opened={builder.opened}
          visible={builder.open && tab === 'assessments'}
          onMode={(mode) => setBuilder((current) => (current ? { ...current, mode, opened: Array.from(new Set([...current.opened, mode])) } : current))}
          onClose={() => setBuilder((current) => (current ? { ...current, open: false } : current))}
          onChanged={() => setConsoleKey((key) => key + 1)}
        />
      )}

      {/* ── REVIEW CYCLES ─────────────────────────────────────────────── */}
      <TabPanel id="cycles" active={tab} idPrefix="cawk">
        <div className={cn('grid items-start gap-4', selectedCycleId && 'lg:grid-cols-2')}>
          <Card className="min-w-0 overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
              <div className="relative min-w-48 max-w-xs flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  aria-label="Search review cycles"
                  placeholder="Search review cycles…"
                  className="h-9 pl-8"
                  value={cycleSearch}
                  onChange={(event) => setCycleSearch(event.target.value)}
                />
              </div>
              {/* DERIVED FROM THE DATA, NOT LISTED HERE. The status list was hardcoded to two values when the data holds four (open, in_progress, completed,
                  overdue), so two real states could never be filtered for. The type list offered "Self + Manager" - a value NO cycle has, because `type` is null on
                  every one of them. A filter that offers a value nothing matches reports an empty result as "none found" rather than "never set". The two selects
                  ARE the filters this list has, so there is no "More filters" button. */}
              <Select
                options={statusOptions}
                placeholder="Status"
                aria-label="Filter by status"
                className="h-9 w-36 bg-background"
                value={cycleStatus}
                onChange={setCycleStatus}
              />
              <Select
                options={typeOptions}
                placeholder="Type"
                aria-label="Filter by type"
                className="h-9 w-36 bg-background"
                value={cycleType}
                onChange={setCycleType}
              />
            </div>

            {campaignsLoading && campaigns.length === 0 ? (
              <Quiet role="status">Loading review cycles…</Quiet>
            ) : visibleCampaigns.length === 0 && campaigns.length === 0 ? (
              /* NOT "no cycles found". Two instruments on this screen measure capability and they are easily confused, so the empty state says which one this is
                 and how it differs from the other. */
              <div className="px-4 py-10 text-center">
                <p className="text-sm font-medium text-foreground">No review cycles yet</p>
                <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
                  A review cycle asks managers to rate their team against a framework over a set period. That is different from an assessment, which people sit and
                  answer themselves; a cycle can use one as its evidence. Use New assessment to start one.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto g2g-scrollbar">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className={TH}>Review cycle</TableHead>
                      {!selectedCycleId && <TableHead className={TH}>Type</TableHead>}
                      <TableHead className={cn(TH, 'text-center')}>People</TableHead>
                      {!selectedCycleId && <TableHead className={TH}>Completion</TableHead>}
                      <TableHead className={TH}>Status</TableHead>
                      {!selectedCycleId && <TableHead className={TH}>Due</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {cycleRows.map((row) => (
                      <TableRow
                        key={row.id}
                        className={cn('cursor-pointer hover:bg-muted/50', selectedCycleId === row.id && 'bg-muted/60')}
                        onClick={() => handleCampaignClick(row.id)}
                      >
                        <TableCell className={cn(TD, 'font-medium text-foreground')}>
                          {/* The click is the row's; this is what a keyboard reaches, and pressing it clicks the row. */}
                          <button
                            type="button"
                            aria-pressed={selectedCycleId === row.id}
                            className="rounded-sm text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {row.name}
                          </button>
                        </TableCell>
                        {!selectedCycleId && (
                          <TableCell className={cn(TD, 'text-muted-foreground')}>{row.type || 'Not set'}</TableCell>
                        )}
                        <TableCell className={cn(TD, 'text-center tabular-nums')}>{row.participants}</TableCell>
                        {!selectedCycleId && (
                          <TableCell className={TD}>
                            <div className="flex items-center gap-2">
                              <span className="w-10 text-xs tabular-nums">{row.completion}%</span>
                              <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                                <div className="h-full rounded-full bg-primary" style={{ width: `${row.completion}%` }} />
                              </div>
                            </div>
                          </TableCell>
                        )}
                        <TableCell className={TD}>
                          <StatusBadge variant={row.status === 'Completed' ? 'success' : 'processing'} label={sentenceCase(row.status)} />
                        </TableCell>
                        {!selectedCycleId && <TableCell className={cn(TD, 'text-muted-foreground')}>{row.date}</TableCell>}
                      </TableRow>
                    ))}
                    {visibleCampaigns.length === 0 && (
                      <TableRow className="hover:bg-transparent">
                        <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">No review cycle matches these filters.</TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            )}

            <ShowMore shown={cycleRows.length} total={visibleCampaigns.length} noun="review cycles" onMore={() => showMore('cycles')} />
            {campaigns.length > 0 && (
              <p className="border-t border-border px-3 py-2 text-xs tabular-nums text-muted-foreground">
                {visibleCampaigns.length} review cycle{visibleCampaigns.length === 1 ? '' : 's'}
                {/* Named explicitly when filtered, so an empty list reads as "nothing matches" rather than "there is nothing". */}
                {visibleCampaigns.length !== campaigns.length && ` of ${campaigns.length}`}
              </p>
            )}
          </Card>

          {/* The chosen cycle. It sits beside the list on a wide screen and under it on a narrow one, and is as tall as its contents. */}
          {selectedCycleId && (
            <Card className="min-w-0 overflow-hidden" role="region" aria-label="Review cycle details">
              <div className="flex flex-col gap-3 border-b border-border p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-lg font-semibold text-foreground">{activeCampaign?.name}</h2>
                    <p className="text-sm text-muted-foreground">
                      {activeCampaign?.type || 'Type not set'} · {activeCampaign?.framework_name || 'No framework'} · {activeCampaign?.participants} people · Due {activeCampaign?.date}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <StatusBadge variant={activeCampaign?.status === 'Completed' ? 'success' : 'processing'} label={sentenceCase(activeCampaign?.status || 'In progress')} />
                    <Button variant="ghost" size="icon" onClick={clearSelectedCycle} aria-label="Close review cycle details" title="Close">
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                {/* IDS ARE DECLARED, NOT DERIVED FROM THE LABEL. This used to be `tab.toLowerCase().split(' ')[0]`, so "Audit Trail" became "audit" and a placeholder
                    printed "we are currently building the audit functionality": a tab that could not say its own name. The count badges that once sat here showed a literal 5 on
                    Ratings and Calibration, in every cycle, in every tenant; the list response carries no such count, so there is no badge. */}
                <PageTabs
                  tabs={[
                    { id: 'overview', label: 'Overview' },
                    { id: 'participants', label: 'People' },
                    { id: 'ratings', label: 'Ratings' },
                    { id: 'calibration', label: 'Rating review' },
                    { id: 'audit', label: 'Audit trail' },
                  ]}
                  active={campaignTab}
                  onChange={(id) => setCampaignTab(id as typeof campaignTab)}
                  label="Review cycle sections"
                  idPrefix="cacycle"
                />
              </div>

              <div className="p-4">
                {campaignTab === 'participants' ? (
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="relative w-full min-w-48 max-w-xs flex-1">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                        <Input
                          aria-label="Search people in this review cycle"
                          placeholder="Search people…"
                          className="h-9 pl-8"
                          value={participantSearch}
                          onChange={(event) => setParticipantSearch(event.target.value)}
                        />
                      </div>
                      {/* These two used to be "View Ratings" and a primary "Start Calibration", and were the only working shortcuts beside four buttons that did
                          nothing (filters, bulk actions, send reminder, a menu per row), which are gone with the row checkboxes that fed them. */}
                      <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" onClick={() => setTab('ratings')}>View all ratings</Button>
                        <Button variant="outline" size="sm" onClick={() => setTab('rating-review')}>Open rating review</Button>
                      </div>
                    </div>

                    {participantsLoading ? (
                      <Quiet role="status">Loading people…</Quiet>
                    ) : (
                      <div className="overflow-x-auto rounded-lg border border-border g2g-scrollbar">
                        <Table>
                          <TableHeader>
                            <TableRow className="hover:bg-transparent">
                              <TableHead className={TH}>Employee</TableHead>
                              <TableHead className={TH}>Role</TableHead>
                              <TableHead className={cn(TH, 'text-center')}>Self</TableHead>
                              <TableHead className={cn(TH, 'text-center')}>Manager</TableHead>
                              <TableHead className={TH}>Status</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {participantRows.map((row) => (
                              <TableRow key={row.assessment_id}>
                                <TableCell className={TD}><Person name={row.name} initials={row.initials} empId={row.emp_id} /></TableCell>
                                <TableCell className={cn(TD, 'text-xs text-muted-foreground')}>{row.role}</TableCell>
                                <TableCell className={cn(TD, 'text-center')}><Step done={row.self} date={row.self ? row.self_date : null} /></TableCell>
                                <TableCell className={cn(TD, 'text-center')}><Step done={row.manager} date={row.manager ? row.manager_date : null} /></TableCell>
                                <TableCell className={TD}>
                                  <StatusBadge variant={participantState(row.status).variant} label={participantState(row.status).label} />
                                </TableCell>
                              </TableRow>
                            ))}
                            {visibleParticipants.length === 0 && (
                              <TableRow className="hover:bg-transparent">
                                <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                                  {participants.length === 0 ? 'Nobody is part of this review cycle yet.' : 'Nobody matches that search.'}
                                </TableCell>
                              </TableRow>
                            )}
                          </TableBody>
                        </Table>
                        <ShowMore shown={participantRows.length} total={visibleParticipants.length} noun="people" onMore={() => showMore('participants')} />
                      </div>
                    )}
                  </div>
                ) : (
                  /* Each of the other four loads only its own endpoint, and only once opened. */
                  <CampaignDetailTabs cycleId={selectedCycleId} tab={campaignTab as CampaignDetailTab} />
                )}
              </div>
            </Card>
          )}
        </div>
      </TabPanel>

      {/* ── ASSESSMENTS (the tests people sit) ────────────────────────── */}
      <TabPanel id="assessments" active={tab} idPrefix="cawk">
        {/* Read a draft, assign it, mark a written answer, turn a result into a rating. Remounted when a draft above is saved or published, so it is listed. */}
        <CmAssessmentConsole key={consoleKey} />
      </TabPanel>

      {/* ── RATINGS, RATING REVIEW, APPROVALS ─────────────────────────── */}
      {(['ratings', 'rating-review', 'approvals'] as const).map((id) => (
        <TabPanel key={id} id={id} active={tab} idPrefix="cawk">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2 text-xs text-muted-foreground">
              <span>{WORKSPACE_TABS.find((t) => t.id === id)?.label}</span>
              <span className="tabular-nums">{tabRows.length} {queueNoun}</span>
            </div>

            {tabLoading ? (
              <Quiet role="status">Loading…</Quiet>
            ) : tabRows.length === 0 ? (
              <Quiet>
                {id === 'rating-review' ? 'Nothing is waiting for a rating review.'
                  : id === 'approvals' ? 'Nothing is waiting for sign-off.'
                  : 'No ratings yet.'}
              </Quiet>
            ) : (
              <div className="overflow-x-auto g2g-scrollbar">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className={TH}>Employee</TableHead>
                      <TableHead className={TH}>Role</TableHead>
                      <TableHead className={TH}>Review cycle</TableHead>
                      <TableHead className={cn(TH, 'text-right')}>Score</TableHead>
                      <TableHead className={cn(TH, 'text-center')}>Self</TableHead>
                      <TableHead className={cn(TH, 'text-center')}>Manager</TableHead>
                      <TableHead className={TH}>Status</TableHead>
                      {id !== 'ratings' && <TableHead className={cn(TH, 'text-right')}>Decision</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {queueRows.map((row) => {
                      const state = ratingState(row)
                      return (
                        <TableRow key={row.assessment_id}>
                          <TableCell className={TD}><Person name={row.name} initials={row.initials} empId={row.emp_id} /></TableCell>
                          <TableCell className={cn(TD, 'max-w-56 truncate text-xs text-muted-foreground')}>{row.role}</TableCell>
                          <TableCell className={cn(TD, 'text-xs text-muted-foreground')}>{row.campaign}</TableCell>
                          <TableCell className={cn(TD, 'text-right tabular-nums')}>{row.score != null ? `${row.score.toFixed(1)}%` : '—'}</TableCell>
                          <TableCell className={cn(TD, 'text-center')}><Step done={row.self} /></TableCell>
                          <TableCell className={cn(TD, 'text-center')}><Step done={row.manager} /></TableCell>
                          <TableCell className={TD}><StatusBadge variant={state.variant} label={state.label} /></TableCell>
                          {id !== 'ratings' && (
                            <TableCell className={cn(TD, 'text-right')}>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={reviewing}
                                aria-label={`${id === 'rating-review' ? 'Mark reviewed' : 'Approve'}: ${row.name}`}
                                onClick={() => handleReview(row.assessment_id, id === 'rating-review' ? 'calibrate' : 'approve')}
                              >
                                {id === 'rating-review' ? 'Mark reviewed' : 'Approve'}
                              </Button>
                            </TableCell>
                          )}
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
            <ShowMore shown={queueRows.length} total={tabRows.length} noun={queueNoun} onMore={() => showMore(id)} />
          </Card>
        </TabPanel>
      ))}

      {/* ── CLOSED CYCLES ─────────────────────────────────────────────── */}
      <TabPanel id="closed" active={tab} idPrefix="cawk">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2 text-xs text-muted-foreground">
            <span>Closed cycles</span>
            <span className="tabular-nums">{closedCampaigns.length} review cycle{closedCampaigns.length === 1 ? '' : 's'}</span>
          </div>
          {tabLoading ? (
            <Quiet role="status">Loading…</Quiet>
          ) : closedCampaigns.length === 0 ? (
            <Quiet>No review cycle has closed yet.</Quiet>
          ) : (
            <div className="overflow-x-auto g2g-scrollbar">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className={TH}>Review cycle</TableHead>
                    <TableHead className={TH}>Framework</TableHead>
                    <TableHead className={cn(TH, 'text-center')}>People</TableHead>
                    <TableHead className={TH}>Completion</TableHead>
                    <TableHead className={TH}>Period</TableHead>
                    <TableHead className={TH}>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {closedRows.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className={cn(TD, 'font-medium text-foreground')}>{c.name}</TableCell>
                      <TableCell className={cn(TD, 'text-muted-foreground')}>{c.framework_name || '—'}</TableCell>
                      <TableCell className={cn(TD, 'text-center tabular-nums')}>{c.participants}</TableCell>
                      <TableCell className={TD}>
                        <div className="flex items-center gap-2">
                          <span className="w-10 text-xs tabular-nums">{c.completion}%</span>
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                            <div className="h-full rounded-full bg-primary" style={{ width: `${c.completion}%` }} />
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className={cn(TD, 'text-xs text-muted-foreground')}>{c.start_date || '—'} to {c.date}</TableCell>
                      <TableCell className={TD}><StatusBadge variant="success" label="Closed" /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <ShowMore shown={closedRows.length} total={closedCampaigns.length} noun="review cycles" onMore={() => showMore('closed')} />
        </Card>
      </TabPanel>

      {/* ── NEW REVIEW CYCLE ──────────────────────────────────────────── */}
      <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New review cycle</DialogTitle>
            <DialogDescription>
              Managers rate their team against a framework over a set period.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 py-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="ca-cycle-name" className="text-sm font-medium text-foreground">Name</label>
              <Input
                id="ca-cycle-name"
                value={newCampaignName}
                onChange={(e) => setNewCampaignName(e.target.value)}
                placeholder="e.g. Q3 2026 performance review…"
                autoComplete="off"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="ca-cycle-type" className="text-sm font-medium text-foreground">Type</label>
              <Select
                id="ca-cycle-type"
                options={[
                  { label: 'Self + Manager', value: 'self' },
                  { label: '360 Degree Review', value: '360' },
                ]}
                value={newCampaignType}
                onChange={setNewCampaignType}
                aria-label="Review cycle type"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="ca-cycle-framework" className="text-sm font-medium text-foreground">Framework</label>
              <Select
                id="ca-cycle-framework"
                options={frameworkOptions}
                value={newCampaignFramework}
                onChange={setNewCampaignFramework}
                placeholder="Select framework"
                aria-label="Framework"
              />
              <p className="text-xs text-muted-foreground">
                Sets which competencies the cycle rates against. Leave blank for an ad-hoc cycle.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="ca-cycle-start" className="text-sm font-medium text-foreground">Start date</label>
                <Input id="ca-cycle-start" type="date" value={newCampaignStartDate} onChange={(e) => setNewCampaignStartDate(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="ca-cycle-end" className="text-sm font-medium text-foreground">End date</label>
                <Input id="ca-cycle-end" type="date" value={newCampaignEndDate} onChange={(e) => setNewCampaignEndDate(e.target.value)} aria-invalid={datesBackwards || undefined} />
              </div>
            </div>
            {datesBackwards && (
              <p role="alert" className="text-xs text-destructive">The end date is before the start date. Choose an end date on or after it.</p>
            )}
            <CustomFieldsSection entity="s_competency_assessment_cycles" surface="create" fields={customFields.fields} values={customFields.values} onChange={customFields.setValues} errors={customFields.errors} />
            {customFields.canManage ? <ManageFieldsLink entity="s_competency_assessment_cycles" surface="create" /> : null}
            {createError && (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{createError}</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleCreateSubmit} disabled={!newCampaignName.trim() || datesBackwards || creating || customFields.loading}>
              {creating ? 'Creating…' : 'Create review cycle'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/**
 * The cycles, their participants and the review queue are everybody's assessments, so the server answers them only to the people who read people records (QF24). Somebody else is told
 * where their own assessments are (My Assessment) and this screen never starts, so it never asks for what it would be refused.
 */
export function CmAssessmentWorkspace() {
  const { allowed, openOwn } = useRecordReadersGate(MY_ASSESSMENT_LINK)
  const moved = useCandidateAssessmentsMove()

  // An old address for the Candidate assessments tab: nothing of this screen is drawn (or asked for) while the person is sent to Recruitment.
  if (moved.moving) {
    return <div role="status" className="p-6 text-sm text-muted-foreground">Opening Candidate assessments in Recruitment…</div>
  }

  return (
    <RecordReadersOnly allowed={allowed} screen="The assessment workspace" own={{ label: 'My Assessment', holds: 'the assessments assigned to you', onOpen: openOwn }}>
      <AssessmentWorkspaceScreen />
    </RecordReadersOnly>
  )
}
