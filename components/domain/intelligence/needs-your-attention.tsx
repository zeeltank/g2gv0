'use client'

import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react'
import Link from 'next/link'
import { ArrowRight, Check, Plus, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/components/auth/gtg-auth'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { cn } from '@/lib/utils'
import { getLaravelContext } from '@/lib/laravel-context'
import { menuRightsFrom, useRawMenu } from '@/components/domain/crm/people/people-rights'
import { TASK_MY_TASKS_ACCESS_LINK } from '@/lib/gtg-navigation'
import { FINDING_TASK_ACCESS_LINK, NO_TASK_RIGHT_SENTENCE, mayCreateFromFinding } from '@/lib/intelligence-center/task-right'
import { myTasksTaskHref } from '@/lib/task/task-link'
import { CHIP_TONE } from '@/lib/org-accounts/tones'
import { attentionFailureSentence, attentionView, fingerprint, headlineSources, isCompleted, isLookupFingerprint, showingLine, taskDraft, type FindingTaskDraft } from '@/lib/intelligence-center/attention'
import { severityLabel } from '@/lib/intelligence-center/model'
import { CHIP_BASE, LINK_CLASS, NOTICE, SEVERITY_CHIP } from '@/lib/intelligence-center/tones'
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

/** The card's frame: one titled region. The same frame holds every state, so the dashboard does not change shape when the answer arrives. */
function Frame({ children, state, checked, className }: { children: ReactNode; state: string; checked?: string | null; className?: string }) {
  return (
    <section
      aria-labelledby="needs-your-attention-title"
      data-intelligence-surface="needs_attention"
      data-intelligence-state={state}
      className={cn('mb-6 rounded-xl border border-border/70 bg-card p-4 text-foreground sm:p-5', className)}
    >
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="needs-your-attention-title" className="text-sm font-semibold">Needs your attention</h2>
        {checked && <p className="text-xs text-muted-foreground" data-last-checked>{checked}</p>}
      </div>
      {children}
    </section>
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
 * NEEDS YOUR ATTENTION: the few findings from G2G Intelligence that a manager should act on, each with "Create task".
 *
 * It asks the Intelligence API for everything at "needs a look" and above (`severity=attention`, one page of 50), once when the dashboard opens, and takes five (lib/intelligence-center/attention.ts:
 * the best of each check first, so it is not five copies of one thing). The server decides who sees what: this card reads no table, counts nothing and keeps nothing.
 *
 * IT NEVER BLANKS THE DASHBOARD. It loads on its own, and renders NOTHING when the person may not see Intelligence (401, 403, 503), when no check ran, or when the person's own scope has nothing
 * to say to a manager. A plain employee sees no loading frame either: that frame would show for a few seconds on every dashboard visit and then vanish. (The dashboard does not mount the card
 * for a plain employee at all: showsAttentionCard in lib/intelligence-center/attention.ts. This stays as the card's own rule for any other place that mounts it.) The Assign Task form's code is
 * fetched when it is first needed, and a failed fetch is a line beside the button, never an error that replaces the page (FormHost).
 *
 * WHO IS OFFERED "CREATE TASK" is Role and Permissions' call (lib/intelligence-center/task-right.ts): Add on the Task Management Dashboard row, an administrator always. The lookup's `can_create` is
 * the server's word; a person without the right still reads the findings and sees the tasks they already made, and is told in one line what to ask for.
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

  // Who is offered "Create task": Role and Permissions' answer (the lookup's `can_create`); until it comes, or when it cannot, the menu the person already holds (lib/intelligence-center/task-right.ts).
  const { nodes: menuNodes } = useRawMenu()
  const sidebarAdd = useMemo(() => menuRightsFrom(menuNodes, [FINDING_TASK_ACCESS_LINK]).add, [menuNodes])
  const mayCreate = mayCreateFromFinding({ serverSays: answered?.canCreate ?? null, role: user?.role, sidebarAdd })

  // Tasks made from this card since the page opened: the row says "Task created" at once, without asking again.
  const [made, setMade] = useState<Record<string, FindingTask>>({})
  const [composing, setComposing] = useState<Composing | null>(null)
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
        <div role="status" aria-label="Checking what needs your attention" className="space-y-2">
          <Skeleton className="h-4 w-2/3 motion-reduce:animate-none" />
          <Skeleton className="h-10 w-full motion-reduce:animate-none" />
        </div>
      </Frame>
    )
  }

  if (state.status === 'error') {
    // Not allowed (401, 403) or switched off (503): nothing at all, not an error on somebody's dashboard.
    if (quiet || state.failure.kind === 'unauthenticated' || state.failure.kind === 'forbidden' || state.failure.kind === 'unavailable') return null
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

  if (!view || view.kind === 'hidden') return null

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
    <Frame state="ready" checked={view.checked} className={className}>
      <ul className="divide-y divide-border">
        {view.rows.map((row) => {
          const print = fingerprint(row.key)
          const task = made[print] ?? answered?.items[print]?.task ?? null
          const link = task ? myTasksTaskHref(myTasks, task.id) : null
          const sources = headlineSources(row)
          return (
            <li key={row.key} data-finding={print} data-severity={row.severity} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 space-y-1">
                <span className={cn(CHIP_BASE, SEVERITY_CHIP[row.severity])} data-chip="severity">{severityLabel(row.severity)}</span>
                <h3 className="text-sm font-semibold">{row.title}</h3>
                <p className="text-sm">{row.what_happened}</p>
                {sources.length > 0 && <p className="text-xs text-muted-foreground" data-source>Source: {sources.join(', ')}</p>}
              </div>
              <div className="shrink-0 sm:pt-0.5">
                {task ? (
                  <div className="flex flex-col items-start gap-1 sm:items-end">
                    <span
                      tabIndex={-1}
                      data-finding-status={print}
                      className={cn(CHIP_BASE, CHIP_TONE.positive, 'rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}
                    >
                      <Check className="size-3" aria-hidden="true" />
                      {isCompleted(task.status) ? 'Task completed' : 'Task created'}
                    </span>
                    {link && (
                      <Link href={link} className={LINK_CLASS}>
                        Open task
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                ) : mayCreate ? (
                  <Button
                    type="button"
                    data-action="create-task"
                    disabled={waiting}
                    aria-label={`Create task: ${row.title}`}
                    onClick={(event) => openComposer(row, event.currentTarget)}
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    Create task
                  </Button>
                ) : null}
              </div>
            </li>
          )
        })}
      </ul>

      {!waiting && !mayCreate && <p className="mt-3 text-xs text-muted-foreground" data-no-task-right>{NO_TASK_RIGHT_SENTENCE}</p>}

      {answered?.failed && (
        <p className="mt-3 text-xs text-muted-foreground" data-lookup-failed>We could not check which of these already have a task, so a task may exist for one of them.</p>
      )}
      {view.withheld && <p className="mt-3 text-xs text-muted-foreground" data-withheld>{view.withheld}</p>}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className={cn(NOTICE.provisional, 'py-1')}>Provisional thresholds</p>
        {showing && <p className="text-xs text-muted-foreground" data-more-findings>{showing}</p>}
        <Link href={INTELLIGENCE_CENTER_PATH} className={LINK_CLASS}>
          Open Intelligence
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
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
