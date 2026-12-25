'use client'

import React, { useState, useEffect } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import {
  Search,
  Plus,
  Calendar,
  Users,
  Shield,
  Filter,
  MoreHorizontal,
  Settings,
  ChevronLeft,
  ChevronRight,
  Check,
  X,
  Info,
  ChevronDown,
  Download,
  DoorOpen,
  LogOut,
  CheckCircle2,
  FileText,
  Clock,
  UserCheck,
  RefreshCcw,
  ClipboardList,
  AlertCircle,
  FileDigit,
  Trash2,
  Upload,
  User,
  Edit2,
  Edit3,
  MessageSquare,
  Send,
  Building,
  UserX,
  Receipt
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Progress } from '@/components/ui/progress'
import { Textarea } from '@/components/ui/textarea'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { StatusBadge } from '@/components/ui/status-badge'
import { SegmentedControl } from '@/components/shared/dashboard/segmented-control'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { downloadCsv } from '@/lib/export-csv'
import {
  CREATE_CASE_ACTION,
  EXIT_CASE_CSV_COLUMNS,
  EXIT_VIEW_OPTIONS,
  EXPORT_FAILED_MESSAGE,
  EXPORT_PAGE_SIZE,
  EXPORT_PREPARING_LABEL,
  VIEW_FETCH_LIMIT,
  collectExitCases,
  currentCaseFilters,
  exportDoneMessage,
  exportFilename,
  showingLine,
  withoutActionParam,
  type ExitView,
} from '@/lib/talent/offboarding-export'
import { useAuth } from '@/hooks/use-auth'
import { useNoticeDefault } from '@/hooks/use-notice-default'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { isTalentEmployeeMode } from '@/lib/talent/employee-mode'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { offboardingService } from '@/services/talent/offboarding'
import type { ExitCase, ClearanceTask, DocumentItem, CaseComment, ActivityLogItem, OffbOverview, OffbFilterOptions } from '@/services/talent/offboarding'
import { DatePicker } from '@/components/ui/date-picker'
import { ScreenLoadError, isPermissionRefusal } from '../onboarding/screen-access'
import { useOrgReference } from '../onboarding/org-reference'
import { WorkLocationField } from '../onboarding/work-location-field'
import { toIsoDate } from '../onboarding/date-value'
import { MyExit } from './my-exit'
import {
  blankExitCaseForm,
  DEFAULT_NOTICE_DAYS,
  isWithdrawnStatus,
  lastDayError,
  managerForEmployee,
  serverSentence,
  validateExitCaseForm,
  withdrawalLine,
  withdrawNoteError,
  WITHDRAW_NOTE_MAX,
  WITHDRAWN_DONE,
  WITHDRAWN_SENTENCE,
  WITHDRAWN_STATUS,
  type ExitCaseForm,
} from './offboarding-form'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription
} from '@/components/ui/dialog'
import {
  AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'

/** One style for every form label: sentence case, no tracked capitals. */
const FIELD_LABEL = 'text-xs font-semibold text-muted-foreground'

/**
 * The Offboarding screen. An ordinary employee gets "My exit" (their own resignation, and nobody else's); everybody who runs exits keeps the management center
 * below, unchanged. The gate calls only useAuth(), so no hook of either screen is ever called conditionally.
 */
export function OffboardingCenter() {
  const { user } = useAuth()
  return isTalentEmployeeMode(user?.role) ? <MyExit /> : <OffboardingManagementCenter />
}

export function OffboardingManagementCenter() {
  const { user } = useAuth()
  const context = getLaravelContext(user)
  const isContextReady = isLaravelContextReady(context)
  // `?action=create-case` is the Talent dashboard's "Record an exit": read below, once.
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const actionInUrl = searchParams.get('action')

  // Navigation and view tabs
  const [activeMainTab, setActiveMainTab] = useState<'Exit Cases' | 'Clearance Tracker' | 'Exit Interviews' | 'Reports'>('Exit Cases')
  const [selectedCases, setSelectedCases] = useState<string[]>()
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null)
  const [activeTopTab, setActiveTopTab] = useState('overview')

  // API State
  const [cases, setCases] = useState<ExitCase[]>([])
  const [loadingCases, setLoadingCases] = useState(false)
  
  const [overview, setOverview] = useState<OffbOverview | null>(null)
  const [loadingOverview, setLoadingOverview] = useState(false)
  
  const [filtersOptions, setFiltersOptions] = useState<OffbFilterOptions | null>(null)
  const [loadingFilters, setLoadingFilters] = useState(false)
  
  const [activeCaseDetails, setActiveCaseDetails] = useState<ExitCase | null>(null)
  const [loadingDetails, setLoadingDetails] = useState(false)

  // Filters State
  const [searchQuery, setSearchQuery] = useState('')
  const [departmentFilter, setDepartmentFilter] = useState('')
  const [reasonFilter, setReasonFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [exitTypeFilter, setExitTypeFilter] = useState('')
  const [viewLayout, setViewLayout] = useState<ExitView>('list')
  const [filtersOpen, setFiltersOpen] = useState(false)
  
  // Pagination & Sorting State
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(10)
  const [totalCases, setTotalCases] = useState(0)
  const [sortBy, setSortBy] = useState('last_working_day')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const [refreshTrigger, setRefreshTrigger] = useState(0)

  // The Board and History views hold up to 200 cases of their own (the list holds the page it shows), with their own loading and error; "Export CSV" holds nothing, it fetches.
  const [viewCases, setViewCases] = useState<ExitCase[]>([])
  const [viewTotal, setViewTotal] = useState(0)
  const [viewLoading, setViewLoading] = useState(false)
  const [viewFailure, setViewFailure] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  // Dialog States
  const [createOpen, setCreateOpen] = useState(false)
  const [extendOpen, setExtendOpen] = useState(false)
  const [assignOpen, setAssignOpen] = useState(false)
  const [withdrawOpen, setWithdrawOpen] = useState(false)
  // The optional note HR writes with a withdrawal, and the server's sentence when it refuses one (shown IN the dialog, which stays open).
  const [withdrawNote, setWithdrawNote] = useState('')
  const [withdrawError, setWithdrawError] = useState<string | null>(null)
  // The dialog is opened from a button of the page, not from a trigger: focus goes back to that button through hooks/use-return-focus.ts.
  const withdrawFocus = useReturnFocus()
  const [submitting, setSubmitting] = useState(false)
  
  // Forms states
  const [newCase, setNewCase] = useState<ExitCaseForm>(() => blankExitCaseForm())
  const [createError, setCreateError] = useState<string | null>(null)
  // The last working day was typed or picked by a person: it is theirs, and the notice period never replaces it.
  const [lastDayTyped, setLastDayTyped] = useState(false)
  const [extendError, setExtendError] = useState<string | null>(null)
  // The organisation's own work centres, read only once the form is opened.
  const orgReference = useOrgReference(createOpen)

  // The last working day follows the notice period the organisation has written for this employee (Master setup, Probation and notice); 30 days when that cannot be read.
  useNoticeDefault({
    context,
    enabled: createOpen && isContextReady,
    employeeId: newCase.employee_id,
    noticeDate: newCase.notice_date,
    typed: lastDayTyped,
    fallbackDays: DEFAULT_NOTICE_DAYS,
    onFill: (lastWorkingDay) => setNewCase((prev) => ({ ...prev, last_working_day: lastWorkingDay })),
  })

  /** Opening the form re-dates it: "today" is today, not the day this page loaded. */
  const openCreateCase = () => {
    setNewCase(blankExitCaseForm())
    setLastDayTyped(false)
    setCreateError(null)
    setCreateOpen(true)
  }

  // A failed load is told apart from an empty list; a refusal gets its own screen (T-A41).
  const [loadFailure, setLoadFailure] = useState<string | null>(null)

  const [extendDate, setExtendDate] = useState('')
  const [assigneeId, setAssigneeId] = useState('')
  const [newComment, setNewComment] = useState('')

  // Exit Interview edit state
  const [interviewForm, setInterviewForm] = useState({
    done: false,
    date: '',
    notes: ''
  })

  // Document upload state
  const [uploadingDocId, setUploadingDocId] = useState<string | null>(null)
  /*
   * A REAL FILE.
   *
   * This was a plain string the user TYPED as a "file name", after which the
   * document was marked Submitted - so an entire exit clearance could be signed
   * off and verified with nothing uploaded anywhere. The API now refuses
   * Submitted without a stored file, and this is how one gets there.
   */
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)

  // Notifications
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null)

  const bumpRefresh = () => setRefreshTrigger(prev => prev + 1)

  /*
   * Counts every filter that is actually narrowing the list.
   *
   * It used to omit `searchQuery` and `statusFilter`, so the Filters badge
   * disagreed with the Clear Filters button below - which does clear all five.
   * A badge reading "2" over a list narrowed five ways is worse than no badge.
   *
   * `statusFilter`'s "off" value is the string 'All', not '' like the others.
   */
  const activeFiltersCount =
    (departmentFilter ? 1 : 0) +
    (reasonFilter ? 1 : 0) +
    (exitTypeFilter ? 1 : 0) +
    (searchQuery ? 1 : 0) +
    (statusFilter && statusFilter !== 'All' ? 1 : 0)

  const showBanner = (type: 'success' | 'error', message: string) => {
    setBanner({ type, message })
    setTimeout(() => setBanner(null), 5000)
  }

  // Load dropdown/filter options
  useEffect(() => {
    void (async () => {
      await Promise.resolve()
      if (!isContextReady) return
      setLoadingFilters(true)
      try {
        const res = await offboardingService.getFilters(context)
        setFiltersOptions(res.data)
      } catch (err) {
        console.error(err)
        if (isPermissionRefusal(err)) setLoadFailure(err instanceof Error ? err.message : 'Permission refused')
      } finally {
        setLoadingFilters(false)
      }
    })()
  }, [context, isContextReady, refreshTrigger])

  // Load KPI overview
  useEffect(() => {
    void (async () => {
      await Promise.resolve()
      if (!isContextReady) return
      setLoadingOverview(true)
      try {
        const res = await offboardingService.getOverview(context, departmentFilter || undefined)
        setOverview(res.data)
      } catch (err) {
        console.error(err)
        if (isPermissionRefusal(err)) setLoadFailure(err instanceof Error ? err.message : 'Permission refused')
      } finally {
        setLoadingOverview(false)
      }
    })()
  }, [context, isContextReady, departmentFilter, refreshTrigger])

  // Load cases list
  useEffect(() => {
    void (async () => {
      await Promise.resolve()
      if (!isContextReady) return
      setLoadingCases(true)
      setLoadFailure(null)
      try {
        const res = await offboardingService.getCases(context, {
          search: searchQuery || undefined,
          department_id: departmentFilter || undefined,
          exit_reason: reasonFilter || undefined,
          status: statusFilter === 'All' ? undefined : statusFilter,
          exit_type: exitTypeFilter || undefined,
          page,
          per_page: perPage,
          sort_by: sortBy,
          sort_dir: sortDir
        })
        setCases(res.data)
        setTotalCases(res.pagination.total)
      } catch (err) {
        console.error(err)
        setCases([])
        setLoadFailure(err instanceof Error && err.message ? err.message : 'Exit cases could not be loaded.')
      } finally {
        setLoadingCases(false)
      }
    })()
  }, [context, isContextReady, searchQuery, departmentFilter, reasonFilter, statusFilter, exitTypeFilter, page, perPage, sortBy, sortDir, refreshTrigger])

  // Load the cases of the Board and History views: the same filters as the list, one page of up to 200, not the 10 the list shows
  useEffect(() => {
    if (!isContextReady || activeMainTab !== 'Exit Cases' || viewLayout === 'list') return
    let cancelled = false

    void (async () => {
      await Promise.resolve()
      if (cancelled) return
      setViewLoading(true)
      setViewFailure(null)
      try {
        const res = await offboardingService.getCases(context, {
          ...currentCaseFilters({ search: searchQuery, department: departmentFilter, reason: reasonFilter, status: statusFilter, exitType: exitTypeFilter }),
          page: 1,
          per_page: VIEW_FETCH_LIMIT,
          sort_by: sortBy,
          sort_dir: sortDir,
        })
        if (cancelled) return
        setViewCases(res.data)
        setViewTotal(res.pagination.total)
      } catch (err) {
        console.error(err)
        if (cancelled) return
        setViewCases([])
        setViewTotal(0)
        setViewFailure(err instanceof Error && err.message ? err.message : 'Exit cases could not be loaded.')
      } finally {
        if (!cancelled) setViewLoading(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [context, isContextReady, activeMainTab, viewLayout, searchQuery, departmentFilter, reasonFilter, statusFilter, exitTypeFilter, sortBy, sortDir, refreshTrigger])

  /*
   * `?action=create-case` (the link of the Talent dashboard): open the create form ONCE, then take the key out of the address bar (the pattern of onboarding-offer-param.ts). An unknown
   * key is ignored: nothing opens and the address is left alone. The flag is cleared when the key is gone, so a second link in the same visit opens it again.
   */
  const handledAction = React.useRef(false)

  useEffect(() => {
    if (actionInUrl !== CREATE_CASE_ACTION) {
      handledAction.current = false
      return
    }
    if (handledAction.current || !isContextReady) return
    handledAction.current = true

    void (async () => {
      await Promise.resolve()
      setNewCase(blankExitCaseForm())
      setLastDayTyped(false)
      setCreateError(null)
      setCreateOpen(true)
    })()

    const here = pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/')
    router.replace(withoutActionParam(here, searchParams), { scroll: false })
  }, [actionInUrl, isContextReady, pathname, router, searchParams])

  // Load selected case details
  useEffect(() => {
    void (async () => {
      await Promise.resolve()
      if (!isContextReady || !activeCaseId) {
        setActiveCaseDetails(null)
        return
      }
      setLoadingDetails(true)
      try {
        const res = await offboardingService.getCase(context, activeCaseId)
        setActiveCaseDetails(res.data)
        setInterviewForm({
          done: res.data.exit_interview_done || false,
          date: res.data.exit_interview_date || '',
          notes: res.data.exit_interview_notes || ''
        })
      } catch (err) {
        console.error(err)
        showBanner('error', 'Failed to load case details')
      } finally {
        setLoadingDetails(false)
      }
    })()
  }, [context, isContextReady, activeCaseId, refreshTrigger])

  // Reset page when filters change
  useEffect(() => {
    void (async () => {
      await Promise.resolve()
      setPage(1)
    })()
  }, [searchQuery, departmentFilter, reasonFilter, statusFilter, exitTypeFilter])

  const toggleCase = (id: string) => {
    setSelectedCases(prev => {
      const arr = prev || []
      return arr.includes(id) ? arr.filter(e => e !== id) : [...arr, id]
    })
  }

  const getStatusVariant = (status: string) => {
    // A withdrawn exit is over, not a failure: the neutral grey badge, never the red one.
    if (isWithdrawnStatus(status)) return 'inactive'

    switch (status) {
      case 'Resignation Submitted': return 'default'
      case 'Notice Period': return 'primary'
      case 'Clearance': return 'warning'
      case 'Exit Interview': return 'primary'
      case 'Awaiting F&F': return 'error'
      case 'Closed': return 'success'
      default: return 'default'
    }
  }

  // The open case is a withdrawn one (HR's or the employee's): it can be read and nothing else (D3). The server refuses every write on it with "This exit was withdrawn.".
  const withdrawn = isWithdrawnStatus(activeCaseDetails?.status)

  // Action handlers
  const handleCreateCase = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return

    const problem = validateExitCaseForm(newCase)
    if (problem) {
      setCreateError(problem)
      return
    }

    setSubmitting(true)
    setCreateError(null)
    try {
      await offboardingService.createCase(context, {
        employee_id: parseInt(newCase.employee_id),
        exit_type: newCase.exit_type as 'voluntary' | 'involuntary',
        exit_reason: newCase.exit_reason,
        notice_date: newCase.notice_date,
        last_working_day: newCase.last_working_day,
        manager_id: newCase.manager_id ? parseInt(newCase.manager_id) : undefined,
        location: newCase.location.trim() || undefined
      })
      showBanner('success', 'Exit case registered successfully')
      setCreateOpen(false)
      bumpRefresh()
      setNewCase(blankExitCaseForm())
      setLastDayTyped(false)
    } catch (err: unknown) {
      console.error(err)
      // Inside the dialog: a banner behind the overlay is where nobody is looking.
      setCreateError(err instanceof Error && err.message ? err.message : 'The exit case could not be created.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleExtendNotice = async () => {
    if (!activeCaseId || !extendDate || submitting) return

    const problem = lastDayError(activeCaseDetails?.noticeDate ?? '', extendDate)
    if (problem) {
      setExtendError(problem)
      return
    }

    setSubmitting(true)
    setExtendError(null)
    try {
      await offboardingService.updateCase(context, activeCaseId, {
        last_working_day: extendDate
      })
      showBanner('success', 'Notice period extended successfully')
      setExtendOpen(false)
      bumpRefresh()
    } catch (err: unknown) {
      console.error(err)
      setExtendError(err instanceof Error && err.message ? err.message : 'Failed to extend notice period')
    } finally {
      setSubmitting(false)
    }
  }

  const handleAssignHandover = async () => {
    if (!activeCaseId || !assigneeId || submitting) return
    
    setSubmitting(true)
    try {
      await offboardingService.updateCase(context, activeCaseId, {
        manager_id: parseInt(assigneeId)
      })
      showBanner('success', 'Handover manager reassigned successfully')
      setAssignOpen(false)
      bumpRefresh()
    } catch (err: unknown) {
      console.error(err)
      showBanner('error', serverSentence(err, 'Failed to assign handover manager'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleWithdrawCase = async () => {
    if (!activeCaseId || submitting) return
    
    setSubmitting(true)
    try {
      const tooLong = withdrawNoteError(withdrawNote)
      if (tooLong) {
        setWithdrawError(tooLong)
        return
      }
      setWithdrawError(null)
      await offboardingService.withdrawCase(context, activeCaseId, withdrawNote)
      // The case is not removed any more (D3): it stays in the list as Withdrawn, and the drawer stays open on it, which now says so.
      showBanner('success', WITHDRAWN_DONE)
      setWithdrawOpen(false)
      setWithdrawNote('')
      bumpRefresh()
    } catch (err: unknown) {
      console.error(err)
      // The server's own sentence, inside the dialog (a banner behind the overlay is where nobody is looking): "This exit was withdrawn.", "A closed exit cannot be withdrawn.", ...
      setWithdrawError(serverSentence(err, 'The exit could not be withdrawn.'))
    } finally {
      setSubmitting(false)
    }
  }

  /*
   * CLOSING AN EXIT CASE IS TERMINAL AND ASKED NOTHING.
   *
   * "Close Exit Case" sat in a column of six identical-looking outline
   * buttons - between "Generate F&F" and the ones that merely switch tab -
   * and ended the case on one click. Nothing on this screen reopens one.
   */
  const [confirmation, setConfirmation] = useState<
    { title: string; description: string; confirmLabel: string; destructive?: boolean; run: () => Promise<unknown> } | null
  >(null)

  const handleStatusTransition = async (newStatus: string) => {
    if (!activeCaseId) return
    try {
      await offboardingService.updateStatus(context, activeCaseId, newStatus)
      showBanner('success', `Case moved to ${newStatus}`)
      bumpRefresh()
    } catch (err: unknown) {
      console.error(err)
      showBanner('error', serverSentence(err, `Failed to transition status to ${newStatus}`))
    }
  }

  /**
   * The internal sign-off talent.offboarding.clearance declares, for
   * closing a case a platform chain has gated. Only reachable when a real
   * approval step is open (activeCaseDetails.approval?.pending) - the
   * backend still 403s anyone who isn't that step's approver regardless of
   * what this screen shows.
   */
  const handleDecideClosure = async (decision: 'approve' | 'reject') => {
    if (!activeCaseId) return
    try {
      await offboardingService.decideClearance(context, activeCaseId, decision)
      showBanner('success', decision === 'approve' ? 'Closure approved' : 'Closure rejected')
      bumpRefresh()
    } catch (err: unknown) {
      console.error(err)
      showBanner('error', serverSentence(err, 'Failed to record the closure decision'))
    }
  }

  const handleClearanceToggle = async (taskId: string, newStatus: 'Pending' | 'Cleared' | 'N/A') => {
    if (!activeCaseId || !activeCaseDetails) return
    const tasks = activeCaseDetails.clearance_tasks || []
    const updatedTasks = tasks.map(t => t.id === taskId ? { ...t, status: newStatus } : t)
    
    try {
      await offboardingService.updateClearance(context, activeCaseId, updatedTasks)
      showBanner('success', 'Clearance checklist updated')
      bumpRefresh()
    } catch (err: unknown) {
      console.error(err)
      showBanner('error', serverSentence(err, 'Failed to update clearance checklist'))
    }
  }

  /**
   * Open an uploaded exit document.
   *
   * Nothing in this screen could open a file. A reviewer was shown Verify and
   * Reject on a document they had no way to READ - approving paperwork
   * unseen - and "View Resignation" reported success without opening
   * anything.
   *
   * noopener/noreferrer because the URL is stored per tenant and the opened
   * page must not get a handle on this one.
   */
  const openDocument = (doc: DocumentItem | undefined, label: string) => {
    if (!doc?.fileUrl) {
      showBanner('error', `No ${label} has been uploaded to this case yet.`)
      return
    }
    window.open(doc.fileUrl, '_blank', 'noopener,noreferrer')
  }

  const handleDocStatusUpdate = async (docId: string, newStatus: 'Pending' | 'Submitted' | 'Verified' | 'Rejected', fileName?: string | null) => {
    if (!activeCaseId || !activeCaseDetails) return
    const docs = activeCaseDetails.documents || []
    const updatedDocs = docs.map(d => {
      if (d.id === docId) {
        return {
          ...d,
          status: newStatus,
          fileName: fileName !== undefined ? fileName : d.fileName
        }
      }
      return d
    })

    try {
      await offboardingService.updateDocuments(context, activeCaseId, updatedDocs)
      showBanner('success', 'Document status updated')
      bumpRefresh()
    } catch (err: unknown) {
      console.error(err)
      showBanner('error', serverSentence(err, 'Failed to update documents'))
    }
  }

  /** Matches the API: pdf/doc/docx/jpg/png, 5 MB. Checked here too so the user
   *  is told before the upload rather than by a 422 after it. */
  const ACCEPTED_DOC = '.pdf,.doc,.docx,.jpg,.jpeg,.png'
  const MAX_DOC_BYTES = 5 * 1024 * 1024

  const handleUploadDoc = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeCaseId || !uploadingDocId || !uploadFile) return

    if (uploadFile.size > MAX_DOC_BYTES) {
      setUploadError('That file is over 5 MB. Please attach a smaller one.')
      return
    }

    setUploading(true)
    setUploadError(null)
    try {
      const form = new FormData()
      form.append('file', uploadFile)
      await offboardingService.uploadDocumentFile(context, activeCaseId, uploadingDocId, form)
      showBanner('success', `${uploadFile.name} uploaded`)
      setUploadingDocId(null)
      setUploadFile(null)
      bumpRefresh()
    } catch (err) {
      // Shown IN the dialog, not as a banner behind it - the dialog stays open
      // so a different file can be picked without starting again.
      setUploadError(err instanceof Error ? err.message : 'The file could not be uploaded.')
    } finally {
      setUploading(false)
    }
  }

  const handleSaveInterview = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeCaseId) return
    try {
      await offboardingService.updateExitInterview(context, activeCaseId, {
        exit_interview_done: interviewForm.done,
        exit_interview_date: interviewForm.date || null,
        exit_interview_notes: interviewForm.notes
      })
      showBanner('success', 'Exit interview details saved')
      bumpRefresh()
    } catch (err: unknown) {
      console.error(err)
      showBanner('error', serverSentence(err, 'Failed to save exit interview details'))
    }
  }

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeCaseId || !newComment.trim()) return
    try {
      await offboardingService.addComment(context, activeCaseId, newComment)
      setNewComment('')
      bumpRefresh()
    } catch (err: unknown) {
      console.error(err)
      showBanner('error', serverSentence(err, 'Failed to add comment'))
    }
  }

  // Calculations for Clearance tracker tab
  /** Initials for an avatar, from whatever name we actually hold. */
  const initialsOf = (name?: string | null) =>
    (name ?? '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || '?'

  /**
   * The notice period, measured between the two dates on the case.
   *
   * Was the literal "30 Days" on every case, next to the very dates that
   * contradict it. Returns a dash rather than a guess when either is missing -
   * an unknown period is not thirty days.
   */
  const noticePeriodDays = (c: ExitCase) => {
    if (!c.noticeDate || !c.lastWorkingDay) return '—'
    const from = new Date(c.noticeDate)
    const to = new Date(c.lastWorkingDay)
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return '—'
    const days = Math.round((to.getTime() - from.getTime()) / 86_400_000)
    return days >= 0 ? `${days} Days` : '—'
  }

  /**
   * How much of the paperwork is done: verified documents over the total.
   *
   * This is what "Handover Progress" was pretending to measure with a fixed 60%.
   * Rejected documents deliberately do NOT count as progress.
   */
  const documentProgress = (c: ExitCase) => {
    const docs = c.documents ?? []
    if (!docs.length) return 0
    return Math.round((docs.filter((d) => d.status === 'Verified').length / docs.length) * 100)
  }

  /**
   * What is actually outstanding on this case, newest obligation first.
   *
   * Replaces two invented rows. Clearance items still Pending, then mandatory
   * documents not yet verified — both already present in the payload.
   */
  const nextActions = (c: ExitCase) => {
    const fromClearance = (c.clearance_tasks ?? [])
      .filter((t) => t.status === 'Pending')
      .map((t) => ({
        key: `clearance-${t.id}`,
        title: t.item,
        detail: `Clearance • ${t.department}`,
      }))

    const fromDocuments = (c.documents ?? [])
      .filter((d) => d.isMandatory && d.status !== 'Verified')
      .map((d) => ({
        key: `document-${d.id}`,
        title: d.title,
        detail: `Document • ${d.status}`,
      }))

    return [...fromClearance, ...fromDocuments]
  }

  const getClearanceProgress = (c: ExitCase) => {
    const tasks = c.clearance_tasks || []
    if (tasks.length === 0) return 0
    const cleared = tasks.filter(t => t.status === 'Cleared' || t.status === 'N/A').length
    return Math.round((cleared / tasks.length) * 100)
  }

  const getClearanceSummaryByDept = (c: ExitCase, dept: string) => {
    const tasks = (c.clearance_tasks || []).filter(t => t.department === dept)
    if (tasks.length === 0) return 'N/A'
    const cleared = tasks.filter(t => t.status === 'Cleared' || t.status === 'N/A').length
    return `${cleared}/${tasks.length}`
  }

  /**
   * Every case the current filters match (up to 2,000), not just the page on screen, as a real CSV file: every cell quoted, a cell that starts like a formula made safe. It says what
   * it did: "Preparing export" on the button while it runs, then "Exported N exit cases" or why it could not.
   */
  const handleExportCSV = async () => {
    if (exporting || totalCases === 0 || !isContextReady) return
    setExporting(true)
    try {
      const result = await collectExitCases(async (pageNumber) => {
        const res = await offboardingService.getCases(context, {
          ...currentCaseFilters({ search: searchQuery, department: departmentFilter, reason: reasonFilter, status: statusFilter, exitType: exitTypeFilter }),
          page: pageNumber,
          per_page: EXPORT_PAGE_SIZE,
          sort_by: sortBy,
          sort_dir: sortDir,
        })
        return { rows: res.data, total: res.pagination.total }
      })
      downloadCsv(exportFilename(), result.rows, EXIT_CASE_CSV_COLUMNS)
      showBanner('success', exportDoneMessage(result))
    } catch (err) {
      console.error(err)
      showBanner('error', EXPORT_FAILED_MESSAGE)
    } finally {
      setExporting(false)
    }
  }

  if (loadFailure && isPermissionRefusal(loadFailure)) {
    return (
      <div className="flex h-full flex-col bg-background">
        <div className="mb-4 mt-2">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Offboarding Center</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage employee exits from resignation submission to final clearance and closure.
          </p>
        </div>
        <ScreenLoadError screen="Offboarding" message={loadFailure} />
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full overflow-hidden bg-background">
      <div className="flex-1 overflow-y-auto pb-8 pr-2 custom-scrollbar">
        
        {/* Banner Messages */}
        {banner && (
          <div className={cn(
            "fixed top-4 right-4 z-[100] flex items-center gap-3 px-4 py-3 rounded-lg shadow-lg border text-sm transition-all duration-300 animate-in fade-in slide-in-from-top-4",
            banner.type === 'success' ? "bg-success/15 text-success-foreground border-success/30" : "bg-card text-foreground border-destructive/30"
          )}>
            <AlertCircle className="size-4 shrink-0" />
            <span>{banner.message}</span>
          </div>
        )}

        {/* Header Area */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4 mt-2">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">Offboarding Center</h1>
            </div>
            <p className="text-sm text-muted-foreground mt-1">
              Manage employee exits from resignation submission to final clearance and closure.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button 
              variant="outline"
              className="flex items-center gap-2 h-9"
              onClick={() => void handleExportCSV()}
              disabled={totalCases === 0 || exporting}
              aria-busy={exporting}
            >
              <Download className="size-4" /> {exporting ? EXPORT_PREPARING_LABEL : 'Export CSV'}
            </Button>
            <Button 
              className="flex items-center gap-2 h-9"
              onClick={openCreateCase}
            >
              <Plus className="size-4" /> Create exit case
            </Button>
          </div>
        </div>

        {/* KPIs Row */}
        <div className="flex overflow-x-auto gap-4 mb-6 pb-2 custom-scrollbar">
          {/* THE LOADING STATE IS NOW SHOWN. `loadingOverview` was set true and
              false around the fetch and then read nowhere, so on a slow
              connection this row was simply empty with no indication that
              anything was coming - indistinguishable from an organisation with
              no exit cases. */}
          {loadingOverview && !overview && (
            <>
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-24 w-56 shrink-0 animate-pulse rounded-xl bg-muted/50" />
              ))}
            </>
          )}
          {overview?.kpis.map((kpi) => {
            /*
             * KEYED ON kpi.id, NOT kpi.title.
             *
             * This matched on the DISPLAY TEXT the server happens to send -
             * 'Notice Period', 'Clearance Pending' - so renaming a KPI label
             * server-side would have silently stopped these cards filtering,
             * with no error anywhere. A display string is not a key, which is
             * the same lesson cm-assessment-workspace records having already
             * learned.
             *
             * The backend has been sending stable ids all along
             * (OffboardingController:71-114: total-exits, resignations,
             * notice-period, clearance-pending, exit-interviews, closed) and
             * this component was already using kpi.id as its React key two
             * lines below.
             */
            const statusForKpi: Record<string, string> = {
              'notice-period': 'Notice Period',
              'clearance-pending': 'Clearance',
              'exit-interviews': 'Exit Interview',
              closed: 'Closed',
            }

            const mappedStatus = statusForKpi[kpi.id]
            const isSelected = mappedStatus
              ? statusFilter === mappedStatus
              : kpi.id === 'resignations' && exitTypeFilter === 'voluntary'

            return (
              <Card 
                key={kpi.id} 
                className={cn(
                  "shadow-sm min-w-[180px] flex-1 cursor-pointer transition-all duration-200 hover:shadow-md hover:border-primary/50",
                  isSelected && "border-2 border-primary bg-primary/5"
                )}
                onClick={() => {
                  if (mappedStatus) {
                    setStatusFilter(statusFilter === mappedStatus ? 'All' : mappedStatus)
                  } else if (kpi.id === 'resignations') {
                    setExitTypeFilter(exitTypeFilter === 'voluntary' ? '' : 'voluntary')
                  } else {
                    // 'total-exits' and anything the server adds later: clear.
                    setStatusFilter('All')
                  }
                }}
              >
                <CardContent className="p-4 flex flex-col h-full gap-2 relative">
                  <span className="text-sm font-medium text-muted-foreground">{kpi.title}</span>
                  <div className="flex flex-col mt-1">
                    <span className="text-2xl font-bold text-foreground leading-none">{kpi.value}</span>
                    <span className="text-xs text-muted-foreground mt-1">{kpi.subtitle}</span>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>

        {/* Main Tabs & Filters */}
        <div className="flex flex-col gap-4 mb-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between border-b border-border gap-4 pb-2">
            <div className="flex items-center gap-6">
              {(['Exit Cases', 'Clearance Tracker', 'Exit Interviews', 'Reports'] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setActiveMainTab(tab)}
                  className={cn(
                    "pb-2 text-sm font-semibold transition-colors relative cursor-pointer",
                    activeMainTab === tab 
                      ? "text-primary border-b-2 border-primary" 
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {tab}
                </button>
              ))}
            </div>
            
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative w-[220px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <Input 
                  placeholder="Search exit cases..." 
                  className="pl-9 h-9 rounded-xl"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              <Button 
                variant="outline" 
                className="flex items-center gap-2 h-9 px-4 rounded-xl border border-border bg-card hover:bg-muted/50"
                onClick={() => setFiltersOpen(true)}
              >
                <Filter className="size-4 text-muted-foreground" />
                <span className="text-sm font-semibold text-foreground">Filters</span>
                {activeFiltersCount > 0 && (
                  <span className="bg-primary/10 text-primary px-1.5 py-0.5 rounded text-[10px] font-bold">
                    {activeFiltersCount}
                  </span>
                )}
              </Button>

              <div className="w-[140px]">
                {/*
                  Disabled on purpose. THERE IS NO SAVED-VIEW STORE - nothing in
                  the schema persists a view, so this could never have listed
                  anything but its own placeholder. Same treatment as
                  talent-dashboard.tsx's business-unit filter, where the pattern
                  comes from.

                  It previously rendered "Saved Views" as an enabled dropdown
                  with one option and an empty handler, which reads as a feature
                  that exists and is empty rather than one that was never built.
                */}
                <Select
                  value="saved"
                  onChange={() => {}}
                  disabled
                  aria-label="Saved views (not available in this workspace)"
                  placeholder="Saved Views"
                  options={[{ label: 'Saved views: not configured', value: 'saved' }]}
                  size="sm"
                  className="rounded-xl"
                />
              </div>

              {(searchQuery || departmentFilter || reasonFilter || statusFilter !== 'All' || exitTypeFilter) && (
                <Button 
                  variant="ghost" 
                  size="sm" 
                  onClick={() => {
                    setSearchQuery('')
                    setDepartmentFilter('')
                    setReasonFilter('')
                    setStatusFilter('All')
                    setExitTypeFilter('')
                  }}
                  className="text-xs text-muted-foreground hover:text-foreground h-9"
                >
                  Clear Filters
                </Button>
              )}

              {/* The three views of the Exit Cases tab: a labelled switch, drawn only where it changes something (it is not the view of the other tabs). */}
              {activeMainTab === 'Exit Cases' && (
                <SegmentedControl<ExitView>
                  ariaLabel="Exit case view"
                  options={EXIT_VIEW_OPTIONS}
                  value={viewLayout}
                  onChange={(next) => {
                    if (next !== 'list') setViewLoading(true)
                    setViewLayout(next)
                  }}
                  className="ml-2"
                />
              )}
            </div>
          </div>

          {/* Status Sub-tabs */}
          {activeMainTab === 'Exit Cases' && (
            <div className="flex flex-wrap items-center gap-2">
              {[
                { label: 'All', key: 'All' },
                { label: 'Resignation Submitted', key: 'Resignation Submitted' },
                { label: 'Notice Period', key: 'Notice Period' },
                { label: 'Clearance', key: 'Clearance' },
                { label: 'Exit Interview', key: 'Exit Interview' },
                { label: 'Awaiting F&F', key: 'Awaiting F&F' },
                { label: 'Closed', key: 'Closed' },
                // HR's own withdrawals and the employee's: the filter value the server lists both kinds under (D3).
                { label: 'Withdrawn', key: WITHDRAWN_STATUS }
              ].map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setStatusFilter(tab.key)}
                  className={cn(
                    "px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer",
                    statusFilter === tab.key 
                      ? "bg-primary/10 text-primary border-primary/20" 
                      : "bg-background text-muted-foreground border-border hover:bg-muted/50"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* TAB CONTENTS */}
        {activeMainTab === 'Exit Cases' && viewLayout === 'list' && (
          <div className="grid grid-cols-1 gap-6">
            <Card className="shadow-sm overflow-hidden border-border/60">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader className="bg-muted/10">
                    <TableRow>
                      <TableHead className="w-[40px] pl-4">
                        <Checkbox 
                          checked={selectedCases && selectedCases.length === cases.length && cases.length > 0}
                          onCheckedChange={(checked) => {
                            if (checked) setSelectedCases(cases.map(c => c.id))
                            else setSelectedCases([])
                          }}
                        />
                      </TableHead>
                      <TableHead className="font-semibold text-foreground h-10 text-xs">Employee</TableHead>
                      <TableHead className="font-semibold text-foreground h-10 text-xs">Department</TableHead>
                      <TableHead className="font-semibold text-foreground h-10 text-xs">Last Working Day</TableHead>
                      <TableHead className="font-semibold text-foreground h-10 text-xs">Exit Reason</TableHead>
                      <TableHead className="font-semibold text-foreground h-10 text-xs">Type</TableHead>
                      <TableHead className="font-semibold text-foreground h-10 text-xs">Status</TableHead>
                      <TableHead className="font-semibold text-foreground h-10 text-xs">Owner</TableHead>
                      <TableHead className="font-semibold text-foreground h-10 text-xs">Updated On</TableHead>
                      <TableHead className="w-[40px] text-center font-semibold text-foreground h-10">
                        <Settings className="size-4" />
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loadingCases ? (
                      <TableRow>
                        <TableCell colSpan={10} className="text-center py-8 text-muted-foreground">
                          <RefreshCcw className="size-6 animate-spin mx-auto mb-2" />
                          Loading cases...
                        </TableCell>
                      </TableRow>
                    ) : loadFailure ? (
                      <TableRow>
                        <TableCell colSpan={10} className="text-center py-8">
                          <ScreenLoadError screen="the exit cases" message={loadFailure} onRetry={bumpRefresh} compact />
                        </TableCell>
                      </TableRow>
                    ) : cases.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={10} className="text-center py-8 text-muted-foreground">
                          No exit cases found matching filters.
                        </TableCell>
                      </TableRow>
                    ) : (
                      cases.map((exitCase) => (
                        <TableRow 
                          key={exitCase.id} 
                          className={cn("hover:bg-muted/10 cursor-pointer", exitCase.id === activeCaseId && 'bg-primary/5 hover:bg-primary/5')}
                          onClick={() => {
                            setActiveCaseId(exitCase.id)
                            setActiveTopTab('overview')
                          }}
                        >
                          <TableCell className="pl-4 py-3" onClick={(e) => e.stopPropagation()}>
                            <Checkbox 
                              checked={selectedCases?.includes(exitCase.id) || false}
                              onCheckedChange={() => toggleCase(exitCase.id)}
                            />
                          </TableCell>
                          <TableCell className="py-3">
                            <div className="flex items-center gap-2.5">
                              <div className="size-7 rounded-full bg-primary/10 flex items-center justify-center text-[10px] font-bold text-primary border shrink-0">
                                {exitCase.employee.initials}
                              </div>
                              <div className="flex flex-col">
                                <span className="text-sm font-semibold text-foreground whitespace-nowrap">{exitCase.employee.name}</span>
                                <span className="text-[10px] text-muted-foreground">{exitCase.employee.id}</span>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="text-xs font-medium text-foreground/80 py-3">{exitCase.department}</TableCell>
                          <TableCell className="text-xs font-medium text-foreground/80 py-3">{exitCase.lastWorkingDay}</TableCell>
                          <TableCell className="text-xs font-medium text-foreground/80 py-3">{exitCase.exitReason}</TableCell>
                          <TableCell className="text-xs font-medium text-foreground/80 py-3 capitalize">{exitCase.exitType}</TableCell>
                          <TableCell className="py-3">
                            <StatusBadge variant={getStatusVariant(exitCase.status)} className="px-2 py-0.5 text-[10px] whitespace-nowrap">
                              {exitCase.status}
                            </StatusBadge>
                          </TableCell>
                          <TableCell className="text-xs font-medium text-foreground/80 py-3 whitespace-nowrap">{exitCase.owner}</TableCell>
                          <TableCell className="text-xs font-medium text-foreground/80 py-3 whitespace-nowrap">{exitCase.updatedOn}</TableCell>
                          <TableCell className="text-center py-3" onClick={(e) => e.stopPropagation()}>
                            <Button 
                              variant="ghost" 
                              size="icon" 
                              className="h-6 w-6 text-muted-foreground"
                              onClick={() => {
                                setActiveCaseId(exitCase.id)
                                setActiveTopTab('overview')
                              }}
                            >
                              <MoreHorizontal className="size-4" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
              
              {/* Pagination controls */}
              <div className="p-3 border-t flex items-center justify-between bg-muted/5">
                <span className="text-xs text-muted-foreground">
                  Showing {Math.min(totalCases, (page - 1) * perPage + 1)} to {Math.min(totalCases, page * perPage)} of {totalCases} entries
                </span>
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-1">
                    <Button 
                      variant="outline" 
                      size="icon" 
                      className="h-7 w-7 text-muted-foreground"
                      disabled={page <= 1}
                      onClick={() => setPage(page - 1)}
                    >
                      <ChevronLeft className="size-4" />
                    </Button>
                    {/* An INDICATOR, not a control - it was a Button with no
                        handler, so it read as clickable and did nothing. */}
                    <span
                      aria-current="page"
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-primary/30 bg-primary/20 text-xs font-semibold tabular-nums text-primary"
                    >
                      {page}
                    </span>
                    <Button 
                      variant="outline" 
                      size="icon" 
                      className="h-7 w-7 text-muted-foreground"
                      disabled={page >= Math.ceil(totalCases / perPage)}
                      onClick={() => setPage(page + 1)}
                    >
                      <ChevronRight className="size-4" />
                    </Button>
                  </div>
                  <div className="w-[110px]">
                    <Select 
                      value={String(perPage)} 
                      onChange={(v) => { setPerPage(parseInt(v)); setPage(1) }} 
                      options={[{label: '5 / page', value: '5'}, {label: '10 / page', value: '10'}, {label: '25 / page', value: '25'}, {label: '50 / page', value: '50'}]} 
                      size="sm" 
                    />
                  </div>
                </div>
              </div>
            </Card>
          </div>
        )}

        {/* The Board and History views, while their own cases load or when they could not be loaded */}
        {activeMainTab === 'Exit Cases' && viewLayout !== 'list' && (viewLoading || viewFailure) && (
          <Card className="shadow-sm border-border/60">
            <CardContent className="p-4">
              {viewLoading ? (
                <p role="status" className="py-8 text-center text-sm text-muted-foreground">
                  <RefreshCcw className="size-6 animate-spin mx-auto mb-2" />
                  Loading exit cases...
                </p>
              ) : (
                <ScreenLoadError screen="the exit cases" message={viewFailure ?? ''} onRetry={bumpRefresh} compact />
              )}
            </CardContent>
          </Card>
        )}

        {activeMainTab === 'Exit Cases' && viewLayout === 'kanban' && !viewLoading && !viewFailure && (() => {
          /*
           * A withdrawn exit does not vanish from the board (D3): it has its own last column, "Withdrawn", beside Closed (it is not Closed: nobody left). The column appears only while the
           * list holds a withdrawn case or the Withdrawn filter is on, so an organisation with none sees the board it always had. Seven columns need a width of their own to stay readable.
           */
          const columns = [
            { title: 'Resignation Submitted', status: 'Resignation Submitted' },
            { title: 'Notice Period', status: 'Notice Period' },
            { title: 'Clearance', status: 'Clearance' },
            { title: 'Exit Interview', status: 'Exit Interview' },
            { title: 'Awaiting F&F', status: 'Awaiting F&F' },
            { title: 'Closed', status: 'Closed' },
            ...(statusFilter === WITHDRAWN_STATUS || viewCases.some(c => isWithdrawnStatus(c.status))
              ? [{ title: 'Withdrawn', status: WITHDRAWN_STATUS }]
              : []),
          ]
          return (
          <div className={cn(
            "grid grid-cols-1 md:grid-cols-3 gap-4 overflow-x-auto pb-4",
            columns.length > 6 ? "xl:grid-cols-[repeat(7,minmax(200px,1fr))]" : "xl:grid-cols-6"
          )}>
            {columns.map(col => {
              const colCases = viewCases.filter(c => col.status === WITHDRAWN_STATUS ? isWithdrawnStatus(c.status) : c.status === col.status)
              return (
                <div key={col.title} className="flex flex-col gap-3 min-w-[200px] bg-muted/20 p-3 rounded-lg border border-border/50">
                  <div className="flex items-center justify-between border-b pb-2">
                    <span className="text-xs font-bold text-foreground">{col.title}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] bg-muted font-bold text-muted-foreground">{colCases.length}</span>
                  </div>
                  <div className="flex flex-col gap-2 max-h-[500px] overflow-y-auto pr-1">
                    {colCases.map(c => {
                      const pct = getClearanceProgress(c)
                      return (
                        <div 
                          key={c.id} 
                          className="bg-card border p-3 rounded-md shadow-sm hover:border-primary/50 cursor-pointer flex flex-col gap-2"
                          onClick={() => {
                            setActiveCaseId(c.id)
                            setActiveTopTab('overview')
                          }}
                        >
                          <div className="flex items-center gap-2">
                            <div className="size-6 rounded-full bg-primary/10 flex items-center justify-center font-bold text-[9px] text-primary">
                              {c.employee.initials}
                            </div>
                            <div className="flex flex-col">
                              <span className="text-[11px] font-bold text-foreground truncate max-w-[120px]">{c.employee.name}</span>
                              <span className="text-[9px] text-muted-foreground">{c.employee.id}</span>
                            </div>
                          </div>
                          <div className="flex flex-col gap-1 text-[10px]">
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">LWD:</span>
                              <span className="font-medium text-foreground">{c.lastWorkingDay}</span>
                            </div>
                            <div className="flex flex-col gap-1 mt-1">
                              <div className="flex justify-between text-[9px]">
                                <span className="text-muted-foreground">Clearance</span>
                                <span className="font-bold text-foreground">{pct}%</span>
                              </div>
                              <Progress value={pct} className="h-1" />
                            </div>
                          </div>
                        </div>
                      )
                    })}
                    {colCases.length === 0 && (
                      <div className="text-center py-6 text-[10px] text-muted-foreground border-2 border-dashed border-border/40 rounded-md">
                        No cases
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
          )
        })()}

        {/* HISTORY — THE THIRD VIEW TOGGLE, WHICH USED TO BLANK THE PAGE.
            `viewLayout` is typed 'list' | 'kanban' | 'history' and the History
            button set it, but only the first two had render branches, so
            clicking it emptied the content area with no error. It now shows what
            "history" means at list level: every case ordered by when it last
            moved, grouped by month, with the stage it reached. */}
        {activeMainTab === 'Exit Cases' && viewLayout === 'history' && !viewLoading && !viewFailure && (
          <Card className="shadow-sm border-border/60">
            <CardContent className="p-4">
              {viewCases.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No exit cases yet, so there is no history to show.
                </p>
              ) : (
                <div className="flex flex-col gap-6">
                  {Object.entries(
                    [...viewCases]
                      .sort((a, b) => new Date(b.updatedOn).getTime() - new Date(a.updatedOn).getTime())
                      .reduce<Record<string, ExitCase[]>>((groups, c) => {
                        const when = new Date(c.updatedOn)
                        const key = Number.isNaN(when.getTime())
                          ? 'Undated'
                          : when.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
                        ;(groups[key] ||= []).push(c)
                        return groups
                      }, {}),
                  ).map(([month, group]) => (
                    <div key={month} className="flex flex-col gap-2">
                      <h4 className="text-xs font-semibold text-muted-foreground">{month}</h4>
                      <div className="flex flex-col gap-2 border-l border-border pl-4">
                        {group.map((c) => (
                          <button
                            key={c.id}
                            onClick={() => { setActiveCaseId(c.id); setActiveTopTab('overview') }}
                            className="relative flex items-center gap-3 rounded-lg border border-border/60 p-3 text-left transition-colors hover:bg-muted/20"
                          >
                            <span className="absolute -left-[21px] size-2 rounded-full bg-primary" />
                            <div className="size-7 shrink-0 rounded-full bg-primary/10 flex items-center justify-center text-[10px] font-bold text-primary">
                              {c.employee.initials}
                            </div>
                            <div className="flex min-w-0 flex-1 flex-col">
                              <span className="text-xs font-semibold text-foreground">
                                {c.employee.name} <span className="font-normal text-muted-foreground">· {c.caseId}</span>
                              </span>
                              <span className="text-[10px] text-muted-foreground">
                                {c.department} · last working day {c.lastWorkingDay}
                              </span>
                            </div>
                            <StatusBadge variant={getStatusVariant(c.status)} size="sm">{c.status}</StatusBadge>
                            <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">{c.updatedOn}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* How many of the matching cases the Board or History above holds: it never pretends to hold more than it loaded */}
        {activeMainTab === 'Exit Cases' && viewLayout !== 'list' && !viewLoading && !viewFailure && (
          <p className="mt-3 text-xs text-muted-foreground" data-testid="exit-view-showing">{showingLine(viewCases.length, viewTotal)}</p>
        )}

        {activeMainTab === 'Clearance Tracker' && (
          <Card className="shadow-sm border-border/60">
            <div className="p-4 border-b">
              <h2 className="font-semibold text-foreground text-sm">Active Clearance Tasks Tracker</h2>
              <p className="text-xs text-muted-foreground">Check status and mark clearance tasks across IT, Finance, HR and Admin.</p>
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/10">
                  <TableRow>
                    <TableHead className="font-semibold text-foreground text-xs">Employee</TableHead>
                    <TableHead className="font-semibold text-foreground text-xs">Department</TableHead>
                    <TableHead className="font-semibold text-foreground text-xs">Last Working Day</TableHead>
                    <TableHead className="font-semibold text-foreground text-xs">Progress</TableHead>
                    <TableHead className="font-semibold text-foreground text-xs">IT Clearance</TableHead>
                    <TableHead className="font-semibold text-foreground text-xs">HR Clearance</TableHead>
                    <TableHead className="font-semibold text-foreground text-xs">Finance Clearance</TableHead>
                    <TableHead className="font-semibold text-foreground text-xs">Admin Clearance</TableHead>
                    <TableHead className="font-semibold text-foreground text-xs text-center">Manage</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loadingCases ? (
                    <TableRow>
                      <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                        <RefreshCcw className="size-6 animate-spin mx-auto" />
                      </TableCell>
                    </TableRow>
                  ) : cases.filter(c => c.status === 'Clearance' || c.status === 'Notice Period').length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                        No employees currently in Notice Period or Clearance stage.
                      </TableCell>
                    </TableRow>
                  ) : (
                    cases.filter(c => c.status === 'Clearance' || c.status === 'Notice Period').map((c) => {
                      const pct = getClearanceProgress(c)
                      return (
                        <TableRow key={c.id} className="hover:bg-muted/10 cursor-pointer" onClick={() => {
                          setActiveCaseId(c.id)
                          setActiveTopTab('clearance')
                        }}>
                          <TableCell className="py-3">
                            <div className="flex items-center gap-2">
                              <div className="size-7 rounded-full bg-primary/10 flex items-center justify-center font-bold text-primary text-[10px]">
                                {c.employee.initials}
                              </div>
                              <div className="flex flex-col">
                                <span className="text-xs font-semibold text-foreground">{c.employee.name}</span>
                                <span className="text-[10px] text-muted-foreground">{c.employee.id}</span>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="text-xs py-3">{c.department}</TableCell>
                          <TableCell className="text-xs py-3">{c.lastWorkingDay}</TableCell>
                          <TableCell className="py-3">
                            <div className="flex items-center gap-2 w-24">
                              <Progress value={pct} className="h-1.5" />
                              <span className="text-[10px] font-bold text-foreground">{pct}%</span>
                            </div>
                          </TableCell>
                          <TableCell className="py-3">
                            <StatusBadge variant={getClearanceSummaryByDept(c, 'IT').includes('0/') ? 'warning' : 'success'} size="sm">
                              {getClearanceSummaryByDept(c, 'IT')}
                            </StatusBadge>
                          </TableCell>
                          <TableCell className="py-3">
                            <StatusBadge variant={getClearanceSummaryByDept(c, 'HR').includes('0/') ? 'warning' : 'success'} size="sm">
                              {getClearanceSummaryByDept(c, 'HR')}
                            </StatusBadge>
                          </TableCell>
                          <TableCell className="py-3">
                            <StatusBadge variant={getClearanceSummaryByDept(c, 'Finance').includes('0/') ? 'warning' : 'success'} size="sm">
                              {getClearanceSummaryByDept(c, 'Finance')}
                            </StatusBadge>
                          </TableCell>
                          <TableCell className="py-3">
                            <StatusBadge variant={getClearanceSummaryByDept(c, 'Admin').includes('0/') ? 'warning' : 'success'} size="sm">
                              {getClearanceSummaryByDept(c, 'Admin')}
                            </StatusBadge>
                          </TableCell>
                          <TableCell className="py-3 text-center" onClick={(e) => e.stopPropagation()}>
                            <Button size="xs" variant="outline" onClick={() => {
                              setActiveCaseId(c.id)
                              setActiveTopTab('clearance')
                            }}>
                              Inspect
                            </Button>
                          </TableCell>
                        </TableRow>
                      )
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        )}

        {activeMainTab === 'Exit Interviews' && (
          <Card className="shadow-sm border-border/60">
            <div className="p-4 border-b">
              <h2 className="font-semibold text-foreground text-sm">Exit Interview Scheduling & Feedback</h2>
              <p className="text-xs text-muted-foreground">Register meeting dates and compile insights from departing staff.</p>
            </div>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/10">
                  <TableRow>
                    <TableHead className="font-semibold text-foreground text-xs">Employee</TableHead>
                    <TableHead className="font-semibold text-foreground text-xs">Department</TableHead>
                    <TableHead className="font-semibold text-foreground text-xs">Last Working Day</TableHead>
                    <TableHead className="font-semibold text-foreground text-xs">Reason for Exit</TableHead>
                    <TableHead className="font-semibold text-foreground text-xs">Status</TableHead>
                    <TableHead className="font-semibold text-foreground text-xs">Interview Date</TableHead>
                    <TableHead className="font-semibold text-foreground text-xs">Notes Summary</TableHead>
                    <TableHead className="font-semibold text-foreground text-xs text-center">Manage</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loadingCases ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                        <RefreshCcw className="size-6 animate-spin mx-auto" />
                      </TableCell>
                    </TableRow>
                  ) : cases.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                        No exit cases found.
                      </TableCell>
                    </TableRow>
                  ) : (
                    cases.map((c) => (
                      <TableRow key={c.id} className="hover:bg-muted/10 cursor-pointer" onClick={() => {
                        setActiveCaseId(c.id)
                        setActiveTopTab('exit-interview')
                      }}>
                        <TableCell className="py-3">
                          <div className="flex items-center gap-2">
                            <div className="size-7 rounded-full bg-primary/10 flex items-center justify-center font-bold text-primary text-[10px]">
                              {c.employee.initials}
                            </div>
                            <span className="text-xs font-semibold text-foreground">{c.employee.name}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-xs py-3">{c.department}</TableCell>
                        <TableCell className="text-xs py-3">{c.lastWorkingDay}</TableCell>
                        <TableCell className="text-xs py-3">{c.exitReason}</TableCell>
                        <TableCell className="py-3">
                          <StatusBadge variant={c.exit_interview_done ? 'success' : 'pending'} size="sm">
                            {c.exit_interview_done ? 'Completed' : 'Pending'}
                          </StatusBadge>
                        </TableCell>
                        <TableCell className="text-xs py-3">{c.exit_interview_date || 'Not Scheduled'}</TableCell>
                        <TableCell className="text-xs py-3 max-w-[200px] truncate">{c.exit_interview_notes || 'No notes added yet'}</TableCell>
                        <TableCell className="py-3 text-center" onClick={(e) => e.stopPropagation()}>
                          <Button size="xs" variant="outline" onClick={() => {
                            setActiveCaseId(c.id)
                            setActiveTopTab('exit-interview')
                          }}>
                            Schedule/Edit
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        )}

        {activeMainTab === 'Reports' && (
          <div className="flex flex-col gap-3">
            {/*
              * SAYS WHAT IT COUNTS.
              *
              * Exit Type reads overview.totals, which is organisation-wide. The
              * other two count `cases` - the CURRENT PAGE of the filtered list,
              * ten rows - and were presented identically, so the same card row
              * mixed an org-level figure with a page-level one and the numbers
              * changed when you turned the page.
              */}
            <p className="text-xs text-muted-foreground">
              Exit Type covers the whole organisation. Attrition drivers and departments count the{' '}
              {cases.length} case{cases.length === 1 ? '' : 's'} currently listed — change the filters or page to widen it.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Card className="p-4 border-border/60">
              <CardHeader className="p-0 pb-3 border-b flex flex-row items-center gap-2">
                <DoorOpen className="size-4 text-muted-foreground" />
                <CardTitle className="text-sm font-semibold text-foreground">Exit Type Analysis</CardTitle>
              </CardHeader>
              <CardContent className="pt-4 px-0 flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-xs font-medium text-foreground">
                    <span>Voluntary (Resignations)</span>
                    <span className="font-bold">{overview?.totals.resignations ?? 0} ({overview?.totals.total_exits ? Math.round(((overview?.totals.resignations ?? 0) / overview.totals.total_exits) * 100) : 0}%)</span>
                  </div>
                  <Progress value={overview?.totals.total_exits ? ((overview?.totals.resignations ?? 0) / overview.totals.total_exits) * 100 : 0} className="h-2" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-xs font-medium text-foreground">
                    <span>Involuntary (Terminations/Retirements)</span>
                    <span className="font-bold">{(overview?.totals.total_exits ?? 0) - (overview?.totals.resignations ?? 0)} ({overview?.totals.total_exits ? Math.round((((overview?.totals.total_exits ?? 0) - (overview?.totals.resignations ?? 0)) / overview.totals.total_exits) * 100) : 0}%)</span>
                  </div>
                  <Progress value={overview?.totals.total_exits ? (((overview?.totals.total_exits ?? 0) - (overview?.totals.resignations ?? 0)) / overview.totals.total_exits) * 100 : 0} className="h-2 bg-destructive/10" />
                </div>
              </CardContent>
            </Card>

            <Card className="p-4 border-border/60">
              <CardHeader className="p-0 pb-3 border-b flex flex-row items-center gap-2">
                <UserX className="size-4 text-muted-foreground" />
                <CardTitle className="text-sm font-semibold text-foreground">Key Attrition Drivers</CardTitle>
              </CardHeader>
              <CardContent className="pt-4 px-0 flex flex-col gap-3">
                {/*
                  * THE ORGANISATION'S OWN REASONS, RANKED.
                  *
                  * This counted against four hardcoded strings - 'Better
                  * Opportunity', 'Personal Reasons', 'Career Change',
                  * 'Relocation' - while filtersOptions.reasons, fetched from
                  * the API and already used by the Filters sheet, sat unused.
                  * An organisation whose exits are "Health" or "Higher studies"
                  * saw four rows of "0 cases" and none of its real drivers.
                  */}
                {(() => {
                  const ranked = (filtersOptions?.reasons ?? [])
                    .map((r) => ({ reason: r.label, count: cases.filter((c) => c.exitReason === r.label).length }))
                    .filter((r) => r.count > 0)
                    .sort((a, b) => b.count - a.count)
                    .slice(0, 6)

                  if (!ranked.length) {
                    return (
                      <p className="text-xs text-muted-foreground">
                        No exit reasons recorded on the cases shown.
                      </p>
                    )
                  }

                  return ranked.map((item) => (
                    <div key={item.reason} className="flex justify-between items-center text-xs border-b border-border/40 pb-2">
                      <span className="text-muted-foreground font-medium">{item.reason}</span>
                      <span className="font-bold text-foreground">{item.count} {item.count === 1 ? 'case' : 'cases'}</span>
                    </div>
                  ))
                })()}
              </CardContent>
            </Card>

            <Card className="p-4 border-border/60">
              <CardHeader className="p-0 pb-3 border-b flex flex-row items-center gap-2">
                <Building className="size-4 text-muted-foreground" />
                <CardTitle className="text-sm font-semibold text-foreground">Departmental Breakdown</CardTitle>
              </CardHeader>
              <CardContent className="pt-4 px-0 flex flex-col gap-3">
                {/* Ranked by exits, not the first four in the option list -
                    which is what `.slice(0, 4)` on an alphabetical dropdown was
                    doing, silently presenting an arbitrary four as the top four. */}
                {(() => {
                  const ranked = (filtersOptions?.departments ?? [])
                    .map((d) => ({ label: d.label, count: cases.filter((c) => c.department === d.label).length }))
                    .filter((d) => d.count > 0)
                    .sort((a, b) => b.count - a.count)
                    .slice(0, 6)

                  if (!ranked.length) {
                    return <p className="text-xs text-muted-foreground">No departments in the cases shown.</p>
                  }

                  return ranked.map((d) => (
                    <div key={d.label} className="flex justify-between items-center text-xs border-b border-border/40 pb-2">
                      <span className="text-muted-foreground font-medium">{d.label}</span>
                      <span className="font-bold text-foreground">{d.count} {d.count === 1 ? 'exit' : 'exits'}</span>
                    </div>
                  ))
                })()}
              </CardContent>
            </Card>
            </div>
          </div>
        )}

      </div>

      {/* DETAIL DRAWER */}
      <Sheet open={!!activeCaseId} onOpenChange={(open) => !open && setActiveCaseId(null)}>
        <SheetContent side="right" className="w-[95vw] sm:max-w-4xl p-0 flex flex-col gap-0 border-l border-border/80">
          {loadingDetails ? (
            <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground bg-background">
              <RefreshCcw className="size-8 animate-spin text-primary mb-3" />
              <p className="text-sm font-medium">Loading case file details...</p>
            </div>
          ) : activeCaseDetails ? (
            <div className="flex flex-col h-full bg-background">
              {/* Drawer Header */}
              <div className="px-6 py-5 border-b flex items-center justify-between bg-card relative">
                <Button 
                  variant="ghost" 
                  size="icon" 
                  className="absolute top-4 right-4 h-6 w-6 text-muted-foreground" 
                  onClick={() => setActiveCaseId(null)}
                >
                  <X className="size-4" />
                </Button>
                <div className="flex items-center gap-4">
                  <div className="flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary border-2 shadow-sm border-background font-bold text-lg">
                    {activeCaseDetails.employee.initials}
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-foreground">{activeCaseDetails.employee.name}</h2>
                    <div className="flex items-center gap-2 mt-0.5">
                      <p className="text-sm font-medium text-muted-foreground">{activeCaseDetails.employee.title}</p>
                      <span className="text-muted-foreground text-xs">•</span>
                      <p className="text-sm text-muted-foreground">{activeCaseDetails.employee.id}</p>
                    </div>
                  </div>
                </div>
                
                <div className="flex items-center gap-4 mr-8">
                  <div className="flex flex-col items-end">
                    <span className="text-xs text-muted-foreground mb-1">Status</span>
                    <StatusBadge variant={getStatusVariant(activeCaseDetails.status)} className="px-2.5 py-0.5 text-xs font-semibold h-6">
                      {activeCaseDetails.status}
                    </StatusBadge>
                  </div>
                </div>
              </div>

              {/* Drawer Tabs */}
              <div className="border-b overflow-x-auto scrollbar-hide px-6 bg-muted/20 flex justify-between items-center">
                <div className="flex space-x-1 py-2">
                  {['overview', 'clearance', 'documents', 'exit-interview', 'activity', 'comments'].map(tab => (
                    <button
                      key={tab}
                      onClick={() => setActiveTopTab(tab)}
                      className={cn(
                        "px-3 py-1.5 text-xs font-semibold rounded-md transition-all duration-200 whitespace-nowrap cursor-pointer capitalize",
                        activeTopTab === tab
                          ? 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                      )}
                    >
                      {tab.replace('-', ' ')}
                    </button>
                  ))}
                </div>
              </div>

              {/* A withdrawn exit says so once, on every tab, in one plain sentence (D3). Who withdrew it and when, and the note HR typed, follow in quieter words. */}
              {withdrawn && (
                <div role="status" className="border-b border-border bg-muted/30 px-6 py-3">
                  <p className="text-sm font-semibold text-foreground">{WITHDRAWN_SENTENCE}</p>
                  {withdrawalLine(activeCaseDetails.withdrawal) && (
                    <p className="text-xs text-muted-foreground">{withdrawalLine(activeCaseDetails.withdrawal)}</p>
                  )}
                  {activeCaseDetails.withdrawal?.note && (
                    <p className="text-xs text-muted-foreground">Note: {activeCaseDetails.withdrawal.note}</p>
                  )}
                </div>
              )}

              {/* Drawer Tab Content */}
              <div className="flex-1 flex overflow-hidden bg-background">
                {activeTopTab === 'overview' && (
                  <div className="flex-1 flex w-full">
                    <div className="flex-1 overflow-y-auto p-6 custom-scrollbar flex flex-col gap-6">
                      {/* Stepper Progress (a withdrawn exit is not on the way anywhere: no stepper, the sentence above says what it is) */}
                      {!withdrawn && (
                      <div className="pb-6 border-b border-border">
                        <div className="flex items-start justify-between relative max-w-2xl mx-auto mt-2">
                          <div className="absolute top-3.5 left-4 right-4 h-[2px] bg-border z-0">
                            <div 
                              className="h-full bg-primary transition-all duration-300" 
                              style={{
                                width: 
                                  activeCaseDetails.status === 'Resignation Submitted' ? '0%' :
                                  activeCaseDetails.status === 'Notice Period' ? '20%' :
                                  activeCaseDetails.status === 'Clearance' ? '40%' :
                                  activeCaseDetails.status === 'Exit Interview' ? '60%' :
                                  activeCaseDetails.status === 'Awaiting F&F' ? '80%' :
                                  activeCaseDetails.status === 'Closed' ? '100%' : '0%'
                              }}
                            />
                          </div>
                          
                          {[
                            { step: 1, label: 'Resignation', icon: Check, status: 'completed' },
                            { step: 2, label: 'Notice Period', icon: Calendar, status: activeCaseDetails.status === 'Notice Period' ? 'current' : ['Clearance', 'Exit Interview', 'Awaiting F&F', 'Closed'].includes(activeCaseDetails.status) ? 'completed' : 'upcoming' },
                            { step: 3, label: 'Clearance', icon: Shield, status: activeCaseDetails.status === 'Clearance' ? 'current' : ['Exit Interview', 'Awaiting F&F', 'Closed'].includes(activeCaseDetails.status) ? 'completed' : 'upcoming' },
                            { step: 4, label: 'Exit Interview', icon: Users, status: activeCaseDetails.status === 'Exit Interview' ? 'current' : ['Awaiting F&F', 'Closed'].includes(activeCaseDetails.status) ? 'completed' : 'upcoming' },
                            { step: 5, label: 'F&F', icon: FileText, status: activeCaseDetails.status === 'Awaiting F&F' ? 'current' : activeCaseDetails.status === 'Closed' ? 'completed' : 'upcoming' },
                            { step: 6, label: 'Closed', icon: CheckCircle2, status: activeCaseDetails.status === 'Closed' ? 'current' : 'upcoming' }
                          ].map((s) => (
                            <div key={s.step} className="flex flex-col items-center gap-2 z-10 w-16">
                              <div className={cn(
                                "relative z-10 size-7 rounded-full flex items-center justify-center border-2 transition-colors",
                                s.status === 'completed' ? 'border-primary text-primary bg-background' :
                                s.status === 'current' ? 'border-primary text-primary-foreground bg-primary' :
                                'border-border text-muted-foreground bg-background'
                              )}>
                                <s.icon className={cn("size-3.5", s.status === 'current' ? 'text-primary-foreground' : '')} />
                              </div>
                              <span className={cn(
                                "text-[9px] font-semibold text-center leading-tight whitespace-pre-line",
                                s.status === 'upcoming' ? 'text-muted-foreground' : 'text-foreground'
                              )}>
                                {s.label}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* Left Column: Exit Details & Owner & Approvals */}
                        <div className="flex flex-col gap-6">
                          {/* Exit Details */}
                          <div className="flex flex-col gap-3">
                            <h4 className="text-sm font-bold text-foreground">Exit Details</h4>
                            <div className="grid grid-cols-[140px_1fr] gap-y-3.5 text-xs bg-card p-4 rounded-lg border border-border shadow-sm">
                              <span className="text-muted-foreground">Exit Reason</span>
                              <span className="font-semibold text-foreground text-right md:text-left">{activeCaseDetails.exitReason}</span>

                              <span className="text-muted-foreground">Resignation Date</span>
                              <span className="font-semibold text-foreground text-right md:text-left">{activeCaseDetails.noticeDate || 'N/A'}</span>

                              <span className="text-muted-foreground">Last Working Day</span>
                              <span className="font-semibold text-foreground text-right md:text-left">{activeCaseDetails.lastWorkingDay}</span>

                              {/* COMPUTED, was the literal "30 Days" for every case
                                  regardless of its actual dates. */}
                              <span className="text-muted-foreground">Notice Period</span>
                              <span className="font-semibold text-foreground text-right md:text-left">{noticePeriodDays(activeCaseDetails)}</span>

                              {/* The fabricated fallback "Riya Kapoor" is gone. A case
                                  with no manager on record says so. */}
                              <span className="text-muted-foreground">Handover To</span>
                              <span className="font-semibold text-foreground text-right md:text-left">{activeCaseDetails.employee.manager || 'Not recorded'}</span>

                              <span className="text-muted-foreground">Exit Type</span>
                              <span className="font-semibold text-foreground capitalize text-right md:text-left">{activeCaseDetails.exitType}</span>
                            </div>
                          </div>

                          {/* Owner & Approvals */}
                          <div className="flex flex-col gap-3">
                            <div className="flex items-center justify-between">
                              <h4 className="text-sm font-bold text-foreground">Owner & Approvals</h4>
                              {/* Opens the Reassign Handover Manager dialog that
                                  already exists lower in this file, rather than a
                                  second dialog doing the same thing. `update()`
                                  accepts manager_id, so this saves for real. */}
                              <button
                                className="text-muted-foreground hover:text-foreground"
                                title="Reassign the approving manager"
                                disabled={withdrawn}
                                onClick={() => {
                                  setAssigneeId(activeCaseDetails.employee.manager_id ?? '')
                                  setAssignOpen(true)
                                }}
                              >
                                <Edit3 className="size-4" />
                              </button>
                            </div>
                            <div className="flex flex-col gap-4 bg-card p-4 rounded-lg border border-border shadow-sm">
                              <div className="flex flex-col gap-2">
                                <span className={FIELD_LABEL}>Case owner</span>
                                {/* THE CASE OWNER, from the record. This was the
                                    invented "Priya Sharma / HR Business Partner" on
                                    every case in every organisation, while
                                    ExitCase.owner sat unused in the same object. */}
                                <div className="flex items-center gap-3">
                                  <div className="size-8 rounded-full bg-primary/10 flex items-center justify-center font-bold text-primary text-xs shrink-0 border">
                                    {initialsOf(activeCaseDetails.owner)}
                                  </div>
                                  <div className="flex flex-col">
                                    <span className="text-xs font-semibold text-foreground">{activeCaseDetails.owner || 'Unassigned'}</span>
                                    <span className="text-[10px] text-muted-foreground">Case owner</span>
                                  </div>
                                </div>
                              </div>

                              <div className="flex flex-col gap-2">
                                <span className={FIELD_LABEL}>Final approval</span>
                                <div className="flex items-center gap-3">
                                  <div className="size-8 rounded-full bg-muted flex items-center justify-center font-bold text-muted-foreground text-xs shrink-0 border">
                                    <User className="size-4 text-muted-foreground" />
                                  </div>
                                  {/* Was the invented "Rahul Das / HR Manager". The
                                      approver is the employee's manager, which the
                                      record already carries. */}
                                  <div className="flex flex-col">
                                    <span className="text-xs font-semibold text-foreground">{activeCaseDetails.employee.manager || 'Not assigned'}</span>
                                    <span className="text-[10px] text-muted-foreground">Reporting manager</span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Right Column: Next Actions & Progress Tracking */}
                        <div className="flex flex-col gap-6">
                          {/* NEXT ACTIONS, DERIVED FROM THE CASE.
                              This was two invented rows - "Complete knowledge
                              transfer, assigned to Riya Kapoor" and "Submit pending
                              documents, due 15 May 2025" - followed by a dead
                              "View All Actions (4)" link, on every case forever.
                              The real outstanding work is already in the payload:
                              clearance items that are still Pending, and mandatory
                              documents not yet verified. */}
                          <div className="flex flex-col gap-3">
                            <h4 className="text-sm font-bold text-foreground">Next Actions</h4>
                            <div className="flex flex-col gap-3 bg-card p-4 rounded-lg border border-border shadow-sm">
                              {nextActions(activeCaseDetails).length === 0 ? (
                                <p className="text-xs text-muted-foreground">
                                  Nothing outstanding. Every clearance item and document on this case is done.
                                </p>
                              ) : (
                                nextActions(activeCaseDetails).slice(0, 4).map((action) => (
                                  <div key={action.key} className="flex items-start gap-3 p-3 rounded-lg border border-border/60 bg-muted/5">
                                    <div className="mt-0.5 shrink-0">
                                      <div className="size-4 rounded-full border-2 border-primary flex items-center justify-center">
                                        <div className="size-1.5 bg-primary rounded-full" />
                                      </div>
                                    </div>
                                    <div className="flex flex-col">
                                      <span className="text-xs font-bold text-foreground">{action.title}</span>
                                      <span className="text-[10px] text-muted-foreground">{action.detail}</span>
                                    </div>
                                  </div>
                                ))
                              )}

                              {/* Was a dead "View All Actions (4)". It opens the tab
                                  that actually holds them, and only when there are
                                  more than the four shown. */}
                              {nextActions(activeCaseDetails).length > 4 && (
                                <button
                                  className="text-xs font-semibold text-primary hover:underline text-left mt-1"
                                  onClick={() => setActiveTopTab('clearance')}
                                >
                                  View all {nextActions(activeCaseDetails).length} actions
                                </button>
                              )}
                            </div>
                          </div>

                          {/* PROGRESS TRACKING, MEASURED.
                              Both bars were literals - Progress value={60} and
                              value={30} - beside real fields, on every case. */}
                          <div className="flex flex-col gap-3">
                            <h4 className="text-sm font-bold text-foreground">Progress Tracking</h4>
                            <div className="flex flex-col gap-4 bg-card p-4 rounded-lg border border-border shadow-sm">
                              <div className="flex flex-col gap-1.5">
                                <div className="flex justify-between items-center text-xs">
                                  <span className="font-semibold text-foreground">Handover Progress</span>
                                  <span className="font-bold text-foreground">{documentProgress(activeCaseDetails)}%</span>
                                </div>
                                <Progress value={documentProgress(activeCaseDetails)} className="h-2" />
                                <span className="text-[10px] text-muted-foreground">
                                  Documents verified
                                </span>
                              </div>

                              <div className="flex flex-col gap-1.5">
                                <div className="flex justify-between items-center text-xs">
                                  <span className="font-semibold text-foreground">Clearance Progress</span>
                                  <span className="font-bold text-foreground">{getClearanceProgress(activeCaseDetails)}%</span>
                                </div>
                                <Progress value={getClearanceProgress(activeCaseDetails)} className="h-2" />
                                <span className="text-[10px] text-muted-foreground">
                                  Departments signed off
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                    
                    {/* Actions Panel */}
                    <div className="w-[260px] bg-muted/5 border-l border-border p-4 flex flex-col gap-4 overflow-y-auto shrink-0">
                      <h3 className="text-sm font-bold text-foreground">Actions</h3>
                      
                      <div className="flex flex-col gap-2.5">
                        {/*
                          * This showed a GREEN SUCCESS banner reading "Opening
                          * resignation letter..." and opened nothing at all.
                          * A success message for something that did not happen
                          * is worse than no button: the reader goes looking for
                          * a window that was never opened.
                          *
                          * It opens the real file now, and when there is no
                          * file it says so plainly instead of claiming success.
                          */}
                        <Button
                          variant="outline"
                          className="w-full justify-start text-[11px] h-10 gap-3 font-medium bg-card border-border hover:bg-muted/10 shadow-sm"
                          onClick={() => openDocument(
                            activeCaseDetails?.documents?.find(
                              (d) => d.id === 'd1' || /resignation/i.test(d.title),
                            ),
                            'resignation letter',
                          )}
                        >
                          <FileText className="size-4 text-muted-foreground" /> View Resignation
                        </Button>

                        {/* Everything that changes the case is left out of a withdrawn one (D3); reading it (this file, the tabs) stays. */}
                        {!withdrawn && (
                        <>

                        <Button 
                          variant="outline" 
                          className="w-full justify-start text-[11px] h-10 gap-3 font-medium bg-card border-border hover:bg-muted/10 shadow-sm"
                          onClick={() => setExtendOpen(true)}
                        >
                          <Clock className="size-4 text-muted-foreground" /> Extend Notice
                        </Button>

                        <Button 
                          variant="outline" 
                          className="w-full justify-start text-[11px] h-10 gap-3 font-medium bg-card border-border hover:bg-muted/10 shadow-sm"
                          onClick={() => setAssignOpen(true)}
                        >
                          <Users className="size-4 text-muted-foreground" /> Assign Handover
                        </Button>
                        </>
                        )}

                        {/*
                          * "Update Clearance" and "View Clearance Status" were
                          * two buttons with two icons, two labels and ONE
                          * behaviour - both called setActiveTopTab('clearance').
                          * A reader comparing them looks for the difference
                          * between updating and viewing, and there is none.
                          * One button, named for what it opens.
                          *
                          * These duplicate the tab strip directly above the
                          * panel, so they are shortcuts rather than features;
                          * kept, because the strip is easy to miss beside a
                          * column headed "Actions", but not doubled.
                          */}
                        <Button 
                          variant="outline" 
                          className="w-full justify-start text-[11px] h-10 gap-3 font-medium bg-card border-border hover:bg-muted/10 shadow-sm"
                          onClick={() => setActiveTopTab('clearance')}
                        >
                          <Shield className="size-4 text-muted-foreground" /> Clearance Checklist
                        </Button>

                        <Button 
                          variant="outline" 
                          className="w-full justify-start text-[11px] h-10 gap-3 font-medium bg-card border-border hover:bg-muted/10 shadow-sm"
                          onClick={() => setActiveTopTab('exit-interview')}
                        >
                          <Calendar className="size-4 text-muted-foreground" /> Exit Interview
                        </Button>

                        {!withdrawn && (
                        <>

                        <Button 
                          variant="outline" 
                          className="w-full justify-start text-[11px] h-10 gap-3 font-medium bg-card border-border hover:bg-muted/10 shadow-sm"
                          title="Moves the case to Awaiting F&F. The settlement amount is not calculated on this screen."
                          onClick={() => handleStatusTransition('Awaiting F&F')}
                        >
                          <Receipt className="size-4 text-muted-foreground" /> Mark settlement prepared
                        </Button>

                        {activeCaseDetails.approval?.pending ? (
                          // talent.offboarding.clearance has an active chain for this
                          // case - the sign-off replaces the direct close action.
                          <div className="flex flex-col gap-1.5">
                            <div className="text-[10px] text-muted-foreground px-1">
                              Closure awaiting {activeCaseDetails.approval.step_name || activeCaseDetails.approval.approver_role || 'approval'}
                              {activeCaseDetails.approval.of ? ` (step ${activeCaseDetails.approval.step} of ${activeCaseDetails.approval.of})` : ''}
                            </div>
                            <Button
                              variant="outline"
                              className="w-full justify-start text-[11px] h-10 gap-3 font-medium bg-card border-border hover:bg-muted/10 shadow-sm"
                              onClick={() => setConfirmation({
                                title: 'Approve closing this exit case?',
                                description: 'The case moves to Closed once this is the final approval step.',
                                confirmLabel: 'Approve closure',
                                run: () => handleDecideClosure('approve'),
                              })}
                            >
                              <CheckCircle2 className="size-4 text-muted-foreground" /> Approve closure
                            </Button>
                            <Button
                              variant="outline"
                              className="w-full justify-start text-[11px] h-10 gap-3 font-medium text-foreground border-destructive/30 hover:border-destructive bg-card"
                              onClick={() => setConfirmation({
                                title: 'Reject closing this exit case?',
                                description: 'The case remains open at its current status.',
                                confirmLabel: 'Reject closure',
                                destructive: true,
                                run: () => handleDecideClosure('reject'),
                              })}
                            >
                              <Trash2 className="size-4 text-destructive" /> Reject closure
                            </Button>
                          </div>
                        ) : (
                          <Button
                            variant="outline"
                            className="w-full justify-start text-[11px] h-10 gap-3 font-medium bg-card border-border hover:bg-muted/10 shadow-sm"
                            onClick={() => setConfirmation({
                              title: 'Close this exit case?',
                              description: 'The case moves to Closed. Nothing on this screen reopens one, '
                                + 'and any clearance still outstanding stays outstanding.',
                              confirmLabel: 'Close exit case',
                              destructive: true,
                              run: () => handleStatusTransition('Closed'),
                            })}
                          >
                            <CheckCircle2 className="size-4 text-muted-foreground" /> Close exit case
                          </Button>
                        )}
                        </>
                        )}
                      </div>
                      
                      {!withdrawn && (
                      <div className="mt-auto pt-4">
                        <Button
                          variant="outline"
                          className="w-full justify-start text-[11px] h-10 gap-3 font-semibold text-foreground border-destructive/30 hover:border-destructive bg-card"
                          onClick={(event) => {
                            withdrawFocus.remember(event.currentTarget)
                            setWithdrawNote('')
                            setWithdrawError(null)
                            setWithdrawOpen(true)
                          }}
                        >
                          <UserX className="size-4 text-destructive" /> Withdraw this exit
                        </Button>
                      </div>
                      )}
                    </div>
                  </div>
                )}

                {activeTopTab === 'clearance' && (
                  <div className="flex-1 overflow-y-auto p-6 custom-scrollbar flex flex-col gap-4">
                    <div className="flex items-center justify-between border-b pb-2">
                      <h4 className="text-sm font-bold text-foreground">Clearance Checklist</h4>
                      <StatusBadge variant="primary" size="sm">
                        {activeCaseDetails.clearance_tasks?.filter(t => t.status === 'Cleared').length || 0} / {activeCaseDetails.clearance_tasks?.length || 0} Cleared
                      </StatusBadge>
                    </div>

                    <div className="flex flex-col gap-3">
                      {activeCaseDetails.clearance_tasks?.map((task) => (
                        <div key={task.id} className="flex items-center justify-between p-3 border rounded-lg hover:bg-muted/5">
                          <div className="flex flex-col gap-0.5">
                            <span className="text-xs font-semibold text-foreground">{task.item}</span>
                            <span className="text-[11px] font-medium text-muted-foreground">{task.department} department</span>
                          </div>
                          <div className="flex items-center gap-2">
                            {(['Pending', 'Cleared', 'N/A'] as const).map((st) => (
                              <button
                                key={st}
                                onClick={() => handleClearanceToggle(task.id, st)}
                                disabled={withdrawn}
                                className={cn(
                                  "px-2.5 py-1 rounded text-[10px] font-bold border transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60",
                                  task.status === st
                                    ? st === 'Cleared' ? 'bg-success/20 text-success-foreground border-success/40'
                                      : st === 'Pending' ? 'bg-warning/20 text-warning-foreground border-warning/40'
                                      : 'bg-muted text-muted-foreground border-border'
                                    : 'bg-background hover:bg-muted/40 text-muted-foreground border-border'
                                )}
                              >
                                {st}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeTopTab === 'documents' && (
                  <div className="flex-1 overflow-y-auto p-6 custom-scrollbar flex flex-col gap-4">
                    <div className="flex items-center justify-between border-b pb-2">
                      <h4 className="text-sm font-bold text-foreground">Exiting Documentation Checklist</h4>
                    </div>

                    <div className="flex flex-col gap-3">
                      {activeCaseDetails.documents?.map((doc) => (
                        <div key={doc.id} className="flex items-center justify-between p-3 border rounded-lg hover:bg-muted/5">
                          <div className="flex flex-col gap-0.5">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-foreground">{doc.title}</span>
                              {doc.isMandatory && <span className="text-[9px] font-bold text-foreground border border-destructive/40 bg-card px-1.5 py-0.5 rounded">Required</span>}
                            </div>
                            <span className="text-[10px] text-muted-foreground">
                              {doc.fileName ? `File: ${doc.fileName}` : 'No file uploaded yet'}
                            </span>
                          </div>
                          
                          <div className="flex items-center gap-3">
                            <StatusBadge 
                              variant={doc.status === 'Verified' ? 'success' : doc.status === 'Submitted' ? 'primary' : doc.status === 'Rejected' ? 'error' : 'default'} 
                              size="sm"
                            >
                              {doc.status}
                            </StatusBadge>
                            
                            <div className="flex items-center gap-1.5">
                              {/* Verify and Reject sat here with no way to READ
                                  the document they judge. */}
                              {doc.fileUrl && (
                                <Button size="xs" variant="outline" onClick={() => openDocument(doc, doc.title)}>
                                  View
                                </Button>
                              )}
                              {!withdrawn && doc.status !== 'Verified' && (
                                <Button size="xs" variant="outline" onClick={() => setUploadingDocId(doc.id)}>
                                  {doc.fileUrl ? 'Replace' : 'Upload File'}
                                </Button>
                              )}
                              {!withdrawn && doc.status === 'Submitted' && (
                                <>
                                  <Button size="xs" className="bg-success text-success-foreground hover:bg-success/90" onClick={() => handleDocStatusUpdate(doc.id, 'Verified')}>
                                    Verify
                                  </Button>
                                  <Button size="xs" variant="destructive" onClick={() => handleDocStatusUpdate(doc.id, 'Rejected')}>
                                    Reject
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeTopTab === 'exit-interview' && (
                  <form onSubmit={handleSaveInterview} className="flex-1 overflow-y-auto p-6 custom-scrollbar flex flex-col gap-4">
                    <h4 className="text-sm font-bold text-foreground border-b pb-2">Exit Interview Details</h4>
                    
                    <div className="flex items-center gap-2 py-2">
                      <Checkbox 
                        id="interview-done" 
                        checked={interviewForm.done}
                        disabled={withdrawn}
                        onCheckedChange={(checked) => setInterviewForm(prev => ({ ...prev, done: !!checked }))}
                      />
                      <label htmlFor="interview-done" className="text-xs font-semibold text-foreground cursor-pointer select-none">
                        Exit Interview Conducted Successfully
                      </label>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className={FIELD_LABEL}>Interview date</label>
                      <DatePicker
                        value={interviewForm.date || undefined}
                        disabled={withdrawn}
                        onChange={(value) => setInterviewForm(prev => ({ ...prev, date: toIsoDate(value) }))}
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className={FIELD_LABEL}>Feedback and exit notes summary</label>
                      <Textarea 
                        placeholder="Compile key insights, reason for exit, handover checklist confirmation, feedback on culture, salary, management..."
                        value={interviewForm.notes}
                        disabled={withdrawn}
                        onChange={(e) => setInterviewForm(prev => ({ ...prev, notes: e.target.value }))}
                        className="min-h-[140px] text-xs"
                      />
                    </div>

                    <Button type="submit" className="mt-2 w-full sm:w-auto" disabled={withdrawn}>
                      Save Exit Interview File
                    </Button>
                  </form>
                )}

                {activeTopTab === 'activity' && (
                  <div className="flex-1 overflow-y-auto p-6 custom-scrollbar flex flex-col gap-4">
                    <h4 className="text-sm font-bold text-foreground border-b pb-2">Exit Lifecycle Timeline</h4>
                    <div className="relative border-l border-border pl-6 ml-3 flex flex-col gap-6 py-2">
                      {activeCaseDetails.activity_log?.map((act) => (
                        <div key={act.id} className="relative">
                          <span className="absolute -left-9 top-0.5 flex size-6 items-center justify-center rounded-full bg-primary/10 border border-primary text-primary shrink-0">
                            <Check className="size-3" />
                          </span>
                          <div className="flex flex-col gap-0.5">
                            <span className="text-xs font-bold text-foreground">{act.action}</span>
                            <p className="text-xs text-muted-foreground">{act.description}</p>
                            <span className="text-[10px] text-muted-foreground/80 mt-1">{act.timestamp} • By {act.actor}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeTopTab === 'comments' && (
                  <div className="flex-1 flex flex-col overflow-hidden bg-background">
                    {/* Message Log */}
                    <div className="flex-1 overflow-y-auto p-6 custom-scrollbar flex flex-col gap-4">
                      {activeCaseDetails.comments?.length === 0 ? (
                        <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground gap-1.5">
                          <MessageSquare className="size-8 text-muted-foreground/40" />
                          <p className="text-xs">No comments posted yet. Add a comment to start the discussion.</p>
                        </div>
                      ) : (
                        activeCaseDetails.comments?.map((c) => (
                          <div key={c.id} className="flex items-start gap-3 bg-muted/10 p-3 rounded-lg border">
                            <div className="size-8 rounded-full bg-primary/10 flex items-center justify-center font-bold text-primary text-[10px] shrink-0 border uppercase">
                              {c.initials}
                            </div>
                            <div className="flex flex-col gap-0.5">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-foreground">{c.author}</span>
                                <span className="text-[9px] text-muted-foreground">{c.timestamp}</span>
                              </div>
                              <p className="text-xs text-foreground/90 whitespace-pre-wrap">{c.comment}</p>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                    
                    {/* Input box */}
                    <form onSubmit={handlePostComment} className="p-4 border-t bg-card flex gap-2">
                      <Input 
                        placeholder="Type a comment or instruction..." 
                        value={newComment}
                        onChange={(e) => setNewComment(e.target.value)}
                        disabled={withdrawn}
                        className="flex-1"
                      />
                      <Button type="submit" size="icon" className="shrink-0" disabled={withdrawn}>
                        <Send className="size-4" />
                      </Button>
                    </form>
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* DIALOGS */}
      {/* 1. Create Case Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Register an exit case</DialogTitle>
            <DialogDescription>Record a resignation or termination on behalf of an employee to start the offboarding lifecycle.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateCase} className="flex flex-col gap-4 mt-2">
            <div className="flex flex-col gap-1.5">
              <label className={FIELD_LABEL}>Employee</label>
              {/* `loadingFilters` was tracked and never read, so this form
                  rendered nothing at all while the employee list was in flight -
                  a blank space that looks like a broken dialog rather than one
                  that is still loading. */}
              {loadingFilters && !filtersOptions && (
                <div className="h-10 animate-pulse rounded-md bg-muted/50" />
              )}
              {filtersOptions && (
                <Select
                  value={newCase.employee_id}
                  onChange={(val) => {
                    const emp = filtersOptions.employees.find(e => e.value === val)
                    setNewCase(prev => ({
                      ...prev,
                      employee_id: val,
                      // The employee's OWN reporting manager, or nobody: when the
                      // option does not carry one the field stays blank and the
                      // server applies the employee's record. Never a colleague
                      // picked because they share a department.
                      manager_id: managerForEmployee(emp),
                    }))
                  }}
                  placeholder="Select employee..."
                  options={filtersOptions.employees.map(e => ({ label: `${e.label} (${e.employee_no || 'No ID'})`, value: e.value }))}
                />
              )}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label className={FIELD_LABEL}>Exit type</label>
                <Select
                  value={newCase.exit_type}
                  onChange={(val) => setNewCase(prev => ({ ...prev, exit_type: val }))}
                  placeholder="Select type..."
                  options={filtersOptions?.exit_types ?? []}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className={FIELD_LABEL}>Reason</label>
                <Select
                  value={newCase.exit_reason}
                  onChange={(val) => setNewCase(prev => ({ ...prev, exit_reason: val }))}
                  placeholder="Select reason..."
                  options={filtersOptions?.reasons ?? []}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label className={FIELD_LABEL}>Notice date</label>
                <DatePicker
                  value={newCase.notice_date || undefined}
                  onChange={(value) => setNewCase(prev => ({ ...prev, notice_date: toIsoDate(value) }))}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className={FIELD_LABEL}>Last working day</label>
                <DatePicker
                  value={newCase.last_working_day || undefined}
                  onChange={(value) => {
                    setNewCase(prev => ({ ...prev, last_working_day: toIsoDate(value) }))
                    setLastDayTyped(true)
                    setCreateError(null)
                  }}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className={FIELD_LABEL}>Reporting manager (handover)</label>
              {filtersOptions && (
                <Select
                  value={newCase.manager_id}
                  onChange={(val) => setNewCase(prev => ({ ...prev, manager_id: val }))}
                  placeholder="The employee's own reporting manager"
                  options={[
                    { label: "The employee's own reporting manager", value: '' },
                    ...filtersOptions.employees.map(e => ({ label: e.label, value: e.value })),
                  ]}
                />
              )}
              <p className="text-[11px] text-muted-foreground">Leave this as it is to use the manager on the employee&apos;s record.</p>
            </div>

            <WorkLocationField
              label="Work location"
              notSetLabel="The employee's own centre"
              value={newCase.location}
              reference={orgReference}
              onChange={(location) => setNewCase(prev => ({ ...prev, location }))}
            />

            {createError && (
              <p role="alert" className="rounded-md border border-destructive/40 bg-card px-3 py-2 text-xs text-foreground">
                {createError}
              </p>
            )}

            <DialogFooter className="mt-4">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={submitting}>Register exit</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* 2. Extend Notice Date Dialog */}
      <Dialog open={extendOpen} onOpenChange={setExtendOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Extend the notice period</DialogTitle>
            <DialogDescription>Modify the last working day of the employee.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 mt-2">
            <div className="flex flex-col gap-1.5">
              <label className={FIELD_LABEL}>New last working day</label>
              <DatePicker
                value={extendDate || undefined}
                onChange={(value) => {
                  setExtendDate(toIsoDate(value))
                  setExtendError(null)
                }}
              />
            </div>
            {extendError && (
              <p role="alert" className="rounded-md border border-destructive/40 bg-card px-3 py-2 text-xs text-foreground">
                {extendError}
              </p>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setExtendOpen(false)}>Cancel</Button>
              <Button onClick={handleExtendNotice} disabled={!extendDate || submitting}>Save new date</Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* 3. Assign Handover Manager Dialog */}
      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reassign Handover Manager</DialogTitle>
            <DialogDescription>Specify the manager responsible for final signoffs.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4 mt-2">
            <div className="flex flex-col gap-1.5">
              <label className={FIELD_LABEL}>Handover lead</label>
              {filtersOptions && (
                <Select 
                  value={assigneeId}
                  onChange={(val) => setAssigneeId(val)}
                  placeholder="Select employee..."
                  options={filtersOptions.employees.map(e => ({ label: e.label, value: e.value }))}
                />
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setAssignOpen(false)}>Cancel</Button>
              <Button onClick={handleAssignHandover}>Reassign Manager</Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* 4. Withdraw this exit: the confirmation (D3). Nothing is deleted: the case stays in the list as Withdrawn and cannot be changed afterwards. */}
      <Dialog open={withdrawOpen} onOpenChange={setWithdrawOpen}>
        <DialogContent className="sm:max-w-md" onCloseAutoFocus={withdrawFocus.onCloseAutoFocus}>
          <DialogHeader>
            <DialogTitle>Withdraw this exit?</DialogTitle>
            <DialogDescription>
              The case stays in the list as Withdrawn. Nothing on it can be changed afterwards, and its clearance steps stay as they are.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="withdraw-note" className={FIELD_LABEL}>Note (optional)</label>
            <Textarea
              id="withdraw-note"
              value={withdrawNote}
              maxLength={WITHDRAW_NOTE_MAX}
              onChange={(e) => {
                setWithdrawNote(e.target.value)
                setWithdrawError(null)
              }}
              className="min-h-[80px] text-xs"
            />
            <p className="text-[11px] text-muted-foreground">{withdrawNote.length} of {WITHDRAW_NOTE_MAX} characters. The note is kept with the case.</p>
          </div>
          {withdrawError && (
            <p role="alert" className="rounded-md border border-destructive/40 bg-card px-3 py-2 text-xs text-foreground">
              {withdrawError}
            </p>
          )}
          <DialogFooter className="mt-4">
            <Button variant="outline" onClick={() => setWithdrawOpen(false)}>Cancel</Button>
            <Button variant="destructive" onClick={handleWithdrawCase} disabled={submitting}>Withdraw this exit</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(confirmation)} onOpenChange={(open) => !open && setConfirmation(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmation?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirmation?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" onClick={() => setConfirmation(null)}>Cancel</Button>
            <Button
              variant={confirmation?.destructive ? 'destructive' : 'default'}
              onClick={() => {
                const action = confirmation?.run
                // Closed before running, so a slow call cannot be confirmed twice.
                setConfirmation(null)
                if (action) void action()
              }}
            >
              {confirmation?.confirmLabel ?? 'Confirm'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 5. Upload Exit Document */}
      <Dialog
        open={uploadingDocId !== null}
        onOpenChange={(open) => {
          if (open) return
          setUploadingDocId(null)
          setUploadFile(null)
          setUploadError(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Upload Exit Document</DialogTitle>
            <DialogDescription>
              {activeCaseDetails?.documents?.find((d) => d.id === uploadingDocId)?.title ?? 'Exit document'}
              {' — '}PDF, Word or an image, up to 5 MB.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUploadDoc} className="flex flex-col gap-4 mt-2">
            <label
              className={cn(
                'flex cursor-pointer items-center gap-3 rounded-md border border-dashed px-4 py-6 transition-colors',
                uploadFile ? 'border-primary/50 bg-primary/5' : 'border-input hover:bg-muted/40',
              )}
            >
              <Upload className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="flex min-w-0 flex-col">
                <span className={cn('truncate text-sm', uploadFile ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
                  {uploadFile ? uploadFile.name : 'Choose a file'}
                </span>
                <span className="text-xs text-muted-foreground">
                  {uploadFile
                    ? `${(uploadFile.size / 1024).toFixed(0)} KB — click to replace`
                    : 'The document is only marked Submitted once the file is stored.'}
                </span>
              </span>
              <input
                type="file"
                className="sr-only"
                accept={ACCEPTED_DOC}
                onChange={(e) => {
                  setUploadFile(e.target.files?.[0] ?? null)
                  setUploadError(null)
                }}
              />
            </label>

            {uploadError && (
              <p className="rounded-md border border-destructive/40 bg-card px-3 py-2 text-xs text-foreground">
                {uploadError}
              </p>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setUploadingDocId(null)}>Cancel</Button>
              <Button type="submit" disabled={!uploadFile || uploading}>
                {uploading ? 'Uploading…' : 'Upload document'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* 6. Dynamic Filters Slide-Out Sheet */}
      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
        <SheetContent side="right" className="w-[90vw] sm:max-w-[340px] p-6 flex flex-col gap-6 border-l bg-background">
          <div className="flex items-center justify-between border-b pb-4">
            <h3 className="font-bold text-foreground text-sm">Refine Exit Cases</h3>
            <Button variant="ghost" size="icon" onClick={() => setFiltersOpen(false)} className="h-6 w-6">
              <X className="size-4" />
            </Button>
          </div>
          
          <div className="flex flex-col gap-5 flex-1">
            <div className="flex flex-col gap-1.5">
              <label className={FIELD_LABEL}>Department</label>
              {filtersOptions && (
                <Select 
                  value={departmentFilter}
                  onChange={(val) => setDepartmentFilter(val)}
                  placeholder="All Departments"
                  options={[{ label: 'All Departments', value: '' }, ...filtersOptions.departments]}
                />
              )}
            </div>
            
            <div className="flex flex-col gap-1.5">
              <label className={FIELD_LABEL}>Exit reason</label>
              {filtersOptions && (
                <Select 
                  value={reasonFilter}
                  onChange={(val) => setReasonFilter(val)}
                  placeholder="All Reasons"
                  options={[{ label: 'All Reasons', value: '' }, ...filtersOptions.reasons]}
                />
              )}
            </div>
            
            <div className="flex flex-col gap-1.5">
              <label className={FIELD_LABEL}>Exit type</label>
              <Select 
                value={exitTypeFilter}
                onChange={(val) => setExitTypeFilter(val)}
                placeholder="All Types"
                options={[{ label: 'All Types', value: '' }, ...(filtersOptions?.exit_types ?? [])]}
              />
            </div>
          </div>
          
          <div className="pt-4 border-t flex justify-end gap-2">
            <Button 
              variant="outline" 
              size="sm" 
              onClick={() => {
                setDepartmentFilter('')
                setReasonFilter('')
                setExitTypeFilter('')
                setFiltersOpen(false)
              }}
            >
              Reset
            </Button>
            <Button size="sm" onClick={() => setFiltersOpen(false)}>Apply</Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
