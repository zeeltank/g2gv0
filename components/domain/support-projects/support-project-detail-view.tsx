'use client'

/**
 * A Support Project's page (the approved mock-up, screen 3): its name and status, which organisation it is for, which main project it belongs to, who runs it, its dates, one line of progress, and
 * three tabs, Timeline | Tasks | Tickets.
 *
 * A first-time reader can answer the owner's questions from the header without reading a paragraph: who it is for (the organisation, a link), which main project it is part of (a link), who is
 * responsible (the manager and the department), how far along it is and what is late ("2 of 11 tasks done, 1 late, 2 tickets open"), and what to do next (the empty states of the tabs say it).
 * The project, the open tab, the scale and the filters of the timeline live in the ADDRESS, so a link opens the same view.
 *
 * Built on the product's scaffolds: `DetailPage` (the back button, the title and badge, and the loading, error and not-found states with a way back), `PageTabs` and `useUrlTab`. The task panel, the task
 * form and the ticket form are the product's existing ones, reached through `parts` (see parts.tsx).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Building2, Calendar, Info, Link2, TriangleAlert, User } from 'lucide-react'
import { DetailPage, type DetailStatus } from '@/components/shared/scaffolds/detail-page'
import { PageTabs, TabPanel, type PageTab } from '@/components/shared/scaffolds/page-tabs'
import { useUrlTab } from '@/components/shared/scaffolds/use-url-tab'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { ApiError } from '@/services/core/api-client'
import { supportProjectsService } from '@/services/support-projects'
import type { SupportProjectDetail } from '@/types/support-projects'
import { cn } from '@/lib/utils'
import { INK_LATE, LINK, NOTE } from './look'
import { ProgressTrack, ProjectStatusChip } from './marks'
import { useProjectRights, useTicketRights } from './menu-rights'
import { NoticeRegion, type Notice } from './notices'
import { PRODUCT_PARTS, type DetailParts } from './parts'
import { mainProjectHref, organisationHref, PROJECTS_PATH } from './routes'
import { TasksTab } from './tasks-tab'
import { TicketsTab } from './tickets-tab'
import { TimelineTab } from './timeline-tab'
import { explain, plural, progressPercent, windowText } from './words'

const TAB_IDS = ['timeline', 'tasks', 'tickets'] as const
const ID_PREFIX = 'support-project'

export const NOT_FOUND_TEXT = 'This Support Project could not be found, or you do not have access to it.'
export const NOT_YOURS_NOTE = 'You do not run this project, so you cannot change its team.'
export const ARCHIVED_NOTE = 'This project is archived. Its dates, team and tickets cannot be changed.'

export function SupportProjectDetailView({ projectId, onLoaded, parts = PRODUCT_PARTS }: {
  projectId: string
  /** Told the project's name once it is known (the breadcrumb shows it) and null while there is none. */
  onLoaded?: (name: string | null) => void
  parts?: DetailParts
}) {
  const router = useRouter()
  const context = useMemo(() => getLaravelContext(), [])
  const projectRights = useProjectRights()
  const ticketRights = useTicketRights()
  const [tab, setTab] = useUrlTab(TAB_IDS)

  const [phase, setPhase] = useState<DetailStatus>('loading')
  const [project, setProject] = useState<SupportProjectDetail | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  /** Bumped when something on the page changed the tasks, tickets or team, so the tabs read them again. */
  const [version, setVersion] = useState(0)
  const [tick, setTick] = useState(0)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [openTaskId, setOpenTaskId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const loadedFor = useRef<string | null>(null)

  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (!active) return
      if (!isLaravelContextReady(context)) { setError('Your sign-in has run out. Sign in again to open this project.'); setPhase('error'); return }
      // The first read shows "Opening…"; a read after a change keeps the page on screen and only updates the numbers.
      if (loadedFor.current !== projectId) setPhase('loading')
      supportProjectsService.get(context, projectId)
        .then((response) => {
          if (!active) return
          loadedFor.current = projectId
          setProject(response.data)
          setError('')
          setPhase('ready')
        })
        .catch((reason: unknown) => {
          if (!active) return
          if (reason instanceof ApiError && reason.status === 404) { setPhase('notFound'); return }
          // A change that was made and could not be re-read leaves the page as it was.
          if (loadedFor.current === projectId) return
          setError(explain(reason, 'This Support Project could not be opened.'))
          setPhase('error')
        })
    })
    return () => { active = false }
  }, [context, projectId, attempt, tick])

  const name = project?.name ?? null
  useEffect(() => { onLoaded?.(phase === 'ready' ? name : null) }, [onLoaded, phase, name])

  const refresh = useCallback(() => { setVersion((value) => value + 1); setTick((value) => value + 1) }, [])
  const notify = useCallback((next: Notice) => setNotice(next), [])

  const archived = !!project && (project.archived_at !== null && project.archived_at !== undefined || String(project.status).toUpperCase() === 'ARCHIVED')
  const canLink = projectRights.edit && ticketRights.view
  const canEditTeam = !!project?.can.edit && !archived

  const tabs: PageTab[] = project ? [
    { id: 'timeline', label: 'Timeline' },
    { id: 'tasks', label: 'Tasks', count: project.counts.tasks },
    { id: 'tickets', label: 'Tickets', count: project.counts.tickets_open },
  ] : []

  return (
    <>
      <DetailPage
        title={project?.name ?? ''}
        badge={project ? <ProjectStatusChip status={project.status} /> : undefined}
        subtitle={project ? <MetaLine project={project} /> : undefined}
        backLabel="Back to Support Projects"
        onBack={() => router.push(PROJECTS_PATH)}
        status={phase}
        error={error}
        onRetry={() => { setPhase('loading'); setAttempt((value) => value + 1) }}
        notFoundText={NOT_FOUND_TEXT}
        notice={project ? (
          <div className="space-y-3">
            <SummaryLine project={project} />
            {archived && <p className={NOTE}><Info className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" /><span>{ARCHIVED_NOTE}</span></p>}
            {!archived && !project.can.edit && <p className={NOTE}><Info className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" /><span>{NOT_YOURS_NOTE}</span></p>}
            <NoticeRegion notice={notice} onDismiss={() => setNotice(null)} />
          </div>
        ) : undefined}
        tabs={project ? <PageTabs tabs={tabs} active={tab} onChange={setTab} label="Support Project sections" idPrefix={ID_PREFIX} /> : undefined}
      >
        {project && (
          <>
            <TabPanel id="timeline" active={tab} idPrefix={ID_PREFIX}>
              <TimelineTab
                project={project}
                version={version}
                canLink={canLink}
                archived={archived}
                parts={parts}
                onNewTask={() => setCreating(true)}
                onOpenTask={setOpenTaskId}
                onChanged={refresh}
                notify={notify}
              />
            </TabPanel>
            <TabPanel id="tasks" active={tab} idPrefix={ID_PREFIX}>
              <TasksTab project={project} version={version} canEditTeam={canEditTeam} onOpenTask={setOpenTaskId} onNewTask={() => setCreating(true)} onChanged={refresh} notify={notify} />
            </TabPanel>
            <TabPanel id="tickets" active={tab} idPrefix={ID_PREFIX}>
              <TicketsTab project={project} version={version} canLink={canLink} archived={archived} parts={parts} onChanged={refresh} notify={notify} onOpenTask={setOpenTaskId} />
            </TabPanel>
          </>
        )}
      </DetailPage>

      {project && (
        <>
          <parts.TaskDrawer taskId={openTaskId} open={openTaskId !== null} onClose={() => setOpenTaskId(null)} onUpdated={refresh} />
          {creating && (
            <parts.TaskCreator
              projectId={String(project.id)}
              onClose={() => setCreating(false)}
              onCreated={(message, linkFailed) => { setCreating(false); setNotice({ tone: linkFailed ? 'problem' : 'success', text: message }); refresh() }}
            />
          )}
        </>
      )}
    </>
  )
}

/** Which organisation, which main project, who runs it, which department, and when: one line, each with its small icon. It sits in the page's subtitle, so it holds nothing but inline pieces. */
function MetaLine({ project }: { project: SupportProjectDetail }) {
  return (
    <span className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-foreground">
      <span className="inline-flex items-center gap-1.5">
        <Building2 className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
        <span className="sr-only">Organisation: </span>
        {project.customer ? <Link href={organisationHref(project.customer.id)} className="rounded-sm underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50">{project.customer.name}</Link> : <span className="text-muted-foreground">No organisation</span>}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Link2 className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
        {project.parent
          ? <><span>Main project</span><Link href={mainProjectHref(project.parent.id)} className={cn(LINK, 'underline')}>{project.parent.name}</Link></>
          : <span className="text-muted-foreground">No main project</span>}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <User className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
        <span className="sr-only">Manager: </span>
        {project.manager ? <span>{project.manager.name}</span> : <span className="text-muted-foreground">No manager</span>}
      </span>
      {project.departments.map((department) => (
        <span key={String(department.id)} className="inline-flex h-6 items-center rounded-md border border-border bg-muted px-2 text-xs text-muted-foreground">
          <span className="sr-only">Department: </span>
          {department.name ?? 'Department'}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5 tabular-nums">
        <Calendar className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
        {windowText(project.start ?? project.start_date, project.due ?? project.due_date)}
      </span>
    </span>
  )
}

/** "2 of 11 tasks done, 1 late, 2 tickets open": the whole state of the project in one line, and nothing else. */
function SummaryLine({ project }: { project: SupportProjectDetail }) {
  const { done, total } = project.progress
  const late = Math.max(0, project.counts.overdue)
  const open = Math.max(0, project.counts.tickets_open)
  return (
    <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted-foreground">
      <span className="inline-flex items-center gap-2 tabular-nums">
        {total > 0 && <ProgressTrack percent={progressPercent(project.progress)} className="w-40" />}
        {total > 0 ? `${done} of ${total} ${plural(total, 'task')} done` : 'No tasks yet'}
      </span>
      {late > 0 && (
        <span className={cn('inline-flex items-center gap-1 font-medium tabular-nums', INK_LATE)}>
          <TriangleAlert className="size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          {late} late
        </span>
      )}
      <span className="tabular-nums">{open === 0 ? 'No open tickets' : `${open} ${plural(open, 'ticket')} open`}</span>
    </p>
  )
}
