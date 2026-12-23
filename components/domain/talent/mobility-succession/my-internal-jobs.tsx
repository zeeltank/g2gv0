'use client'

/**
 * Talent Management -> Mobility & Succession, as an employee sees it: "Internal jobs".
 *
 * An employee does not run mobility, they use it. This screen is the three things they can do with it:
 *
 *   Open jobs         the internal jobs they may apply for, with a search and a department choice, a panel for one job, and an Apply that is one click, an
 *                     optional note and a confirm. The applicant is the signed-in person: nothing here asks who is applying.
 *   My applications   the applications they have made, with where each one stands.
 *   My career moves   their own transfers and promotions, read only.
 *
 * There is no Transfers, Promotions, Succession, Talent pools, Create new, Approvals or Export here: those belong to the management centre, which an employee
 * is not given (components/domain/talent/mobility-succession/mobility-center.tsx decides, from the role). Withdrawing an application is not offered either: the
 * server lets only HR change an application, so the screen says to ask HR rather than show a button that would be refused.
 *
 * Every word on a row is something the server sent. The job's current incumbent and its application count are sent too, and are deliberately not drawn.
 */

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { useApplyToJob, useMyApplications, useMyCareerMoves, useMyOpenJobs, type MyCareerMove } from '@/hooks/use-my-mobility'
import { useReturnFocus } from '@/hooks/use-return-focus'
import type { MyLoad } from '@/hooks/use-my-load'
import { applicationWords, formatDay, moveStatusWords, todayIso, dayOf } from '@/lib/talent/my-format'
import type { MobilityApplication, MobilityJob } from '@/services/talent/mobility'
import { MyBadge, MyEmpty, MyFacts, MySection, MyState, MyTabPanel, MyTabs } from '../my-parts'

type TabId = 'jobs' | 'applications' | 'moves'

const ALL_DEPARTMENTS = '__all__'
const PREFIX = 'my-internal-jobs'

/** "Finance · Surat · Grade 4": the parts a row has, in order, with nothing drawn for the ones it has not. */
function joinParts(...parts: Array<string | null | undefined>): string {
  return parts.map((part) => String(part ?? '').trim()).filter((part) => part !== '').join(' · ')
}

/** True once the day after a job's closing date has begun. A job with no closing date never closes by date. */
function closedByDate(job: MobilityJob, today: string): boolean {
  const deadline = dayOf(job.deadline)
  return deadline !== null && deadline < today
}

export function MyInternalJobs() {
  const jobs = useMyOpenJobs()
  const applications = useMyApplications()
  const moves = useMyCareerMoves()

  const [tab, setTab] = React.useState<TabId>('jobs')
  /** Jobs applied for during this visit: shown as applied at once, before the list of applications has been read again. */
  const [sent, setSent] = React.useState<ReadonlySet<number>>(new Set())

  const applicationFor = React.useMemo(() => {
    const byJob = new Map<number, MobilityApplication>()
    for (const application of applications.data ?? []) byJob.set(Number(application.job_posting_id), application)
    return byJob
  }, [applications.data])

  const markSent = React.useCallback(
    (jobId: number) => {
      setSent((current) => new Set(current).add(jobId))
      applications.retry()
    },
    [applications],
  )

  return (
    <div className="flex flex-col gap-4 pb-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold text-foreground">Internal jobs</h1>
        <p className="max-w-prose text-sm text-muted-foreground">
          Jobs open to people who already work here. Apply in one click, and follow your applications and moves from this page.
        </p>
      </header>

      <MyTabs
        label="Internal jobs sections"
        prefix={PREFIX}
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'jobs', label: 'Open jobs', count: jobs.data ? jobs.data.length : null },
          { id: 'applications', label: 'My applications', count: applications.data ? applications.data.length : null },
          { id: 'moves', label: 'My career moves', count: moves.data ? moves.data.length : null },
        ]}
      />

      <MyTabPanel prefix={PREFIX} id={tab}>
        {tab === 'jobs' && (
          <OpenJobs
            jobs={jobs}
            applicationsLoading={applications.loading}
            applicationFor={applicationFor}
            sent={sent}
            onSent={markSent}
            onSeeApplications={() => setTab('applications')}
          />
        )}
        {tab === 'applications' && <Applications load={applications} onSeeJobs={() => setTab('jobs')} />}
        {tab === 'moves' && <CareerMoves load={moves} />}
      </MyTabPanel>
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * Open jobs
 * ------------------------------------------------------------------ */

function OpenJobs({
  jobs,
  applicationsLoading,
  applicationFor,
  sent,
  onSent,
  onSeeApplications,
}: {
  jobs: MyLoad<MobilityJob[]>
  applicationsLoading: boolean
  applicationFor: ReadonlyMap<number, MobilityApplication>
  sent: ReadonlySet<number>
  onSent: (jobId: number) => void
  onSeeApplications: () => void
}) {
  const searchId = React.useId()
  const [search, setSearch] = React.useState('')
  const [department, setDepartment] = React.useState(ALL_DEPARTMENTS)
  const [openJobId, setOpenJobId] = React.useState<number | null>(null)
  const sheetFocus = useReturnFocus()

  const all = React.useMemo(() => jobs.data ?? [], [jobs.data])
  const departments = React.useMemo(
    () => Array.from(new Set(all.map((job) => (job.department ?? '').trim()).filter((name) => name !== ''))).sort((a, b) => a.localeCompare(b)),
    [all],
  )

  const query = search.trim().toLowerCase()
  const visible = all.filter((job) => {
    if (department !== ALL_DEPARTMENTS && (job.department ?? '').trim() !== department) return false
    if (query === '') return true
    return [job.title, job.department, job.location, job.grade, job.job_id].some((text) => String(text ?? '').toLowerCase().includes(query))
  })
  const filtered = query !== '' || department !== ALL_DEPARTMENTS
  const opened = openJobId === null ? null : all.find((job) => job.id === openJobId) ?? null

  const clear = () => {
    setSearch('')
    setDepartment(ALL_DEPARTMENTS)
  }

  return (
    <>
      <MyState what="the open jobs" load={jobs} rows={4}>
        {all.length === 0 ? (
          <MyEmpty title="No internal jobs are open right now">
            When HR opens a job to people who already work here, it appears on this page.
          </MyEmpty>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex min-w-[14rem] flex-1 flex-col gap-1.5">
                <Label htmlFor={searchId}>Search jobs</Label>
                <Input
                  id={searchId}
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Title, department or place"
                  autoComplete="off"
                />
              </div>
              <div className="flex w-full flex-col gap-1.5 sm:w-60">
                <span className="text-sm font-medium text-foreground">Department</span>
                <Select
                  aria-label="Department"
                  value={department}
                  onChange={setDepartment}
                  options={[{ value: ALL_DEPARTMENTS, label: 'All departments' }, ...departments.map((name) => ({ value: name, label: name }))]}
                />
              </div>
            </div>

            <p aria-live="polite" className="text-sm text-muted-foreground">
              {filtered ? `Showing ${visible.length} of ${all.length} open ${all.length === 1 ? 'job' : 'jobs'}` : `${all.length} open ${all.length === 1 ? 'job' : 'jobs'}`}
            </p>

            {visible.length === 0 ? (
              <MyEmpty
                title="No open job matches"
                action={<Button variant="outline" size="sm" onClick={clear}>Clear the search and department</Button>}
              >
                Try fewer words, or choose all departments.
              </MyEmpty>
            ) : (
              <ul className="flex flex-col gap-2">
                {visible.map((job) => {
                  const applied = applicationFor.has(job.id) || sent.has(job.id)
                  const closes = formatDay(job.deadline)
                  return (
                    <li key={job.id}>
                      <button
                        type="button"
                        onClick={(event) => { sheetFocus.remember(event.currentTarget); setOpenJobId(job.id) }}
                        aria-haspopup="dialog"
                        className="flex min-h-11 w-full flex-wrap items-start justify-between gap-x-4 gap-y-1 rounded-lg border border-border bg-card px-4 py-3 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="text-sm font-semibold text-foreground">{job.title}</span>
                          <span className="text-sm text-muted-foreground">{joinParts(job.department, job.location, job.grade) || 'Open to people who already work here'}</span>
                        </span>
                        <span className="flex flex-col items-end gap-1 text-sm text-muted-foreground">
                          {applied ? <MyBadge words={{ label: 'You applied', tone: 'success' }} /> : null}
                          {closes ? <span>Closes {closes}</span> : null}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )}
      </MyState>

      <Sheet open={opened !== null} onOpenChange={(open) => { if (!open) setOpenJobId(null) }}>
        {opened ? (
          <JobPanel
            job={opened}
            application={applicationFor.get(opened.id) ?? null}
            checking={applicationsLoading}
            justSent={sent.has(opened.id)}
            onSent={() => onSent(opened.id)}
            onSeeApplications={() => {
              setOpenJobId(null)
              onSeeApplications()
            }}
            onCloseAutoFocus={sheetFocus.onCloseAutoFocus}
          />
        ) : null}
      </Sheet>
    </>
  )
}

function JobPanel({
  job,
  application,
  checking,
  justSent,
  onSent,
  onSeeApplications,
  onCloseAutoFocus,
}: {
  job: MobilityJob
  application: MobilityApplication | null
  checking: boolean
  justSent: boolean
  onSent: () => void
  onSeeApplications: () => void
  /** Focus goes back to the job row that opened the sheet (hooks/use-return-focus.ts). */
  onCloseAutoFocus?: (event: Event) => void
}) {
  const relocation = String(job.relocation_required ?? '').trim()

  return (
    <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg" onCloseAutoFocus={onCloseAutoFocus}>
      <SheetHeader>
        <SheetTitle>{job.title}</SheetTitle>
        <SheetDescription>{joinParts(job.department, job.location) || 'Open to people who already work here'}</SheetDescription>
      </SheetHeader>

      <div className="flex flex-col gap-5">
        <MyFacts
          items={[
            { label: 'Grade', value: job.grade },
            { label: 'Type', value: job.job_type },
            { label: 'Openings', value: job.vacancies },
            { label: 'Hiring manager', value: job.hiring_manager_name },
            { label: 'Posted on', value: formatDay(job.posted_on) },
            { label: 'Closes on', value: formatDay(job.deadline) },
            { label: 'Relocation', value: relocation === '' ? null : relocation },
            { label: 'Reference', value: job.job_id },
          ]}
        />

        {job.description ? (
          <div className="flex flex-col gap-1">
            <h3 className="text-sm font-medium text-foreground">About this job</h3>
            <p className="whitespace-pre-wrap text-sm text-muted-foreground">{job.description}</p>
          </div>
        ) : null}

        <ApplyBlock job={job} application={application} checking={checking} justSent={justSent} onSent={onSent} onSeeApplications={onSeeApplications} />
      </div>
    </SheetContent>
  )
}

function ApplyBlock({
  job,
  application,
  checking,
  justSent,
  onSent,
  onSeeApplications,
}: {
  job: MobilityJob
  application: MobilityApplication | null
  checking: boolean
  justSent: boolean
  onSent: () => void
  onSeeApplications: () => void
}) {
  const headingId = React.useId()
  const noteId = React.useId()
  const { apply, sending } = useApplyToJob()
  const [confirming, setConfirming] = React.useState(false)
  const [returnFocus, setReturnFocus] = React.useState(false)
  const [note, setNote] = React.useState('')
  const [problem, setProblem] = React.useState<string | null>(null)

  if (application) {
    const words = applicationWords(application.status)
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/30 p-4">
        <p className="text-sm text-foreground">
          You applied{formatDay(application.applied_on) ? ` on ${formatDay(application.applied_on)}` : ''}.
        </p>
        <div><MyBadge words={words} /></div>
        {application.remarks ? <p className="text-sm text-muted-foreground">Note: {application.remarks}</p> : null}
        <div>
          <Button variant="outline" size="sm" onClick={onSeeApplications}>See my applications</Button>
        </div>
      </div>
    )
  }

  if (justSent) {
    return (
      <div role="status" className="flex flex-col gap-2 rounded-lg border border-border bg-muted/30 p-4">
        <p className="text-sm text-foreground">Your application has been sent.</p>
        <div>
          <Button variant="outline" size="sm" onClick={onSeeApplications}>See my applications</Button>
        </div>
      </div>
    )
  }

  const closes = formatDay(job.deadline)
  if (closedByDate(job, todayIso())) {
    return <p className="text-sm text-muted-foreground">Applications for this job closed on {closes}.</p>
  }

  if (checking) {
    return <p role="status" className="text-sm text-muted-foreground">Checking your applications.</p>
  }

  if (!confirming) {
    return (
      <div>
        <Button autoFocus={returnFocus} onClick={() => { setProblem(null); setConfirming(true) }}>Apply for this job</Button>
      </div>
    )
  }

  const send = async (event: React.FormEvent) => {
    event.preventDefault()
    if (sending) return
    setProblem(null)
    const outcome = await apply(job.id, note)
    if (outcome.ok || outcome.alreadyApplied) {
      setConfirming(false)
      setNote('')
      onSent()
      return
    }
    setProblem(outcome.message)
  }

  return (
    <form onSubmit={send} aria-labelledby={headingId} className="flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-4">
      <h3 id={headingId} className="text-sm font-semibold text-foreground">Apply for {job.title}?</h3>
      <p className="text-sm text-muted-foreground">Your application is recorded under your own name. You can add a note if you like.</p>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={noteId}>Note (optional)</Label>
        <Textarea id={noteId} value={note} onChange={(event) => setNote(event.target.value)} autoFocus />
      </div>
      {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={sending}>{sending ? 'Sending your application' : 'Send application'}</Button>
        <Button
          type="button"
          variant="outline"
          disabled={sending}
          onClick={() => {
            setConfirming(false)
            setReturnFocus(true)
            setProblem(null)
          }}
        >
          Cancel
        </Button>
      </div>
    </form>
  )
}

/* ------------------------------------------------------------------ *
 * My applications
 * ------------------------------------------------------------------ */

function Applications({ load, onSeeJobs }: { load: MyLoad<MobilityApplication[]>; onSeeJobs: () => void }) {
  const rows = load.data ?? []
  return (
    <MySection id={`${PREFIX}-applications`} title="My applications">
      <MyState what="your applications" load={load}>
        {rows.length === 0 ? (
          <MyEmpty title="You have not applied for an internal job yet" action={<Button variant="outline" size="sm" onClick={onSeeJobs}>See open jobs</Button>}>
            When you apply, the application and where it stands show up here.
          </MyEmpty>
        ) : (
          <>
            <ul className="flex flex-col gap-2">
              {rows.map((application) => {
                const job = application.job
                const applied = formatDay(application.applied_on)
                return (
                  <li key={application.id} className="flex flex-col gap-1.5 rounded-lg border border-border bg-card px-4 py-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <h3 className="text-sm font-semibold text-foreground">{job?.title ?? 'A job that is no longer listed'}</h3>
                        <p className="text-sm text-muted-foreground">{joinParts(job?.department, job?.location)}</p>
                      </div>
                      <MyBadge words={applicationWords(application.status)} />
                    </div>
                    {applied ? <p className="text-sm text-muted-foreground">Applied on {applied}</p> : null}
                    {application.remarks ? <p className="text-sm text-foreground"><span className="text-muted-foreground">Note: </span>{application.remarks}</p> : null}
                  </li>
                )
              })}
            </ul>
            <p className="text-sm text-muted-foreground">To withdraw an application, ask HR.</p>
          </>
        )}
      </MyState>
    </MySection>
  )
}

/* ------------------------------------------------------------------ *
 * My career moves
 * ------------------------------------------------------------------ */

function CareerMoves({ load }: { load: MyLoad<MyCareerMove[]> }) {
  const rows = load.data ?? []
  return (
    <MySection id={`${PREFIX}-moves`} title="My career moves" hint="Transfers and promotions on your record. These are read only.">
      <MyState what="your career moves" load={load}>
        {rows.length === 0 ? (
          <MyEmpty title="No transfers or promotions on your record">
            If HR records one for you, it appears here with the date it takes effect.
          </MyEmpty>
        ) : (
          <ul className="flex flex-col gap-2">
            {rows.map((move) => (
              <li key={`${move.kind}-${move.id}`} className="flex flex-col gap-2 rounded-lg border border-border bg-card px-4 py-3">
                {move.kind === 'transfer' ? <TransferRow move={move} /> : <PromotionRow move={move} />}
              </li>
            ))}
          </ul>
        )}
      </MyState>
    </MySection>
  )
}

function TransferRow({ move }: { move: Extract<MyCareerMove, { kind: 'transfer' }> }) {
  const row = move.row
  const approval = row.approval && row.approval.pending && row.approval.step_name ? row.approval : null
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">{row.to_department ? `Transfer to ${row.to_department}` : 'Transfer'}</h3>
        <MyBadge words={moveStatusWords(row.status)} />
      </div>
      <MyFacts
        items={[
          { label: 'From department', value: row.from_department },
          { label: 'To department', value: row.to_department },
          { label: 'Current role', value: row.from_jobrole },
          { label: 'New role', value: row.to_jobrole },
          { label: 'Takes effect', value: formatDay(row.effective_date) },
        ]}
      />
      {approval ? (
        <p className="text-sm text-muted-foreground">
          Waiting for: {approval.step_name}
          {approval.step && approval.of ? ` (step ${approval.step} of ${approval.of})` : ''}
        </p>
      ) : null}
      {row.remarks ? <p className="text-sm text-foreground"><span className="text-muted-foreground">Note: </span>{row.remarks}</p> : null}
    </>
  )
}

function PromotionRow({ move }: { move: Extract<MyCareerMove, { kind: 'promotion' }> }) {
  const row = move.row
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">{row.proposed_designation ? `Promotion to ${row.proposed_designation}` : 'Promotion'}</h3>
        <MyBadge words={moveStatusWords(row.status)} />
      </div>
      <MyFacts
        items={[
          { label: 'Current designation', value: row.current_designation },
          { label: 'New designation', value: row.proposed_designation },
          { label: 'Current grade', value: row.current_grade },
          { label: 'New grade', value: row.proposed_grade },
          { label: 'Takes effect', value: formatDay(row.effective_date) },
        ]}
      />
      {row.remarks ? <p className="text-sm text-foreground"><span className="text-muted-foreground">Note: </span>{row.remarks}</p> : null}
    </>
  )
}
