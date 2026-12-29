'use client'

/**
 * The last runs of one daily agent, newest first: when it ran, what it wrote, which picture source made the picture, how it ended (and why, in the server's own sentence, when it
 * did not), and a way into the post. It is read when the section opens and again whenever the agent's last run changes, so a run that finishes while the section is open appears.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, Hourglass, Loader2, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import type { LaravelContext } from '@/lib/laravel-context'
import { HISTORY_LIMIT, NO_HISTORY, lastRunTone, runErrorSentence, runHeadline } from '@/lib/social/agent-daily-model'
import { PICTURE_SOURCE_LABEL, RUN_STATUS_LABEL } from '@/lib/social/agent-words'
import { errorSentence } from '@/lib/social/workspace-errors'
import { cn } from '@/lib/utils'
import type { SocialStatus } from '@/services/social'
import { socialAgentService, type AgentRunStatus, type AgentRunSummary } from '@/services/social/agent'
import { TONE_BOX, TONE_TEXT } from './social-composer-tones'
import { STATUS_META, formatWhen } from './social-platform'

const TONE = {
  working: { variant: 'processing', Icon: Loader2, spin: true },
  attention: { variant: 'pending', Icon: Hourglass, spin: false },
  good: { variant: 'success', Icon: CheckCircle2, spin: false },
  bad: { variant: 'error', Icon: TriangleAlert, spin: false },
} as const

/** How a run stands, as the one chip every run wears here and in the agent's row: icon and word, so colour is never the only signal. */
export function RunChip({ status, className }: { status: AgentRunStatus; className?: string }) {
  const tone = lastRunTone({ status })
  if (tone === 'none') return null
  const { variant, Icon, spin } = TONE[tone]
  return (
    <StatusBadge variant={variant} size="sm" className={className}>
      <Icon className={cn('size-3.5 shrink-0', spin && 'animate-spin motion-reduce:animate-none')} aria-hidden="true" />
      {RUN_STATUS_LABEL[status]}
    </StatusBadge>
  )
}

/** Where the post the run made stands now ("Waiting for approval"), in the module's own words for a post status. */
export function postStateLabel(post: AgentRunSummary['post']): string | null {
  return post ? (STATUS_META[post.status as SocialStatus]?.label ?? null) : null
}

interface Runs {
  runs: AgentRunSummary[] | null
  error: string
}

function useRuns(context: LaravelContext, agentId: number, version: string) {
  const [state, setState] = useState<Runs>({ runs: null, error: '' })
  const [attempt, setAttempt] = useState(0)
  // The context is a new object on many renders and must not restart the read: the read takes whatever it is at the time.
  const contextRef = useRef(context)
  useEffect(() => {
    contextRef.current = context
  })
  useEffect(() => {
    // Each pass owns its own flag: a pass that was replaced (the agent ran again) or closed (the section went away) can no longer fill the screen.
    let alive = true
    void (async () => {
      try {
        const answer = await socialAgentService.runs(contextRef.current, { agentId, limit: HISTORY_LIMIT })
        const runs = answer?.data?.runs
        if (!Array.isArray(runs)) throw new Error('The history could not be read.')
        if (alive) setState({ runs, error: '' })
      } catch (reason) {
        if (alive) setState((current) => ({ ...current, error: errorSentence(reason, 'The history could not be read.') }))
      }
    })()
    return () => { alive = false }
  }, [agentId, version, attempt])
  const retry = useCallback(() => {
    setState((current) => ({ ...current, error: '' }))
    setAttempt((count) => count + 1)
  }, [])
  return { ...state, retry }
}

function HistoryRun({ run, onOpenPost }: { run: AgentRunSummary; onOpenPost?: (postId: number) => void }) {
  const problem = runErrorSentence(run)
  const post = postStateLabel(run.post)
  const when = formatWhen(run.created_at, { zone: true })
  return (
    <li className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="line-clamp-2 break-words text-sm font-medium text-foreground">{runHeadline(run)}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span>{when || 'Time not known'}</span>
          {run.image_provider && <span>{PICTURE_SOURCE_LABEL[run.image_provider]}</span>}
          <span>{run.source === 'daily' ? 'Daily run' : 'Run by hand'}</span>
          {post && <span>{`Post: ${post}`}</span>}
        </div>
        {problem && (
          <p className={cn('flex items-start gap-1.5 text-xs', TONE_TEXT.error)}>
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">{problem}</span>
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2">
        <RunChip status={run.status} />
        {run.post && onOpenPost && (
          <Button type="button" size="sm" variant="outline" aria-label={`Open post of ${when || 'this run'}`} onClick={() => onOpenPost(run.post!.id)}>
            Open post
          </Button>
        )}
      </div>
    </li>
  )
}

export function SocialAgentDailyHistory({ id, context, agentId, agentName, version, onOpenPost }: {
  /** The id the History button points at (`aria-controls`). */
  id: string
  context: LaravelContext
  agentId: number
  agentName: string
  /** Changes when the agent's last run changes, so the list is read again. */
  version: string
  onOpenPost?: (postId: number) => void
}) {
  const { runs, error, retry } = useRuns(context, agentId, version)
  return (
    <section id={id} aria-label={`History of ${agentName}`} className="space-y-3 border-t border-border pt-3">
      {runs === null && !error && (
        <div aria-busy="true">
          <p role="status" className="sr-only">Reading the history…</p>
          <div className="space-y-3" aria-hidden="true">
            <Skeleton className="h-4 w-2/3 motion-reduce:animate-none" />
            <Skeleton className="h-3 w-1/2 motion-reduce:animate-none" />
            <Skeleton className="h-4 w-3/5 motion-reduce:animate-none" />
          </div>
        </div>
      )}
      {error && (
        <div role="alert" className={cn('flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm text-foreground', TONE_BOX.error)}>
          <span className="min-w-0 break-words">{error}</span>
          <Button type="button" size="sm" variant="outline" onClick={retry}>Try again</Button>
        </div>
      )}
      {runs && runs.length === 0 && <p className="text-sm text-muted-foreground">{NO_HISTORY}</p>}
      {runs && runs.length > 0 && (
        <>
          <ol aria-label={`Runs of ${agentName}, newest first`} className="divide-y divide-border">
            {runs.map((run) => <HistoryRun key={run.id} run={run} onOpenPost={onOpenPost} />)}
          </ol>
          {runs.length >= HISTORY_LIMIT && <p className="text-xs text-muted-foreground">{`Showing the last ${HISTORY_LIMIT} runs.`}</p>}
        </>
      )}
    </section>
  )
}
