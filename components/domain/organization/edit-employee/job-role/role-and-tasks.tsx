'use client'

import { useId, useMemo, useState } from 'react'
import Link from 'next/link'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatusBadge } from '@/components/ui/status-badge'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { CAPABILITY_LIBRARY_ACCESS_LINK, TASK_MY_TASKS_ACCESS_LINK } from '@/lib/gtg-navigation'
import { getLaravelContext } from '@/lib/laravel-context'
import { cn } from '@/lib/utils'
import type { Employee } from '@/types/employee'
import type { ReferenceData } from '@/services/organization/employee-directory'
import type { EmployeeProfileFullResponse, RoleTaskRow } from '@/services/organization/employee-profile-service'
import { taskReadinessService, type TaskReadinessRow, type TaskReadinessState } from '@/services/competency/task-readiness'
import { Loading, PlainState } from '../profile/parts'
import { NOT_ON_THIS_SERVER, sentenceOf, statusOf } from '../profile/shared'
import { useLoaded, type Loaded } from '../profile/use-loaded'
import { Figure, Fold, InfoTip, ShareBar } from './cards'
import {
  COUNT_HELP,
  NO_ROLE,
  READINESS_HINT,
  READINESS_LABEL,
  RESPONSIBILITIES_SHOWN,
  TASK_SEARCH_ABOVE,
  competencyLine,
  groupTasks,
  mappedPercent,
  partlyMeasured,
  responsibilityLines,
  roleOf,
  roleSummary,
  searchGroups,
  taskStats,
  unreliableWord,
  type RoleSummary,
  type RoleView,
  type TaskGroup,
  type TaskStats,
} from './role-model'

export const READINESS_REFUSED = "You do not have access to this person's task readiness."

type Readiness = { byTask: Map<number, TaskReadinessRow>; note: string | null }

const CHIP: Record<TaskReadinessState, 'success' | 'error' | 'default' | 'inactive'> = {
  cleared: 'success',
  not_cleared: 'error',
  unknown: 'default',
  unmapped: 'inactive',
}

/** The sentence for a readiness read that failed. The tasks are listed without verdicts meanwhile. */
function readinessProblem(cause: unknown): string {
  const status = statusOf(cause)
  if (status === 403) return READINESS_REFUSED
  if (status === 404) return NOT_ON_THIS_SERVER
  return sentenceOf(cause, 'Task readiness could not be loaded.')
}

/**
 * The role and its work, from the top down: the job role (its name, department and four numbers), the role's own responsibilities, then each critical work function as a card
 * with its tasks inside. Everything is closed until a person opens it. Each task says whether this person is cleared for it and which competencies decide that; the verdicts
 * are the server's (task-map/readiness) and are not worked out here, only counted, from the tasks that are listed.
 */
export function RoleAndTasks({ employee, profileData, referenceData }: {
  employee: Employee
  profileData: EmployeeProfileFullResponse | null
  referenceData: ReferenceData | null
}) {
  const context = useMemo(() => getLaravelContext(), [])
  const role = roleOf(employee, profileData, referenceData)
  const { resolveAccessLink } = useSidebarNavigation()

  const { state: readiness } = useLoaded<Readiness | null>(`readiness-${employee.id}`, async () => {
    if (!role.hasRole) return null
    const response = await taskReadinessService.forEmployee(context, Number(employee.id))
    return {
      byTask: new Map((response.data?.tasks ?? []).map((row) => [row.user_jobrole_task_id, row])),
      note: response.note ?? null,
    }
  })

  if (!role.hasRole) return <PlainState>{NO_ROLE}</PlainState>
  if (profileData === null) return <Loading>Loading the job role…</Loading>

  const lines = responsibilityLines(profileData.usersJobroleComponent?.responsibilities)
  const groups = groupTasks(profileData.jobroleTasks)
  const verdicts = readiness.status === 'ready' ? readiness.value : null
  const summary = roleSummary(groups, lines, verdicts?.byTask)

  const libraryLink = resolveAccessLink(CAPABILITY_LIBRARY_ACCESS_LINK) === CAPABILITY_LIBRARY_ACCESS_LINK ? CAPABILITY_LIBRARY_ACCESS_LINK : null
  const tasksLink = resolveAccessLink(TASK_MY_TASKS_ACCESS_LINK) === TASK_MY_TASKS_ACCESS_LINK ? TASK_MY_TASKS_ACCESS_LINK : null

  return (
    <div className="space-y-5">
      <RoleCard role={role} summary={summary} readiness={readiness} />

      {lines.length > 0 && <RoleResponsibilities lines={lines} />}

      {summary.tasks === 0 ? (
        <div className="space-y-3">
          <PlainState>This role has no tasks yet.</PlainState>
          {(libraryLink || tasksLink) && (
            <div className="flex flex-wrap gap-2">
              {libraryLink && <Link href={libraryLink} className={buttonVariants({ variant: 'outline', size: 'sm' })}>Open the Capability Library</Link>}
              {tasksLink && <Link href={tasksLink} className={buttonVariants({ variant: 'outline', size: 'sm' })}>Open Task Management</Link>}
            </div>
          )}
        </div>
      ) : (
        <WorkFunctions groups={groups} byTask={verdicts?.byTask ?? null} />
      )}
    </div>
  )
}

/** The top of the tree: the job role, with the four numbers that describe it. The words behind the numbers are in the info button, not on the card. */
function RoleCard({ role, summary, readiness }: { role: RoleView; summary: RoleSummary; readiness: Loaded<Readiness | null> }) {
  const note = readiness.status === 'ready' ? readiness.value?.note ?? null : null

  return (
    <section aria-label="Job role" className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Job role</p>
          <h3 className="break-words text-lg font-medium text-foreground">{role.name || 'Job role'}</h3>
          {role.department && <p className="break-words text-sm text-muted-foreground">{role.department}</p>}
        </div>
        <InfoTip label="How these numbers are counted" className="-mr-1.5 -mt-1.5">
          <ul className="space-y-1.5">
            <li>{COUNT_HELP.functions}</li>
            <li>{COUNT_HELP.tasks}</li>
            <li>{COUNT_HELP.responsibilities}</li>
            <li>{COUNT_HELP.mapped}</li>
          </ul>
          {note && <p className="text-muted-foreground">{note}</p>}
        </InfoTip>
      </div>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Figure label="Critical work functions" value={summary.functions} />
        <Figure label="Tasks" value={summary.tasks} />
        <Figure label="Responsibilities" value={summary.responsibilities} />
        <MappedFigure stats={summary.stats} readiness={readiness} />
      </dl>
    </section>
  )
}

/** "Mapped to competencies": how many of the listed tasks have a competency attached, and how the mapped ones stand. Every number here counts the same tasks as "Tasks". */
function MappedFigure({ stats, readiness }: { stats: TaskStats | null; readiness: Loaded<Readiness | null> }) {
  if (!stats) {
    return (
      <Figure label="Mapped to competencies" value="–" className="col-span-2 lg:col-span-1">
        <p role="status">{readiness.status === 'failed' ? readinessProblem(readiness.cause) : readiness.status === 'loading' ? 'Checking the tasks against the role’s targets…' : 'Task readiness is not available.'}</p>
      </Figure>
    )
  }

  const parts: Array<{ key: string; text: string; warn?: boolean }> = [
    { key: 'cleared', text: `${stats.cleared} cleared` },
    { key: 'not_cleared', text: `${stats.notCleared} not cleared`, warn: stats.notCleared > 0 },
    { key: 'unknown', text: `${stats.notAssessed} not assessed` },
    { key: 'unmapped', text: `${stats.notMapped} not mapped` },
  ]

  return (
    <Figure
      label="Mapped to competencies"
      value={<>{stats.mapped} <span className="text-sm font-normal text-muted-foreground">of {stats.total}</span></>}
      className="col-span-2 lg:col-span-1"
    >
      <div className="space-y-2">
        <ShareBar percent={mappedPercent(stats)} />
        <ul className="flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">
          {parts.map((part) => <li key={part.key} className={cn(part.warn && 'text-destructive')}>{part.text}</li>)}
        </ul>
      </div>
    </Figure>
  )
}

/** The role's own responsibilities, in one closed card: the first five, and the rest behind "Show all". They say what the ROLE is for; they are not tied to any function below. */
function RoleResponsibilities({ lines }: { lines: string[] }) {
  const [open, setOpen] = useState(false)
  const [all, setAll] = useState(false)
  const shown = all ? lines : lines.slice(0, RESPONSIBILITIES_SHOWN)

  return (
    <Fold title="Responsibilities of the role" summary={`${lines.length} ${lines.length === 1 ? 'responsibility' : 'responsibilities'}`} open={open} onOpenChange={setOpen}>
      <ol className="space-y-2 text-sm text-foreground">
        {shown.map((line, index) => (
          <li key={`${index}-${line}`} className="flex gap-3">
            <span aria-hidden="true" className="w-5 shrink-0 text-right tabular-nums text-muted-foreground">{index + 1}</span>
            <span className="min-w-0 break-words">{line}</span>
          </li>
        ))}
      </ol>
      {lines.length > RESPONSIBILITIES_SHOWN && (
        <Button type="button" variant="ghost" size="sm" className="mt-2 -ml-2" aria-expanded={all} onClick={() => setAll((value) => !value)}>
          {all ? 'Show fewer' : `Show all ${lines.length}`}
        </Button>
      )}
    </Fold>
  )
}

/** The critical work functions, one closed card each, with their tasks inside. A search box for a role with many tasks, and one button to open or close every card. */
function WorkFunctions({ groups, byTask }: { groups: TaskGroup[]; byTask: ReadonlyMap<number, TaskReadinessRow> | null }) {
  const [query, setQuery] = useState('')
  // Only the cards a person has opened are kept; every card starts closed.
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set())
  const searching = query.trim() !== ''
  const shown = useMemo(() => searchGroups(groups, query), [groups, query])
  const idBase = useId()

  const isOpen = (name: string) => searching || opened.has(name)
  const everyOpen = shown.length > 0 && shown.every((group) => isOpen(group.name))
  const total = groups.reduce((sum, group) => sum + group.tasks.length, 0)

  const set = (name: string, open: boolean) => setOpened((previous) => {
    const next = new Set(previous)
    if (open) next.add(name)
    else next.delete(name)
    return next
  })

  return (
    <section aria-labelledby={`${idBase}-functions`} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h4 id={`${idBase}-functions`} className="text-sm font-medium text-foreground">
          Critical work functions <span className="ml-1 font-normal tabular-nums text-muted-foreground">{groups.length}</span>
        </h4>
        {shown.length > 1 && !searching && (
          <Button type="button" variant="ghost" size="sm" onClick={() => setOpened(everyOpen ? new Set() : new Set(shown.map((group) => group.name)))}>
            {everyOpen ? 'Close all' : 'Open all'}
          </Button>
        )}
      </div>

      {total > TASK_SEARCH_ABOVE && (
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search tasks…"
          aria-label="Search tasks"
          autoComplete="off"
          spellCheck={false}
          className="max-w-sm transition-colors"
        />
      )}

      {shown.length === 0 ? (
        <PlainState>No task matches that search.</PlainState>
      ) : (
        <ul className="space-y-3">
          {shown.map((group) => <li key={group.name}><FunctionCard group={group} byTask={byTask} open={isOpen(group.name)} onOpenChange={(open) => set(group.name, open)} /></li>)}
        </ul>
      )}
    </section>
  )
}

/** One critical work function: its name, how many tasks it holds, and how many of them are mapped to competencies. Its tasks are inside, once it is opened. */
function FunctionCard({ group, byTask, open, onOpenChange }: {
  group: TaskGroup
  byTask: ReadonlyMap<number, TaskReadinessRow> | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const stats = taskStats(group.tasks, byTask)
  const count = group.tasks.length

  return (
    <Fold
      title={group.name}
      summary={(
        <span className="tabular-nums">
          {stats && stats.notCleared > 0 && <><span className="text-destructive">{stats.notCleared} not cleared</span>{' · '}</>}
          {count} {count === 1 ? 'task' : 'tasks'}
        </span>
      )}
      below={stats && (
        <span className="block space-y-1">
          <ShareBar percent={mappedPercent(stats)} />
          <span className="block text-xs tabular-nums text-muted-foreground">{stats.mapped} of {stats.total} mapped to competencies</span>
        </span>
      )}
      open={open}
      onOpenChange={onOpenChange}
    >
      <ul className="divide-y divide-border">
        {group.tasks.map((task) => <TaskItem key={task.id} task={task} row={byTask?.get(task.id)} loaded={byTask !== null} />)}
      </ul>
    </Fold>
  )
}

/** One task. With the server's verdicts in hand a task it sent no row for is "Not mapped", the same way the numbers above count it. */
function TaskItem({ task, row, loaded }: { task: RoleTaskRow; row: TaskReadinessRow | undefined; loaded: boolean }) {
  const state: TaskReadinessState | null = row ? row.state : loaded ? 'unmapped' : null

  return (
    <li className="space-y-1.5 py-2.5 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="min-w-0 flex-1 break-words text-sm text-foreground">{task.task}</span>
        {' '}
        {state && <StatusBadge variant={CHIP[state]} size="sm" label={READINESS_LABEL[state]} title={READINESS_HINT[state]} />}
      </div>
      {row && row.competencies.length > 0 && (
        <ul className="space-y-1">
          {row.competencies.map((competency) => {
            const word = unreliableWord(competency)
            const part = partlyMeasured(competency)
            return (
              <li key={competency.id} className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
                <span className={cn(competency.state === 'below' && 'font-medium text-destructive')}>{competency.name}</span>
                {competency.is_mandatory && <span>Mandatory</span>}
                <span className="tabular-nums">{competencyLine(competency)}</span>
                {word && <span>{word}</span>}
                {part && <span className="tabular-nums">{part}</span>}
              </li>
            )
          })}
        </ul>
      )}
    </li>
  )
}
