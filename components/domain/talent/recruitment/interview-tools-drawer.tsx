'use client'

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Plus, X, Users, CalendarDays, Trash2, Pencil } from 'lucide-react'
import { DashboardFilters } from '@/components/shared/dashboard/dashboard-filters'
import { countActive, selectField } from '@/lib/talent/filter-state'
import { recruitmentService } from '@/services/talent'
import type { FeedbackApi, FeedbackPayload, InterviewerApi, InterviewPanelApi } from '@/types/recruitment'
import type { Candidate, JobOpening } from './recruitment-data'
import { isCancelledInterview } from './recruitment-format'
import { FeedbackSubmitPanel, ScorecardsInLine, type FeedbackWorld } from '../interviews/feedback-submit-panel'

/** A visible label over a control. A placeholder is not one: it disappears as soon as someone types. */
function Field({ id, label, className, children }: { id: string; label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={`space-y-1.5 ${className ?? ''}`}>
      <Label htmlFor={id} className="text-xs font-medium text-muted-foreground">{label}</Label>
      {children}
    </div>
  )
}

/** A score is a whole number from 1 to 10; anything else is refused before it is sent. */
export function validScore(value: string | undefined) {
  const score = Number(value)
  return value !== undefined && value.trim() !== '' && Number.isInteger(score) && score >= 1 && score <= 10
}

interface Props {
  open: boolean
  mode: 'panels' | 'feedback' | 'decision'
  interviewId?: string | null
  candidates: Candidate[]
  jobs: JobOpening[]
  onClose: () => void
  onSaved: () => Promise<void> | void
}

export function InterviewToolsDrawer({ open, mode, interviewId, candidates, jobs, onClose, onSaved }: Props) {
  const [panelTab, setPanelTab] = useState<'create' | 'view'>('create')
  const [feedbackTab, setFeedbackTab] = useState<'submit' | 'view'>('submit')
  // Wave 2: the "Submit Feedback" tab draws the shared scorecard form on a server that keeps scorecards, and the form it always had on one that does not. The panel says which; until it does, the old form is assumed.
  const [legacyShown, setLegacyShown] = useState(true)
  const onWorld = useCallback((world: FeedbackWorld) => setLegacyShown(world !== 'scorecards'), [])
  const [panels, setPanels] = useState<InterviewPanelApi[]>([])
  const [interviewers, setInterviewers] = useState<InterviewerApi[]>([])
  // The people the hiring team lets onto a panel (Administration > Hiring team) are listed first under their own heading; everybody else follows, in the order the server sent.
  const orderedInterviewers = useMemo(() => [...interviewers.filter((person) => person.hiring_team), ...interviewers.filter((person) => !person.hiring_team)], [interviewers])
  const hiringTeamCount = useMemo(() => interviewers.filter((person) => person.hiring_team).length, [interviewers])
  const [editingPanelId, setEditingPanelId] = useState<string | null>(null)
  const [feedbackRows, setFeedbackRows] = useState<FeedbackApi[]>([])
  const [editingFeedbackId, setEditingFeedbackId] = useState<string | null>(null)
  const [feedbackSearch, setFeedbackSearch] = useState('')
  const [feedbackStatus, setFeedbackStatus] = useState('')
  const [expandedFeedbackId, setExpandedFeedbackId] = useState<string | null>(null)
  const [deletingFeedbackId, setDeletingFeedbackId] = useState<string | null>(null)
  const [panelSearch, setPanelSearch] = useState('')
  const [panelStatus, setPanelStatus] = useState('')
  const [selectedPositionIds, setSelectedPositionIds] = useState<string[]>([])
  const [selectedInterviewerIds, setSelectedInterviewerIds] = useState<string[]>([])
  const [expandedPanelId, setExpandedPanelId] = useState<string | null>(null)
  const [deletingPanelId, setDeletingPanelId] = useState<string | null>(null)
  const [values, setValues] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [loadingPanels, setLoadingPanels] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (key: string, value: string) => setValues((current) => ({ ...current, [key]: value }))

  useEffect(() => {
    if (!open) return
    queueMicrotask(() => {
      setLoadingPanels(true)
      void Promise.all([recruitmentService.getPanels(), recruitmentService.getInterviewers(), recruitmentService.getFeedback()]).then(([panelRows, interviewerRows, feedback]) => {
        setPanels(panelRows)
        setInterviewers(interviewerRows)
        setFeedbackRows(feedback)
      }).catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : 'Unable to load interview panels.')
      }).finally(() => setLoadingPanels(false))
    })
  }, [open])

  async function submit() {
    setSaving(true)
    setError(null)
    try {
      if (mode === 'panels') {
        if (!values.panel_name?.trim()) throw new Error('Panel name is required.')
        const payload: Omit<InterviewPanelApi, 'id'> = {
          panel_name: values.panel_name,
          target_positions: selectedPositionIds.join(','),
          description: values.description || null,
          available_interviewers: selectedInterviewerIds,
          status: (values.panel_status || 'available') as InterviewPanelApi['status'],
        }
        if (editingPanelId) await recruitmentService.updatePanel(editingPanelId, payload)
        else await recruitmentService.createPanel(payload)
        setPanels(await recruitmentService.getPanels())
        setEditingPanelId(null)
        setSelectedPositionIds([])
        setSelectedInterviewerIds([])
        setPanelTab('view')
      } else if (mode === 'feedback') {
        // Required before anything is sent: an empty form used to post NaN scores and blank ids and be told off by the server in its own words.
        const missing = [
          ['Candidate', values.candidate_id],
          ['Job', values.job_id],
          ['Interview panel', values.panel_id],
          ['Recommendation', values.recommendation],
        ].filter(([, value]) => !value).map(([label]) => label)
        if (missing.length) throw new Error(`Please select: ${missing.join(', ')}.`)
        if (!validScore(values.technical_score) || !validScore(values.communication_score)) {
          throw new Error('Scores must be whole numbers from 1 to 10.')
        }
        const payload: FeedbackPayload = {
          job_id: values.job_id,
          candidate_id: values.candidate_id,
          panel_id: values.panel_id,
          evaluation_criteria: [
            { name: 'Technical competency', score: Number(values.technical_score) },
            { name: 'Communication', score: Number(values.communication_score) },
          ],
          recommendation: values.recommendation,
          key_strengths: values.key_strengths,
          areas_of_concern: values.areas_of_concern,
          additional_comments: values.comments,
          status: 'submitted',
        }
        if (editingFeedbackId) await recruitmentService.updateFeedback(editingFeedbackId, payload)
        else await recruitmentService.createFeedback(payload)
        setEditingFeedbackId(null)
        setFeedbackRows(await recruitmentService.getFeedback())
        setFeedbackTab('view')
        await onSaved()
      } else {
        if (!interviewId || !['hired', 'rejected'].includes(values.decision)) {
          throw new Error('Select a hiring decision.')
        }
        await recruitmentService.recordDecision(interviewId, values.decision as 'hired' | 'rejected', values.notes)
        await onSaved()
        onClose()
      }
      setValues({})
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The operation could not be completed.')
    } finally {
      setSaving(false)
    }
  }

  function parseIds(value: InterviewPanelApi['available_interviewers']) {
    if (Array.isArray(value)) return value.map(String)
    if (!value) return []
    try {
      const parsed = JSON.parse(value) as unknown
      if (Array.isArray(parsed)) return parsed.map(String)
    } catch {
      // The backend also accepts comma-separated strings.
    }
    return value.split(',').map((item) => item.trim()).filter(Boolean)
  }

  const visiblePanels = panels.filter((panel) => {
    const term = panelSearch.trim().toLowerCase()
    const matchesSearch = !term || `${panel.panel_name} ${panel.description ?? ''}`.toLowerCase().includes(term)
    const matchesStatus = !panelStatus || panel.status === panelStatus
    return matchesSearch && matchesStatus
  })

  const visibleFeedback = feedbackRows.filter((row) => {
    const term = feedbackSearch.trim().toLowerCase()
    const matchesSearch = !term || `${feedbackCandidate(row)} ${feedbackJob(row)} ${feedbackPanel(row)} ${row.recommendation ?? ''}`.toLowerCase().includes(term)
    /*
     * `?? 'draft'` so this agrees with the badge.
     *
     * The badge rendered `row.status ?? 'submitted'` while this compared the
     * raw column, so a null-status row DISPLAYED as Submitted and then
     * vanished when you filtered for Submitted. Corrected towards 'draft'
     * rather than 'submitted', because 'draft' is what the server actually
     * defaults to (feedbackController:175, and the column default).
     */
    const status = row.status ?? 'draft'

    return matchesSearch && (!feedbackStatus || status === feedbackStatus)
  })

  // A person or a job that cannot be named shows as a dash: the raw id was shown here, which reads like a name that failed to load.
  const interviewerName = (id: string) => {
    const interviewer = interviewers.find((item) => String(item.id) === id)
    return interviewer?.name ?? ([interviewer?.first_name, interviewer?.last_name].filter(Boolean).join(' ') || '—')
  }

  const positionName = (id: string) => jobs.find((job) => job.id === id)?.title ?? '—'
  const feedbackCandidate = (row: FeedbackApi) => row.candidate_name ?? candidates.find((item) => item.id === String(row.candidate_id))?.name ?? '—'
  const feedbackJob = (row: FeedbackApi) => row.job_title ?? positionName(String(row.job_id))
  const feedbackPanel = (row: FeedbackApi) => row.panel_name ?? panels.find((panel) => String(panel.id) === String(row.panel_id))?.panel_name ?? '—'

  function closeDrawer() {
    setValues({})
    setEditingPanelId(null)
    setEditingFeedbackId(null)
    setFeedbackTab('submit')
    setExpandedFeedbackId(null)
    setDeletingFeedbackId(null)
    setSelectedPositionIds([])
    setSelectedInterviewerIds([])
    setExpandedPanelId(null)
    setDeletingPanelId(null)
    setPanelTab('create')
    setError(null)
    onClose()
  }

  return (
    <Sheet open={open} onOpenChange={(next) => !next && closeDrawer()}>
      <SheetContent side="right" className="flex h-full w-full flex-col overflow-hidden p-0 sm:max-w-2xl">
        <SheetHeader className="border-b p-6 pr-12">
          <SheetTitle>{mode === 'panels' ? 'Interview panels' : mode === 'feedback' ? 'Submit interview feedback' : 'Record hiring decision'}</SheetTitle>
          <SheetDescription>{mode === 'panels' ? 'Create and manage the panels available for interview scheduling.' : mode === 'feedback' ? (legacyShown || feedbackTab === 'view' ? 'Scores must be between 1 and 10.' : 'Rate what you saw in the interview and give your recommendation.') : 'Record the manager decision and supporting notes.'}</SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto p-6">

        {mode === 'panels' ? (
          <div className="space-y-6">
            <div className="grid grid-cols-2 rounded-lg bg-muted p-1" role="tablist" aria-label="Interview panel sections">
              <button type="button" role="tab" aria-selected={panelTab === 'create'} onClick={() => setPanelTab('create')} className={`rounded-md px-3 py-2 text-sm font-semibold transition-colors ${panelTab === 'create' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
                Create Panel
              </button>
              <button type="button" role="tab" aria-selected={panelTab === 'view'} onClick={() => setPanelTab('view')} className={`rounded-md px-3 py-2 text-sm font-semibold transition-colors ${panelTab === 'view' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
                View Panels
              </button>
            </div>
            {loadingPanels && <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">Loading interview panels…</div>}
            {panelTab === 'create' && <div className="rounded-xl border bg-muted/20 p-4">
              <h3 className="mb-4 text-sm font-semibold">{editingPanelId ? 'Edit interview panel' : 'Create interview panel'}</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="ip-name" label="Panel name">
                  <Input id="ip-name" placeholder="e.g. Senior Engineering Panel" value={values.panel_name ?? ''} onChange={(event) => set('panel_name', event.target.value)} />
                </Field>
                <Field id="ip-status" label="Status">
                  <Select id="ip-status" value={values.panel_status ?? 'available'} onChange={(value) => set('panel_status', value)} options={[
                    { label: 'Available', value: 'available' },
                    { label: 'Active', value: 'active' },
                    { label: 'Assigned', value: 'assigned' },
                    { label: 'Inactive', value: 'inactive' },
                  ]} />
                </Field>
                <Field id="ip-description" label="Description" className="sm:col-span-2">
                  <Textarea id="ip-description" placeholder="What this panel is for and what its members know" value={values.description ?? ''} onChange={(event) => set('description', event.target.value)} />
                </Field>
              </div>

              <div className="mt-5 grid gap-5 lg:grid-cols-2">
                <div>
                  <p className="mb-2 text-sm font-semibold">Target positions</p>
                  <div className="max-h-48 space-y-2 overflow-y-auto rounded-lg border bg-card p-2">
                    {jobs.map((job) => {
                      const selected = selectedPositionIds.includes(job.id)
                      return (
                        <button key={job.id} type="button" onClick={() => setSelectedPositionIds((current) => selected ? current.filter((id) => id !== job.id) : [...current, job.id])} className="flex w-full items-center justify-between rounded-md p-2 text-left text-sm hover:bg-muted">
                          <span>{job.title}</span>
                          {selected ? <X className="size-4 text-primary" /> : <Plus className="size-4 text-muted-foreground" />}
                        </button>
                      )
                    })}
                    {!jobs.length && <p className="p-2 text-xs text-muted-foreground">No job positions available.</p>}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {selectedPositionIds.map((id) => <Badge key={id} variant="secondary">{positionName(id)}</Badge>)}
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-sm font-semibold">Panel members</p>
                  <div className="max-h-48 space-y-2 overflow-y-auto rounded-lg border bg-card p-2">
                    {orderedInterviewers.map((interviewer, position) => {
                      const id = String(interviewer.id)
                      const selected = selectedInterviewerIds.includes(id)
                      return (
                        <Fragment key={id}>
                        {hiringTeamCount > 0 && position === 0 && <p className="px-2 pt-1 text-xs font-medium text-muted-foreground">Hiring team</p>}
                        {hiringTeamCount > 0 && position === hiringTeamCount && <p className="px-2 pt-2 text-xs font-medium text-muted-foreground">Everyone else</p>}
                        <button type="button" onClick={() => setSelectedInterviewerIds((current) => selected ? current.filter((item) => item !== id) : [...current, id])} className="flex w-full items-start justify-between rounded-md p-2 text-left hover:bg-muted">
                          <span>
                            <span className="block text-sm font-medium">{interviewerName(id)}</span>
                            <span className="block text-xs text-muted-foreground">{Array.from(new Set([interviewer.hiring_team?.role, interviewer.job_role ?? interviewer.jobrole].filter(Boolean))).join(' · ') || 'Interviewer'}</span>
                            {!!interviewer.skills?.length && <span className="mt-1 block text-[11px] text-muted-foreground">{interviewer.skills.slice(0, 3).join(', ')}</span>}
                          </span>
                          {selected ? <X className="mt-1 size-4 text-primary" /> : <Plus className="mt-1 size-4 text-muted-foreground" />}
                        </button>
                        </Fragment>
                      )
                    })}
                    {!interviewers.length && <p className="p-2 text-xs text-muted-foreground">No interviewers available.</p>}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {selectedInterviewerIds.map((id) => <Badge key={id} variant="secondary">{interviewerName(id)}</Badge>)}
                  </div>
                </div>
              </div>
            </div>}

            {panelTab === 'view' && <div className="space-y-6">
            {/* The one filter row, inside a drawer: the search and the dropdown only. "More filters" opens a popover, and a popover inside a drawer fights the drawer's focus trap. */}
            <DashboardFilters
              ariaLabel="Panel filters"
              search={{ value: panelSearch, onSearch: setPanelSearch, placeholder: 'Search panels...', label: 'Search panels' }}
              fields={[selectField({
                key: 'status',
                label: 'Status',
                value: panelStatus,
                options: [{ label: 'Available', value: 'available' }, { label: 'Active', value: 'active' }, { label: 'Assigned', value: 'assigned' }, { label: 'Inactive', value: 'inactive' }],
                onChange: setPanelStatus,
              })]}
              canReset={(panelSearch ? 1 : 0) + countActive([panelStatus]) > 0}
              onReset={() => { setPanelSearch(''); setPanelStatus('') }}
            />

            <div className="space-y-3">
              {visiblePanels.map((panel) => {
                const memberIds = parseIds(panel.available_interviewers)
                const positionIds = (panel.target_positions ?? '').split(',').map((item) => item.trim()).filter(Boolean)
                const expanded = expandedPanelId === String(panel.id)
                // A cancelled interview is not on the panel's calendar any more (finish run D2): it counts as neither upcoming nor one of the panel's interviews.
                const schedules = (panel.schedules ?? []).filter((schedule) => !isCancelledInterview(schedule.status))
                const upcoming = schedules.filter((schedule) => schedule.interview_date && new Date(schedule.interview_date) >= new Date()).length
                return (
                  <div key={String(panel.id)} className="rounded-xl border bg-card p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold">{panel.panel_name}</p>
                        <div className="mt-1 flex gap-1"><Badge variant="secondary">{panel.status}</Badge><Badge variant="outline">{memberIds.length} members</Badge></div>
                      </div>
                      <div className="flex gap-1">
                        <Button size="icon" variant="ghost" aria-label={`Edit panel ${panel.panel_name}`} onClick={() => {
                          setEditingPanelId(String(panel.id))
                          setSelectedPositionIds(positionIds)
                          setSelectedInterviewerIds(memberIds)
                          setValues({ panel_name: panel.panel_name, description: panel.description ?? '', panel_status: panel.status })
                          setPanelTab('create')
                        }}><Pencil className="size-4" /></Button>
                        <Button size="icon" variant="ghost" aria-label={`Delete panel ${panel.panel_name}`} onClick={() => setDeletingPanelId(String(panel.id))}><Trash2 className="size-4 text-destructive" /></Button>
                      </div>
                    </div>
                    <p className="mt-3 text-sm text-muted-foreground">{panel.description || 'No description provided.'}</p>
                    <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg bg-muted/40 p-3 text-center">
                      <div><p className="text-lg font-bold text-primary">{upcoming}</p><p className="text-xs text-muted-foreground">Upcoming</p></div>
                      <div><p className="text-lg font-bold text-primary">{schedules.length}</p><p className="text-xs text-muted-foreground">Total</p></div>
                    </div>
                    <Button className="mt-3 w-full" variant="outline" onClick={() => setExpandedPanelId(expanded ? null : String(panel.id))}>{expanded ? 'Hide details' : 'View details'}</Button>
                    {expanded && (
                      <div className="mt-4 grid gap-4 border-t pt-4 sm:grid-cols-2">
                        <div><p className="mb-2 flex items-center gap-2 text-xs font-medium text-muted-foreground"><Users className="size-3.5" />Members</p><div className="flex flex-wrap gap-1">{memberIds.map((id) => <Badge key={id} variant="outline">{interviewerName(id)}</Badge>)}{!memberIds.length && <span className="text-xs text-muted-foreground">None assigned</span>}</div></div>
                        <div><p className="mb-2 flex items-center gap-2 text-xs font-medium text-muted-foreground"><CalendarDays className="size-3.5" />Positions</p><div className="flex flex-wrap gap-1">{positionIds.map((id) => <Badge key={id} variant="outline">{positionName(id)}</Badge>)}{!positionIds.length && <span className="text-xs text-muted-foreground">No positions</span>}</div></div>
                      </div>
                    )}
                  </div>
                )
              })}
              {!visiblePanels.length && <div className="py-10 text-center"><Users className="mx-auto size-10 text-muted-foreground/40" /><p className="mt-3 text-sm font-medium">No panels found</p><p className="text-xs text-muted-foreground">Adjust the search or create the first panel.</p></div>}
            </div>

            {deletingPanelId && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4">
                <p className="text-sm font-semibold">Delete this interview panel?</p>
                <p className="mt-1 text-xs text-muted-foreground">This action removes the panel from future scheduling.</p>
                <div className="mt-3 flex justify-end gap-2"><Button variant="outline" onClick={() => setDeletingPanelId(null)}>Cancel</Button><Button variant="destructive" onClick={() => void recruitmentService.deletePanel(deletingPanelId).then(async () => { setPanels(await recruitmentService.getPanels()); setDeletingPanelId(null) }).catch((cause: unknown) => { setDeletingPanelId(null); setError(cause instanceof Error ? cause.message : 'The panel could not be deleted.') })}>Delete panel</Button></div>
              </div>
            )}
            </div>}
          </div>
        ) : mode === 'feedback' ? (
          <div className="space-y-6">
          <div className="grid grid-cols-2 rounded-lg bg-muted p-1" role="tablist" aria-label="Interview feedback sections">
            <button type="button" role="tab" aria-selected={feedbackTab === 'submit'} onClick={() => setFeedbackTab('submit')} className={`rounded-md px-3 py-2 text-sm font-semibold transition-colors ${feedbackTab === 'submit' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
              Submit Feedback
            </button>
            <button type="button" role="tab" aria-selected={feedbackTab === 'view'} onClick={() => setFeedbackTab('view')} className={`rounded-md px-3 py-2 text-sm font-semibold transition-colors ${feedbackTab === 'view' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
              View Feedback
            </button>
          </div>
          {feedbackTab === 'submit' && <FeedbackSubmitPanel interviewId={interviewId ?? null} onWorld={onWorld} onSaved={onSaved} legacy={<div className="grid gap-4 sm:grid-cols-2">
            <Field id="fb-candidate" label="Candidate">
              <Select id="fb-candidate" value={values.candidate_id ?? ''} onChange={(value) => set('candidate_id', value)} options={[
                { label: 'Select candidate', value: '' }, ...candidates.map((candidate) => ({ label: candidate.name, value: candidate.id })),
              ]} />
            </Field>
            <Field id="fb-job" label="Job">
              <Select id="fb-job" value={values.job_id ?? ''} onChange={(value) => set('job_id', value)} options={[
                { label: 'Select job', value: '' }, ...jobs.map((job) => ({ label: job.title, value: job.id })),
              ]} />
            </Field>
            <Field id="fb-panel" label="Interview panel">
              <Select id="fb-panel" value={values.panel_id ?? ''} onChange={(value) => set('panel_id', value)} options={[
                { label: 'Select panel', value: '' }, ...panels.map((panel) => ({ label: panel.panel_name, value: String(panel.id) })),
              ]} />
            </Field>
            <Field id="fb-recommendation" label="Recommendation">
              <Select id="fb-recommendation" value={values.recommendation ?? ''} onChange={(value) => set('recommendation', value)} options={[
                { label: 'Select recommendation', value: '' }, { label: 'Hire', value: 'hire' },
                { label: 'Maybe', value: 'maybe' }, { label: 'No Hire', value: 'no-hire' },
              ]} />
            </Field>
            <Field id="fb-technical" label="Technical score (1–10)">
              <Input id="fb-technical" type="number" inputMode="numeric" step={1} min={1} max={10} value={values.technical_score ?? ''} onChange={(event) => set('technical_score', event.target.value)} />
            </Field>
            <Field id="fb-communication" label="Communication score (1–10)">
              <Input id="fb-communication" type="number" inputMode="numeric" step={1} min={1} max={10} value={values.communication_score ?? ''} onChange={(event) => set('communication_score', event.target.value)} />
            </Field>
            <Field id="fb-strengths" label="Key strengths (optional)">
              <Textarea id="fb-strengths" value={values.key_strengths ?? ''} onChange={(event) => set('key_strengths', event.target.value)} />
            </Field>
            <Field id="fb-concerns" label="Areas of concern (optional)">
              <Textarea id="fb-concerns" value={values.areas_of_concern ?? ''} onChange={(event) => set('areas_of_concern', event.target.value)} />
            </Field>
            <Field id="fb-comments" label="Additional comments (optional)" className="sm:col-span-2">
              <Textarea id="fb-comments" value={values.comments ?? ''} onChange={(event) => set('comments', event.target.value)} />
            </Field>
          </div>} />}
          {feedbackTab === 'view' && (
            <div className="space-y-4">
              {/* The one filter row, inside a drawer: the search and the dropdown only (no "More filters": a popover inside a drawer fights the drawer's focus trap). */}
              <DashboardFilters
                ariaLabel="Feedback filters"
                search={{ value: feedbackSearch, onSearch: setFeedbackSearch, placeholder: 'Search feedback...', label: 'Search feedback' }}
                fields={[selectField({
                  key: 'status',
                  label: 'Status',
                  value: feedbackStatus,
                  options: [
                    { label: 'Submitted', value: 'submitted' },
                    { label: 'Approved', value: 'approved' }, { label: 'Draft', value: 'draft' },
                    { label: 'Rejected', value: 'rejected' },
                    /*
                     * 'Hired' is here because it is the MAJORITY of the data.
                     * talent_evaluation_form.status is
                     * enum('draft','submitted','approved','rejected','Hired') and
                     * 'Hired' holds 69 of 124 rows on the app database, 70 of 124
                     * on live - measured. It was absent from this list, from the TS
                     * union and from both validation rules, so the most common
                     * outcome was the one value that could not be filtered to.
                     */
                    { label: 'Hired', value: 'Hired' },
                  ],
                  onChange: setFeedbackStatus,
                })]}
                canReset={(feedbackSearch ? 1 : 0) + countActive([feedbackStatus]) > 0}
                onReset={() => { setFeedbackSearch(''); setFeedbackStatus('') }}
              />
              {visibleFeedback.map((row) => {
                const rowId = String(row.id)
                const expanded = expandedFeedbackId === rowId
                return <div key={rowId} className="rounded-xl border bg-card p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold">{feedbackCandidate(row)}</p>
                      <p className="text-xs text-muted-foreground">{feedbackJob(row)} · {feedbackPanel(row)}</p>
                      <div className="mt-2 flex gap-1"><Badge variant="secondary">{row.status ?? 'draft'}</Badge>{row.recommendation && <Badge variant="outline">{row.recommendation}</Badge>}</div>
                    </div>
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" aria-label="Edit feedback" onClick={() => {
                  setEditingFeedbackId(String(row.id))
                  setValues({
                    candidate_id: String(row.candidate_id),
                    job_id: String(row.job_id),
                    panel_id: String(row.panel_id),
                    recommendation: row.recommendation ?? '',
                    technical_score: String(row.evaluation_criteria?.[0]?.score ?? ''),
                    communication_score: String(row.evaluation_criteria?.[1]?.score ?? ''),
                    key_strengths: row.key_strengths ?? '',
                    areas_of_concern: row.areas_of_concern ?? '',
                    comments: row.additional_comments ?? '',
                  })
                        setFeedbackTab('submit')
                      }}><Pencil className="size-4" /></Button>
                      <Button size="icon" variant="ghost" aria-label="Delete feedback" onClick={() => setDeletingFeedbackId(rowId)}><Trash2 className="size-4 text-destructive" /></Button>
                    </div>
                  </div>
                  <Button className="mt-3 w-full" variant="outline" onClick={() => setExpandedFeedbackId(expanded ? null : rowId)}>{expanded ? 'Hide details' : 'View details'}</Button>
                  {expanded && <div className="mt-4 space-y-3 border-t pt-4 text-sm">
                    <div className="grid grid-cols-2 gap-3">{row.evaluation_criteria.map((criterion) => <div key={criterion.name} className="rounded-lg bg-muted/40 p-3"><p className="text-xs text-muted-foreground">{criterion.name}</p><p className="text-lg font-bold text-primary">{criterion.score}/10</p></div>)}</div>
                    <div><p className="text-xs font-medium text-muted-foreground">Key strengths</p><p className="mt-1">{row.key_strengths || 'Not provided'}</p></div>
                    <div><p className="text-xs font-medium text-muted-foreground">Areas of concern</p><p className="mt-1">{row.areas_of_concern || 'Not provided'}</p></div>
                    <div><p className="text-xs font-medium text-muted-foreground">Comments</p><p className="mt-1">{row.additional_comments || 'Not provided'}</p></div>
                  </div>}
                </div>
              })}
              {!visibleFeedback.length && <div className="py-10 text-center"><Users className="mx-auto size-10 text-muted-foreground/40" /><p className="mt-3 text-sm font-medium">No feedback found</p><p className="text-xs text-muted-foreground">Adjust the search or submit the first feedback.</p></div>}
              {deletingFeedbackId && <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4">
                <p className="text-sm font-semibold">Delete this interview feedback?</p>
                <p className="mt-1 text-xs text-muted-foreground">This action permanently removes the submitted feedback.</p>
                <div className="mt-3 flex justify-end gap-2"><Button variant="outline" onClick={() => setDeletingFeedbackId(null)}>Cancel</Button><Button variant="destructive" onClick={() => void recruitmentService.deleteFeedback(deletingFeedbackId).then(async () => { setFeedbackRows(await recruitmentService.getFeedback()); setDeletingFeedbackId(null) }).catch((cause: unknown) => { setDeletingFeedbackId(null); setError(cause instanceof Error ? cause.message : 'The feedback could not be deleted.') })}>Delete feedback</Button></div>
              </div>}
            </div>
          )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* wave 2: how many scorecards are in. A soft line, never a block: the decision is recorded either way. */}
            {interviewId ? <ScorecardsInLine interviewId={interviewId} /> : null}
            <Field id="dc-decision" label="Decision">
              <Select id="dc-decision" value={values.decision ?? ''} onChange={(value) => set('decision', value)} options={[
                { label: 'Select decision', value: '' },
                { label: 'Hire candidate', value: 'hired' },
                { label: 'Reject candidate', value: 'rejected' },
              ]} />
            </Field>
            <Field id="dc-notes" label="Manager notes (optional)">
              <Textarea id="dc-notes" value={values.notes ?? ''} onChange={(event) => set('notes', event.target.value)} />
            </Field>
          </div>
        )}

        {error && <p className="mt-4 text-sm font-medium text-destructive">{error}</p>}
        </div>
        <SheetFooter className={`border-t p-6 ${(mode === 'panels' && panelTab === 'view') || (mode === 'feedback' && (feedbackTab === 'view' || !legacyShown)) ? '[&>button:last-child]:hidden' : ''}`}>
          <Button variant="outline" onClick={closeDrawer}>Close</Button>
          <Button disabled={saving} onClick={() => void submit()}>{saving ? 'Saving…' : mode === 'panels' ? editingPanelId ? 'Update panel' : 'Create panel' : mode === 'feedback' ? editingFeedbackId ? 'Update feedback' : 'Submit feedback' : 'Save decision'}</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
