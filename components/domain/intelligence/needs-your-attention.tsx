'use client'

import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react'
import Link from 'next/link'
import { ArrowRight, Check, ChevronDown, Plus, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/components/auth/gtg-auth'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { cn } from '@/lib/utils'
import { getLaravelContext } from '@/lib/laravel-context'
import { menuRightsFrom, useRawMenu } from '@/components/domain/crm/people/people-rights'
import { TASK_MY_TASKS_ACCESS_LINK } from '@/lib/gtg-navigation'
import { TASK_CREATE_ACCESS_LINK, NO_TASK_RIGHT_SENTENCE, mayCreateTask } from '@/lib/task/create-right'
import { myTasksTaskHref } from '@/lib/task/task-link'
import { CHIP_TONE } from '@/lib/org-accounts/tones'
import { attentionFailureSentence, attentionView, fingerprint, headlineSources, isCompleted, isLookupFingerprint, showingLine, taskDraft, type FindingTaskDraft } from '@/lib/intelligence-center/attention'
import { severityLabel } from '@/lib/intelligence-center/model'
import { CHIP_BASE, LINK_CLASS, NOTICE, SEVERITY_CHIP, SEVERITY_EDGE } from '@/lib/intelligence-center/tones'
import { intelligenceService } from '@/services/intelligence/intelligence-service'
import type { Insight, IntelligenceApi } from '@/services/intelligence/types'
import { findingTasksService, type FindingTask, type FindingTaskItems, type FindingTasksApi } from '@/services/task/finding-tasks'
import { INTELLIGENCE_CENTER_PATH } from './contextual-insights'
import { useIntelligenceLoad } from './use-intelligence-load'

/** What the card gives the Assign Task form: the form the whole product creates tasks with, started from the finding. */
export interface ComposerProps {
  isOpen: boolean
  onClose: () => void
  initialTitle?: string
  initialDescription?: string
  initialAssigneeId?: string
  initialDueDate?: string
  /** The server's key for this finding, this person and this week: a second press gives back the first task instead of making another. */
  idempotencyKey?: string
  /** The id of the task the form just made (the first one when it made several). */
  onCreatedTaskId?: (taskId: string) => void
}

type Composer = ComponentType<ComposerProps>

/** Fetches the real Assign Task form. Done when the first "Create task" is pressed, not with the dashboard: every dashboard would otherwise carry the whole form for a button most visits never press. */
async function loadCreateTaskModal(): Promise<Composer> {
  const loaded = await import('../task/create-task-modal')
  return loaded.CreateTaskModal
}

interface NeedsYourAttentionProps {
  /** Injected for tests; defaults to the real service. */
  service?: IntelligenceApi
  /** Injected for tests; defaults to the real service. */
  tasks?: FindingTasksApi
  /** Injected for tests; when given, it is the form and nothing is fetched. Defaults to the real Assign Task form, fetched when it is first needed. */
  Composer?: Composer
  /** Injected for tests: how the form is fetched. Defaults to the real dynamic import. */
  loadComposer?: () => Promise<Composer>
  /** The clock, for the due date a task starts with. Injected for tests. */
  now?: () => Date
  /** For the grid the card sits in (a column span, say). The card is always as tall as its row. */
  className?: string
}

/** What is open on screen: one finding's Assign Task form. */
interface Composing {
  /** Counts the presses of "Create task", so a press made while the last one's line says the form could not open starts a new attempt instead of keeping that line. */
  serial: number
  fingerprint: string
  draft: FindingTaskDraft
  key: string | null
  assignee: string
}

const NO_ROWS: readonly Insight[] = []
const defaultNow = () => new Date()

/**
 * The card's frame: a widget of the dashboard (the same surface, the same small title as the widgets beside it), as tall as its row. The same frame holds every state, so the dashboard does not
 * change shape when the answer arrives. `count` is how many findings need a look in all, when the server counted them.
 */
function Frame({ children, state, checked, count, action, className }: { children: ReactNode; state: string; checked?: string | null; count?: number | null; action?: ReactNode; className?: string }) {
  return (
    <section
      aria-labelledby="needs-your-attention-title"
      data-intelligence-surface="needs_attention"
      data-intelligence-state={state}
      className={cn('@container flex h-full min-w-0 flex-col rounded-xl border border-border bg-card text-card-foreground shadow-card', className)}
    >
      <div className="p-4 pb-2">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <div className="flex min-w-0 items-center gap-2">
            <h2 id="needs-your-attention-title" className="text-sm font-semibold leading-none tracking-tight">Needs your attention</h2>
            {typeof count === 'number' && (
              <span data-count className="rounded-full border border-border bg-muted px-1.5 py-0.5 text-[11px] font-medium leading-none tabular-nums text-foreground">{count.toLocaleString('en-GB')}</span>
            )}
          </div>
          {action}
        </div>
        {checked && <p className="mt-1.5 text-[11px] text-muted-foreground" data-last-checked>{checked}</p>}
      </div>
      <div className="flex min-h-0 flex-1 flex-col p-4 pt-2">{children}</div>
    </section>
  )
}

/** A frame that says, calmly, that there is nothing to list: the widget keeps its place in the grid, and nobody is shown an error for a screen they may not use. */
function Quiet({ state, title, detail, className }: { state: string; title: string; detail: string; className?: string }) {
  return (
    <Frame state={state} className={className}>
      <div className="rounded-lg border border-dashed border-border px-3 py-4">
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
      </div>
    </Frame>
  )
}

type FormLoad = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; Form: Composer }

/**
 * The Assign Task form for one finding, and what the card says while the form is on its way.
 *
 * The form's code is fetched on the first press, so that press must answer at once ("Opening the form…") and a fetch that fails (a dropped connection, a new release replacing the old
 * files) must say so beside the button and leave the card, and the dashboard around it, where they are. The fetch is caught here: left to React it would reach the route's error boundary
 * and replace the whole dashboard. A form handed in as `Composer` is the form as it is, with nothing fetched.
 */
function FormHost({ Composer: Given, load, form }: { Composer?: Composer; load: () => Promise<Composer>; form: ComposerProps }) {
  const [fetched, setFetched] = useState<FormLoad>({ status: 'loading' })
  const closeButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (Given) return
    let current = true
    load().then(
      (Form) => { if (current) setFetched({ status: 'ready', Form }) },
      () => { if (current) setFetched({ status: 'failed' }) },
    )
    return () => { current = false }
  }, [Given, load])

  // The line that says the form did not open takes the keyboard to its "Close": the person is not left on a button that did nothing, and Close gives the focus back to that button.
  useEffect(() => {
    if (fetched.status === 'failed') closeButton.current?.focus()
  }, [fetched.status])

  const Form = Given ?? (fetched.status === 'ready' ? fetched.Form : null)
  if (Form) return <Form {...form} />

  if (fetched.status === 'failed') {
    return (
      <div role="alert" data-form-state="failed" className={cn(NOTICE.info, 'mt-3 flex flex-wrap items-center justify-between gap-2')}>
        <span>The form could not be opened. Check your connection and try again.</span>
        <Button ref={closeButton} type="button" size="sm" variant="outline" onClick={form.onClose}>Close</Button>
      </div>
    )
  }

  return <p role="status" data-form-state="opening" className="mt-3 text-xs text-muted-foreground">Opening the form…</p>
}

/**
 * NEEDS YOUR ATTENTION: the few findings from G2G Intelligence that a manager should act on, each with "Create task". A compact widget of the dashboard (30 Dec 2026: it used to be a full-width
 * card above the whole page): on the HR dashboard where Upcoming Events used to stand, on the other dashboard in its first row of widgets.
 *
 * It asks the Intelligence API for everything at "needs a look" and above (`severity=attention`, one page of 50), once when the dashboard opens, and takes five (lib/intelligence-center/attention.ts:
 * the best of each check first, so it is not five copies of one thing). The server decides who sees what: this card reads no table, counts nothing and keeps nothing.
 *
 * EACH FINDING IS TWO LINES AND A SOURCE: the title (two lines at most), the server's sentence with its figure (one line), the severity in words and where it comes from; a press on the title
 * opens the whole finding in place. The coloured edge is only a hint: the severity word is always printed.
 *
 * IT NEVER BLANKS THE DASHBOARD. It loads on its own and keeps its place in the grid in every state: the findings, "nothing needs your attention", or one calm line when the person may not see
 * Intelligence (401, 403), it is switched off (503), no check ran, or the person's own scope has nothing to say to a manager. A plain employee gets no frame at all, not even a loading one: that
 * frame would show for a few seconds on every dashboard visit and then vanish. (Neither dashboard mounts the card for a plain employee: showsAttentionCard in lib/intelligence-center/attention.ts.
 * This stays as the card's own rule for any other place that mounts it.) The Assign Task form's code is fetched when it is first needed, and a failed fetch is a line beside the button, never an
 * error that replaces the page (FormHost).
 *
 * WHO IS OFFERED "CREATE TASK" is Role and Permissions' call (lib/task/create-right.ts): Add on the Task Management Dashboard row, an administrator always. The lookup's `can_create` is the server's
 * word; a person without the right still reads the findings and sees the tasks they already made, and is told in one line what to ask for.
 *
 * "CREATE TASK" opens the Assign Task form (the one place the product makes tasks) with the finding's title, the server's suggested action, one line saying where the task came from, a due
 * date a week away and the viewer as the person it is for. The manager changes what they want and saves. The key the form sends with the create comes from the SERVER (the lookup below), made from the finding, the person and the
 * week, so pressing the button again gives back the first task, and the row says "Task created" after the form closes, and after a reload, for this manager only. What the guard does and
 * does not promise: a retry is safe, two clicks at the same instant are not (the form disables Save while it saves).
 */
export function NeedsYourAttention({ service = intelligenceService, tasks = findingTasksService, Composer, loadComposer = loadCreateTaskModal, now = defaultNow, className }: NeedsYourAttentionProps) {
  const { user } = useAuth()
  const { resolveAccessLink } = useSidebarNavigation()
  const { state, reload } = useIntelligenceLoad(() => service.insights({ severity: 'attention', per_page: 50 }).then((response) => response.data), 'needs-your-attention')

  const view = useMemo(() => (state.status === 'ready' ? attentionView(state.data) : null), [state])
  const rows = view?.kind === 'rows' ? view.rows : NO_ROWS
  const asked = rows.map((row) => fingerprint(row.key)).filter(isLookupFingerprint).join(',')

  // Which of these findings already have a task, and whether this person may create one: asked once for the rows on screen. An answer for other rows (an older answer) is not used.
  const [lookup, setLookup] = useState<{ asked: string; items: FindingTaskItems; canCreate: boolean | null; failed: boolean } | null>(null)
  useEffect(() => {
    if (asked === '') return
    let current = true
    tasks.lookup(asked.split(',')).then(
      (answer) => { if (current) setLookup({ asked, items: answer.items, canCreate: answer.canCreate, failed: false }) },
      () => { if (current) setLookup({ asked, items: {}, canCreate: null, failed: true }) },
    )
    return () => { current = false }
  }, [asked, tasks])
  const answered = lookup !== null && lookup.asked === asked ? lookup : null
  const waiting = asked !== '' && answered === null

  // Who is offered "Create task": Role and Permissions' answer (the lookup's `can_create`); until it comes, or when it cannot, the menu the person already holds (lib/task/create-right.ts).
  const { nodes: menuNodes } = useRawMenu()
  const sidebarAdd = useMemo(() => menuRightsFrom(menuNodes, [TASK_CREATE_ACCESS_LINK]).add, [menuNodes])
  const mayCreate = mayCreateTask({ serverSays: answered?.canCreate ?? null, role: user?.role, sidebarAdd })

  // Tasks made from this card since the page opened: the row says "Task created" at once, without asking again.
  const [made, setMade] = useState<Record<string, FindingTask>>({})
  const [composing, setComposing] = useState<Composing | null>(null)
  // The findings opened in place (a press on the title): the whole title and the whole sentence, instead of two lines and one.
  const [opened, setOpened] = useState<Record<string, boolean>>({})
  const opener = useRef<{ element: HTMLElement; fingerprint: string } | null>(null)
  const presses = useRef(0)

  // When the form closes, focus goes back to the button that opened it, or to the row's "Task created" line when that button has been replaced by it.
  useEffect(() => {
    if (composing !== null) return
    const from = opener.current
    if (!from) return
    opener.current = null
    const timer = window.setTimeout(() => {
      const target = from.element.isConnected
        ? from.element
        : Array.from(document.querySelectorAll<HTMLElement>('[data-finding-status]')).find((element) => element.dataset.findingStatus === from.fingerprint)
      target?.focus()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [composing])

  function openComposer(row: Insight, element: HTMLElement) {
    const print = fingerprint(row.key)
    opener.current = { element, fingerprint: print }
    presses.current += 1
    setComposing({
      serial: presses.current,
      fingerprint: print,
      draft: taskDraft(row, now()),
      key: answered?.items[print]?.key ?? null,
      assignee: getLaravelContext(user).userId,
    })
  }

  const quiet = user?.role === 'employee'

  if (state.status === 'loading') {
    if (quiet) return null
    return (
      <Frame state="loading" className={className}>
        <div role="status" aria-label="Checking what needs your attention" className="space-y-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="space-y-1.5">
              <Skeleton className="h-3.5 w-full motion-reduce:animate-none" />
              <Skeleton className="h-3 w-3/4 motion-reduce:animate-none" />
            </div>
          ))}
        </div>
      </Frame>
    )
  }

  if (state.status === 'error') {
    if (quiet) return null
    // Not allowed (401, 403) or switched off (503): one calm line, not an error on somebody's dashboard.
    if (state.failure.kind === 'unauthenticated' || state.failure.kind === 'forbidden') {
      return <Quiet state="unavailable" title="Intelligence is not open to your role" detail="Nothing is listed here for you." className={className} />
    }
    if (state.failure.kind === 'unavailable') {
      return <Quiet state="unavailable" title="Intelligence is switched off right now" detail="Nothing is listed here until it is back." className={className} />
    }
    return (
      <Frame state="error" className={className}>
        <div role="alert" className={cn(NOTICE.info, 'flex flex-wrap items-center justify-between gap-2')}>
          <span>{attentionFailureSentence(state.failure)}</span>
          {state.failure.retryable && (
            <Button size="sm" variant="outline" onClick={reload}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Try again
            </Button>
          )}
        </div>
      </Frame>
    )
  }

  if (!view || view.kind === 'hidden') {
    return <Quiet state="hidden" title="Nothing to show yet" detail="No check has anything for you to act on right now." className={className} />
  }

  if (view.kind === 'empty') {
    return (
      <Frame state="empty" checked={view.checked} className={className}>
        <div className="rounded-lg border border-dashed border-border px-3 py-4">
          <p className="text-sm font-medium">{view.title}</p>
          <p className="mt-1 text-xs text-muted-foreground">{view.detail}</p>
        </div>
      </Frame>
    )
  }

  const myTasks = resolveAccessLink(TASK_MY_TASKS_ACCESS_LINK)
  const showing = showingLine(view.rows.length, view.total)

  return (
    <Frame
      state="ready"
      checked={view.checked}
      count={view.total ?? view.rows.length}
      className={className}
      action={(
        <Link href={INTELLIGENCE_CENTER_PATH} className={cn(LINK_CLASS, 'text-xs')}>
          Open Intelligence
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      )}
    >
      <ul className="divide-y divide-border">
        {view.rows.map((row) => {
          const print = fingerprint(row.key)
          const task = made[print] ?? answered?.items[print]?.task ?? null
          const link = task ? myTasksTaskHref(myTasks, task.id) : null
          const sources = headlineSources(row)
          const open = opened[print] === true
          return (
            <li key={row.key} data-finding={print} data-severity={row.severity} className={cn('flex items-start gap-2 border-l-2 py-2 pl-2.5 first:pt-0 last:pb-0', SEVERITY_EDGE[row.severity])}>
              <div className="min-w-0 flex-1">
                <h3 className="text-[13px] font-semibold leading-snug">
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpened((current) => ({ ...current, [print]: !current[print] }))}
                    className="flex w-full items-start gap-1 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className={cn('min-w-0 flex-1', !open && 'line-clamp-2')}>{row.title}</span>
                    <ChevronDown className={cn('mt-0.5 size-3.5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', open && 'rotate-180')} aria-hidden="true" />
                  </button>
                </h3>
                <p className={cn('mt-0.5 text-xs text-muted-foreground', !open && 'line-clamp-1')}>
                  <span className={cn(CHIP_BASE, SEVERITY_CHIP[row.severity], 'mr-1.5 px-1.5 py-0 align-middle text-[10px]')} data-chip="severity">{severityLabel(row.severity)}</span>
                  {row.what_happened}
                </p>
                {sources.length > 0 && <p className={cn('mt-1 text-[11px] text-muted-foreground', !open && 'hidden')} data-source>Source: {sources.join(', ')}</p>}
              </div>
              <div className="shrink-0">
                {task ? (
                  <div className="flex flex-col items-end gap-1">
                    <span
                      tabIndex={-1}
                      data-finding-status={print}
                      className={cn(CHIP_BASE, CHIP_TONE.positive, 'rounded-full px-2 py-0.5 text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}
                    >
                      <Check className="size-3" aria-hidden="true" />
                      {isCompleted(task.status) ? 'Task completed' : 'Task created'}
                    </span>
                    {link && (
                      <Link href={link} className={cn(LINK_CLASS, 'text-xs')}>
                        Open task
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                ) : mayCreate ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="px-2"
                    data-action="create-task"
                    disabled={waiting}
                    aria-label={`Create task: ${row.title}`}
                    title="Create task"
                    onClick={(event) => openComposer(row, event.currentTarget)}
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    <span className="hidden @[26rem]:inline">Create task</span>
                  </Button>
                ) : null}
              </div>
            </li>
          )
        })}
      </ul>

      {!waiting && !mayCreate && <p className="mt-3 text-[11px] text-muted-foreground" data-no-task-right>{NO_TASK_RIGHT_SENTENCE}</p>}

      {answered?.failed && (
        <p className="mt-3 text-[11px] text-muted-foreground" data-lookup-failed>We could not check which of these already have a task, so a task may exist for one of them.</p>
      )}
      {view.withheld && <p className="mt-3 text-[11px] text-muted-foreground" data-withheld>{view.withheld}</p>}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 pt-3">
        <p className={cn(NOTICE.provisional, 'px-2 py-0.5 text-[11px]')}>Provisional thresholds</p>
        {showing && <p className="text-xs text-muted-foreground" data-more-findings>{showing}</p>}
      </div>

      {composing && (
        <FormHost
          key={composing.serial}
          Composer={Composer}
          load={loadComposer}
          form={{
            isOpen: true,
            initialTitle: composing.draft.title,
            initialDescription: composing.draft.description,
            initialAssigneeId: composing.assignee || undefined,
            initialDueDate: composing.draft.dueDate,
            idempotencyKey: composing.key ?? undefined,
            onClose: () => setComposing(null),
            onCreatedTaskId: (taskId) => {
              setMade((current) => ({ ...current, [composing.fingerprint]: { id: taskId, title: composing.draft.title, status: 'PENDING', due_date: composing.draft.dueDate } }))
            },
          }}
        />
      )}
    </Frame>
  )
}
