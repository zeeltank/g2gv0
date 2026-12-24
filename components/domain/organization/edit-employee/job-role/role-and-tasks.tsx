'use client'

import { useId, useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronDown, ChevronRight } from 'lucide-react'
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
import { taskReadinessService, type TaskReadinessCounts, type TaskReadinessRow, type TaskReadinessState } from '@/services/competency/task-readiness'
import { Loading, PlainState, SectionHead } from '../profile/parts'
import { NOT_ON_THIS_SERVER, sentenceOf, statusOf } from '../profile/shared'
import { useLoaded, type Loaded } from '../profile/use-loaded'
import {
  NO_ROLE,
  READINESS_HINT,
  READINESS_LABEL,
  READINESS_ORDER,
  RESPONSIBILITIES_SHOWN,
  TASK_SEARCH_ABOVE,
  competencyLine,
  groupTasks,
  notClearedIn,
  partlyMeasured,
  responsibilityLines,
  roleOf,
  searchGroups,
  taskCount,
  unreliableWord,
  type TaskGroup,
} from './role-model'

export const READINESS_REFUSED = "You do not have access to this person's task readiness."

type Readiness = { byTask: Map<number, TaskReadinessRow>; counts: TaskReadinessCounts | null; note: string | null }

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
 * The role and its work: the role's name, what the role is responsible for, and the tasks it covers, grouped by critical work function. Each task says whether this person is
 * cleared for it, and which competencies decide that; the verdicts are the server's (task-map/readiness) and are not worked out here.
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
      counts: response.counts ?? null,
      note: response.note ?? null,
    }
  })

  const head = <SectionHead title="Role and tasks" purpose="What this person’s role is responsible for, and the work it covers." />

  if (!role.hasRole) return <div className="space-y-4">{head}<PlainState>{NO_ROLE}</PlainState></div>
  if (profileData === null) return <div className="space-y-4">{head}<Loading>Loading the job role…</Loading></div>

  const lines = responsibilityLines(profileData.usersJobroleComponent?.responsibilities)
  const groups = groupTasks(profileData.jobroleTasks)
  const total = taskCount(groups)
  const verdicts = readiness.status === 'ready' ? readiness.value : null

  const libraryLink = resolveAccessLink(CAPABILITY_LIBRARY_ACCESS_LINK) === CAPABILITY_LIBRARY_ACCESS_LINK ? CAPABILITY_LIBRARY_ACCESS_LINK : null
  const tasksLink = resolveAccessLink(TASK_MY_TASKS_ACCESS_LINK) === TASK_MY_TASKS_ACCESS_LINK ? TASK_MY_TASKS_ACCESS_LINK : null

  return (
    <div className="space-y-6">
      {head}

      <p className="text-base font-medium text-foreground">{[role.name || 'Job role', role.department].filter(Boolean).join(' · ')}</p>

      {lines.length > 0 && <RoleResponsibilities lines={lines} />}

      {total === 0 ? (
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
        <TaskList groups={groups} total={total} verdicts={verdicts} readinessState={readiness} />
      )}
    </div>
  )
}

/** The role's own responsibilities: the first five, and the rest behind "Show all". They say what the ROLE is for; they are not tied to any function below. */
function RoleResponsibilities({ lines }: { lines: string[] }) {
  const [all, setAll] = useState(false)
  const shown = all ? lines : lines.slice(0, RESPONSIBILITIES_SHOWN)
  const hidden = lines.length - shown.length

  return (
    <section aria-labelledby="role-responsibilities" className="space-y-3">
      <h4 id="role-responsibilities" className="text-sm font-medium text-foreground">Responsibilities of the role</h4>
      <ul className="space-y-1 text-sm text-foreground">
        {shown.map((line, index) => (
          <li key={`${index}-${line}`} className="flex gap-3">
            <span aria-hidden="true" className="w-5 shrink-0 text-right tabular-nums text-muted-foreground">{index + 1}</span>
            <span className="min-w-0 break-words">{line}</span>
          </li>
        ))}
      </ul>
      {(hidden > 0 || all) && lines.length > RESPONSIBILITIES_SHOWN && (
        <Button type="button" variant="ghost" size="sm" aria-expanded={all} onClick={() => setAll((value) => !value)}>
          {all ? 'Show fewer' : `Show all ${lines.length}`}
        </Button>
      )}
    </section>
  )
}

function TaskList({ groups, total, verdicts, readinessState }: {
  groups: TaskGroup[]
  total: number
  verdicts: Readiness | null
  readinessState: Loaded<Readiness | null>
}) {
  const [query, setQuery] = useState('')
  // Only what a person has opened or closed themselves is kept; every other group follows the rule "the first one is open".
  const [toggled, setToggled] = useState<Record<string, boolean>>({})
  const searching = query.trim() !== ''
  const shown = useMemo(() => searchGroups(groups, query), [groups, query])
  const first = groups[0]?.name
  const idBase = useId()

  const isOpen = (name: string) => searching || (name in toggled ? toggled[name] : name === first)
  const byTask = verdicts?.byTask

  return (
    <section aria-labelledby={`${idBase}-tasks`} className="space-y-4">
      <h4 id={`${idBase}-tasks`} className="text-sm font-medium text-foreground">
        Tasks <span className="font-normal tabular-nums text-muted-foreground">{total}</span>
      </h4>

      <ReadinessSummary state={readinessState} total={total} />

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
        <div className="divide-y divide-border border-y border-border">
          {shown.map((group, index) => {
            const open = isOpen(group.name)
            const behind = notClearedIn(group, byTask)
            const panel = `${idBase}-group-${index}`
            return (
              <div key={group.name}>
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={panel}
                  onClick={() => setToggled((previous) => ({ ...previous, [group.name]: !open }))}
                  className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 py-3 text-left outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {open ? <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /> : <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}
                  <span className="min-w-0 flex-1 text-sm font-medium text-foreground">{group.name}</span>
                  {behind > 0 && <span className="text-xs tabular-nums text-destructive">{behind} not cleared</span>}
                  <span className="text-xs tabular-nums text-muted-foreground">{group.tasks.length} {group.tasks.length === 1 ? 'task' : 'tasks'}</span>
                </button>
                {open && (
                  <ul id={panel} className="mb-3 ml-2 space-y-3 border-l border-border pl-4">
                    {group.tasks.map((task) => <TaskItem key={task.id} task={task} row={byTask?.get(task.id)} />)}
                  </ul>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

/** How many tasks are cleared, not cleared, not assessed and not mapped; or the one sentence about why that is not shown. */
function ReadinessSummary({ state, total }: { state: Loaded<Readiness | null>; total: number }) {
  if (state.status === 'loading') return <p role="status" className="text-sm text-muted-foreground">Checking the tasks against the role’s targets…</p>
  if (state.status === 'failed') return <p role="status" className="text-sm text-muted-foreground">{readinessProblem(state.cause)}</p>
  const verdicts = state.value
  if (!verdicts?.counts) return verdicts?.note ? <p className="text-sm text-muted-foreground">{verdicts.note}</p> : null
  const { counts, note } = verdicts

  return (
    <div className="space-y-2">
      <dl className="flex flex-wrap gap-x-6 gap-y-2">
        {READINESS_ORDER.map((key) => (
          <div key={key} className="flex items-baseline gap-2">
            <dd className="order-first text-base font-medium tabular-nums text-foreground">{counts[key]}</dd>
            <dt className="text-sm text-muted-foreground">{READINESS_LABEL[key]}</dt>
          </div>
        ))}
      </dl>
      {counts.not_cleared > 0 && (
        <p className="text-sm text-destructive">Not cleared for {counts.not_cleared} of {counts.total || total} tasks: a competency each one needs is measured below the role’s target.</p>
      )}
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
    </div>
  )
}

function TaskItem({ task, row }: { task: RoleTaskRow; row: TaskReadinessRow | undefined }) {
  return (
    <li className="space-y-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="min-w-0 break-words text-sm text-foreground">{task.task}</span>
        {row && <StatusBadge variant={CHIP[row.state]} size="sm" label={READINESS_LABEL[row.state]} title={READINESS_HINT[row.state]} />}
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
