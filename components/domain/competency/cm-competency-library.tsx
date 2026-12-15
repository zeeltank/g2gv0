'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Search,
  Plus,
  X,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  BookOpen,
  Upload,
  Download,
  FileDown,
  Archive,
  ArchiveRestore,
  Users,
  Save,
  Trash2,
  ListTree,
  AlertCircle,
  Check,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { StatusBadge } from '@/components/ui/status-badge'
import { Skeleton } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/ui/error-state'
import { EmptyState } from '@/components/ui/empty-state'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Sheet,
  SheetContent,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { PageTabs, TabPanel, type PageTab } from '@/components/shared/scaffolds/page-tabs'
import { useConfirm } from '@/components/shared/scaffolds/use-confirm'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { useCompetencyLibrary, useCompetencyDetail } from '@/hooks/use-competency-library'
import { useLibraryMeta } from '@/hooks/use-competency-libraries'
import { useApprovalTrail, useSubmitForApproval } from '@/hooks/use-competency-approvals'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import {
  CAPABILITY_AUDIT_ACCESS_LINK, TALENT_CERTIFICATIONS_ACCESS_LINK, TALENT_DEVELOPMENT_ACCESS_LINK, TALENT_EMPLOYEE_PROFILES_ACCESS_LINK,
} from '@/lib/gtg-navigation'
import { competencyLibraryService } from '@/services/competency'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { apiClient } from '@/services/core'
import { competencyLibrariesService } from '@/services/competency/libraries'
import { useAuth } from '@/hooks/use-auth'
import { readsEveryone } from '@/lib/competency/record-readers'
import { competencyLibraryRights } from '@/lib/competency/library-rights'
import { archiveCompetencyQuestion } from '@/lib/competency/library-ask-first-copy'
import { isHrAdmin } from '@/types/role'
import { useCompetencyLevels } from '@/hooks/use-competency-levels'
import { useProficiencyNames } from '@/hooks/use-proficiency-names'
import { CompetencyLevelsSection } from './competency-level-descriptions'
// FO2: the Competency Taxonomy (group, then category) - its manager, its hooks and its words.
import { CompetencyTaxonomyManager } from './competency-taxonomy-manager'
import { useCompetencyTaxonomy, useNeedsCategoryRows, useTaxonomyAssignments } from '@/hooks/use-competency-taxonomy'
import { useCompetencyFocus } from '@/hooks/use-competency-focus'
import { useOpenCompetencyFromAddress } from '@/hooks/use-open-competency-from-address'
import { NEEDS_CATEGORY, QUEUE_NOTE, categoryCell, categoryOptions as taxonomyCategoryOptions, filingFailure, filterLabel } from '@/lib/competency/competency-taxonomy'
import type { TaxonomyFiling } from '@/services/competency/competency-taxonomy'
// ONE editor, shared with the employee drawer - see competency-form.tsx for
// why it must not be duplicated (the bundle is a replace, a blank level deletes).
import { CompetencyForm, type CompetencyFormExtras } from './competency-form'
import type { ApprovalTrailEntry } from '@/services/competency'
import type {
  CompetencyLibraryItem,
  CompetencyLibraryPayload,
  CompetencySortField,
  CompetencyDetail,
} from '@/services/competency'
import {
  EXPORT_COLUMNS, TEMPLATE_COLUMNS, TEMPLATE_SAMPLE, normalizeImportResult, parseCompetencyCsv, type ImportOutcome,
} from '@/lib/competency/competency-import'
import { CompetencyImportResultDialog } from './competency-import-result-dialog'
import { LibraryDrawerActions } from './library-drawer-actions'
import { PICKER_PAGE_SIZE, loadPickerItems } from '@/lib/competency/picker-items'
import { overviewRows } from '@/lib/competency/competency-details'

/* ------------------------------------------------------------------ *
 * Static option maps (Type = KASA; Status = approve_status)
 * ------------------------------------------------------------------ */

const TYPE_VALUES = ['Behavior', 'Skill', 'Ability', 'Attitude', 'Knowledge'] as const

/*
 * TYPE_VALUES kept for the CSV import map only — an uploaded file may still say
 * "Skill" in a Type column. Neither the form nor the filter offers these any
 * more: they are KASBA dimensions, and `competency_type` holds a competency
 * category. Options now come from the data (see `typeOptions`).
 */

// 'Rejected' is a real stored state: a rejected subject is moved there so it is
// neither pending nor approved and can be revised and resubmitted.
const STATUS_VALUES = ['Approved', 'Pending', 'Rejected', 'Cancelled'] as const

/**
 * approve_status is stored as 'Cancelled' but the screen calls that state
 * Archived everywhere (the action, the confirm dialog, the saved view), so the
 * stored value is mapped to the shown label rather than leaking two names for
 * one thing. The raw value still travels to the API and to StatusBadge, which
 * keys its colour off 'Cancelled'.
 */
const STATUS_DISPLAY: Record<string, string> = { Cancelled: 'Archived' }

/**
 * NEVER SUBMITTED IS NOT PENDING.
 *
 * `approve_status` is null until somebody puts the competency into the review
 * queue, and this defaulted that null to 'Pending' — so all 231 competencies
 * claimed to be awaiting a review nobody had asked for. Worse, the "Submit for
 * Approval" button hides when the label reads 'Pending', so the one control that
 * could have made the claim true was permanently invisible.
 */
const NOT_SUBMITTED = 'Not submitted'

/**
 * WHAT "NOT SUBMITTED" MEANS, IN ONE SENTENCE (10 Dec 2026).
 *
 * The status was the most common one on the screen (a competency has no review state until somebody sends it) and nothing said what it meant or where to go next. This sentence is the
 * accessible description of every such badge in the table (aria-describedby points at one hidden copy of it; the badge's title shows it to a mouse). The longer help line under the
 * filters, for the people who can act on it, is drawn from the same words.
 */
const NOT_SUBMITTED_HELP = 'Not submitted: nobody has sent this for approval yet.'
const NOT_SUBMITTED_HELP_ID = 'competency-not-submitted-help'

function statusDisplay(value: string | null | undefined): string {
  const raw = (value ?? '').trim() || NOT_SUBMITTED
  return STATUS_DISPLAY[raw] ?? raw
}

/**
 * The competency's own lifecycle, which is a different question from its review
 * state: `status` holds active/draft/published, `approve_status` holds
 * Pending/Approved/Rejected/Cancelled. The filter offers both because the API
 * matches either column — asking a user to know which of two columns their word
 * lives in would be a schema detail leaking into a dropdown.
 */
const LIFECYCLE_VALUES = ['active', 'draft', 'published'] as const

/**
 * The wire value for "never submitted for review".
 *
 * A named sentinel, not an empty string: this filter's "off" value is already
 * 'all', and a second empty-ish value is indistinguishable from "no filter"
 * once it reaches the server - which is exactly how this state stayed
 * unreachable. CompetencyLibraryCrudController has the matching branch.
 */
const NOT_SUBMITTED_VALUE = 'not_submitted'

const STATUS_FILTER_OPTIONS = [
  { label: 'All statuses', value: 'all' },
  ...LIFECYCLE_VALUES.map((s) => ({ label: s.charAt(0).toUpperCase() + s.slice(1), value: s })),
  ...STATUS_VALUES.map((s) => ({ label: statusDisplay(s), value: s })),
  /*
   * The 9th state the table has always rendered and the filter never offered.
   * statusLabel() returns 'Not submitted' for a null approve_status, and null is
   * the default on create, CSV import, clone and restore - all 231 competencies.
   * The most common status was the one that could not be filtered to.
   */
  { label: NOT_SUBMITTED, value: NOT_SUBMITTED_VALUE },
]


// UI-2: the drawer's five sections are real tabs (the shared PageTabs: role=tab, arrow keys, a focus ring), in sentence case.
type DrawerTab = 'overview' | 'proficiency' | 'associations' | 'attachments' | 'history'
const DRAWER_TABS: PageTab[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'proficiency', label: 'Proficiency levels' },
  { id: 'associations', label: 'Associations' },
  { id: 'attachments', label: 'Attachments' },
  { id: 'history', label: 'History' },
]

const PER_PAGE_OPTIONS = [
  { label: '10 / page', value: '10' },
  { label: '25 / page', value: '25' },
  { label: '50 / page', value: '50' },
]

/* ------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------ */

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso.replace(' ', 'T'))
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

/** The screens the drawer's figures open, by the ids the figures carry. The address is the screen's access link, resolved against the sidebar when it is used. */
const SUBMODULE_SCREENS: Record<string, { link: string; name: string }> = {
  'cm-employee-profiles': { link: TALENT_EMPLOYEE_PROFILES_ACCESS_LINK, name: 'Employee Profiles' },
  'cm-development-career': { link: TALENT_DEVELOPMENT_ACCESS_LINK, name: 'Development & Career Paths' },
  'cm-certifications': { link: TALENT_CERTIFICATIONS_ACCESS_LINK, name: 'Certifications' },
}

function dash(value: string | null | undefined): string {
  const trimmed = (value ?? '').trim()
  return trimmed === '' ? '—' : trimmed
}

/** "Level 3 · Applied Expertise": a level is always shown with its word. A value that is not one of the five levels is shown as it is, never guessed at. */
function levelWithWord(level: string | number | null | undefined, words: Record<number, string>): string {
  const n = Number(level)
  return Number.isInteger(n) && words[n] ? `Level ${n} · ${words[n]}` : `Level ${level}`
}

/** The REVIEW state. See NOT_SUBMITTED — null is its own answer, not 'Pending'. */
function statusLabel(item: CompetencyLibraryItem): string {
  return item.approve_status?.trim() || NOT_SUBMITTED
}

/**
 * The rows that offer "Submit for approval" in the table: never submitted, or rejected (revise it, then send it again). Not Pending (it is already in the queue), not Approved
 * (re-review stays a deliberate choice, made from the competency's own menu) and not archived. The drawer's menu keeps its wider rule; both go through handleSubmitForApproval.
 */
function canSubmitFromRow(item: CompetencyLibraryItem): boolean {
  const label = statusLabel(item)
  return label === NOT_SUBMITTED || label === 'Rejected'
}

/**
 * Archived == approve_status 'Cancelled'. Archiving is a status change, not a
 * delete: the competency stays referenced by role mappings, framework items,
 * assessments, plans and certifications, so removing the row would orphan them.
 */
function isArchived(item: CompetencyLibraryItem): boolean {
  return statusLabel(item) === 'Cancelled'
}

/* ------------------------------------------------------------------ *
 * CSV import / export
 * ------------------------------------------------------------------ */

// Export / template columns and the import rules live in lib/competency/competency-import.ts (QF26): one place, tested.

function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function downloadCsv(filename: string, header: readonly string[], rows: (string | null | undefined)[][]) {
  const body = rows.map((row) => row.map(csvCell).join(','))
  // BOM so Excel opens UTF-8 names correctly.
  const blob = new Blob(['﻿' + [header.join(','), ...body].join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

/* ------------------------------------------------------------------ *
 * Saved views (per-browser; no server-side view store exists)
 * ------------------------------------------------------------------ */

interface SavedView {
  name: string
  search: string
  category: string
  type: string
  status: string
}

/*
 * VOCABULARY: this screen manages SKILL LIBRARY entries.
 *
 * It reads and writes `s_users_skills` through /competency/competencies (aliased
 * NOW READS AND WRITES REAL COMPETENCIES via CompetencyLibraryCrudController
 * on `competency` + `competency_kasba_item`. It previously used
 * SkillLibraryCrudController on `s_users_skills` - G-RBAC-02b, a name
 *
 * A competency in Q-A2's sense - a named bundle of KASBA items - lives in
 * `competency` + `competency_kasba_item` and is composed in
 * cm-competency-composer.tsx.
 *
 * LABELS ONLY were changed. No identifier, storage key, endpoint, type name or
 * behaviour moved: renaming SAVED_VIEWS_KEY would silently discard every saved
 * view a user already has.
 */
const SAVED_VIEWS_KEY = 'cm-competency-library:saved-views'

function readSavedViews(): SavedView[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(SAVED_VIEWS_KEY)
    const parsed = raw ? (JSON.parse(raw) as SavedView[]) : []
    return Array.isArray(parsed) ? parsed.filter((view) => typeof view?.name === 'string') : []
  } catch {
    return []
  }
}

/**
 * One banner for what just happened (UI-2, 7 Dec 2026; audit UX2 change 6). The text is the foreground colour on a faint tint of the state's colour, with a small icon in that colour: the old success
 * banners drew emerald and `text-success` TEXT on their own tint, which measured 3.5 and 2.2 to 1 (4.5 is the floor), and the error banner 4.18. The words are announced (status or alert).
 */
function Banner({ tone, text, onDismiss, live = true }: { tone: 'error' | 'success'; text: string; onDismiss: () => void; live?: boolean }) {
  const Icon = tone === 'error' ? AlertCircle : Check
  return (
    <div
      role={live ? (tone === 'error' ? 'alert' : 'status') : undefined}
      className={cn(
        'flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-sm font-medium text-foreground',
        tone === 'error' ? 'border-destructive/30 bg-destructive/10' : 'border-success/30 bg-success/10',
      )}
    >
      <span className="flex items-center gap-2">
        <Icon className={cn('size-4 shrink-0', tone === 'error' ? 'text-destructive' : 'text-success')} aria-hidden="true" />
        {text}
      </span>
      <button type="button" onClick={onDismiss} className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">Dismiss</button>
    </div>
  )
}

/**
 * Where "Open approvals" goes: the Audit & Activity Center, opened on its Approvals tab (`?tab=approvals`; `&` when the address already carries a query).
 */
export function approvalsAddress(path: string): string {
  return `${path}${path.includes('?') ? '&' : '?'}tab=approvals`
}

/** Windowed page list with ellipsis for the pager. */
function pageWindow(current: number, last: number): (number | 'gap')[] {
  if (last <= 7) return Array.from({ length: last }, (_, i) => i + 1)
  const pages: (number | 'gap')[] = [1]
  const start = Math.max(2, current - 1)
  const end = Math.min(last - 1, current + 1)
  if (start > 2) pages.push('gap')
  for (let p = start; p <= end; p++) pages.push(p)
  if (end < last - 1) pages.push('gap')
  pages.push(last)
  return pages
}

/* ------------------------------------------------------------------ *
 * Create / Edit form dialog
 * ------------------------------------------------------------------ */


/* ------------------------------------------------------------------ *
 * The Status cell of one row: the badge and, where it applies, Submit for approval
 * ------------------------------------------------------------------ */

/**
 * THE STATUS CELL (10 Dec 2026). Submitting a competency for approval used to be reachable only by opening it, finding the "..." menu and choosing it from there, so the 200-odd competencies
 * that read "Not submitted" had no visible way forward. The row now offers it beside the status, for the people who may write the library and only where it makes sense (canSubmitFromRow).
 * It is a real button with a name that says WHICH competency (a list of identical "Submit for approval" buttons tells a screen reader nothing), it opens nothing else (the row's own click
 * is stopped), and it calls the SAME handler as the drawer's menu item.
 */
function RowStatus({ item, canSubmit, busy, onSubmit }: { item: CompetencyLibraryItem; canSubmit: boolean; busy: boolean; onSubmit: (item: CompetencyLibraryItem) => void }) {
  const label = statusLabel(item)
  const unsent = label === NOT_SUBMITTED
  return (
    <div className="flex flex-wrap items-center gap-2">
      <StatusBadge
        status={label}
        className="whitespace-nowrap"
        title={unsent ? NOT_SUBMITTED_HELP : undefined}
        aria-describedby={unsent ? NOT_SUBMITTED_HELP_ID : undefined}
      >
        {statusDisplay(label)}
      </StatusBadge>
      {canSubmit && canSubmitFromRow(item) && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          aria-label={`Submit for approval: ${item.name}`}
          onClick={(event) => { event.stopPropagation(); onSubmit(item) }}
          className="whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Submit for approval
        </Button>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * Sortable table header cell
 * ------------------------------------------------------------------ */

function SortableHead({
  label,
  field,
  activeField,
  direction,
  onSort,
  className,
}: {
  label: string
  field: CompetencySortField
  activeField: CompetencySortField | null
  direction: 'asc' | 'desc'
  onSort: (field: CompetencySortField) => void
  className?: string
}) {
  const active = activeField === field
  return (
    <TableHead className={cn('px-6 py-4 normal-case tracking-normal', className)}>
      <button
        type="button"
        onClick={() => onSort(field)}
        className="inline-flex items-center gap-1 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring transition-colors"
      >
        {label}
        {active ? (
          direction === 'asc' ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />
        ) : (
          <ArrowUpDown className="w-3.5 h-3.5 opacity-40" />
        )}
      </button>
    </TableHead>
  )
}

/* ------------------------------------------------------------------ *
 * Competency Library
 * ------------------------------------------------------------------ */

export function CmCompetencyLibrary() {
  // The five level words of this organisation (QF18), so a level in the drawer reads "Level 3 · Applied Expertise".
  const levelWords = useProficiencyNames()
  // Filters / query state
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [type, setType] = useState('all')
  const [status, setStatus] = useState('all')
  const [sort, setSort] = useState<CompetencySortField | null>(null)
  const [direction, setDirection] = useState<'asc' | 'desc'>('desc')
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(10)

  // Debounce the search box into the query param.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput)
      setPage(1)
    }, 400)
    return () => clearTimeout(timer)
  }, [searchInput])

  /**
   * The tenant's frameworks — the competency taxonomy.
   *
   * Declared HERE rather than beside the other dialog state because `params`
   * below needs it to turn the selected framework NAME into the `framework_id`
   * the API filters on. Populated by the effect further down.
   */
  const [frameworkOptionsForForm, setFrameworkOptionsForForm] = useState<{ id: number; name: string }[]>([])

  /**
   * THE FILTER SENDS `framework_id`, NOT `category`.
   *
   * `category` was sent for as long as this screen has existed and **the server
   * has never read it**: `CompetencyLibraryCrudController` filters on `search`,
   * `competency_type` and `framework_id` only (`:94-95`), and lists `category`
   * solely in its SORTABLE map (`:62`) — a column you may order by, not filter
   * on. So the dropdown was inert regardless of what it offered.
   *
   * The state keeps the framework NAME, because saved views are persisted in
   * localStorage and a name stays readable there; the id is resolved here.
   */
  const selectedFrameworkId = useMemo(() => {
    if (category === 'all') return null
    const wanted = category.trim().toLowerCase()
    const match = frameworkOptionsForForm.find((f) => (f.name ?? '').trim().toLowerCase() === wanted)
    return match ? match.id : null
  }, [category, frameworkOptionsForForm])

  const params = useMemo(
    () => ({
      ...(search ? { search } : {}),
      ...(selectedFrameworkId !== null ? { framework_id: selectedFrameworkId } : {}),
      ...(type !== 'all' ? { competency_type: type } : {}),
      ...(status !== 'all' ? { status } : {}),
      ...(sort ? { sort, direction } : {}),
      page,
      per_page: perPage,
      // QF2b: the list leaves archived competencies out for every picker. THIS screen is where an archive is undone, so it asks for them (and so does its export, which
      // reuses these params). An older back end ignores the key and lists everything, as it always did.
      include_archived: '1',
    }),
    [search, selectedFrameworkId, type, status, sort, direction, page, perPage],
  )

  const {
    loading, error, items, pagination, saving,
    // `remove` (soft delete) stays on the hook and its endpoint is untouched,
    // but this screen archives instead - see isArchived().
    actionMessage, actionError, retry, create, update,
    archive, clone, importRows, exportRows, exporting, importing, clearMessages,
  } = useCompetencyLibrary(params)

  // Dialog / panel state
  const [selectedItem, setSelectedItem] = useState<CompetencyLibraryItem | null>(null)
  const [activeTab, setActiveTab] = useState<DrawerTab>('overview')
  const { detail, loading: detailLoading } = useCompetencyDetail(selectedItem?.id ?? null)
  const [formOpen, setFormOpen] = useState(false)
  const [formInitial, setFormInitial] = useState<CompetencyLibraryItem | null>(null)
  const [formLoading, setFormLoading] = useState(false)

  const router = useRouter()
  const { user } = useAuth()
  const { resolveAccessLink, loading: menuLoading } = useSidebarNavigation()
  // UI-2 (owner decision 3): a write control the server would refuse is not drawn (lib/competency/library-rights.ts). Reading, exporting and the per-browser saved views stay for everybody.
  const rights = competencyLibraryRights(user?.role)
  // UI-2 (owner decision 6): archive and restore ask first, through the project's one ConfirmDialog (Cancel takes the focus, Escape and a click outside answer no).
  const { confirm, confirmDialog } = useConfirm()
  // UI-2 (TE4 finding d): focus goes back to the button that opened the form or the drawer.
  const { remember, onCloseAutoFocus } = useReturnFocus()

  /*
   * THE COMPETENCY TAXONOMY (FO2, 5 Dec 2026; decisions DEC5 = A, DEC16 = A): a managed two-level tree - group, then category - that competencies are filed under.
   *
   * Everything below is OPTIONAL. `taxonomyReady` is true only when the server answered that it keeps a taxonomy; against an older back end, or a database the update has not reached,
   * it is false and this screen is exactly what it was: no button, no filter, no Category field, and the Category column shows the old free-text category.
   *
   * The old category (`competency_type`) is never written. A competency that is filed shows "Group › Category" in its place; one that is not shows the old name and says it needs a category.
   * Filing goes through the taxonomy's OWN endpoint, never through the competency's save - so it cannot re-open approval.
   */
  const competencyTaxonomy = useCompetencyTaxonomy()
  const [competencyTaxonomyOpen, setCompetencyTaxonomyOpen] = useState(false)
  const [needsCategoryOnly, setNeedsCategoryOnly] = useState(false)
  const [formCategoryId, setFormCategoryId] = useState<number | null>(null)
  // `silent`: a success the always-mounted announcer (top of the page) says aloud, so the banner is not a second live region.
  const [notice, setNotice] = useState<{ tone: 'error' | 'success'; text: string; silent?: boolean } | null>(null)
  const taxonomyReady = competencyTaxonomy.available === true
  const queueMode = needsCategoryOnly && taxonomyReady
  // The queue is its own list (the library's list cannot filter on a table it does not know): the competencies with no category, as ordinary list rows.
  const queue = useNeedsCategoryRows({ search, page, perPage }, queueMode, competencyTaxonomy.revision)
  // What the table shows: the library's own list, or - while the "Needs a category" filter is on - the queue.
  const shown = queueMode
    ? { loading: queue.loading, error: queue.error, items: queue.rows as CompetencyLibraryItem[], pagination: queue.pagination, retry: queue.retry }
    : { loading, error, items, pagination, retry }
  // After a submit succeeds the row's button is gone and focus would fall to the page. The competency to come back to is noted here and focused once the list has reloaded (see the effect below).
  const focusAfterRef = useRef<number | null>(null)
  const tableRegionRef = useRef<HTMLDivElement>(null)
  // Where each listed competency is filed - one page at a time (and the one in the drawer). In the queue nobody is filed, so nothing is asked.
  const assignmentIds = useMemo(
    () => [...(queueMode ? [] : items.map((item) => item.id)), ...(selectedItem ? [selectedItem.id] : [])],
    [queueMode, items, selectedItem],
  )
  const assignments = useTaxonomyAssignments(assignmentIds, taxonomyReady, competencyTaxonomy.revision)
  // Focus goes to the competency's own name button once the list is back (it is always in its row, whatever its status is now); if that row is no longer listed (a status filter that no longer matches it), to the table.
  useEffect(() => {
    const wanted = focusAfterRef.current
    if (wanted === null || shown.loading) return
    focusAfterRef.current = null
    const region = tableRegionRef.current
    const target = region?.querySelector<HTMLElement>(`[data-competency-id="${wanted}"]`) ?? region
    target?.focus()
  }, [shown.loading, shown.items])
  const placeOf = (item: CompetencyLibraryItem): TaxonomyFiling | null =>
    (item as { taxonomy?: TaxonomyFiling | null }).taxonomy ?? assignments[item.id] ?? null

  // The Approvals tab's "Open in Competency Library" (and the Employee Directory sheet) send ?competency_id=<id>: open that competency once, then take the id out of the address.
  const { competencyId: addressCompetencyId, clearFocus } = useCompetencyFocus()
  useOpenCompetencyFromAddress<CompetencyLibraryItem>(
    addressCompetencyId,
    async (id) => (await competencyLibraryService.get(getLaravelContext(user), id)).data,
    (item) => { setActiveTab('overview'); setSelectedItem(item) },
    clearFocus,
    () => setNotice({ tone: 'error', text: 'That competency could not be opened. It may have been deleted, or it belongs to another organisation.' }),
  )

  /*
   * The competency taxonomy (frameworks) and the canonical item lists.
   *
   * The create / edit FORM files a competency under a framework, which is what
   * the backend stores and reads back - not under a skill category. The skill
   * category tree is no longer edited from this screen: it lives on Libraries &
   * Taxonomy (Skill tab, Taxonomy button).
   */
  // `frameworkOptionsForForm` is declared above `params`, which needs it to
  // resolve the selected framework name to the id the API filters on.
  const [itemOptionsByType, setItemOptionsByType] = useState<Record<string, { id: number; title: string }[]>>({})
  // QF26: how many items each library really holds, so the form can say when its picker is not showing them all.
  const [itemTotalsByType, setItemTotalsByType] = useState<Record<string, number>>({})

  useEffect(() => {
    const ctx = getLaravelContext(user)
    if (!isLaravelContextReady(ctx)) return

    apiClient
      .get<{ data?: { id: number; name: string }[] }>('/competency/frameworks', {
        sub_institute_id: ctx.subInstituteId,
        ...(ctx.token ? { type: 'api', token: ctx.token } : {}),
      })
      .then((res: any) => setFrameworkOptionsForForm((res?.data ?? []).map((f: any) => ({ id: Number(f.id), name: String(f.name) }))))
      .catch(() => setFrameworkOptionsForForm([]))

    // All five dimensions, each loaded independently so one failure does not
    // blank the others. Same approach as the composer screen this replaces.
    for (const kind of ['skill', 'knowledge', 'ability', 'attitude', 'behaviour'] as const) {
      // The server caps a page at 200 rows (this used to ask for 500 and silently get 200). Follow the pages up to a ceiling and keep the real total. See lib/competency/picker-items.ts.
      loadPickerItems(async (page) => {
        const res: any = await competencyLibrariesService.list(ctx, kind as any, { per_page: PICKER_PAGE_SIZE, page })
        const rows = (res?.data ?? []) as Array<Record<string, unknown>>
        return { rows, lastPage: Number(res?.pagination?.last_page ?? 1), total: Number(res?.pagination?.total ?? rows.length) }
      })
        .then(({ options, total }) => {
          setItemOptionsByType((prev) => ({ ...prev, [kind]: options }))
          setItemTotalsByType((prev) => ({ ...prev, [kind]: total }))
        })
        .catch(() => setItemOptionsByType((prev) => ({ ...prev, [kind]: [] })))
    }
  }, [user])
  const { meta } = useLibraryMeta()
  const { submit: submitForApproval, submitting } = useSubmitForApproval()
  // QF24: the trail (who submitted, who reviewed, the reviewer's note) is read only by the people who read people records. Somebody who may only VIEW this library (an employee) is not asked
  // for it, so no request is made and refused; the History tab already shows no Approvals block when there is no trail.
  const approvalTrail = useApprovalTrail('competency', readsEveryone(user?.role) ? selectedItem?.id ?? null : null)
  // QF26: what happened to each row of the last import (already normalised from the server's answer), shown when anything was skipped, rejected or ignored.
  const [importOutcome, setImportOutcome] = useState<ImportOutcome | null>(null)
  // Parse failures happen before the request, so they need their own surface.
  const [importError, setImportError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Saved views live in this browser: the backend has no view store, and a
  // saved filter set is a personal preference rather than tenant data.
  const [savedViews, setSavedViews] = useState<SavedView[]>([])
  const [saveViewOpen, setSaveViewOpen] = useState(false)
  const [saveViewName, setSaveViewName] = useState('')

  // Read after mount so server and client markup match before hydration.
  useEffect(() => {
    // Deferred so the read lands after this render rather than cascading out
    // of the effect body.
    queueMicrotask(() => {
      setSavedViews(readSavedViews())
    })
  }, [])

  const persistViews = (views: SavedView[]) => {
    setSavedViews(views)
    try {
      window.localStorage.setItem(SAVED_VIEWS_KEY, JSON.stringify(views))
    } catch {
      // A full or blocked localStorage must not break the screen.
    }
  }

  /**
   * THE FILTER LISTS FRAMEWORKS, BECAUSE THAT IS WHAT `category` HOLDS.
   *
   * This used to build from `taxonomy.categories` — the SKILL taxonomy — while
   * the API returns each competency's `category` as its FRAMEWORK NAME
   * (`CompetencyLibraryCrudController:62`, `'category' => 'f.name'`). Those two
   * sets do not meaningfully intersect. Measured on live:
   *
   *     tenant 1   13 frameworks vs  9 skill categories  ->  0 in common
   *     tenant 6    8 frameworks vs  8 skill categories  ->  0 in common
   *     tenant 3    1 framework  vs 10 skill categories  ->  1, named "test"
   *
   * So every option in this dropdown filtered the library down to nothing. It
   * is the same defect as the create form once had — a competency filed under a
   * skill category — surviving in the surface nobody re-checked after the form
   * was fixed.
   *
   * The `items` fallback below looks like it would have covered this, and did
   * not: it only ran when the skill taxonomy was EMPTY, which never happens on a
   * real tenant.
   *
   * Frameworks first, so the full set is offered including frameworks that hold
   * no competencies yet; then whatever the loaded rows carry, so a competency
   * whose framework was deleted still has a reachable filter value.
   */
  /**
   * THE TYPE FILTER OFFERS WHAT THE DATA ACTUALLY HOLDS.
   *
   * It offered the five KASBA dimensions — `Behavior, Skill, Ability, Attitude,
   * Knowledge` — while `competency_type` stores a competency CATEGORY. Measured
   * on live: of 227 competencies the filter could reach **one**, and four of its
   * five options matched nothing at all.
   *
   *     migrated 199 · technical 17 · clinical 5 · functional 3
   *     behavioural 1 · leadership 1 · Behavior 1
   *
   * The same defect shape as the category filter fixed earlier this session:
   * options from one vocabulary, values from another, so the control looks
   * functional and filters nothing.
   *
   * `migrated` is left visible rather than hidden or renamed — 199 rows carry a
   * provenance marker sitting in a category column, and pretending otherwise
   * would bury a data decision that is the customer's to make.
   */
  const typeOptions = useMemo(() => {
    const set = new Set<string>()
    items.forEach((it) => { if (it.competency_type?.trim()) set.add(it.competency_type.trim()) })
    if (type !== 'all') set.add(type)
    return [
      { label: 'All categories', value: 'all' },
      ...Array.from(set).sort().map((t) => ({ label: t, value: t })),
    ]
  }, [items, type])

  const categoryOptions = useMemo(() => {
    const set = new Set<string>(
      frameworkOptionsForForm.map((f) => f.name?.trim()).filter((n): n is string => Boolean(n)),
    )
    items.forEach((it) => { if (it.category?.trim()) set.add(it.category.trim()) })
    if (category !== 'all') set.add(category)
    return [
      { label: 'All frameworks', value: 'all' },
      ...Array.from(set).sort().map((c) => ({ label: c, value: c })),
    ]
  }, [frameworkOptionsForForm, items, category])

  const changeFilter = (setter: (v: string) => void) => (value: string) => {
    setter(value)
    setPage(1)
  }

  const handleSort = (field: CompetencySortField) => {
    if (sort === field) {
      setDirection((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSort(field)
      setDirection('asc')
    }
    setPage(1)
  }

  const clearAll = () => {
    setSearchInput('')
    setSearch('')
    setCategory('all')
    setType('all')
    setStatus('all')
    setNeedsCategoryOnly(false)
    setSort(null)
    setDirection('desc')
    setPage(1)
  }

  const hasFilters = Boolean(search) || category !== 'all' || type !== 'all' || status !== 'all' || queueMode

  const applyView = (view: SavedView) => {
    setSearchInput(view.search)
    setSearch(view.search)
    setCategory(view.category)
    setType(view.type)
    setStatus(view.status)
    setPage(1)
  }

  const saveCurrentView = () => {
    const name = saveViewName.trim()
    if (!name) return

    const view: SavedView = { name, search, category, type, status }
    // Same name overwrites rather than creating a second entry.
    persistViews([...savedViews.filter((candidate) => candidate.name !== name), view])
    setSaveViewOpen(false)
    setSaveViewName('')
  }

  const openCreate = () => { clearMessages(); setFormInitial(null); setFormCategoryId(null); setFormOpen(true) }

  /**
   * The list payload omits the long detail columns, so editing fetches the full
   * record first. Without it, saving an edit would post blanks for every field
   * the list never carried and wipe them.
   */
  const openEdit = async (item: CompetencyLibraryItem) => {
    clearMessages()
    setSelectedItem(null)
    setFormInitial(item)
    // FO2: where it is filed NOW, so the Category field starts there and an untouched save says nothing about it.
    setFormCategoryId(placeOf(item)?.category_id ?? null)
    setFormLoading(true)
    setFormOpen(true)
    try {
      const response = await competencyLibraryService.get(getLaravelContext(user), item.id)
      setFormInitial(response.data)
    } catch {
      // Fall back to the list row: the core fields are all present on it. It carries no `details` block (FO3), so the form shows no detail box and sends no detail key -
      // a save from this fallback cannot blank what is stored.
    } finally {
      setFormLoading(false)
    }
  }

  /**
   * Open another screen focused on this competency (the drawer's "Employees rated", "Development plans", "Certifications" and "Learning assigned" figures).
   *
   * It used to push `/module/m2/<screen>/<screen>`, an address that is not in the menu, so those four figures opened nothing (the same fault the approvals queue had, fixed there on
   * 5 Dec 2026). The screen's real address is its access link resolved through the sidebar, as `openApprovals` does; a profile that cannot see the screen is told so.
   *
   * The competency id rides along as a query param so the target can preselect it; screens that do not read it yet simply open unfiltered rather than leaving the user on a dead number.
   */
  const openInSubmodule = (submenuId: string, item: CompetencyLibraryItem) => {
    if (menuLoading) return
    const target = SUBMODULE_SCREENS[submenuId]
    if (!target) return
    const path = resolveAccessLink(target.link)
    if (path === '/dashboard') {
      setNotice({ tone: 'error', text: `You do not have access to ${target.name}. Ask an administrator to grant it under Role & Permissions.` })
      return
    }
    setNotice(null)
    const params = new URLSearchParams({ competency_id: String(item.id), competency: item.name })
    router.push(`${path}?${params.toString()}`)
  }

  /** Move a competency into the approval queue. */
  const handleSubmitForApproval = async (item: CompetencyLibraryItem) => {
    // ONE ANSWER ON SCREEN. Every banner of this screen is cleared first, so a green "submitted" and a red refusal from two clicks never sit side by side, and each one says WHICH competency it is about.
    clearMessages()
    setImportError(null)
    setNotice(null)
    const result = await submitForApproval('competency', item.id)
    if (result.ok) {
      // Silent banner: the announcer at the top of the page says it aloud (an inserted, already-filled status is not reliably announced).
      setNotice({ tone: 'success', text: `Submitted for approval: ${item.name}.`, silent: true })
      focusAfterRef.current = item.id
      setSelectedItem(null)
      retry()
      // In the "Needs a category" queue the table shows the queue's own rows, which the library's reload does not touch.
      if (queueMode) queue.retry()
    } else {
      // A refusal is an error, not good news: it used to be drawn in the green "success" banner (the row button made that visible).
      setNotice({ tone: 'error', text: `${item.name}: ${result.message}` })
    }
  }

  /**
   * Open the Audit & Activity Center on its Approvals tab, where reviewers decide (`?tab=approvals`, see approvalsAddress).
   * resolveAccessLink falls back to '/dashboard' when this profile cannot see the screen; landing there silently looks like a broken link, so say it instead (the same rule as the Dashboard's
   * links). It also answers '/dashboard' for EVERY link while the sidebar menu is still loading, so nothing is said or done until the menu has arrived: the button is disabled meanwhile, and
   * the guard below holds even if it is clicked anyway.
   */
  const openApprovals = () => {
    if (menuLoading) return
    const path = resolveAccessLink(CAPABILITY_AUDIT_ACCESS_LINK)
    if (path === '/dashboard') {
      setNotice({ tone: 'error', text: 'You do not have access to Approvals & Audit Trail. Ask an administrator to grant it under Role & Permissions.' })
      return
    }
    setNotice(null)
    router.push(approvalsAddress(path))
  }

  /**
   * Save the competency, then (FO2) file it under the category the form handed over - in that order, through the taxonomy's own endpoint, so filing cannot re-open its approval.
   * `extras.categoryId` is undefined when the Category field was not touched: then this is exactly the save it always was.
   *
   * An edit that saves but cannot file answers "not ok" with both facts, and the dialog stays open so the person can try again (saving the same competency twice is harmless).
   * A NEW competency that is created but cannot be filed closes the dialog and says so in a banner instead: saving that form again would create a second competency.
   */
  const submitForm = async (payload: CompetencyLibraryPayload, extras?: CompetencyFormExtras): Promise<{ ok: boolean; message: string }> => {
    const category = extras?.categoryId

    if (formInitial) {
      const saved = await update(formInitial.id, payload)
      if (!saved.ok || category === undefined) return saved
      const filed = await competencyTaxonomy.assign([formInitial.id], category)
      return filed.ok ? saved : { ok: false, message: filingFailure(filed.message, false) }
    }

    if (category === undefined || category === null) return create(payload)

    // Creating WITH a category: the library hook's create() does not hand back the new id, and the category needs it - so this one call goes to the service directly.
    try {
      const created = await competencyLibraryService.create(getLaravelContext(user), payload)
      retry()
      const id = created?.data?.id
      if (!id) return { ok: true, message: created?.message ?? 'Competency created.' }
      const filed = await competencyTaxonomy.assign([id], category)
      setNotice(filed.ok ? { tone: 'success', text: created.message } : { tone: 'error', text: filingFailure(filed.message, true) })
      return { ok: true, message: created.message }
    } catch (createError) {
      return { ok: false, message: createError instanceof Error && createError.message ? createError.message : 'Failed to create the competency.' }
    }
  }

  /** The queue's quick-assign: file one competency straight from its row. The row leaves the queue when the list reads again. */
  const fileFromQueue = async (item: CompetencyLibraryItem, categoryId: string) => {
    setNotice(null)
    const filed = await competencyTaxonomy.assign([item.id], Number(categoryId))
    if (!filed.ok) setNotice({ tone: 'error', text: filed.message })
  }

  const archiveItem = async (item: CompetencyLibraryItem) => {
    const restoring = isArchived(item)
    const question = archiveCompetencyQuestion(item.name, restoring)
    if (!(await confirm(question))) return
    const result = await archive(item.id, restoring)
    if (result.ok) {
      // Keep the panel open and reflect the new state rather than closing it -
      // archiving is reversible, so the user may well want to undo it.
      //
      // WHAT THE PANEL SHOWS IS READ FROM THE SERVER, NOT GUESSED (QF2b).
      // A restore used to clear approve_status to NULL, so this mirrored "Not
      // submitted" (QF2a: it had said 'Pending', a state the database never held,
      // and the panel changed its answer on reload). Now a restore puts back the
      // review state the archive recorded - Approved stays Approved - so the one
      // honest source is the competency itself. The guess below is only the
      // fallback if that read fails; the list has been reloaded either way.
      let approveStatus: string | null = restoring ? null : 'Cancelled'
      try {
        const fresh = await competencyLibraryService.get(getLaravelContext(user), item.id)
        approveStatus = fresh.data?.approve_status ?? null
      } catch {
        // keep the fallback
      }
      setSelectedItem((current) =>
        current && current.id === item.id
          ? { ...current, approve_status: approveStatus }
          : current,
      )
    }
  }

  const handleClone = async (item: CompetencyLibraryItem) => {
    clearMessages()
    await clone(item.id)
  }

  /* ---------------------------- export ---------------------------- */

  const handleExportLibrary = async () => {
    clearMessages()
    const rows = await exportRows()
    if (!rows.length) return

    downloadCsv(
      `competency-library-${new Date().toISOString().slice(0, 10)}.csv`,
      EXPORT_COLUMNS,
      rows.map((row) => [
        row.name,
        row.code,
        row.description,
        row.category,            // the framework it is filed under (the column is headed "Framework")
        row.competency_type,     // what the library calls its Category
        row.proficiency_level,   // its criticality
        row.approve_status,
        row.owner,
        formatDate(row.created_at),
      ]),
    )
  }

  /** The panel's Export action - this competency plus its associations. */
  const handleExportOne = (item: CompetencyLibraryItem, competencyDetail: CompetencyDetail | null) => {
    const rows: (string | null | undefined)[][] = [[
      item.name,
      item.code,
      item.description,
      item.category,
      item.competency_type,
      item.proficiency_level,
      item.approve_status,
      item.owner,
      formatDate(item.created_at),
    ]]

    const header = [...EXPORT_COLUMNS, 'Mapped Roles', 'Frameworks']
    rows[0].push(
      (competencyDetail?.associations.roles ?? []).map((role) => role.jobrole).join(' | '),
      (competencyDetail?.associations.frameworks ?? []).map((framework) => framework.name).join(' | '),
    )

    downloadCsv(`competency-${item.id}-${item.name.replace(/[^\w-]+/g, '-').toLowerCase()}.csv`, header, rows)
  }

  const handleDownloadTemplate = () => {
    downloadCsv(
      'competency-import-template.csv',
      TEMPLATE_COLUMNS,
      [[...TEMPLATE_SAMPLE]],
    )
  }

  /* ---------------------------- import ---------------------------- */

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // Reset immediately so re-picking the same file fires change again.
    event.target.value = ''
    if (!file) return

    clearMessages()
    setImportOutcome(null)

    const { rows, ignoredColumns, error: parseError } = parseCompetencyCsv(await file.text())
    if (parseError) {
      setImportError(parseError)
      return
    }
    if (!rows.length) {
      setImportError('No competencies found in that file.')
      return
    }

    const result = await importRows(rows)
    // The server's answer is normalised in one place (lib/competency/competency-import.ts); the dialog used to read fields the server never sent and crashed.
    if (result.result) setImportOutcome(normalizeImportResult(result.result, ignoredColumns))
  }

  const total = shown.pagination?.total ?? 0
  const lastPage = shown.pagination?.last_page ?? 1
  const rangeStart = total === 0 ? 0 : (page - 1) * perPage + 1
  const rangeEnd = Math.min(page * perPage, total)

  return (
    <div className="flex h-full flex-col gap-6 p-6 overflow-y-auto g2g-scrollbar">
      {/* Says a submit's success aloud. It is mounted from the start and only its text changes, which is what screen readers announce reliably; an inserted, already-filled status often is not. It takes no room. */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only" data-testid="competency-announcer">{notice?.silent ? notice.text : ''}</div>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-medium text-foreground">Competencies</h1>
          <p className="text-sm text-muted-foreground mt-1">Create and maintain the competencies your organisation measures people against.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {/* Every control that changes the library is drawn only for the people the server lets use it (lib/competency/library-rights.ts); the matrix lock stays the authority. */}
          {/* FO2: the competency taxonomy - groups and categories that competencies are filed under. Only when the server keeps one. */}
          {taxonomyReady && rights.write && (
            <Button
              variant="outline"
              onClick={(event) => { remember(event.currentTarget); competencyTaxonomy.clearMessages(); setCompetencyTaxonomyOpen(true) }}
              className="h-10 gap-2"
            >
              <ListTree aria-hidden="true" className="w-4 h-4" /> Competency categories
            </Button>
          )}
          {rights.write && (
            <Button onClick={(event) => { remember(event.currentTarget); openCreate() }} className="h-10 gap-2">
              <Plus aria-hidden="true" className="w-4 h-4" /> Create competency
            </Button>
          )}
          {rights.write ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label="Import and export"
                className="w-10 h-10 p-0 rounded-md bg-background border border-border flex items-center justify-center hover:bg-accent hover:text-accent-foreground outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ChevronDown aria-hidden="true" className="w-4 h-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuItem
                  onClick={() => fileInputRef.current?.click()}
                  disabled={importing}
                  className="flex items-center gap-2"
                >
                  <Upload aria-hidden="true" className="w-4 h-4" />
                  {importing ? 'Importing…' : 'Import competencies'}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleDownloadTemplate} className="flex items-center gap-2">
                  <FileDown aria-hidden="true" className="w-4 h-4" /> Download import template
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={handleExportLibrary}
                  disabled={exporting}
                  className="flex items-center gap-2"
                >
                  <Download aria-hidden="true" className="w-4 h-4" />
                  {exporting ? 'Exporting…' : 'Export library'}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button variant="outline" onClick={handleExportLibrary} disabled={exporting} className="h-10 gap-2">
              <Download aria-hidden="true" className="w-4 h-4" /> {exporting ? 'Exporting…' : 'Export library'}
            </Button>
          )}

          {/* Hidden picker driven by the Import menu item. */}
          {rights.write && (
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={handleImportFile}
              aria-label="Competency import file"
              tabIndex={-1}
            />
          )}
        </div>
      </div>

      {/* Action feedback (mutations + client-side import parse errors) */}
      {(actionMessage || actionError || importError) && (
        <Banner
          tone={actionError || importError ? 'error' : 'success'}
          text={importError || actionError || actionMessage || ''}
          onDismiss={() => { clearMessages(); setImportError(null) }}
        />
      )}

      {/* FO2: what happened when a competency was filed under a category, or when the address named a competency that could not be opened. */}
      {notice && <Banner tone={notice.tone} text={notice.text} live={!notice.silent} onDismiss={() => setNotice(null)} />}

      {/* Filters */}
      <div className="relative z-20 flex flex-wrap items-start justify-between gap-4 bg-card border border-border rounded-xl p-4 shadow-sm">
        <div className="flex min-w-0 flex-col gap-4 flex-1">
          {/* Row 1: search */}
          <div className="flex items-center gap-4">
            <div className="relative flex-1 max-w-lg">
              <Search aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by name, framework or category…"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="h-10 pl-9 pr-4 rounded-md border-input bg-background text-sm w-full"
                aria-label="Search competencies"
              />
            </div>
          </div>

          {/* Row 2: status + category + type + clear */}
          <div className="flex items-center gap-3 flex-wrap">
            <div className="w-44">
              <Select value={status} onChange={changeFilter(setStatus)} options={STATUS_FILTER_OPTIONS} placeholder="All statuses" disabled={queueMode} className="bg-background border-border h-9 rounded-lg" aria-label="Filter by status" />
            </div>
            <div className="w-48">
              <Select value={category} onChange={changeFilter(setCategory)} options={categoryOptions} placeholder="All frameworks" disabled={queueMode} className="bg-background border-border h-9 rounded-lg" aria-label="Filter by framework" />
            </div>
            <div className="w-40">
              <Select value={type} onChange={changeFilter(setType)} options={typeOptions} placeholder="All categories" disabled={queueMode} className="bg-background border-border h-9 rounded-lg" aria-label="Filter by category" />
            </div>
            {/* FO2: the queue - competencies that have no category yet, with their number. Only when the server keeps a taxonomy. */}
            {taxonomyReady && (
              <Button
                type="button"
                variant={needsCategoryOnly ? 'default' : 'outline'}
                aria-pressed={needsCategoryOnly}
                onClick={() => { setNeedsCategoryOnly((on) => !on); setPage(1) }}
                className="h-9 rounded-lg px-3 text-sm"
              >
                {filterLabel(competencyTaxonomy.needsCategory)}
              </Button>
            )}
            {hasFilters && (
              <button type="button" onClick={clearAll} className="ml-1 rounded-sm text-sm font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring outline-none">Clear all</button>
            )}
          </div>
          {queueMode && <p className="text-xs text-muted-foreground">{QUEUE_NOTE}</p>}
          {/* The people who can send a competency for approval are told what "Not submitted" means, where to send it, and where it is decided. One quiet line; everybody gets the same words on the badge itself. */}
          {rights.write && (
            <p className="text-xs text-muted-foreground" data-testid="not-submitted-help">
              Not submitted means nobody has sent the competency for approval yet. Use Submit for approval on its row to send it. Reviewers decide in Approvals &amp; Audit Trail, on the Approvals tab.{' '}
              <button
                type="button"
                disabled={menuLoading}
                onClick={openApprovals}
                className="rounded-sm font-medium text-primary underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                Open approvals
              </button>
            </p>
          )}
        </div>

        {/* Saved Views */}
        <div className="flex items-center gap-3 self-start">
          <DropdownMenu>
            <DropdownMenuTrigger className="flex items-center gap-2 border border-border bg-background rounded-md px-4 h-10 text-sm font-medium cursor-pointer hover:bg-muted transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring">
              Saved views <ChevronDown aria-hidden="true" className="w-4 h-4 text-muted-foreground ml-1" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuItem onClick={clearAll}>Default view</DropdownMenuItem>
              <DropdownMenuItem onClick={() => { setStatus('Approved'); setPage(1) }}>Approved competencies</DropdownMenuItem>
              <DropdownMenuItem onClick={() => { setStatus('Cancelled'); setPage(1) }}>Archived competencies</DropdownMenuItem>

              {savedViews.length > 0 && <DropdownMenuSeparator />}
              {savedViews.map((view) => (
                <DropdownMenuItem
                  key={view.name}
                  onClick={() => applyView(view)}
                  className="flex items-center justify-between gap-2 group"
                >
                  <span className="truncate">{view.name}</span>
                  <button
                    type="button"
                    aria-label={`Delete view ${view.name}`}
                    onClick={(event) => {
                      event.stopPropagation()
                      persistViews(savedViews.filter((candidate) => candidate.name !== view.name))
                    }}
                    className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-opacity shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </DropdownMenuItem>
              ))}

              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => { setSaveViewName(''); setSaveViewOpen(true) }}
                className="flex items-center gap-2"
              >
                <Save className="w-4 h-4" /> Save current view…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Main Table Content */}
      <div className="relative z-10 bg-card border border-border rounded-xl shadow-sm flex flex-col">
        {shown.error ? (
          <ErrorState title="Couldn't load competencies" description={shown.error} retry={shown.retry} className="m-6" />
        ) : (
          <>
            {/* The one copy of the sentence that every "Not submitted" badge points at (aria-describedby). */}
            <span id={NOT_SUBMITTED_HELP_ID} className="sr-only">{NOT_SUBMITTED_HELP}</span>
            <div ref={tableRegionRef} className="overflow-x-auto" tabIndex={0} role="region" aria-label="Competencies table">
              <Table className="w-full text-sm">
                <TableHeader className="bg-muted/30 border-b border-border text-xs font-medium text-muted-foreground">
                  <TableRow className="hover:bg-transparent">
                    <SortableHead label="Competency" field="title" activeField={sort} direction={direction} onSort={handleSort} className="rounded-tl-xl" />
                    <SortableHead label="Framework" field="category" activeField={sort} direction={direction} onSort={handleSort} />
                    <SortableHead label="Category" field="competency_type" activeField={sort} direction={direction} onSort={handleSort} />
                    {/* The value is the competency's `criticality` (the API names the field proficiency_level, CompetencyLibraryCrudController.php:1360). */}
                    <TableHead className="px-6 py-4 normal-case tracking-normal">Criticality</TableHead>
                    <SortableHead label="Status" field="approve_status" activeField={sort} direction={direction} onSort={handleSort} />
                    <TableHead className="px-6 py-4 normal-case tracking-normal">Owner</TableHead>
                    <SortableHead label="Last updated" field="updated_at" activeField={sort} direction={direction} onSort={handleSort} className="rounded-tr-xl" />
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-border">
                  {shown.loading ? (
                    Array.from({ length: 6 }).map((_, i) => (
                      <TableRow key={`sk-${i}`} className="hover:bg-transparent">
                        {Array.from({ length: 7 }).map((__, j) => (
                          <TableCell key={j} className="px-6 py-4"><Skeleton className="h-4 w-full max-w-[140px]" /></TableCell>
                        ))}
                      </TableRow>
                    ))
                  ) : shown.items.length === 0 ? (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={7} className="p-0">
                        <EmptyState
                          icon={<BookOpen className="w-6 h-6" />}
                          title={queueMode && !search ? 'Every competency has a category' : hasFilters ? 'No competencies match your filters' : 'No competencies yet'}
                          description={queueMode && !search ? 'Nothing is waiting to be filed.' : hasFilters ? 'Try adjusting or clearing the filters.' : 'Create your first competency to get started.'}
                          className="border-0 m-6"
                        />
                      </TableCell>
                    </TableRow>
                  ) : (
                    shown.items.map((comp) => (
                      <TableRow
                        key={comp.id}
                        onClick={(event) => { remember(event.currentTarget.querySelector('button')); setActiveTab('overview'); setSelectedItem(comp) }}
                        className="group hover:bg-muted/40 transition-colors cursor-pointer"
                      >
                        <TableCell className="px-6 py-4">
                          {/* TE4 (c): the row acts on a click, so its name is a real button - Tab reaches it, Enter and Space open the drawer. What a click does is unchanged. */}
                          <button
                            type="button"
                            data-competency-id={comp.id}
                            onClick={(event) => { event.stopPropagation(); remember(event.currentTarget); setActiveTab('overview'); setSelectedItem(comp) }}
                            className="rounded-sm text-left font-medium text-foreground outline-none group-hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {comp.name}
                          </button>
                        </TableCell>
                        <TableCell className="px-6 py-4 text-muted-foreground font-medium">{dash(comp.category)}</TableCell>
                        <TableCell className="px-6 py-4 text-muted-foreground">
                          {queueMode && rights.write ? (
                            // The queue: file it right here. Its old category stays above the choice, so nobody has to open the competency to see what it was called.
                            <div onClick={(event) => event.stopPropagation()} className="flex w-56 flex-col gap-1">
                              {(comp.competency_type ?? '').trim() !== '' && <span className="text-xs">Old category: {comp.competency_type!.trim()}</span>}
                              <Select
                                value=""
                                onChange={(choice) => fileFromQueue(comp, choice)}
                                options={taxonomyCategoryOptions(competencyTaxonomy.groups)}
                                placeholder={competencyTaxonomy.groups.length === 0 ? 'No categories yet' : 'Choose a category'}
                                disabled={competencyTaxonomy.saving || taxonomyCategoryOptions(competencyTaxonomy.groups).length === 0}
                                aria-label={`Category for ${comp.name}`}
                                className="bg-background border-border h-8 rounded-lg"
                              />
                            </div>
                          ) : (
                            <CategoryText place={placeOf(comp)} oldType={comp.competency_type} ready={taxonomyReady} />
                          )}
                        </TableCell>
                        <TableCell className="px-6 py-4 text-muted-foreground">{dash(comp.proficiency_level)}</TableCell>
                        <TableCell className="px-6 py-4">
                          <RowStatus item={comp} canSubmit={rights.write} busy={submitting} onSubmit={handleSubmitForApproval} />
                        </TableCell>
                        <TableCell className="px-6 py-4 text-muted-foreground">{dash(comp.owner)}</TableCell>
                        <TableCell className="px-6 py-4 text-muted-foreground">{formatDate(comp.updated_at || comp.created_at)}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Pagination */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-t border-border bg-muted/10">
              <span className="text-sm text-muted-foreground">
                {total === 0 ? 'No entries' : `Showing ${rangeStart} to ${rangeEnd} of ${total} entries`}
              </span>
              <div className="flex items-center gap-4">
                <div className="flex items-center">
                  <Button
                    variant="outline" disabled={page <= 1 || loading}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    aria-label="Previous page"
                    className="w-9 h-9 p-0 rounded-l-lg rounded-r-none border-border bg-background"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </Button>
                  {pageWindow(page, lastPage).map((p, idx) =>
                    p === 'gap' ? (
                      <Button key={`gap-${idx}`} variant="outline" disabled aria-label="More pages" className="w-9 h-9 p-0 rounded-none border-y-border border-x-0 bg-background text-muted-foreground">…</Button>
                    ) : (
                      <Button
                        key={p}
                        variant="outline"
                        onClick={() => setPage(p)}
                        aria-label={`Page ${p}`}
                        aria-current={p === page ? 'page' : undefined}
                        className={cn(
                          'w-9 h-9 p-0 rounded-none border-border bg-background',
                          p === page && 'bg-primary/10 text-primary font-semibold',
                        )}
                      >
                        {p}
                      </Button>
                    ),
                  )}
                  <Button
                    variant="outline" disabled={page >= lastPage || loading}
                    onClick={() => setPage((p) => Math.min(lastPage, p + 1))}
                    aria-label="Next page"
                    className="w-9 h-9 p-0 rounded-r-lg rounded-l-none border-border bg-background"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>
                <div className="w-32">
                  <Select
                    value={String(perPage)}
                    onChange={(v) => { setPerPage(Number(v)); setPage(1) }}
                    options={PER_PAGE_OPTIONS}
                    aria-label="Rows per page"
                    className="bg-background border-border h-9"
                  />
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Details Side Panel */}
      <Sheet open={!!selectedItem} onOpenChange={(open) => !open && setSelectedItem(null)}>
        <SheetContent
          side="right"
          onCloseAutoFocus={onCloseAutoFocus}
          className="w-full sm:w-[600px] lg:w-[800px] xl:w-[900px] sm:max-w-none p-0 bg-card border-l border-border flex flex-col shadow-lg [&>button]:hidden"
        >
          {selectedItem && (
            <>
              {/* Sheet Header: the title and its status, Edit, one menu, Close. Archive is offered once, in the footer. */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-6 pb-4 border-b border-border">
                <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
                  <SheetTitle className="text-xl font-semibold text-foreground">{selectedItem.name}</SheetTitle>
                  <StatusBadge status={statusLabel(selectedItem)} className="whitespace-nowrap">{statusDisplay(statusLabel(selectedItem))}</StatusBadge>
                </div>
                <div className="flex items-center gap-2">
                  {/* Shown for never-submitted, Approved (re-review) and
                      Rejected (revise and resubmit) competencies. Hidden only for
                      ones already in the queue, and for archived ones.

                      This was dead until 2026-08-31: every competency reported
                      'Pending', so this condition was false for all of them and
                      the button never rendered once. */}
                  <LibraryDrawerActions
                    canWrite={rights.write}
                    canSubmitForApproval={statusLabel(selectedItem) !== 'Pending' && !isArchived(selectedItem)}
                    saving={saving}
                    submitting={submitting}
                    onEdit={() => openEdit(selectedItem)}
                    onClone={() => handleClone(selectedItem)}
                    onExport={() => handleExportOne(selectedItem, detail)}
                    onSubmitForApproval={() => handleSubmitForApproval(selectedItem)}
                  />
                  <Button variant="ghost" onClick={() => setSelectedItem(null)} aria-label="Close" className="size-9 p-0 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
                    <X className="w-5 h-5" />
                  </Button>
                </div>
              </div>

              {/* Sheet Tabs */}
              <div className="px-6 bg-surface-muted/30">
                <PageTabs tabs={DRAWER_TABS} active={activeTab} onChange={(id) => setActiveTab(id as DrawerTab)} label="Competency sections" idPrefix="competency-drawer" />
              </div>

              {/* Sheet Body */}
              <div className="flex-1 overflow-y-auto g2g-scrollbar p-6">
                <TabPanel id={activeTab} active={activeTab} idPrefix="competency-drawer">
                  <div className="flex flex-col gap-8">
                {activeTab === 'overview' ? (
                  <>
                    {/* Summary - what this competency is and where it is in use */}
                    <div className="flex flex-col gap-4">
                      <h3 className="text-sm font-medium text-foreground">Summary</h3>
                      <p className="text-sm text-foreground leading-relaxed">
                        {dash(selectedItem.description)}
                      </p>
                      {/* Each tile goes somewhere: the two association counts
                          switch tabs, the rest open the submodule that owns the
                          record. A count with no destination is a dead end. */}
                      <div className="grid grid-cols-3 gap-3">
                        {[
                          { label: 'Mapped roles', value: detail?.summary.role_count, tab: 'associations' as const, go: null },
                          { label: 'Frameworks', value: detail?.summary.framework_count, tab: 'associations' as const, go: null },
                          { label: 'Employees rated', value: detail?.summary.rated_employees, tab: null, go: 'cm-employee-profiles' },
                          { label: 'Development plans', value: detail?.summary.plan_count, tab: null, go: 'cm-development-career' },
                          { label: 'Certifications', value: detail?.summary.certification_count, tab: null, go: 'cm-certifications' },
                          { label: 'Learning assigned', value: detail?.summary.learning_count, tab: null, go: 'cm-development-career' },
                        ].map((stat) => {
                          const count = stat.value ?? 0
                          // Nothing to drill into when the count is zero.
                          const target = count > 0 ? (stat.tab ?? stat.go) : null

                          return (
                            <button
                              key={stat.label}
                              type="button"
                              disabled={!target}
                              onClick={() => {
                                if (stat.tab) setActiveTab(stat.tab)
                                else if (stat.go) openInSubmodule(stat.go, selectedItem)
                              }}
                              className={cn(
                                'rounded-xl border border-border bg-background px-4 py-3 text-left transition-colors',
                                target
                                  ? 'hover:border-primary/40 hover:bg-primary/5 cursor-pointer focus-visible:ring-2 focus-visible:ring-ring outline-none'
                                  : 'cursor-default',
                              )}
                              title={
                                target
                                  ? stat.tab
                                    ? 'Show in Associations'
                                    : `Open in ${stat.go ? SUBMODULE_SCREENS[stat.go]?.name ?? 'the screen that holds it' : ''}`
                                  : undefined
                              }
                            >
                              <p className="text-lg font-semibold text-foreground leading-none tabular-nums">
                                {detailLoading ? '…' : count}
                              </p>
                              <p className="text-xs text-muted-foreground mt-1.5">
                                {stat.label}
                              </p>
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    {/* Top Associated Roles */}
                    <div className="flex flex-col gap-4">
                      <div className="flex items-baseline justify-between gap-3">
                        <h3 className="text-sm font-medium text-foreground">Top associated roles</h3>
                        {(detail?.associations.role_count ?? 0) > 5 && (
                          <button
                            onClick={() => setActiveTab('associations')}
                            className="text-xs font-semibold text-primary hover:underline"
                          >
                            View all {detail?.associations.role_count} →
                          </button>
                        )}
                      </div>

                      {detailLoading ? (
                        <div className="flex flex-col gap-2">
                          {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-xl" />)}
                        </div>
                      ) : (detail?.top_roles.length ?? 0) === 0 ? (
                        <p className="text-sm text-muted-foreground rounded-xl border border-dashed border-border px-4 py-6 text-center">
                          This competency isn&apos;t mapped to any job role yet.
                        </p>
                      ) : (
                        <div className="flex flex-col gap-2">
                          {detail?.top_roles.map((role) => (
                            <div
                              key={role.jobrole}
                              className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-3"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-8 h-8 rounded-lg bg-muted text-muted-foreground flex items-center justify-center shrink-0">
                                  <Users aria-hidden="true" className="w-4 h-4" />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-sm font-medium text-foreground truncate">{role.jobrole}</p>
                                  <p className="text-xs text-muted-foreground truncate">{dash(role.department)}</p>
                                </div>
                              </div>
                              <span className="text-xs font-medium text-foreground bg-muted rounded-lg px-2.5 py-1 shrink-0">
                                {role.proficiency_level ? levelWithWord(role.proficiency_level, levelWords) : '—'}
                              </span>
                            </div>
                          ))}
                          {/* Ranked by required level because there is no
                              employee-to-role edge on this tenant to count. */}
                          <p className="text-xs text-muted-foreground mt-0.5">
                            Ranked by the proficiency level each role requires.
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col gap-4">
                      <h3 className="text-sm font-medium text-foreground">Basic information</h3>
                      <div className="grid grid-cols-[140px_1fr] gap-y-4 text-sm">
                        <span className="text-muted-foreground font-medium">Competency</span>
                        <span className="text-foreground font-medium">{selectedItem.name}</span>

                        {/* Labels match the table: `category` is the FRAMEWORK name, `competency_type` is the competency's category
                            (technical / clinical / ...; "KASA" was the old 4-kind model), and the API's `proficiency_level` is the criticality. */}
                        <span className="text-muted-foreground font-medium">Framework</span>
                        <span className="text-foreground">{dash(selectedItem.category)}</span>

                        <span className="text-muted-foreground font-medium">Category</span>
                        {/* FO2: "Group › Category" once it is filed; until then its old category, with the words "Needs a category". */}
                        <span className="text-foreground"><CategoryText place={placeOf(selectedItem)} oldType={selectedItem.competency_type} ready={taxonomyReady} /></span>

                        <span className="text-muted-foreground font-medium">Criticality</span>
                        <span className="text-foreground">{dash(selectedItem.proficiency_level)}</span>

                        <span className="text-muted-foreground font-medium">Description</span>
                        <span className="text-foreground leading-relaxed pr-4">{dash(selectedItem.description)}</span>

                        {/* FO3: the stored details - department, proficiency scale note, related competencies, tags. Only once the server has sent them: a row of dashes would claim
                            "nothing recorded" where the truth is "this server does not keep them yet". The other six (learning resources ... business link) are on the Attachments tab. */}
                        {!detailLoading && overviewRows(detail?.details).map((row) => (
                          <div key={row.key} className="contents" data-testid="competency-detail-row">
                            <span className="text-muted-foreground font-medium">{row.label}</span>
                            <span className="text-foreground leading-relaxed pr-4 break-words">{dash(row.value)}</span>
                          </div>
                        ))}

                        <span className="text-muted-foreground font-medium">Owner</span>
                        <span className="text-foreground">{dash(selectedItem.owner)}</span>

                        <span className="text-muted-foreground font-medium">Status</span>
                        <div><StatusBadge status={statusLabel(selectedItem)} className="whitespace-nowrap">{statusDisplay(statusLabel(selectedItem))}</StatusBadge></div>

                        <span className="text-muted-foreground font-medium">Created on</span>
                        <span className="text-foreground">{formatDate(selectedItem.created_at)}</span>

                        <span className="text-muted-foreground font-medium">Last updated</span>
                        <span className="text-foreground">{formatDate(selectedItem.updated_at || selectedItem.created_at)}</span>
                      </div>
                    </div>

                  </>
                ) : detailLoading ? (
                  <div className="flex flex-col gap-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-xl" />)}</div>
                ) : activeTab === 'proficiency' ? (
                  <ProficiencyTab competencyId={selectedItem.id} />
                ) : activeTab === 'associations' ? (
                  <AssociationsTab detail={detail} />
                ) : activeTab === 'attachments' ? (
                  <AttachmentsTab detail={detail} />
                ) : (
                  <HistoryTab detail={detail} trail={approvalTrail} />
                )}
                  </div>
                </TabPanel>
              </div>

              {/* Sheet Footer */}
              <div className="p-6 border-t border-border flex items-center justify-between gap-3 bg-muted/10 mt-auto">
                {rights.write ? (
                  <Button
                    variant="ghost"
                    onClick={() => archiveItem(selectedItem)}
                    disabled={saving}
                    className={cn(
                      'text-sm h-9 px-4',
                      isArchived(selectedItem)
                        ? 'text-foreground hover:bg-muted'
                        : 'text-destructive hover:bg-destructive/10 hover:text-destructive',
                    )}
                  >
                    {isArchived(selectedItem) ? (
                      <><ArchiveRestore className="w-4 h-4 mr-2" /> Restore competency</>
                    ) : (
                      <><Archive className="w-4 h-4 mr-2" /> Archive competency</>
                    )}
                  </Button>
                ) : <span />}
                <Button variant="outline" onClick={() => setSelectedItem(null)} className="h-9 px-6">
                  Close
                </Button>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Create / Edit Dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent onCloseAutoFocus={onCloseAutoFocus} className="sm:max-w-[720px] p-0 overflow-hidden">
          {formOpen && (
            // Remounted once the full record arrives, so the detail fields
            // populate instead of initialising blank.
            <CompetencyForm
              key={formLoading ? 'loading' : (formInitial?.id ?? 'new')}
              initial={formInitial}
              saving={saving || formLoading}
              frameworks={frameworkOptionsForForm}
              itemOptionsByType={itemOptionsByType}
              itemTotalsByType={itemTotalsByType}
              departments={meta.departments}
              taxonomy={taxonomyReady ? { options: taxonomyCategoryOptions(competencyTaxonomy.groups), currentCategoryId: formCategoryId } : null}
              onSubmit={submitForm}
              onCancel={() => setFormOpen(false)}
              onSaved={() => setFormOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* FO2: the competency taxonomy - groups and the categories inside them. Reached from the "Competency taxonomy" button; "Show the N that need a category" switches the list to the queue. */}
      <Sheet open={competencyTaxonomyOpen} onOpenChange={setCompetencyTaxonomyOpen}>
        <SheetContent
          side="right"
          onCloseAutoFocus={onCloseAutoFocus}
          className="flex w-full flex-col border-l border-border bg-card p-0 shadow-lg sm:w-[560px] sm:max-w-none [&>button]:flex [&>button]:size-6 [&>button]:items-center [&>button]:justify-center"
        >
          <CompetencyTaxonomyManager
            taxonomy={competencyTaxonomy}
            onShowQueue={() => {
              setCompetencyTaxonomyOpen(false)
              setNeedsCategoryOnly(true)
              setPage(1)
            }}
            onClose={() => {
              setCompetencyTaxonomyOpen(false)
              retry()
            }}
          />
        </SheetContent>
      </Sheet>

      {/* Archive / restore: asked through the project's ConfirmDialog (lib/competency/library-ask-first-copy.ts holds the words; archive-wording.ts pins the sentences). */}
      {confirmDialog}

      {/* Save Current View */}
      <Dialog open={saveViewOpen} onOpenChange={setSaveViewOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Save current view</DialogTitle>
            <DialogDescription>
              Saves the active search and filters under a name you can pick from the Saved views menu.
              Views are kept in this browser.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 py-1">
            <Input
              autoFocus
              value={saveViewName}
              onChange={(e) => setSaveViewName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') saveCurrentView() }}
              placeholder="e.g. Soft skills awaiting review"
              className="bg-background border-border"
            />
            <div className="rounded-xl border border-border bg-muted/20 px-3 py-2.5 text-xs text-muted-foreground flex flex-wrap gap-x-4 gap-y-1">
              <span>Search: <span className="text-foreground font-medium">{search || 'none'}</span></span>
              <span>Category: <span className="text-foreground font-medium">{category === 'all' ? 'all' : category}</span></span>
              <span>Type: <span className="text-foreground font-medium">{type === 'all' ? 'all' : type}</span></span>
              <span>Status: <span className="text-foreground font-medium">{status === 'all' ? 'all' : status}</span></span>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSaveViewOpen(false)}>Cancel</Button>
            <Button onClick={saveCurrentView} disabled={!saveViewName.trim()}>Save view</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* QF26: what happened to each row - skipped, rejected - and which columns of the file were not imported. */}
      <CompetencyImportResultDialog outcome={importOutcome} onClose={() => setImportOutcome(null)} />
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * Detail-panel tab bodies (backed by /skill_library/competency/{id}/detail)
 * ------------------------------------------------------------------ */

/** The Category of one competency (FO2): "Group › Category" once it is filed; until then its OLD category, exactly as stored, with the words "Needs a category" beside it. */
function CategoryText({ place, oldType, ready }: { place: TaxonomyFiling | null; oldType: string | null | undefined; ready: boolean }) {
  const cell = categoryCell(place, oldType, ready)

  return (
    <>
      <span className={cell.filed ? 'font-medium text-foreground' : undefined}>{cell.text}</span>
      {cell.needsCategory && (
        <span className="ml-2 inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-muted-foreground">
          <span className="size-1.5 rounded-full bg-warning" aria-hidden="true" />
          {NEEDS_CATEGORY}
        </span>
      )}
    </>
  )
}

/**
 * The Proficiency Levels tab (FO7): "What each level looks like". Five rows, each with the level's word (QF18) and, for this competency, a sentence of what someone at that level can do. HR and
 * administrators edit them here (Save and Undo, through the competency's own levels endpoint); everybody else reads them. A level nobody described shows the organisation's wording.
 *
 * This tab used to be built from the drawer's detail read, which showed an authored text as the level's heading and "No description." under it; it reads the levels endpoint itself now, the
 * same one the editing form and the Employee Profile read.
 */
function ProficiencyTab({ competencyId }: { competencyId: number }) {
  const { user } = useAuth()
  const names = useProficiencyNames()
  const state = useCompetencyLevels(competencyId)

  if (state.loading) {
    return <div className="flex flex-col gap-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}</div>
  }
  if (!state.levels) {
    return <EmptyState icon={<BookOpen className="w-6 h-6" />} title="The levels could not be loaded" description={state.loadError ?? 'Try opening this competency again.'} className="border-0" />
  }
  return (
    <CompetencyLevelsSection
      levels={state.levels}
      names={names}
      canEdit={isHrAdmin(user?.role)}
      saving={state.saving}
      message={state.message}
      error={state.error}
      onSave={(rows) => {
        void state.save(rows)
      }}
    />
  )
}

function AssociationsTab({ detail }: { detail: CompetencyDetail | null }) {
  const levelWords = useProficiencyNames()
  const roles = detail?.associations.roles ?? []
  const frameworks = detail?.associations.frameworks ?? []
  if (roles.length === 0 && frameworks.length === 0) {
    return <EmptyState icon={<BookOpen className="w-6 h-6" />} title="No associations" description="This competency isn't mapped to any role or framework yet." className="border-0" />
  }
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-medium text-foreground">Job roles requiring this ({roles.length})</h3>
        {roles.length === 0 ? (
          <p className="text-sm text-muted-foreground">No roles require this competency.</p>
        ) : (
          <div className="flex flex-col divide-y divide-border border border-border rounded-xl overflow-hidden">
            {roles.map((r, i) => (
              <div key={i} className="flex items-center justify-between px-4 py-2.5 bg-background">
                <span className="text-sm text-foreground truncate pr-4">{r.jobrole}</span>
                {r.proficiency_level && <StatusBadge status="processing" size="sm">{levelWithWord(r.proficiency_level, levelWords)}</StatusBadge>}
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-medium text-foreground">In frameworks ({frameworks.length})</h3>
        {frameworks.length === 0 ? (
          <p className="text-sm text-muted-foreground">Not part of any framework.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {frameworks.map((f) => (
              <div key={f.id} className="flex items-center justify-between px-4 py-3 border border-border rounded-xl bg-background">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{f.name}</p>
                  <p className="text-xs text-muted-foreground capitalize">{f.status}</p>
                </div>
                {f.required_proficiency && <StatusBadge status="processing" size="sm">{f.required_proficiency}</StatusBadge>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function AttachmentsTab({ detail }: { detail: CompetencyDetail | null }) {
  const attachments = detail?.attachments ?? []
  if (attachments.length === 0) {
    return <EmptyState icon={<BookOpen className="w-6 h-6" />} title="No attachments" description="No learning resources or evidence are linked to this competency." className="border-0" />
  }
  return (
    <div className="flex flex-col gap-3">
      {attachments.map((a, i) => (
        <div key={i} className="flex flex-col gap-1 p-4 border border-border rounded-xl bg-background">
          <p className="text-xs font-medium text-muted-foreground">{a.type}</p>
          <p className="text-sm text-foreground leading-relaxed break-words whitespace-pre-wrap">{a.value}</p>
        </div>
      ))}
    </div>
  )
}

function HistoryTab({ detail, trail }: { detail: CompetencyDetail | null; trail: ApprovalTrailEntry[] }) {
  const history = detail?.history ?? []
  if (history.length === 0 && trail.length === 0) {
    return <EmptyState icon={<BookOpen className="w-6 h-6" />} title="No history" description="No change history recorded for this competency." className="border-0" />
  }
  return (
    <div className="flex flex-col gap-6">
      {/* Approval decisions first: a rejection note is the thing a submitter
          opens this tab to find. */}
      {trail.length > 0 && (
        <div className="flex flex-col gap-3">
          <h4 className="text-sm font-medium text-foreground">Approvals</h4>
          {trail.map((entry) => (
            <div key={entry.id} className="rounded-xl border border-border bg-background p-3">
              <div className="flex items-center justify-between gap-3">
                <StatusBadge status={entry.status} label={entry.status} size="sm" />
                <span className="text-xs text-muted-foreground">{entry.reviewed_at || entry.submitted_at || '—'}</span>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Submitted by {entry.submitted_by_name || 'System'}
                {entry.reviewer_name ? ` · reviewed by ${entry.reviewer_name}` : ''}
              </p>
              {entry.note && <p className="mt-1 text-sm text-foreground italic">“{entry.note}”</p>}
            </div>
          ))}
        </div>
      )}

    <div className="relative flex flex-col gap-0 pl-2">
      <div className="absolute left-[9px] top-2 bottom-2 w-0.5 bg-border" />
      {history.map((h, i) => (
        <div key={i} className="flex items-start gap-4 relative pl-8 pb-5">
          <div className={cn('absolute left-0 top-1 w-4 h-4 rounded-full border-2 border-background', i === 0 ? 'bg-primary' : 'bg-muted-foreground/40')} />
          <div className="flex-1 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-foreground">{h.action}</p>
              <p className="text-xs text-muted-foreground">by {h.by}</p>
            </div>
            <span className="text-xs text-muted-foreground shrink-0">{h.date || '—'}</span>
          </div>
        </div>
      ))}
    </div>
    </div>
  )
}
