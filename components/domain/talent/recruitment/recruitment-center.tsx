'use client'

import React, { lazy, Suspense, useState, useMemo } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth } from '@/hooks/use-auth'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { TALENT_ONBOARDING_ACCESS_LINK } from '@/lib/gtg-navigation'
import {
  Plus,
  ChevronDown,
  ChevronLeft,
  MoreHorizontal,
  Star,
  Mail,
  Tag,
  MoveRight,
  UserPlus,
  ChevronRight,
  Settings,
} from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { PageTabs, tabButtonId, tabPanelId } from '@/components/shared/scaffolds/page-tabs'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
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
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import {
  canProgressCandidate,
  interviewingLine,
  newlyAppliedLine,
  pipelineStagesWith,
  type Candidate,
  type CandidateStage,
} from './recruitment-data'
import { useRecruitment, useRequisitions } from '@/hooks/use-recruitment'
import { KanbanColumn } from './candidate-kanban'
import { CandidateDetailPanel } from './candidate-detail-panel'
import { TalentProfileView } from '../profile/talent-profile-view'
import { RecruitmentActionDrawer, type RecruitmentAction } from './recruitment-action-drawer'
import { usePosterDownload } from './poster-menu'
import { POSTER_FORMATS, POSTER_FORMAT_LABELS } from '@/lib/poster'
import { recruitmentService } from '@/services/talent'
import { RECRUITMENT_ACCESS_DENIED_MESSAGE, canCancelInterviews, canUseCandidateAssessments } from '@/services/talent/recruitment'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import {
  UNKNOWN, consentNotRecordedLine, interviewBadgeVariant, interviewWhen, isCancellableInterview, isCancelledInterview, matchesConsent, startOnboardingHref, toDateKey,
  type ConsentChoice,
} from './recruitment-format'
import { CancelInterviewDialog, type CancelInterviewTarget } from './cancel-interview-dialog'
import { isHrAdmin } from '@/types/role'
import { InterviewToolsDrawer } from './interview-tools-drawer'
import { InterviewDebriefSheet } from '../interviews/interview-debrief-sheet'
import { AddGuestDialog, GuestAccessDialog, GuestAccessNote } from '../interviews/interview-guest-dialogs'
import { InterviewRemindButton } from '../interviews/interview-remind-button'
import { canSeeGuestDetails } from '@/services/talent/interview-guests'
import { RecruitmentSignalsTab } from './recruitment-signals-tab'
import { BulkRecruiterDialog } from './bulk-recruiter-dialog'
import { BulkTagDialog } from './bulk-tag-dialog'
import { BulkEmailDialog } from './bulk-email-dialog'
import { CandidateTags } from './bulk-tag-chips'
import { openApplicationResume } from './open-application-resume'
import { DashboardFilters } from '@/components/shared/dashboard/dashboard-filters'
import { SegmentedControl, type SegmentedOption } from '@/components/shared/dashboard/segmented-control'
import { choicesOf, countActive, moreSelect, selectField } from '@/lib/talent/filter-state'
import type { InterviewApi } from '@/types/recruitment'

/**
 * The Candidate assessments tab: exam templates and the assessments sent to job candidates. It used to sit on the Competency Assessments screen, which is about
 * employees; its home is here, next to the candidates it is sent to. A tab of its own screen, like Signals: loaded when opened, and it brings its own heading,
 * figures, search and filters, so the hiring figures and the search box of the other tabs are not drawn above it.
 */
const CandidateAssessmentsTab = lazy(() =>
  import('@/components/domain/competency/cm-candidate-assessments').then((m) => ({ default: m.CmCandidateAssessments })),
)
import {
  AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'

// -------------------------------------------------------------------
// KPI Card (reusable within this feature)
// -------------------------------------------------------------------
function KpiCard({
  label,
  value,
  subtitle,
  subtitleColor,
}: {
  label: string
  value: string | number
  subtitle: string
  subtitleColor?: string
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1 p-4">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span className="text-2xl font-semibold tabular-nums tracking-tight text-foreground">{value}</span>
        <span className={cn('text-xs', subtitleColor || 'text-muted-foreground')}>{subtitle}</span>
      </CardContent>
    </Card>
  )
}

function dateKey(value?: string | null) {
  const match = value?.match(/^\d{4}-\d{2}-\d{2}/)
  return match?.[0] ?? null
}

function CandidateCalendar({
  records,
  candidates,
  onCandidateClick,
}: {
  records: InterviewApi[]
  candidates: Candidate[]
  onCandidateClick: (candidate: Candidate) => void
}) {
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1))
  const monthLabel = month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
  // The viewer's own day: toISOString() is the UTC day, which is already tomorrow's date in the evening in the Americas and yesterday's in the morning in India.
  const todayKey = toDateKey(new Date())
  const events = useMemo(() => records.flatMap((record) => {
    const key = dateKey(record.interview_date)
    if (!key) return []
    const candidate = candidates.find((item) => item.id === String(record.applicant_id))
    return [{
      key,
      record,
      candidate,
      name: record.candidate_name
        ?? ([record.first_name, record.last_name].filter(Boolean).join(' ')
          || candidate?.name
          || 'Candidate'),
    }]
  }), [candidates, records])
  const eventsByDay = useMemo(() => {
    const grouped = new Map<string, typeof events>()
    events.forEach((event) => grouped.set(event.key, [...(grouped.get(event.key) ?? []), event]))
    return grouped
  }, [events])
  const cells = useMemo(() => {
    const leading = new Date(month.getFullYear(), month.getMonth(), 1).getDay()
    const totalDays = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
    const cellCount = Math.ceil((leading + totalDays) / 7) * 7
    return Array.from({ length: cellCount }, (_, index) => {
      const day = index - leading + 1
      return day > 0 && day <= totalDays ? day : null
    })
  }, [month])

  return (
    <div className="mt-4 rounded-lg border border-border bg-card p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Interview calendar</h3>
          <p className="mt-1 text-xs text-muted-foreground">Interviews from this organisation; a cancelled one is greyed and struck through. Follow-up and onboarding dates are not part of this view.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" className="size-8" aria-label="Previous month" onClick={() => setMonth((value) => new Date(value.getFullYear(), value.getMonth() - 1, 1))}>
            <ChevronLeft className="size-4" />
          </Button>
          <span className="min-w-32 text-center text-sm font-semibold">{monthLabel}</span>
          <Button variant="outline" size="icon" className="size-8" aria-label="Next month" onClick={() => setMonth((value) => new Date(value.getFullYear(), value.getMonth() + 1, 1))}>
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-7 border-b border-l border-border">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
          <div key={day} className="border-r border-t border-border bg-muted/30 px-2 py-2 text-center text-[11px] font-semibold text-muted-foreground">{day}</div>
        ))}
        {cells.map((day, index) => {
          const key = day == null ? null : `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
          const dayEvents = key ? eventsByDay.get(key) ?? [] : []
          return (
            <div key={`${key ?? 'empty'}-${index}`} className={cn('min-h-28 border-r border-t border-border p-2', !day && 'bg-muted/10')}>
              {day && (
                <div className={cn('mb-2 flex size-6 items-center justify-center rounded-full text-xs font-semibold', key === todayKey && 'bg-primary text-primary-foreground')}>
                  {day}
                </div>
              )}
              <div className="space-y-1">
                {dayEvents.map(({ record, candidate, name }) => (
                  <button
                    key={String(record.id)}
                    type="button"
                    onClick={() => candidate && onCandidateClick(candidate)}
                    disabled={!candidate}
                    className={cn('w-full rounded border px-2 py-1 text-left text-[11px] transition-colors', isCancelledInterview(record.status) ? 'border-border bg-muted/40 text-muted-foreground' : 'border-primary/20 bg-primary/5 text-foreground', candidate && 'hover:border-primary/50')}
                  >
                    {/* A cancelled interview is not a booking: neutral grey, the name struck through, and the word said (never red: nothing went wrong, it was called off). */}
                    <span className={cn('block truncate font-semibold', isCancelledInterview(record.status) && 'line-through')}>{name}</span>
                    <span className="block truncate text-muted-foreground">{record.time || 'Time not set'} · {isCancelledInterview(record.status) ? 'Cancelled' : record.status || 'Scheduled'}</span>
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </div>
      {!events.length && <p className="py-8 text-center text-sm text-muted-foreground">No interview dates have been recorded yet.</p>}
    </div>
  )
}

// -------------------------------------------------------------------
// Stage badge variant helper
// -------------------------------------------------------------------
function getStageVariant(stage: CandidateStage): 'default' | 'active' | 'inactive' | 'pending' | 'error' | 'processing' {
  const map: Record<CandidateStage, 'default' | 'active' | 'inactive' | 'pending' | 'error' | 'processing'> = {
    Applied: 'default',
    Screened: 'processing',
    Assessment: 'pending',
    Interview: 'processing',
    Offer: 'active',
    Hired: 'active',
    Rejected: 'error',
  }
  return map[stage]
}

// -------------------------------------------------------------------
// Tab type
// -------------------------------------------------------------------
type MainTab = 'requisitions' | 'job-openings' | 'candidates' | 'candidate-assessments' | 'interviews' | 'offers' | 'signals'
type CandidateView = 'kanban' | 'table' | 'calendar'

/**
 * Deep links into this screen, used by the Talent Dashboard's Quick Links and
 * KPI cards: ?tab=<MainTab> lands on a tab, ?action=<RecruitmentAction> opens
 * the matching create drawer.
 *
 * Read once, as the initial state, rather than kept in sync with the URL: once
 * the user is here their own clicks own the state, and re-applying the param on
 * every render would reopen a drawer they had just closed.
 */
const DEEP_LINK_TABS: MainTab[] = ['requisitions', 'job-openings', 'candidates', 'candidate-assessments', 'interviews', 'offers', 'signals']
const DEEP_LINK_ACTIONS: RecruitmentAction[] = ['job', 'candidate', 'interview', 'offer']

function readDeepLinkTab(value: string | null): MainTab | null {
  return DEEP_LINK_TABS.includes(value as MainTab) ? (value as MainTab) : null
}

function readDeepLinkAction(value: string | null): RecruitmentAction | null {
  return DEEP_LINK_ACTIONS.includes(value as RecruitmentAction) ? (value as RecruitmentAction) : null
}

const REQUISITION_PAGE_SIZE = 10

/** The recruiter filter's "nobody is assigned" choice. It is never printed: the option says "No recruiter". */
const NO_RECRUITER = '__no-recruiter__'

/** The words each table tab prints in its Status column, and so the choices of that tab's Status filter. */
const JOB_STATUSES = ['Open', 'Closed']
const INTERVIEW_STATUSES = ['Scheduled', 'Completed', 'Cancelled']
const OFFER_STATUSES = ['Draft', 'Sent', 'Accepted', 'Declined', 'Expired']

/** The three ways to look at the candidates: the switch at the right end of the filter row. */
const CANDIDATE_VIEWS: SegmentedOption<CandidateView>[] = [
  { value: 'kanban', label: 'Kanban' },
  { value: 'table', label: 'Table' },
  { value: 'calendar', label: 'Calendar' },
]

/** What a message dialog shows: a plain sentence, optionally a link HR has to pass on, optionally one thing to do next. */
interface Notice {
  title: string
  message: string
  /** A link that exists only here (an invitation, a candidate's answer link): shown to be copied, never navigated. */
  link?: { label: string; url: string; hint: string }
  next?: { label: string; run: () => void }
}

/** A question before something happens. `run` may hand back a Notice to show once it has happened. */
interface Confirmation {
  title: string
  description: string
  /** What the button says, and whether it looks like it destroys something. Reject and delete do; approve, accept and move do not. */
  confirmLabel: string
  tone: 'default' | 'destructive'
  failureTitle: string
  run: () => Promise<Notice | void>
}

function errorText(cause: unknown, fallback: string) {
  return cause instanceof Error && cause.message ? cause.message : fallback
}

/** "AK" for "Asha Kapoor"; the dash for a person who could not be named. */
function initialsOf(name: string) {
  if (!name || name === UNKNOWN) return UNKNOWN
  return name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()
}

/** Up to five page numbers around the current one, so the page you are on is always one of the buttons. */
function pageWindow(page: number, total: number) {
  const size = Math.min(5, total)
  const start = Math.max(1, Math.min(page - Math.floor(size / 2), total - size + 1))
  return Array.from({ length: size }, (_, index) => start + index)
}

// -------------------------------------------------------------------
// Main Component
// -------------------------------------------------------------------
export function RecruitmentCenter() {
  const router = useRouter()
  const { resolveAccessLink } = useSidebarNavigation()
  // '/dashboard' when this profile's menu has no Onboarding row (see startOnboardingHref).
  const onboardingPath = resolveAccessLink(TALENT_ONBOARDING_ACCESS_LINK)
  const {
    candidates,
    jobs,
    jobRecords,
    interviews,
    interviewRecords,
    offers,
    offerRecords,
    peopleById,
    pendingFeedbackCount,
    loading,
    error,
    forbidden,
    refresh,
    moveCandidate,
    stageCounts: backendStageCounts,
    stageLabels,
    consent,
  } = useRecruitment()
  /* The columns of the board with the organisation's own words on them (Master setup > Hiring stages); the stages and their order never change. */
  const stages = useMemo(() => pipelineStagesWith(stageLabels), [stageLabels])
  /*
   * REQUISITIONS PAGE ON THEIR OWN. They were fetched once as the first 50 with no way
   * to reach the rest, and the KPI above counted whatever came back. The list is now
   * one server page at a time and the KPI is the server's own total.
   */
  const [requisitionPage, setRequisitionPage] = useState(1)
  const { requisitions, total: requisitionTotal, loading: requisitionsLoading, fetching: requisitionsFetching, error: requisitionsError, forbidden: requisitionsForbidden } = useRequisitions(requisitionPage, REQUISITION_PAGE_SIZE, peopleById)
  const searchParams = useSearchParams()
  const { user } = useAuth()
  // The server answers the Candidate assessments routes to four roles only (services/talent/recruitment.ts); the tab is not drawn for the others, and a link to it opens Candidates instead.
  const showCandidateAssessments = canUseCandidateAssessments(user?.role)
  const canStartOnboarding = isHrAdmin(user?.role)
  // The people who may schedule an interview may cancel one (the server's gate is the same); everyone else never sees the action or the reason.
  const canCancel = canCancelInterviews(user?.role)
  // State
  // The screen opens on its FIRST tab, Requisitions (the tab row starts there), unless the address names another with ?tab=.
  const [activeTab, setActiveTab] = useState<MainTab>(() => {
    const linked = readDeepLinkTab(searchParams.get('tab'))
    return linked === 'candidate-assessments' && !showCandidateAssessments ? 'candidates' : linked ?? 'requisitions'
  })
  const [candidateView, setCandidateView] = useState<CandidateView>('kanban')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedJob, setSelectedJob] = useState('')
  const [selectedStage, setSelectedStage] = useState('')
  const [selectedSource, setSelectedSource] = useState('')
  const [selectedRecruiter, setSelectedRecruiter] = useState('')
  const [selectedLocation, setSelectedLocation] = useState('')
  const [selectedTag, setSelectedTag] = useState('')
  /** The Consent filter (read only: it narrows the list, it writes nothing). Nothing is chosen until the person chooses. */
  const [selectedConsent, setSelectedConsent] = useState<ConsentChoice>('')
  /** The interview HR is cancelling, named in words; the dialog is drawn only while this is set, so it starts fresh each time. */
  const [cancelling, setCancelling] = useState<CancelInterviewTarget | null>(null)
  /** The dialog is opened from state, so Radix has no trigger to give focus back to: the button or menu that opened it is remembered here. */
  const cancelFocus = useReturnFocus()
  /** Which bulk dialog is open on the ticked candidates (Assign recruiter, Add tag, Send email); each is drawn only while open, so it starts fresh. */
  const [bulkDialog, setBulkDialog] = useState<'recruiter' | 'tags' | 'email' | null>(null)
  /** The bulk dialogs are opened from state, so Radix has no trigger to give focus back to: the bar button that opened one is remembered here. */
  const bulkFocus = useReturnFocus()
  /*
   * THE STATUS FILTER IS PER TAB, NOT SHARED.
   *
   * This was one string across Job Openings, Interviews and Offers, while the
   * OPTIONS differ per tab: Draft/Sent/Accepted/Declined, Scheduled/Completed,
   * Open/Closed. Nothing overlaps.
   *
   * So choosing "Accepted" on Offers and switching to Interviews left
   * tableStatus = 'Accepted'. That value is not among the Interviews options,
   * so the Select fell back to showing its placeholder - "All statuses" - while
   * the filter below still tested `interview.status === 'Accepted'` and matched
   * nothing. The result was an empty table that looked unfiltered: the exact
   * shape where "none" and "hidden" are indistinguishable.
   *
   * Keyed by tab, each tab keeps its own choice and can never be filtered by a
   * value it does not offer.
   */
  const [tableStatusByTab, setTableStatusByTab] = useState<Record<string, string>>({})
  const tableStatus = tableStatusByTab[activeTab] ?? ''
  const setTableStatus = (value: string) =>
    setTableStatusByTab((state) => ({ ...state, [activeTab]: value }))
  const [selectedCandidate, setSelectedCandidateState] = useState<Candidate | null>(null)
  /**
   * The candidate whose drawer was opened by the row action "Report": it opens on the Screening tab, where the hiring rounds and the shortlist decision are. Every other way of opening or
   * closing the drawer goes through `setSelectedCandidate`, which forgets it, so a later plain click on the same row opens on the first tab as it always did.
   */
  const [reportFor, setReportFor] = useState<string | null>(null)
  const setSelectedCandidate = (candidate: Candidate | null) => {
    setReportFor(null)
    setSelectedCandidateState(candidate)
  }
  const openReport = (candidate: Candidate) => {
    setReportFor(candidate.id)
    setSelectedCandidateState(candidate)
  }
  /**
   * The candidate the action drawer opens against.
   *
   * Named for interviews because that was its only use; it now also carries the
   * candidate into "Create offer", which is what lets that form pre-fill. Kept
   * under one name because the drawer takes exactly one `preselectedCandidate`
   * and two states for the same slot would drift.
   */
  const [interviewCandidate, setInterviewCandidate] = useState<Candidate | null>(null)
  const [viewingProfileFor, setViewingProfileFor] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [currentPage, setCurrentPage] = useState(1)
  const [activeAction, setActiveAction] = useState<RecruitmentAction | null>(
    () => readDeepLinkAction(searchParams.get('action')),
  )
  const [interviewTool, setInterviewTool] = useState<'panels' | 'feedback' | 'decision' | null>(null)
  const [decisionInterviewId, setDecisionInterviewId] = useState<string | null>(null)
  // wave 2: the HR debrief of one interview ("Open brief and scorecards"), and where focus goes back to when it closes
  const [debriefInterviewId, setDebriefInterviewId] = useState<number | null>(null)
  const debriefFocus = useReturnFocus()
  // wave 3 (outside guest interviewers): "Add guest" (administrator, HR, recruiter) and "Access details" (administrator and HR ONLY: nothing is asked of the server for anybody else)
  const [guestInterviewId, setGuestInterviewId] = useState<number | null>(null)
  const [guestAccess, setGuestAccess] = useState<{ interviewId: number; participantId: number; name: string } | null>(null)
  const guestFocus = useReturnFocus()
  const seesGuestDetails = canSeeGuestDetails(user?.role)
  const [selectedJobRecord, setSelectedJobRecord] = useState<(typeof jobRecords)[number] | null>(null)
  const [selectedInterviewRecord, setSelectedInterviewRecord] = useState<(typeof interviewRecords)[number] | null>(null)
  const [selectedOfferRecord, setSelectedOfferRecord] = useState<(typeof offerRecords)[number] | null>(null)
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const [confirmBusy, setConfirmBusy] = useState(false)
  /** Every outcome the person has to read: a failure, "not here, go there", or a link to hand over. */
  const [notice, setNotice] = useState<Notice | null>(null)
  /** "Open resume" on a Candidates row (slice S8B): the server's signed address first, the stored one when the server has none; when neither opens, the notice says so in one sentence. */
  const openResume = (candidate: Candidate) => {
    void openApplicationResume({ applicationId: candidate.id, storedAddress: candidate.resume }).then((outcome) => {
      if (outcome.message) setNotice({ title: 'The resume was not opened', message: outcome.message })
    })
  }

  /*
   * The hiring poster download, shared with the job drawer's own menu so the
   * fetch, the filename and the error wording exist once rather than twice.
   *
   * `posterSlug` is null when the organisation has no careers page - 7 of the
   * 12 tenants on live - and the menu items are hidden entirely in that case,
   * because a poster whose Apply link goes nowhere is worse than no poster.
   */
  const [posterNotice, setPosterNotice] = useState<{ ok: boolean; message: string } | null>(null)
  const { slug: posterSlug, busy: posterBusy, download: downloadPoster } = usePosterDownload(
    (notice) => setPosterNotice(notice),
  )
  /*
   * Rows per page is state, not a constant, because the settings button beside
   * the paginator now changes it. It was a fixed 25 and that button did nothing.
   */
  const [pageSize, setPageSize] = useState(25)

  /** The consent choice that counts: only a server that answers for consent can be filtered by it, so a choice made before it stopped answering narrows nothing. */
  const consentChoice: ConsentChoice = consent.known ? selectedConsent : ''

  /** How many filters are actually narrowing the list, for the clear button. The search is counted by itself: a search for the word "all" is still a search, though the filter row reads that word as "no filter". */
  const activeFilterCount = (searchQuery ? 1 : 0) + countActive([selectedJob, selectedStage, selectedSource, selectedRecruiter, selectedLocation, selectedTag, consentChoice])

  /*
   * A CHANGED FILTER GOES BACK TO PAGE 1 AND DROPS THE TICKED ROWS.
   *
   * Page 4 of 25-a-page does not exist once a filter leaves 30 people, so the table
   * showed "76-30 of 30" and an empty body; and a ticked row that the new filter had
   * hidden stayed in `selectedIds`, so "Move stage" would still move someone nobody
   * could see.
   */
  const afterFilterChange = () => { setCurrentPage(1); setSelectedIds([]) }
  const changeSearch = (value: string) => { setSearchQuery(value); afterFilterChange() }
  const changeJob = (value: string) => { setSelectedJob(value); afterFilterChange() }
  const changeStage = (value: string) => { setSelectedStage(value); afterFilterChange() }
  const changeSource = (value: string) => { setSelectedSource(value); afterFilterChange() }
  const changeRecruiter = (value: string) => { setSelectedRecruiter(value); afterFilterChange() }
  const changeLocation = (value: string) => { setSelectedLocation(value); afterFilterChange() }
  const changeTag = (value: string) => { setSelectedTag(value); afterFilterChange() }
  const changeConsent = (value: string) => { setSelectedConsent(value as ConsentChoice); afterFilterChange() }
  /** "Clear filters" on Candidates: the search emptied and every dropdown back to "All", on page 1, with nothing ticked. */
  const clearCandidateFilters = () => {
    setSearchQuery('')
    setSelectedJob('')
    setSelectedStage('')
    setSelectedSource('')
    setSelectedRecruiter('')
    setSelectedLocation('')
    setSelectedTag('')
    setSelectedConsent('')
    afterFilterChange()
  }

  const tabs: { id: MainTab; label: string }[] = [
    { id: 'requisitions', label: 'Requisitions' },
    { id: 'job-openings', label: 'Job Openings' },
    { id: 'candidates', label: 'Candidates' },
    ...(showCandidateAssessments ? [{ id: 'candidate-assessments' as const, label: 'Candidate assessments' }] : []),
    { id: 'interviews', label: 'Interviews' },
    { id: 'offers', label: 'Offers' },
    { id: 'signals', label: 'Signals' },
  ]

  /**
   * THE FILTER ROW OF THE TABLE TABS (Requisitions, Job openings, Interviews, Offers), drawn directly above that tab's list: the search, which the four tabs share (a word typed on one is still there when another opens),
   * and on Job openings, Interviews and Offers the Status of that tab. Requisitions page on the server and have no status to choose, so their row is the search alone.
   */
  const tableFilters = (statuses?: readonly string[]) => {
    const tabName = tabs.find((tab) => tab.id === activeTab)?.label.toLowerCase() ?? ''
    return (
      <div className="mb-4">
        <DashboardFilters
          ariaLabel={`Filter ${tabName}`}
          search={{
            value: searchQuery,
            onSearch: changeSearch,
            // Requisitions come a page at a time, so this narrows the page on screen, and says so.
            placeholder: activeTab === 'requisitions' ? 'Search requisitions on this page…' : `Search ${tabName}…`,
            label: `Search ${tabName}`,
          }}
          fields={statuses ? [selectField({ key: 'status', label: 'Status', value: tableStatus, options: choicesOf(statuses), onChange: setTableStatus })] : []}
          canReset={(searchQuery ? 1 : 0) + (statuses ? countActive([tableStatus]) : 0) > 0}
          onReset={() => { if (statuses) setTableStatus(''); changeSearch('') }}
        />
      </div>
    )
  }

  // Filtered candidates
  const filteredCandidates = useMemo(() => {
    return candidates.filter((c) => {
      if (searchQuery && !c.name.toLowerCase().includes(searchQuery.toLowerCase()) && !c.role.toLowerCase().includes(searchQuery.toLowerCase())) return false
      if (selectedJob && c.jobOpening !== selectedJob) return false
      if (selectedStage && c.stage !== selectedStage) return false
      if (selectedSource && c.source !== selectedSource) return false
      if (selectedRecruiter === NO_RECRUITER) {
        if (c.recruiterId) return false
      } else if (selectedRecruiter && c.recruiter !== selectedRecruiter) return false
      if (selectedLocation && c.location !== selectedLocation) return false
      if (selectedTag && !c.tags.some((tag) => tag.toLowerCase() === selectedTag.toLowerCase())) return false
      if (!matchesConsent(consentChoice, c.consentStatus)) return false
      return true
    })
  }, [candidates, searchQuery, selectedJob, selectedStage, selectedSource, selectedRecruiter, selectedLocation, selectedTag, consentChoice])

  /** The ticked candidates, as the bulk dialogs need them: the name to print and the tags they carry. Never a bare id on screen. */
  const selectedCandidates = useMemo(
    () => candidates.filter((c) => selectedIds.includes(c.id)).map((c) => ({ id: c.id, name: c.name, tags: c.tags })),
    [candidates, selectedIds],
  )

  // Candidates grouped by stage for Kanban
  const candidatesByStage = useMemo(() => {
    const map: Record<CandidateStage, Candidate[]> = {
      Applied: [], Screened: [], Assessment: [], Interview: [], Offer: [], Hired: [], Rejected: [],
    }
    filteredCandidates.forEach((candidate) => {
      const column = map[candidate.stage]
      if (column) column.push(candidate)
    })
    return map
  }, [filteredCandidates])

  // Counts follow the active job/search/filter selection, just like the columns.
  const stageCounts: Record<CandidateStage, number> = useMemo(() => {
    if (!searchQuery && !selectedJob && !selectedStage && !selectedSource && !selectedRecruiter && !selectedLocation && !selectedTag && !consentChoice) {
      return { ...backendStageCounts, Rejected: 0 }
    }
    const counts: Record<CandidateStage, number> = { Applied: 0, Screened: 0, Assessment: 0, Interview: 0, Offer: 0, Hired: 0, Rejected: 0 }
    filteredCandidates.forEach((candidate) => {
      if (candidate.stage in counts) counts[candidate.stage] += 1
    })
    return counts
  }, [backendStageCounts, filteredCandidates, searchQuery, selectedJob, selectedStage, selectedSource, selectedRecruiter, selectedLocation, selectedTag, consentChoice])

  // Unique values for filters
  const uniqueJobs = [...new Set(candidates.map((c) => c.jobOpening))]
  const hasFilterValue = (value: string) => Boolean(value && value !== '—' && value !== '-' && value !== 'N/A')
  const uniqueSources = [...new Set(candidates.map((c) => c.source).filter(hasFilterValue))]
  const uniqueRecruiters = [...new Set(candidates.map((c) => c.recruiter).filter(hasFilterValue))]
  const uniqueLocations = [...new Set(candidates.map((c) => c.location).filter(hasFilterValue))]
  // Tags are one tag whatever their capitals, so the first spelling met is the one offered.
  const uniqueTags = [...new Map(candidates.flatMap((c) => c.tags).map((tag) => [tag.toLowerCase(), tag] as const)).values()].sort((a, b) => a.localeCompare(b))
  const someoneHasNoRecruiter = candidates.some((c) => !c.recruiterId)
  // "216 people have no consent recorded." Nothing when none, and nothing at all from a server that does not answer for consent.
  const consentLine = consent.known ? consentNotRecordedLine(consent.notRecorded) : null

  const sortedJobs = useMemo(
    () => [...jobs].sort((a, b) => Number(a.status === 'Closed') - Number(b.status === 'Closed')),
    [jobs],
  )

  // Pagination. `page` is never past the last page, whatever happened to the list underneath it (a refresh, a move).
  const totalPages = Math.max(1, Math.ceil(filteredCandidates.length / pageSize))
  const page = Math.min(currentPage, totalPages)
  const paginatedCandidates = filteredCandidates.slice((page - 1) * pageSize, page * pageSize)
  const requisitionPages = Math.max(1, Math.ceil(requisitionTotal / REQUISITION_PAGE_SIZE))

  const handleSelectAll = () => {
    if (selectedIds.length === paginatedCandidates.length) {
      setSelectedIds([])
    } else {
      setSelectedIds(paginatedCandidates.map((c) => c.id))
    }
  }

  const handleSelectRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    )
  }

  /** Runs the confirmed action. A refusal from the server is SHOWN - these used to be fire-and-forget, so a rejected accept or a 422 on an offer awaiting approval simply did nothing. */
  async function runConfirmation() {
    const current = confirmation
    if (!current) return
    setConfirmBusy(true)
    try {
      const outcome = await current.run()
      setConfirmation(null)
      if (outcome) setNotice(outcome)
    } catch (cause) {
      setConfirmation(null)
      setNotice({ title: current.failureTitle, message: errorText(cause, 'The change could not be saved. Nothing was changed.') })
    } finally {
      setConfirmBusy(false)
    }
  }

  /**
   * A card or a stage menu asked for a new stage.
   *
   * 'Offer' and 'Hired' are not places a card can be put: they are the RESULT of an
   * offer being made and of an offer being accepted. Setting the status alone left a
   * candidate in Offer with no offer, or Hired with no employee record and no
   * onboarding, and the board looked finished. Those two say where to go instead.
   * Every other move is saved, and if the server refuses it the card goes back and
   * the person is told (it used to snap back with no word).
   */
  async function requestMove(candidateId: string, stage: CandidateStage) {
    const candidate = candidates.find((item) => item.id === candidateId)
    if (!candidate || candidate.stage === stage) return
    if (stage === 'Offer') {
      setNotice({
        title: 'An offer is made, not dragged',
        message: `Moving a card does not create an offer. Create an offer for ${candidate.name}; the candidate moves to ${stageLabels.Offer} once it exists.`,
        next: { label: 'Create offer', run: () => { setInterviewCandidate(candidate); setActiveAction('offer') } },
      })
      return
    }
    if (stage === 'Hired') {
      setNotice({
        title: 'A hire follows an accepted offer',
        message: `${candidate.name} becomes hired when their offer is accepted. Use Accept offer on the Offers tab: it also creates the employee record.`,
        next: { label: 'Go to Offers', run: () => setActiveTab('offers') },
      })
      return
    }
    try {
      await moveCandidate(candidateId, stage as Candidate['stage'])
    } catch (cause) {
      setNotice({ title: `${candidate.name} was not moved`, message: errorText(cause, 'The change could not be saved, so the candidate stays where they were.') })
    }
  }

  /** Mint (or re-issue) the candidate's accept/decline link. Mail is gated per organisation, so the link is always shown to be copied; a refusal (an offer still awaiting internal approval answers 422) is shown in the server's own words. */
  async function makeCandidateLink(offerId: string): Promise<Notice> {
    const res = await recruitmentService.candidateLink(offerId)
    const url = res?.data?.url
    if (!url) throw new Error(res?.message || 'The link could not be created.')
    void navigator.clipboard?.writeText(url).catch(() => undefined)
    // The offers are asked for again (not waited for: the link is what the person came for): a DRAFT offer handed over by link counts as sent from this moment (finish run D13), and its status chip has to say so.
    void refresh()
    return {
      title: 'Candidate link',
      message: res?.message ?? '',
      link: {
        label: res?.data?.email_sent ? 'Emailed to the candidate' : 'Copy this link and send it to the candidate',
        url,
        hint: 'Copied to your clipboard. The link works once and replaces any earlier one.',
      },
    }
  }

  /** An offer that is already sent: the link is made at once, and a refusal is shown in the server's own words. */
  async function issueCandidateLink(offerId: string) {
    try {
      setNotice(await makeCandidateLink(offerId))
    } catch (cause) {
      setNotice({ title: 'The candidate link was not created', message: errorText(cause, 'The link could not be created.') })
    }
  }

  /**
   * A DRAFT offer: making the link sends it (the server marks it sent and starts its 14 days, like a mailed offer), so the person is told before it happens, not after. A refusal (an offer
   * still awaiting internal approval, an expired one) comes back in the server's words and changes nothing.
   */
  const askToMakeCandidateLink = (offer: { id: string; candidateName: string }) => setConfirmation({
    title: `Make the candidate link for ${offer.candidateName}?`,
    description: 'Making this link marks the offer as sent and starts its 14 days.',
    confirmLabel: 'Make link',
    tone: 'default',
    failureTitle: 'The candidate link was not created',
    run: () => makeCandidateLink(offer.id),
  })

  /** The interview a row or a panel names, by id, from the list this screen already holds: the raw row, which says what the server stored. */
  const interviewRecordOf = (id: string | number) => interviewRecords.find((record) => String(record.id) === String(id)) ?? null

  /** "Cancel interview" is offered to the people who may schedule one, for an interview that is still on the calendar; the server decides whether it has started. */
  const canCancelRecord = (record: InterviewApi | null | undefined) => canCancel && record != null && isCancellableInterview(record.status)

  /** `opener` is the button that was pressed; without one (a menu item) the element remembered when its menu opened stays, because by now focus is on the item that is about to go. */
  const askToCancelInterview = (record: InterviewApi, who: string, opener?: Element | null) => {
    if (opener !== undefined) cancelFocus.remember(opener)
    setCancelling({ id: String(record.id), who, when: interviewWhen(record) })
  }

  /** From a row of the Interviews tab: the menu that holds the item was remembered when it opened, so focus comes back to it. */
  const askToCancelRow = (interview: { id: string; candidateName: string }) => {
    const record = interviewRecordOf(interview.id)
    if (record) askToCancelInterview(record, interview.candidateName)
  }

  const askToShortlist = (candidate: Candidate) => setConfirmation({
    title: `Shortlist ${candidate.name}?`,
    description: 'The application moves to Shortlisted. Nothing is sent to the candidate.',
    confirmLabel: 'Shortlist',
    tone: 'default',
    failureTitle: `${candidate.name} was not shortlisted`,
    run: async () => { await recruitmentService.updateApplication(candidate.id, { status: 'Shortlisted' }); await refresh() },
  })

  const askToReject = (candidate: Candidate) => setConfirmation({
    title: `Reject ${candidate.name}?`,
    description: 'The application is marked Rejected and leaves the hiring board. Nothing is sent to the candidate.',
    confirmLabel: 'Reject candidate',
    tone: 'destructive',
    failureTitle: `${candidate.name} was not rejected`,
    run: async () => { await recruitmentService.updateApplication(candidate.id, { status: 'Rejected' }); await refresh() },
  })

  /** Accepting is what turns a candidate into an employee. When the invitation email did not go out, the link in the reply is the ONLY way the new hire can set a password, so it is shown to be handed over. */
  const askToAcceptOffer = (offer: { id: string; candidateName: string }) => setConfirmation({
    title: 'Accept this offer?',
    description: 'The candidate becomes an employee: a record is created in the Employee Directory and linked to this offer. Accepting again will not create a second employee.',
    confirmLabel: 'Accept offer',
    tone: 'default',
    failureTitle: 'The offer was not accepted',
    run: async () => {
      const result = await recruitmentService.acceptOffer(offer.id)
      await refresh()
      const data = result?.data
      if (data?.invite_link) {
        return {
          title: 'Offer accepted: hand over the sign-in link',
          message: `${offer.candidateName} is now an employee. The invitation email was not delivered, so this link is the only way they can set a password. Send it to them yourself.`,
          link: {
            label: 'Sign-in link for the new employee',
            url: data.invite_link,
            hint: data.invite_expires_hours ? `It works for ${data.invite_expires_hours} hours.` : 'It expires, so send it soon.',
          },
        }
      }
      return {
        title: 'Offer accepted',
        message: data?.invite_delivered === false
          ? `${offer.candidateName} is now an employee, but the invitation email was not delivered and no sign-in link came back. Ask an administrator to send them a new invitation.`
          : `${offer.candidateName} is now an employee and has been emailed an invitation to set a password.`,
      }
    },
  })

  if (viewingProfileFor) {
    return (
      <TalentProfileView 
        profileId={viewingProfileFor} 
        onBack={() => setViewingProfileFor(null)} 
      />
    )
  }

  if (loading) {
    return <div className="flex min-h-[360px] items-center justify-center text-sm font-medium text-muted-foreground">Loading recruitment data…</div>
  }

  /*
   * A REFUSAL IS NOT A FAILURE TO RETRY. The server said no (403): pressing Try again
   * only repeats the refusal, so the screen says what is missing and who can grant it,
   * with no button. A network error or a 500 keeps Try again.
   */
  if (forbidden) {
    return (
      <Card className="m-6 border-border">
        <CardContent className="flex flex-col items-center gap-2 p-8 text-center" role="alert">
          <p className="font-semibold text-foreground">Recruitment is not available to you</p>
          <p className="max-w-xl text-sm text-muted-foreground">{RECRUITMENT_ACCESS_DENIED_MESSAGE}</p>
        </CardContent>
      </Card>
    )
  }

  if (error) {
    return (
      <Card className="m-6 border-destructive/30">
        <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
          <p className="font-semibold text-destructive">Recruitment data could not be loaded</p>
          <p className="max-w-xl text-sm text-muted-foreground">{error}</p>
          <Button variant="outline" onClick={() => void refresh()}>Try again</Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="flex flex-col h-full bg-background animate-in fade-in duration-300 overflow-visible">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Recruitment</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Requisitions, job openings, candidates, interviews, offers and the assessments sent to candidates.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {/* The standalone "Candidate Apply" button is gone: it opened exactly
              the same sheet as the "Candidate Apply" item inside Create New
              below, so the page offered one action in two places. The dropdown
              entry is kept, because that is where every other create action
              already lives. */}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger className="inline-flex items-center justify-center gap-2 rounded-lg border border-input bg-card px-4 py-2 text-sm font-semibold text-foreground shadow-sm transition-colors hover:bg-muted outline-none cursor-pointer">
                More Actions <ChevronDown className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onClick={() => setInterviewTool('panels')}>Interview panels</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setInterviewTool('feedback')}>Submit feedback</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 outline-none cursor-pointer">
                <Plus className="size-4" /> Create New <ChevronDown className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onClick={() => setActiveAction('job')}>New Job Opening</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setActiveAction('candidate')}>Candidate Apply</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setActiveAction('interview')}>Schedule Interview</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setActiveAction('offer')}>Create Offer</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* KPI Row (the Signals and Candidate assessments tabs carry their own figures, so the hiring KPIs are not repeated above them) */}
      <div className={cn('grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-6', (activeTab === 'signals' || activeTab === 'candidate-assessments') && 'hidden')}>
        {/* The server's own count of every requisition that is open or awaiting approval - not the length of the page on screen. */}
        <KpiCard label="Open Requisitions" value={requisitionsLoading ? '—' : requisitionTotal} subtitle="open or awaiting approval" />
        <KpiCard label="Open Positions" value={jobs.filter((item) => item.status === 'Open').length} subtitle={`${jobs.length} job postings`} />
        <KpiCard label="Applications" value={candidates.length} subtitle={newlyAppliedLine(stageCounts.Applied, stageLabels)} subtitleColor="text-emerald-700 dark:text-emerald-400" />
        <KpiCard label="In Pipeline" value={candidates.filter((item) => !['Hired', 'Rejected'].includes(item.stage)).length} subtitle={interviewingLine(stageCounts.Interview, stageLabels)} subtitleColor="text-primary" />
        <KpiCard label="Offers" value={offers.length} subtitle={`${offers.filter((item) => item.status === 'Accepted').length} accepted · ${pendingFeedbackCount} feedback pending`} subtitleColor="text-emerald-700 dark:text-emerald-400" />
      </div>

      {/* Main Tabs */}
      <div className="mb-6">
        <PageTabs tabs={tabs} active={activeTab} onChange={(id) => setActiveTab(id as MainTab)} label="Recruitment sections" idPrefix="rec" />
      </div>

      {/* One panel for whichever tab is open, named by its tab (the tabs below are built only while open). */}
      <div role="tabpanel" id={tabPanelId('rec', activeTab)} aria-labelledby={tabButtonId('rec', activeTab)} tabIndex={0} className="outline-none">

      {/* TAB: Signals - the existing Market Signals, Ingestion Engine and Product Portfolio screens, reused as they are */}
      {activeTab === 'signals' && <RecruitmentSignalsTab />}

      {/* TAB: Candidate assessments - exam templates and the assessments sent to candidates (moved here from the Competency Assessments screen) */}
      {activeTab === 'candidate-assessments' && (
        <Suspense fallback={<div role="status" className="flex min-h-[200px] items-center justify-center text-sm text-muted-foreground">Loading candidate assessments…</div>}>
          <CandidateAssessmentsTab />
        </Suspense>
      )}

      {/* TAB: Candidates */}
      {activeTab === 'candidates' && (
        <div className="flex flex-col gap-6 flex-1 min-h-0">
          {/* Main content */}
          <div className="flex flex-col flex-1 min-w-0 overflow-visible">
            {/*
              THE ONE FILTER ROW: the search first, then Job, Stage, Source and Recruiter, then "More filters" for Location, Tag and (only when the server answers for it) Consent, then
              "Clear filters" while anything is on, and the view switch at the right end. Every choice narrows the loaded list on this screen and asks the server for nothing.
            */}
            <div className="mb-4">
              <DashboardFilters
                ariaLabel="Candidate filters"
                search={{ value: searchQuery, onSearch: changeSearch, placeholder: 'Search candidates...', label: 'Search candidates' }}
                fields={[
                  selectField({ key: 'job', label: 'Job', value: selectedJob, options: uniqueJobs.map((j) => ({ label: j, value: j })), onChange: changeJob }),
                  /*
                   * PIPELINE_STAGES PLUS REJECTED.
                   *
                   * PIPELINE_STAGES deliberately omits 'Rejected' because the
                   * kanban board below should not have a Rejected column. This
                   * FILTER reused the same list, so although CandidateStage
                   * includes 'Rejected' and the table happily renders rejected
                   * candidates, there was no way to filter for them - the one
                   * stage a recruiter most often wants to review in bulk.
                   */
                  selectField({
                    key: 'stage',
                    label: 'Stage',
                    value: selectedStage,
                    options: [...stages.map((s) => ({ label: s.label, value: s.id })), { label: stageLabels.Rejected, value: 'Rejected' }],
                    onChange: changeStage,
                  }),
                  selectField({ key: 'source', label: 'Source', value: selectedSource, options: uniqueSources.map((s) => ({ label: s, value: s })), onChange: changeSource }),
                  selectField({
                    key: 'recruiter',
                    label: 'Recruiter',
                    value: selectedRecruiter,
                    options: [
                      ...uniqueRecruiters.map((r) => ({ label: r, value: r })),
                      ...(someoneHasNoRecruiter ? [{ label: 'No recruiter', value: NO_RECRUITER }] : []),
                    ],
                    onChange: changeRecruiter,
                  }),
                ]}
                more={[
                  moreSelect({ key: 'location', label: 'Location', value: selectedLocation, options: uniqueLocations.map((l) => ({ label: l, value: l })), onChange: changeLocation }),
                  moreSelect({ key: 'tag', label: 'Tag', value: selectedTag, options: uniqueTags.map((t) => ({ label: t, value: t })), onChange: changeTag }),
                  // READ ONLY, and only when the server answers for consent: the box narrows the list by what the server says is on file, and writes, defaults and sends nothing.
                  ...(consent.known
                    ? [moreSelect({
                      key: 'consent',
                      label: 'Consent',
                      value: selectedConsent,
                      options: [{ label: 'Not recorded', value: 'not_recorded' }, { label: 'Recorded', value: 'recorded' }],
                      onChange: changeConsent,
                    })]
                    : []),
                ]}
                canReset={activeFilterCount > 0}
                onReset={clearCandidateFilters}
                trailing={<SegmentedControl ariaLabel="Candidate view" options={CANDIDATE_VIEWS} value={candidateView} onChange={setCandidateView} />}
              />
            </div>

            {/* How many people have no consent recorded: a line to read, nothing to press. It counts the whole list, so it does not move with the filters. */}
            {consentLine && <p className="mb-3 text-sm text-muted-foreground">{consentLine}</p>}

            {/* Kanban View */}
            {candidateView === 'kanban' && (
              <div className="overflow-x-auto pb-4">
                <div className="flex gap-4 min-w-max">
                  {stages.map((stage) => (
                    <KanbanColumn
                      key={stage.id}
                      stage={stage}
                      candidates={candidatesByStage[stage.id]}
                      count={stageCounts[stage.id]}
                      onCandidateClick={(c) => setSelectedCandidate(c)}
                      onCandidateApply={() => setActiveAction('candidate')}
                      onCandidateMove={(candidateId, stage) => void requestMove(candidateId, stage)}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Table View */}
            {candidateView === 'table' && (
              <div className="mt-4">
                {/* Bulk Actions Bar */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 py-2 mb-2">
                <span className="text-xs font-bold text-muted-foreground">{selectedIds.length} selected</span>
                <div className="h-4 w-px bg-border" />

                {/* MOVE STAGE — the one bulk action with a real endpoint behind it.
                    `moveCandidate` already existed and worked for drag-and-drop on
                    the kanban; the bar simply never called it, which also made the
                    row checkboxes below meaningless. */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button type="button" className="flex min-h-6 items-center gap-1 rounded px-1 text-xs font-semibold text-muted-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <MoveRight className="size-3.5" /> Move Stage
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {stages.map((stage) => {
                      /* Offer and Hired are results (an offer made, an offer accepted), not places to move people to: see requestMove(). */
                      const reachable = stage.id !== 'Offer' && stage.id !== 'Hired'
                      return (
                        <DropdownMenuItem
                          key={stage.id}
                          disabled={selectedIds.length === 0 || !reachable}
                          onSelect={() =>
                            setConfirmation({
                              title: `Move ${selectedIds.length} candidate${selectedIds.length === 1 ? '' : 's'} to ${stage.label}?`,
                              description:
                                'Each application moves to that stage. Anything the stage triggers — '
                                + 'an assessment invite, for example — is not sent automatically here.',
                              confirmLabel: 'Move',
                              tone: 'default',
                              failureTitle: 'Some candidates were not moved',
                              run: async () => {
                                /*
                                 * Sequential, not Promise.all. Each move is a PUT that
                                 * the optimistic cache update in useRecruitment rolls
                                 * back on failure; firing 25 at once would interleave
                                 * those rollbacks and leave the board showing a state
                                 * that never existed.
                                 */
                                for (const id of selectedIds) {
                                  await moveCandidate(id, stage.id as Candidate['stage'])
                                }
                                setSelectedIds([])
                              },
                            })
                          }
                        >
                          {reachable ? stage.label : `${stage.label} (made by an offer)`}
                        </DropdownMenuItem>
                      )
                    })}
                  </DropdownMenuContent>
                </DropdownMenu>

                {/* ASSIGN RECRUITER, SEND EMAIL, ADD TAG — each opens its dialog on the ticked
                    candidates (components/domain/talent/recruitment/bulk-*-dialog.tsx), and each
                    is off until something is ticked, with the reason on hover. */}
                {([
                  { id: 'recruiter' as const, label: 'Assign Recruiter', icon: UserPlus },
                  { id: 'email' as const, label: 'Send Email', icon: Mail },
                  { id: 'tags' as const, label: 'Add Tag', icon: Tag },
                ]).map((action) => (
                  <button
                    key={action.id}
                    type="button"
                    disabled={selectedIds.length === 0}
                    title={selectedIds.length === 0 ? 'Tick one or more candidates first.' : undefined}
                    onClick={(event) => { bulkFocus.remember(event.currentTarget); setBulkDialog(action.id) }}
                    className="flex min-h-6 items-center gap-1 rounded px-1 text-xs font-semibold text-muted-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:text-muted-foreground/40 disabled:hover:text-muted-foreground/40"
                  >
                    <action.icon className="size-3.5" /> {action.label}
                  </button>
                ))}

                {/* MORE — clearing the selection is a real action and the only one
                    that needs no backend. */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button type="button" className="flex min-h-6 items-center gap-1 rounded px-1 text-xs font-semibold text-muted-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <MoreHorizontal className="size-3.5" /> More
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <DropdownMenuItem onSelect={() => setSelectedIds([])}>
                      Clear selection
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => setSelectedIds(paginatedCandidates.map((c) => c.id))}
                    >
                      Select all on this page
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                {/* Pagination */}
                <div className="flex items-center gap-2 ml-auto">
                  <span className="text-xs text-muted-foreground font-medium tabular-nums">
                    {filteredCandidates.length === 0 ? '0 of 0' : `${(page - 1) * pageSize + 1}-${Math.min(page * pageSize, filteredCandidates.length)} of ${filteredCandidates.length}`}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button variant="outline" size="sm" className="size-7 p-0" aria-label="Previous page" onClick={() => setCurrentPage(Math.max(1, page - 1))} disabled={page <= 1}>
                      <ChevronRight className="size-3.5 rotate-180" />
                    </Button>
                    {pageWindow(page, totalPages).map((p) => (
                      <Button
                        key={p}
                        variant={page === p ? 'default' : 'outline'}
                        size="sm"
                        className="size-7 p-0 text-xs font-bold"
                        aria-label={`Page ${p}`}
                        aria-current={page === p ? 'page' : undefined}
                        onClick={() => setCurrentPage(p)}
                      >
                        {p}
                      </Button>
                    ))}
                    <Button variant="outline" size="sm" className="size-7 p-0" aria-label="Next page" onClick={() => setCurrentPage(Math.min(totalPages, page + 1))} disabled={page >= totalPages}>
                      <ChevronRight className="size-3.5" />
                    </Button>
                  </div>
                  {/* WAS A DEAD SETTINGS ICON beside the paginator. It now does
                      the thing its position implies: rows per page. Changing it
                      returns to page 1, since page 7 of 25 does not exist at 100. */}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="icon" variant="ghost" className="p-1.5 text-muted-foreground" title="Rows per page">
                        <Settings className="size-3.5" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {[10, 25, 50, 100].map((size) => (
                        <DropdownMenuItem
                          key={size}
                          onSelect={() => { setPageSize(size); setCurrentPage(1) }}
                        >
                          {size} per page{size === pageSize ? ' ✓' : ''}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>

              {/* Table */}
              <div className="rounded-lg border border-border overflow-x-auto">
                <Table className="w-full [&_td]:p-3 [&_th]:p-3">
                  <TableHeader className="bg-surface-muted">
                    <TableRow>
                      <TableHead className="w-10">
                        <Checkbox
                          checked={selectedIds.length === paginatedCandidates.length && paginatedCandidates.length > 0}
                          indeterminate={selectedIds.length > 0 && selectedIds.length < paginatedCandidates.length}
                          onChange={handleSelectAll}
                          aria-label="Select all candidates on this page"
                        />
                      </TableHead>
                      <TableHead className="font-semibold">Candidate</TableHead>
                      <TableHead className="font-semibold">Job Opening</TableHead>
                      <TableHead className="font-semibold">Current Stage</TableHead>
                      <TableHead className="font-semibold">Source</TableHead>
                      <TableHead className="font-semibold">Recruiter</TableHead>
                      <TableHead className="font-semibold">Tags</TableHead>
                      <TableHead className="font-semibold">Applied On</TableHead>
                      <TableHead className="font-semibold">Last Updated</TableHead>
                      <TableHead className="w-10" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedCandidates.map((candidate) => (
                      <TableRow
                        key={candidate.id}
                        onClick={() => setSelectedCandidate(candidate)}
                        className="cursor-pointer hover:bg-muted/30 transition-colors"
                      >
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            checked={selectedIds.includes(candidate.id)}
                            onChange={() => handleSelectRow(candidate.id)}
                            aria-label={`Select ${candidate.name}`}
                          />
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <div className="size-8 rounded-full bg-muted flex items-center justify-center text-xs font-bold text-muted-foreground border border-border/60 shrink-0">
                              {candidate.name.split(' ').map((n) => n[0]).join('')}
                            </div>
                            <div className="flex flex-col gap-0.5 min-w-0">
                              <span className="text-sm font-semibold text-foreground truncate">{candidate.name}</span>
                            </div>
                            {candidate.starred && <Star className="size-3.5 text-warning fill-warning shrink-0" />}
                          </div>
                        </TableCell>
                        <TableCell>
                          <span className="text-sm text-foreground">{candidate.jobOpening}</span>
                        </TableCell>
                        <TableCell>
                          <StatusBadge variant={getStageVariant(candidate.stage)} size="sm">
                            {stageLabels[candidate.stage]}
                          </StatusBadge>
                        </TableCell>
                        <TableCell>
                          <span className="text-sm text-foreground">{candidate.source}</span>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <div className="size-6 rounded-full bg-primary/5 text-primary flex items-center justify-center text-[10px] font-bold shrink-0">
                              {candidate.recruiterInitials}
                            </div>
                            <span className="text-sm text-foreground">{candidate.recruiter}</span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <CandidateTags tags={candidate.tags} />
                        </TableCell>
                        <TableCell>
                          <span className="text-sm text-muted-foreground">{candidate.appliedOn}</span>
                        </TableCell>
                        <TableCell>
                          <span className="text-sm text-muted-foreground">{candidate.lastUpdated}</span>
                        </TableCell>
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          <DropdownMenu modal={false}>
                            <DropdownMenuTrigger aria-label={`Actions for ${candidate.name}`} className="p-1 rounded text-muted-foreground hover:bg-muted transition-colors outline-none cursor-pointer focus-visible:ring-2 focus-visible:ring-ring">
                                <MoreHorizontal className="size-4" />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent>
                              <DropdownMenuItem onClick={() => setSelectedCandidate(candidate)}>View application</DropdownMenuItem>
                              {/* THE REPORT: every test with its result and the shortlist decision, in the same drawer, on its Screening tab. */}
                              <DropdownMenuItem onClick={() => openReport(candidate)}>Report</DropdownMenuItem>
                              {candidate.resume && <DropdownMenuItem onClick={() => openResume(candidate)}>Open resume</DropdownMenuItem>}
                              {canProgressCandidate(candidate) && candidate.stage !== 'Rejected' && <DropdownMenuItem onClick={() => askToShortlist(candidate)}>Shortlist</DropdownMenuItem>}
                              {canProgressCandidate(candidate) && <DropdownMenuItem onClick={() => { setInterviewCandidate(candidate); setActiveAction('interview') }}>Schedule interview</DropdownMenuItem>}
                              {/* THE MISSING ENTRY POINT. Creating an offer was only
                                  reachable from a global "Create Offer" menu with no
                                  candidate context, so HR picked the person again from
                                  a list of everyone and typed details the screen
                                  already knew. Reusing `interviewCandidate` as the
                                  drawer's preselected candidate - the prop it already
                                  accepts - is what lets the offer form pre-fill. */}
                              {canProgressCandidate(candidate) && <DropdownMenuItem onClick={() => { setInterviewCandidate(candidate); setActiveAction('offer') }}>Create offer</DropdownMenuItem>}
                              {/* No Reject for someone already Hired (a hire is undone by the offer, not by rejecting) or already Rejected. */}
                              {candidate.stage !== 'Hired' && candidate.stage !== 'Rejected' && <DropdownMenuSeparator />}
                              {candidate.stage !== 'Hired' && candidate.stage !== 'Rejected' && <DropdownMenuItem onClick={() => askToReject(candidate)}>Reject</DropdownMenuItem>}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
            )}

            {/* Calendar View: the only dates currently available on the
                recruitment records are interviews, so the UI names that
                boundary instead of implying a broader hiring timeline. */}
            {candidateView === 'calendar' && (
              <CandidateCalendar records={interviewRecords} candidates={candidates} onCandidateClick={setSelectedCandidate} />
            )}
          </div>

          {/* Right Panel — Candidate Detail (Renders as Sheet Overlay) */}
          {selectedCandidate && (
            <CandidateDetailPanel
              key={selectedCandidate.id}
              initialTab={reportFor === selectedCandidate.id ? 'assessments' : undefined}
              // The live row, so the stage shown follows a move (the stored copy was a snapshot from when the card was clicked).
              candidate={candidates.find((item) => item.id === selectedCandidate.id) ?? selectedCandidate}
              interviewRecords={interviewRecords}
              // Only for the people who may cancel: they get the action on a scheduled interview and the reason of a cancelled one; nobody else sees either.
              onCancelInterview={canCancel ? (record, opener) => askToCancelInterview(record, selectedCandidate.name, opener) : undefined}
              onMoveStage={(candidate, stage) => {
                // Offer and Hired lead somewhere else, so the panel gets out of the way of that.
                if (stage === 'Offer' || stage === 'Hired') setSelectedCandidate(null)
                return requestMove(candidate.id, stage)
              }}
              onSaved={() => void refresh()}
              onSchedule={(candidate) => {
                setInterviewCandidate(candidate)
                setSelectedCandidate(null)
                setActiveAction('interview')
              }}
              onCreateOffer={(candidate) => {
                setInterviewCandidate(candidate)
                setSelectedCandidate(null)
                setActiveAction('offer')
              }}
              onClose={() => setSelectedCandidate(null)}
              onViewProfile={() => {
                setSelectedCandidate(null)
                setViewingProfileFor(selectedCandidate.id)
              }}
            />
          )}
        </div>
      )}

      {/* TAB: Requisitions */}
      {activeTab === 'requisitions' && (
        <>
        {tableFilters()}
        {/* The list pages on the server; a refusal or a failure of THIS list is said here, in words, instead of leaving an empty table that looks like "no requisitions". */}
        {requisitionsForbidden && <p role="alert" className="mb-3 text-sm text-muted-foreground">{RECRUITMENT_ACCESS_DENIED_MESSAGE}</p>}
        {!requisitionsForbidden && requisitionsError && <p role="alert" className="mb-3 text-sm text-destructive">Requisitions could not be loaded: {requisitionsError}</p>}
        <div className="rounded-lg border border-border overflow-x-auto">
          <Table className="w-full [&_td]:p-3 [&_th]:p-3">
            <TableHeader className="bg-surface-muted">
              <TableRow>
                <TableHead className="font-semibold">Requisition ID</TableHead>
                <TableHead className="font-semibold">Title</TableHead>
                <TableHead className="font-semibold">Department</TableHead>
                <TableHead className="font-semibold">Location</TableHead>
                <TableHead className="font-semibold">Headcount</TableHead>
                <TableHead className="font-semibold">Status</TableHead>
                <TableHead className="font-semibold">Priority</TableHead>
                <TableHead className="font-semibold">Created by</TableHead>
                <TableHead className="font-semibold">Created on</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {requisitions.filter((req) => !searchQuery || `${req.title} ${req.department} ${req.location}`.toLowerCase().includes(searchQuery.toLowerCase())).map((req) => (
                <TableRow key={req.id} className="hover:bg-muted/30 transition-colors">
                  <TableCell><span className="text-sm font-semibold text-primary">{req.id}</span></TableCell>
                  <TableCell><span className="text-sm font-semibold text-foreground">{req.title}</span></TableCell>
                  <TableCell><span className="text-sm text-foreground">{req.department}</span></TableCell>
                  <TableCell><span className="text-sm text-foreground">{req.location}</span></TableCell>
                  <TableCell>
                    <span className="text-sm text-foreground">{req.filled}/{req.headcount}</span>
                  </TableCell>
                  <TableCell>
                    <StatusBadge
                      variant={req.status === 'Open' ? 'active' : req.status === 'Pending' ? 'pending' : 'inactive'}
                      size="sm"
                    >
                      {req.status}
                    </StatusBadge>
                    {req.approval?.pending && (
                      <div className="mt-1 text-[10px] text-muted-foreground">
                        Awaiting {req.approval.step_name || req.approval.approver_role || 'approval'}
                        {req.approval.of ? ` (step ${req.approval.step} of ${req.approval.of})` : ''}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <StatusBadge
                      variant={req.priority === 'Critical' ? 'error' : req.priority === 'High' ? 'pending' : 'default'}
                      size="sm"
                    >
                      {req.priority}
                    </StatusBadge>
                  </TableCell>
                  <TableCell><span className="text-sm text-foreground">{req.createdBy}</span></TableCell>
                  <TableCell><span className="text-sm text-muted-foreground">{req.createdOn}</span></TableCell>
                  <TableCell>
                    {/* WAS A DEAD OVERFLOW BUTTON on every requisition row. The
                        job-record actions it implies already exist on the Jobs
                        tab; this reuses them rather than adding a second path. */}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="icon" variant="ghost" aria-label={`Actions for ${req.title}`} className="p-1 text-muted-foreground">
                          <MoreHorizontal className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onSelect={() => {
                            setSelectedJobRecord(jobRecords.find((r) => String(r.id) === String(req.id)) ?? null)
                            setActiveAction('job-view')
                          }}
                        >
                          View details
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onSelect={() => {
                            setSelectedJobRecord(jobRecords.find((r) => String(r.id) === String(req.id)) ?? null)
                            setActiveAction('job-edit')
                          }}
                        >
                          Edit requisition
                        </DropdownMenuItem>
                        {/* The internal sign-off talent.recruitment.requisition declares.
                            Only shown when a real approval step is open; the backend still
                            403s anyone who isn't that step's approver regardless of what
                            this menu shows. */}
                        {req.approval?.pending && (
                          <DropdownMenuItem onSelect={() => setConfirmation({
                            title: 'Approve this requisition?',
                            description: `Awaiting ${req.approval?.step_name || req.approval?.approver_role || 'approval'} (step ${req.approval?.step} of ${req.approval?.of}). Approving the final step publishes the posting.`,
                            confirmLabel: 'Approve',
                            tone: 'default',
                            failureTitle: 'The requisition was not approved',
                            run: async () => { await recruitmentService.decideRequisition(req.id, 'approve'); await refresh() },
                          })}>
                            Approve requisition
                          </DropdownMenuItem>
                        )}
                        {req.approval?.pending && (
                          <DropdownMenuItem onSelect={() => setConfirmation({
                            title: 'Reject this requisition?',
                            description: 'The posting will not be published.',
                            confirmLabel: 'Reject requisition',
                            tone: 'destructive',
                            failureTitle: 'The requisition was not rejected',
                            run: async () => { await recruitmentService.decideRequisition(req.id, 'reject'); await refresh() },
                          })}>
                            Reject requisition
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
              {!requisitionsLoading && !requisitionsError && requisitions.length === 0 && (
                <TableRow><TableCell colSpan={10} className="py-8 text-center text-sm text-muted-foreground">No requisitions are open or awaiting approval.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        {requisitionTotal > 0 && (
          <div className="mt-3 flex items-center justify-between gap-3">
            <span className="text-xs font-medium tabular-nums text-muted-foreground" aria-live="polite">
              {`${(requisitionPage - 1) * REQUISITION_PAGE_SIZE + 1}-${Math.min(requisitionPage * REQUISITION_PAGE_SIZE, requisitionTotal)} of ${requisitionTotal}`}{requisitionsFetching ? ' · loading…' : ''}
            </span>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="sm" className="size-7 p-0" aria-label="Previous page of requisitions" onClick={() => setRequisitionPage((value) => Math.max(1, value - 1))} disabled={requisitionPage <= 1}>
                <ChevronLeft className="size-3.5" />
              </Button>
              <span className="px-2 text-xs font-medium tabular-nums text-muted-foreground">Page {requisitionPage} of {requisitionPages}</span>
              <Button variant="outline" size="sm" className="size-7 p-0" aria-label="Next page of requisitions" onClick={() => setRequisitionPage((value) => Math.min(requisitionPages, value + 1))} disabled={requisitionPage >= requisitionPages}>
                <ChevronRight className="size-3.5" />
              </Button>
            </div>
          </div>
        )}
        </>
      )}

      {/* TAB: Job Openings */}
      {activeTab === 'job-openings' && tableFilters(JOB_STATUSES)}
      {activeTab === 'job-openings' && (
        <div className="rounded-lg border border-border overflow-x-auto">
          <Table className="w-full [&_td]:p-3 [&_th]:p-3">
            <TableHeader className="bg-surface-muted">
              <TableRow>
                <TableHead className="font-semibold">Job ID</TableHead>
                <TableHead className="font-semibold">Title</TableHead>
                <TableHead className="font-semibold">Department</TableHead>
                <TableHead className="font-semibold">Location</TableHead>
                <TableHead className="font-semibold">Employment type</TableHead>
                <TableHead className="font-semibold">Applications</TableHead>
                <TableHead className="font-semibold">Status</TableHead>
                <TableHead className="font-semibold">Posted On</TableHead>
                <TableHead className="font-semibold">Closing Date</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedJobs.filter((job) => (!searchQuery || `${job.title} ${job.department} ${job.location}`.toLowerCase().includes(searchQuery.toLowerCase())) && (!tableStatus || job.status === tableStatus)).map((job) => (
                <TableRow key={job.id} className="hover:bg-muted/30 transition-colors">
                  <TableCell><span className="text-sm font-semibold text-primary">{job.id}</span></TableCell>
                  <TableCell><span className="text-sm font-semibold text-foreground">{job.title}</span></TableCell>
                  <TableCell><span className="text-sm text-foreground">{job.department}</span></TableCell>
                  <TableCell><span className="text-sm text-foreground">{job.location}</span></TableCell>
                  <TableCell>
                    <Badge variant="secondary" className="text-xs font-semibold">{job.employmentType}</Badge>
                  </TableCell>
                  <TableCell><span className="text-sm font-bold text-foreground">{job.applications}</span></TableCell>
                  <TableCell>
                    <StatusBadge
                      variant={job.status === 'Open' ? 'active' : 'inactive'}
                      size="sm"
                    >
                      {job.status}
                    </StatusBadge>
                  </TableCell>
                  <TableCell><span className="text-sm text-muted-foreground">{job.postedOn}</span></TableCell>
                  <TableCell><span className="text-sm text-muted-foreground">{job.closingDate}</span></TableCell>
                  <TableCell>
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger aria-label={`Actions for ${job.title}`} className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"><MoreHorizontal className="size-4" /></DropdownMenuTrigger>
                      <DropdownMenuContent>
                        <DropdownMenuItem onClick={() => { setSelectedJobRecord(jobRecords.find((record) => String(record.id) === job.id) ?? null); setActiveAction('job-view') }}>View details</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => { setSelectedJobRecord(jobRecords.find((record) => String(record.id) === job.id) ?? null); setActiveAction('candidate') }}>Apply</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => { setSelectedJobRecord(jobRecords.find((record) => String(record.id) === job.id) ?? null); setActiveAction('job-edit') }}>Edit job</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setConfirmation({
                          title: 'Delete job opening?',
                          description: 'The job opening is removed together with everything attached to it: its applications, interviews, feedback and offers.',
                          confirmLabel: 'Delete job',
                          tone: 'destructive',
                          failureTitle: 'The job opening was not deleted',
                          run: async () => { await recruitmentService.deleteJob(job.id); await refresh() },
                        })}>Delete job</DropdownMenuItem>

                        {/*
                          Flat items rather than a submenu: components/ui does
                          not export DropdownMenuSubTrigger/SubContent and that
                          directory must not be edited. Hidden entirely when the
                          organisation has no careers page, because a poster
                          whose Apply link goes nowhere is worse than no poster.
                        */}
                        {posterSlug && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuLabel className="text-[11px] font-semibold text-muted-foreground">
                              {job.status === 'Open' ? 'Hiring poster' : 'Publish to make a poster'}
                            </DropdownMenuLabel>
                            {POSTER_FORMATS.map((format) => (
                              <DropdownMenuItem
                                key={format}
                                disabled={job.status !== 'Open' || posterBusy !== null}
                                onSelect={(event) => {
                                  event.preventDefault()
                                  void downloadPoster([Number(job.id)], format)
                                }}
                              >
                                {POSTER_FORMAT_LABELS[format]}
                              </DropdownMenuItem>
                            ))}
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* TAB: Interviews */}
      {activeTab === 'interviews' && tableFilters(INTERVIEW_STATUSES)}
      {activeTab === 'interviews' && (
        <div className="rounded-lg border border-border overflow-x-auto">
          <Table className="w-full [&_td]:p-3 [&_th]:p-3">
            <TableHeader className="bg-surface-muted">
              <TableRow>
                <TableHead className="font-semibold">Interview ID</TableHead>
                <TableHead className="font-semibold">Candidate</TableHead>
                <TableHead className="font-semibold">Job Title</TableHead>
                <TableHead className="font-semibold">Round</TableHead>
                <TableHead className="font-semibold">Location</TableHead>
                <TableHead className="font-semibold">Scheduled at</TableHead>
                <TableHead className="font-semibold">Duration</TableHead>
                <TableHead className="font-semibold">Interviewers</TableHead>
                <TableHead className="font-semibold">Status</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {interviews.filter((interview) => (!searchQuery || `${interview.candidateName} ${interview.jobTitle}`.toLowerCase().includes(searchQuery.toLowerCase())) && (!tableStatus || interview.status === tableStatus)).map((interview) => (
                <TableRow key={interview.id} className="hover:bg-muted/30 transition-colors">
                  <TableCell><span className="text-sm font-semibold text-primary">{interview.id}</span></TableCell>
                  <TableCell><span className="text-sm font-semibold text-foreground">{interview.candidateName}</span></TableCell>
                  <TableCell><span className="text-sm text-foreground">{interview.jobTitle}</span></TableCell>
                  <TableCell><span className="text-sm font-bold text-foreground">{interview.round == null ? '—' : `Round ${interview.round}`}</span></TableCell>
                  <TableCell><span className="text-sm text-foreground">{interview.location}</span></TableCell>
                  <TableCell><span className="text-sm text-foreground">{interview.scheduledAt}</span></TableCell>
                  <TableCell><span className="text-sm text-muted-foreground">{interview.duration}</span></TableCell>
                  <TableCell>
                    {/* Names, never user ids: an interviewer who cannot be named shows as a dash. */}
                    {interview.interviewers.length === 0 ? (
                      <span className="text-sm text-muted-foreground">—</span>
                    ) : (
                      <div>
                        <div className="flex -space-x-1" title={interview.interviewers.join(', ')}>
                          {interview.interviewers.map((name, i) => (
                            <div key={i} className="size-6 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[10px] font-bold border-2 border-card" aria-hidden="true">
                              {initialsOf(name)}
                            </div>
                          ))}
                          <span className="sr-only">{interview.interviewers.join(', ')}</span>
                        </div>
                        {/* wave 2: where each interviewer stands on the scorecard, in words (never a colour alone): submitted, still to come, or late. Absent from a server that cannot say. */}
                        {interview.participants.length > 0 && (
                          <ul className="mt-1 space-y-0.5" aria-label="Scorecards">
                            {interview.participants.map((person) => (
                              <li key={person.id} className="text-xs text-muted-foreground">
                                {person.name}: {person.feedbackState === 'submitted' ? 'submitted' : person.feedbackState === 'did_not_attend' ? 'did not attend' : person.feedbackState === 'waived' ? 'not asked' : person.overdue ? 'overdue' : 'not yet'}
                                {person.kind === 'guest' && (
                                  <GuestAccessNote
                                    name={person.name}
                                    accessState={person.accessState === 'active' || person.accessState === 'locked' || person.accessState === 'expired' || person.accessState === 'revoked' ? person.accessState : null}
                                    opened={person.opened}
                                    canSeeDetails={seesGuestDetails}
                                    onShowDetails={(opener) => { guestFocus.remember(opener); setGuestAccess({ interviewId: Number(interview.id), participantId: person.id, name: person.name }) }}
                                  />
                                )}
                                {/* wave 3: a reminder by hand for somebody whose scorecard is still to come (it draws nothing for anybody else) */}
                                <InterviewRemindButton interviewId={Number(interview.id)} participantId={person.id} name={person.name} feedbackState={person.feedbackState} interviewStatus={interview.status} />
                              </li>
                            ))}
                          </ul>
                        )}
                        {/* wave 3: an outside expert with no account is added here; the interview must still be going to happen */}
                        {canCancel && interview.participants.length > 0 && interview.status !== 'Cancelled' && (
                          <button
                            type="button"
                            onClick={(event) => { guestFocus.remember(event.currentTarget); setGuestInterviewId(Number(interview.id)) }}
                            aria-label={`Add a guest interviewer to the interview with ${interview.candidateName}`}
                            className="mt-1 inline-flex min-h-6 items-center rounded-sm text-xs text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            Add guest
                          </button>
                        )}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    {/* Cancelled is neutral grey, not red: nothing went wrong, the interview was called off. The row stays, and HR can read why. */}
                    <StatusBadge variant={interviewBadgeVariant(interview.status)} size="sm">
                      {interview.status}
                    </StatusBadge>
                    {canCancel && interview.status === 'Cancelled' && interview.cancelReason && (
                      <div className="mt-1 max-w-[16rem] whitespace-normal break-words text-[11px] text-muted-foreground">Reason: {interview.cancelReason}</div>
                    )}
                  </TableCell>
                  <TableCell>
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger
                        aria-label={`Actions for the interview with ${interview.candidateName}`}
                        className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
                        // The row's own menu button is remembered as the menu opens (by pointer or by key), so that closing "Cancel interview" gives focus back to it and not to whatever had it before.
                        onPointerDown={(event) => { cancelFocus.remember(event.currentTarget); debriefFocus.remember(event.currentTarget) }}
                        onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') { cancelFocus.remember(event.currentTarget); debriefFocus.remember(event.currentTarget) } }}
                      >
                        <MoreHorizontal className="size-4" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent>
                        <DropdownMenuItem onClick={() => { setDecisionInterviewId(interview.id); setInterviewTool('feedback') }}>Submit feedback</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setDebriefInterviewId(Number(interview.id))}>Open brief and scorecards</DropdownMenuItem>
                        {/* A cancelled interview never took place: it takes no hiring decision and is not moved to another day (a new interview is scheduled instead). */}
                        {interview.status !== 'Cancelled' && <DropdownMenuItem onClick={() => { setDecisionInterviewId(interview.id); setInterviewTool('decision') }}>Hiring decision</DropdownMenuItem>}
                        {interview.status !== 'Cancelled' && <DropdownMenuItem onClick={() => { setSelectedInterviewRecord(interviewRecordOf(interview.id)); setActiveAction('interview-edit') }}>Reschedule</DropdownMenuItem>}
                        {canCancelRecord(interviewRecordOf(interview.id)) && <DropdownMenuItem onClick={() => askToCancelRow(interview)}>Cancel interview</DropdownMenuItem>}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* TAB: Offers */}
      {/* overflow-x-auto, not overflow-hidden, on all five tables in this file:
          they carry up to ten columns and were CLIPPED below roughly 1400px, so
          the right-hand ones - including the row actions - could not be reached
          at all. The corners still clip, because a non-visible overflow on one
          axis makes the other clip too. */}
      {activeTab === 'offers' && tableFilters(OFFER_STATUSES)}
      {activeTab === 'offers' && (
        <div className="rounded-lg border border-border overflow-x-auto">
          <Table className="w-full [&_td]:p-3 [&_th]:p-3">
            <TableHeader className="bg-surface-muted">
              <TableRow>
                <TableHead className="font-semibold">Offer ID</TableHead>
                <TableHead className="font-semibold">Candidate</TableHead>
                <TableHead className="font-semibold">Job Title</TableHead>
                <TableHead className="font-semibold">CTC</TableHead>
                <TableHead className="font-semibold">Joining Date</TableHead>
                <TableHead className="font-semibold">Reports to</TableHead>
                <TableHead className="font-semibold">Sent On</TableHead>
                <TableHead className="font-semibold">Status</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {offers.filter((offer) => (!searchQuery || `${offer.candidateName} ${offer.jobTitle}`.toLowerCase().includes(searchQuery.toLowerCase())) && (!tableStatus || offer.status === tableStatus)).map((offer) => (
                <TableRow key={offer.id} className="hover:bg-muted/30 transition-colors">
                  <TableCell><span className="text-sm font-semibold text-primary">{offer.id}</span></TableCell>
                  <TableCell><span className="text-sm font-semibold text-foreground">{offer.candidateName}</span></TableCell>
                  <TableCell><span className="text-sm text-foreground">{offer.jobTitle}</span></TableCell>
                  <TableCell><span className="text-sm font-bold text-foreground">{offer.ctc}</span></TableCell>
                  <TableCell><span className="text-sm text-foreground">{offer.joiningDate}</span></TableCell>
                  <TableCell><span className="text-sm text-foreground">{offer.reportsTo}</span></TableCell>
                  <TableCell><span className="text-sm text-muted-foreground">{offer.sentOn}</span></TableCell>
                  <TableCell>
                    <StatusBadge
                      variant={offer.status === 'Accepted' ? 'active' : offer.status === 'Sent' ? 'processing' : offer.status === 'Declined' ? 'error' : 'pending'}
                      size="sm"
                    >
                      {offer.status}
                    </StatusBadge>
                    {offer.approval?.pending && (
                      <div className="mt-1 text-[10px] text-muted-foreground">
                        Awaiting {offer.approval.step_name || offer.approval.approver_role || 'approval'}
                        {offer.approval.of ? ` (step ${offer.approval.step} of ${offer.approval.of})` : ''}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger aria-label={`Actions for the offer to ${offer.candidateName}`} className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"><MoreHorizontal className="size-4" /></DropdownMenuTrigger>
                      <DropdownMenuContent>
                        <DropdownMenuItem onClick={() => { setSelectedOfferRecord(offerRecords.find((record) => String(record.id) === offer.id) ?? null); setActiveAction('offer-view') }}>View details</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => window.open(recruitmentService.offerLetterUrl(offer.id), '_blank', 'noopener,noreferrer')}>View offer letter</DropdownMenuItem>
                        {offer.status !== 'Accepted' && offer.status !== 'Declined' && offer.status !== 'Expired' && (
                          <DropdownMenuItem onClick={() => (offer.status === 'Draft' ? askToMakeCandidateLink(offer) : void issueCandidateLink(offer.id))}>
                            Send / copy candidate link
                          </DropdownMenuItem>
                        )}
                        {/* The recruitment -> onboarding handoff. The path was
                            hand-written with the last segment doubled, so the
                            single most important link in the hiring lifecycle
                            pushed a URL that resolved to nothing and left the
                            user on Recruitment. It is left out for a profile whose
                            menu has no Onboarding row: that address resolves to
                            the dashboard, where the offer id would go unread. */}
                         {offer.status === 'Accepted' && canStartOnboarding && startOnboardingHref(onboardingPath, offer.id) && <DropdownMenuItem onClick={() => { const href = startOnboardingHref(onboardingPath, offer.id); if (href) router.push(href) }}>Start onboarding</DropdownMenuItem>}
                        {offer.status !== 'Accepted' && offer.status !== 'Declined' && offer.status !== 'Expired' && <DropdownMenuItem onClick={() => askToAcceptOffer(offer)}>Accept offer</DropdownMenuItem>}
                        {offer.status !== 'Accepted' && offer.status !== 'Declined' && offer.status !== 'Expired' && <DropdownMenuItem onClick={() => setConfirmation({
                          title: 'Reject this offer?',
                          description: 'The offer is marked Declined and the candidate cannot accept it any more.',
                          confirmLabel: 'Reject offer',
                          tone: 'destructive',
                          failureTitle: 'The offer was not rejected',
                          run: async () => { await recruitmentService.rejectOffer(offer.id); await refresh() },
                        })}>Reject offer</DropdownMenuItem>}
                        {/* The internal sign-off talent.recruitment.offer declares - distinct
                            from the candidate's own accept/reject above. Only shown when a
                            real approval step is open; the backend still 403s anyone who
                            isn't that step's approver regardless of what this menu shows. */}
                        {offer.approval?.pending && <DropdownMenuItem onClick={() => setConfirmation({
                          title: 'Approve this offer internally?',
                          description: `Awaiting ${offer.approval?.step_name || offer.approval?.approver_role || 'approval'} (step ${offer.approval?.step} of ${offer.approval?.of}). Approving the final step sends the offer letter to the candidate.`,
                          confirmLabel: 'Approve',
                          tone: 'default',
                          failureTitle: 'The offer was not approved',
                          run: async () => { await recruitmentService.decideOffer(offer.id, 'approve'); await refresh() },
                        })}>Approve internally</DropdownMenuItem>}
                        {offer.approval?.pending && <DropdownMenuItem onClick={() => setConfirmation({
                          title: 'Reject this offer internally?',
                          description: 'The offer will not be sent to the candidate.',
                          confirmLabel: 'Reject offer',
                          tone: 'destructive',
                          failureTitle: 'The offer was not rejected',
                          run: async () => { await recruitmentService.decideOffer(offer.id, 'reject'); await refresh() },
                        })}>Reject internally</DropdownMenuItem>}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      </div>

      <RecruitmentActionDrawer action={activeAction} jobs={jobs} jobRecords={jobRecords} peopleById={peopleById} candidates={candidates} selectedJob={selectedJobRecord} selectedInterview={selectedInterviewRecord} selectedOffer={selectedOfferRecord} preselectedCandidate={interviewCandidate} onClose={() => { setActiveAction(null); setSelectedJobRecord(null); setSelectedInterviewRecord(null); setSelectedOfferRecord(null); setInterviewCandidate(null) }} onSaved={refresh} onEditJob={() => setActiveAction('job-edit')} />
      <InterviewToolsDrawer open={Boolean(interviewTool)} mode={interviewTool ?? 'panels'} interviewId={decisionInterviewId} jobs={jobs} candidates={candidates} onClose={() => { setInterviewTool(null); setDecisionInterviewId(null) }} onSaved={refresh} />
      {/* Cancel interview: drawn only while it is wanted, so it starts empty each time. When the server has cancelled it, the interviews and the application are asked for again (the candidate may have gone back to Shortlisted). */}
      <InterviewDebriefSheet interviewId={debriefInterviewId} onClose={() => setDebriefInterviewId(null)} onCloseAutoFocus={debriefFocus.onCloseAutoFocus} />
      {/* Outside guest interviewers: drawn only while wanted, so each starts empty. The details dialog is mounted for an administrator or HR only. */}
      {guestInterviewId !== null && <AddGuestDialog interviewId={guestInterviewId} onClose={() => setGuestInterviewId(null)} onAdded={refresh} onCloseAutoFocus={guestFocus.onCloseAutoFocus} />}
      {guestAccess !== null && seesGuestDetails && <GuestAccessDialog interviewId={guestAccess.interviewId} participantId={guestAccess.participantId} name={guestAccess.name} onClose={() => setGuestAccess(null)} onChanged={refresh} onCloseAutoFocus={guestFocus.onCloseAutoFocus} />}
      {cancelling && <CancelInterviewDialog interview={cancelling} onClose={() => setCancelling(null)} onCancelled={refresh} onCloseAutoFocus={cancelFocus.onCloseAutoFocus} />}
      {/* The bulk dialogs on the ticked candidates: drawn only while open, so each starts fresh. A success asks the list again (hooks/use-recruitment-bulk.ts). */}
      {bulkDialog === 'recruiter' && <BulkRecruiterDialog candidates={selectedCandidates} onClose={() => setBulkDialog(null)} onCloseAutoFocus={bulkFocus.onCloseAutoFocus} />}
      {bulkDialog === 'tags' && <BulkTagDialog candidates={selectedCandidates} onClose={() => setBulkDialog(null)} onCloseAutoFocus={bulkFocus.onCloseAutoFocus} />}
      {bulkDialog === 'email' && <BulkEmailDialog candidates={selectedCandidates} onClose={() => setBulkDialog(null)} onCloseAutoFocus={bulkFocus.onCloseAutoFocus} />}
      {/* The button says what it does and looks like it: Reject and Delete are red, Approve, Accept and Move are not. It stays disabled while the request runs. */}
      <ConfirmDialog
        open={Boolean(confirmation)}
        onOpenChange={(open) => { if (!open && !confirmBusy) setConfirmation(null) }}
        title={confirmation?.title ?? ''}
        description={confirmation?.description ?? ''}
        confirmLabel={confirmation?.confirmLabel ?? 'Confirm'}
        tone={confirmation?.tone ?? 'default'}
        busy={confirmBusy}
        onConfirm={() => void runConfirmation()}
      />

      {/*
        Shown AFTER the file has saved, never instead of it. The usual case is
        a plain confirmation; the one that matters is a multi-role poster where
        a role closed between being chosen and the button being pressed - the
        file is correct without it, but the person has to know which one is
        missing before they post it.
      */}
      <AlertDialog open={Boolean(posterNotice)} onOpenChange={(open) => !open && setPosterNotice(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {posterNotice?.ok ? 'Hiring poster' : 'The poster could not be made'}
            </AlertDialogTitle>
            <AlertDialogDescription>{posterNotice?.message}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button onClick={() => setPosterNotice(null)}>Close</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Everything the person has to READ: a refusal in the server's own words, "an offer is made, not dragged", or a link to pass on. */}
      <AlertDialog open={Boolean(notice)} onOpenChange={(open) => !open && setNotice(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{notice?.title}</AlertDialogTitle>
            <AlertDialogDescription>{notice?.message}</AlertDialogDescription>
          </AlertDialogHeader>
          {notice?.link ? (
            <div className="space-y-2">
              <span className="text-xs font-medium text-muted-foreground">{notice.link.label}</span>
              <p className="break-all rounded-lg border bg-muted/40 px-3 py-2 font-mono text-xs text-foreground select-all">
                {notice.link.url}
              </p>
              <p className="text-xs text-muted-foreground">{notice.link.hint}</p>
            </div>
          ) : null}
          <AlertDialogFooter>
            <Button variant="outline" onClick={() => setNotice(null)}>Close</Button>
            {notice?.next ? (
              <Button onClick={() => { const next = notice.next; setNotice(null); next?.run() }}>{notice.next.label}</Button>
            ) : null}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
