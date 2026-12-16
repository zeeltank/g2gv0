'use client'

/**
 * The Tasks tab of a Support Project: every task of the project in one table, with its state, its owner and its due date, grouped by workstream.
 *
 * It reads the same feed the timeline draws (one endpoint, one answer), so the two cannot disagree about who a task is given to or whether it is late. A task opens in the product's own task panel
 * (status, dates, the edit form: nothing is written again here), and "+ Task" opens the product's own task form with this project already chosen.
 *
 * A task given to someone who is not on the project's team is flagged "Not on the team" with one press to add them (the same team call the Projects screen uses), for the people who run the project.
 * States: a skeleton while loading, an empty state that teaches the first step, "nothing matches" with a way back, an error with Retry. The filter lives in the address (`?show=late`).
 */

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Check, ListChecks, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { GanttFeed } from '@/lib/gantt/model'
import { normalizeFeed } from '@/lib/gantt/model'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { taskService } from '@/services/task'
import type { SupportProjectDetail } from '@/types/support-projects'
import { cn } from '@/lib/utils'
import { CHIP, CHIP_OFF, CHIP_ON, CONTROL_TOUCH, LINK, TABLE_FRAME, TD, TH } from './look'
import { Person, TaskStatusMark } from './marks'
import type { Notice } from './notices'
import { offTeam, taskTable, teamIdsOf, withMember } from './tasks-model'
import { readShow, TASK_SHOWS, writeShow, type TaskShow } from './timeline-url'
import { explain, plural } from './words'

type Phase = 'loading' | 'ready' | 'error'

const SHOW_WORD: Readonly<Record<TaskShow, string>> = { all: 'All', late: 'Late', open: 'Not done', done: 'Done' }

export function TasksTab({ project, version, canEditTeam, onOpenTask, onNewTask, onChanged, notify }: {
  project: SupportProjectDetail
  version: number
  /** The person runs the project (its manager, sponsor or creator, with the right to edit): the one who may add someone to the team. */
  canEditTeam: boolean
  onOpenTask: (taskId: string) => void
  onNewTask: () => void
  onChanged: () => void
  notify: (notice: Notice) => void
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const show = readShow(searchParams)
  const context = useMemo(() => getLaravelContext(), [])
  const projectId = String(project.id)

  const [phase, setPhase] = useState<Phase>('loading')
  const [feed, setFeed] = useState<GanttFeed | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [adding, setAdding] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (!active) return
      if (!isLaravelContextReady(context)) { setError('Your sign-in has run out. Sign in again to see the tasks.'); setPhase('error'); return }
      // `include: []` is "none": the tasks and their workstreams, without the tickets, milestones and dependency lines this table does not draw.
      taskService.getGanttFeed(context, { projectId, include: [] })
        .then((response) => {
          if (!active) return
          setFeed(normalizeFeed(response.data))
          setError('')
          setPhase('ready')
        })
        .catch((reason: unknown) => { if (active) { setError(explain(reason, 'The tasks could not be loaded.')); setPhase('error') } })
    })
    return () => { active = false }
  }, [context, projectId, version, attempt])

  const setShow = useCallback((next: TaskShow) => {
    const qs = writeShow(new URLSearchParams(searchParams.toString()), next).toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }, [router, pathname, searchParams])

  const table = useMemo(() => (feed ? taskTable(feed, show) : null), [feed, show])
  const team = useMemo(() => teamIdsOf(project), [project])

  const addToTeam = async (id: string, name: string | null) => {
    setAdding(id)
    try {
      await taskService.syncProjectMembers(context, projectId, withMember(project, id))
      notify({ tone: 'success', text: `${name ?? 'That person'} is on the team now.` })
      onChanged()
    } catch (cause) {
      notify({ tone: 'problem', text: explain(cause, 'The team could not be changed.') })
    } finally {
      setAdding(null)
    }
  }

  return (
    <div className="space-y-3 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Show tasks" className="flex flex-wrap items-center gap-2">
          {TASK_SHOWS.map((choice) => {
            const on = show === choice
            const count = table?.counts[choice]
            return (
              <button key={choice} type="button" aria-pressed={on} aria-label={count === undefined ? SHOW_WORD[choice] : `${SHOW_WORD[choice]} ${count}`} onClick={() => setShow(choice)} className={cn(CHIP, on ? CHIP_ON : CHIP_OFF)}>
                {on && <Check className="size-4" strokeWidth={1.5} aria-hidden="true" />}
                {SHOW_WORD[choice]}
                {count !== undefined && <span className="tabular-nums text-muted-foreground">{count}</span>}
              </button>
            )
          })}
        </div>
        <Button type="button" className={CONTROL_TOUCH} onClick={onNewTask} aria-label="Add a task">
          <Plus className="size-4" strokeWidth={1.5} aria-hidden="true" />
          Task
        </Button>
      </div>

      {phase === 'loading' && (
        <div className={TABLE_FRAME} aria-busy="true">
          <p role="status" className="sr-only">Loading the tasks…</p>
          <div className="space-y-px p-3">{[0, 1, 2, 3].map((index) => <Skeleton key={index} className="h-10 w-full" />)}</div>
        </div>
      )}

      {phase === 'error' && (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm">
          <p className="text-foreground">{error}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => { setPhase('loading'); setAttempt((value) => value + 1) }}>Retry</Button>
        </div>
      )}

      {phase === 'ready' && table && table.counts.all === 0 && (
        <EmptyState
          icon={<ListChecks className="size-8" strokeWidth={1.5} aria-hidden="true" />}
          title="No tasks yet"
          description="Add the first task, give it to someone on the team and set its dates. It then appears on the timeline."
          action={<Button type="button" className={CONTROL_TOUCH} onClick={onNewTask} aria-label="Add a task"><Plus className="size-4" strokeWidth={1.5} aria-hidden="true" />Task</Button>}
        />
      )}

      {phase === 'ready' && table && table.counts.all > 0 && table.groups.length === 0 && (
        <EmptyState
          title={show === 'late' ? 'Nothing is late' : show === 'done' ? 'Nothing is done yet' : 'No task to show'}
          description={show === 'late' ? 'Every task is on time or finished.' : 'Choose All to see every task of this project.'}
          action={<Button type="button" variant="outline" onClick={() => setShow('all')}>Show all tasks</Button>}
        />
      )}

      {phase === 'ready' && table && table.groups.length > 0 && (
        <div className={TABLE_FRAME}>
          <Table className="min-w-[48rem]" aria-label="Tasks">
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className={cn(TH, 'min-w-72')}>Task</TableHead>
                <TableHead className={TH}>Status</TableHead>
                <TableHead className={TH}>Assignee</TableHead>
                <TableHead className={TH}>Due</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {table.groups.map((group) => (
                <GroupRows key={group.key ?? 'none'} showHeader={table.grouped} group={group}>
                  {group.lines.map((line) => {
                    const flagged = offTeam(line, team)
                    return (
                      <TableRow key={line.taskId} className="hover:bg-muted/50">
                        <TableCell className={TD}>
                          <button type="button" data-task-open={line.taskId} onClick={() => onOpenTask(line.taskId)} className={cn(LINK, 'max-w-full truncate text-left text-sm text-foreground')}>{line.title}</button>
                          {line.from && <p className="mt-0.5 truncate text-xs text-muted-foreground">{line.from}</p>}
                        </TableCell>
                        <TableCell className={TD}><TaskStatusMark mark={line.mark} lateDays={line.late} /></TableCell>
                        <TableCell className={TD}>
                          <span className="flex flex-wrap items-center gap-2">
                            <Person name={line.assigneeName} empty="No one yet" />
                            {flagged && (
                              <span className="inline-flex items-center gap-1">
                                <span className="rounded-md border border-border bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">Not on the team</span>
                                {canEditTeam && (
                                  <Button type="button" variant="ghost" size="xs" disabled={adding === line.assigneeId} aria-label={`Add ${line.assigneeName ?? 'this person'} to the team`} onClick={() => void addToTeam(line.assigneeId as string, line.assigneeName)}>
                                    {adding === line.assigneeId ? 'Adding…' : 'Add to team'}
                                  </Button>
                                )}
                              </span>
                            )}
                          </span>
                        </TableCell>
                        <TableCell className={cn(TD, 'text-sm tabular-nums', line.hasDue ? 'text-foreground' : 'text-muted-foreground')}>{line.hasDue ? line.due : 'No date yet'}</TableCell>
                      </TableRow>
                    )
                  })}
                </GroupRows>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {phase === 'ready' && table && table.counts.all > 0 && (
        <p className="text-xs tabular-nums text-muted-foreground">
          {table.counts.all} {plural(table.counts.all, 'task')} · {table.counts.done} done · {table.counts.late} late
        </p>
      )}
    </div>
  )
}
/** A group's header row (when there is more than one place a task can be) and its tasks. */
function GroupRows({ showHeader, group, children }: { showHeader: boolean; group: { name: string; done: number; total: number }; children: ReactNode }) {
  return (
    <>
      {showHeader && (
        <TableRow className="bg-muted/30 hover:bg-muted/30">
          <TableCell colSpan={4} className="px-4 py-2 text-sm font-medium text-foreground">
            {group.name}{' '}
            <span className="ml-1 text-xs font-normal tabular-nums text-muted-foreground">{group.done} of {group.total}</span>
          </TableCell>
        </TableRow>
      )}
      {children}
    </>
  )
}
