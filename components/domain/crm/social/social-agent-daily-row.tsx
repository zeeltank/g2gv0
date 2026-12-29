'use client'

/**
 * One daily agent: what it is told to do (products, accounts, the time), whether a person checks what it writes, how its last run went, and what the person can do now: run it,
 * pause or resume it, read its history, delete it. Nothing is guessed: every change shows the server's answer, and one that is refused says why in the row itself, next to the
 * button that was pressed.
 */
import { useId, useState } from 'react'
import { ChevronDown, ClipboardCheck, Loader2, Play, Trash2, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { StatusBadge } from '@/components/ui/status-badge'
import { useReturnFocus } from '@/hooks/use-return-focus'
import type { LaravelContext } from '@/lib/laravel-context'
import {
  AUTO_CAUTION, NOT_RUN_YET, accountsCaution, accountsView, deleteWords, nextRunLabel, productsLine, runAutoWords, runErrorSentence, runHeadline, runProgress, scheduleLine, shownRun, statusSwitch,
} from '@/lib/social/agent-daily-model'
import { PICTURE_SOURCE_LABEL, REVIEW_LABEL, isRunWorking } from '@/lib/social/agent-words'
import { cn } from '@/lib/utils'
import type { SocialAccount } from '@/services/social'
import type { DailyAgent } from '@/services/social/agent'
import { RunChip, SocialAgentDailyHistory, postStateLabel } from './social-agent-daily-history'
import { TONE_BOX, TONE_TEXT } from './social-composer-tones'
import { PlatformStack, formatWhen } from './social-platform'
import { useAgentActions, type DailyAgentsList } from './use-daily-agents'

const LABEL = 'pt-px text-xs text-muted-foreground'

export interface SocialAgentDailyRowProps {
  agent: DailyAgent
  context: LaravelContext
  accounts: readonly SocialAccount[]
  /** Product names by key. */
  labels: Readonly<Record<string, string>>
  list: Pick<DailyAgentsList, 'reload' | 'replaceAgent' | 'removeAgent' | 'setLastRun'>
  /** The moment the agents were last read: "Next: Today 10:00" is worked out from it. */
  now: Date
  /** One plain sentence about what the server did (the drawer shows it as its message). */
  notify: (message: string) => void
  /** The agent was deleted and its row is gone: the drawer decides where focus goes. */
  onRemoved: () => void
  onOpenPost?: (postId: number) => void
}

export function SocialAgentDailyRow({ agent, context, accounts, labels, list, now, notify, onRemoved, onOpenPost }: SocialAgentDailyRowProps) {
  const nameId = useId()
  const historyId = useId()
  const [historyOpen, setHistoryOpen] = useState(false)
  const [asking, setAsking] = useState<'run' | 'delete' | null>(null)
  const returnFocus = useReturnFocus()
  const { busy, error, liveRun, progressError, runNow, toggleStatus, remove } = useAgentActions({ context, agent, list, notify })

  const shown = shownRun(agent.last_run, liveRun)
  const working = Boolean(shown && isRunWorking(shown.status))
  const progress = runProgress(shown, liveRun)
  // A run that is still being worked on has no headline until the post is written: the chip and the progress line already say what it is doing.
  const headline = shown ? (working ? (shown.headline?.trim() ?? '') : runHeadline(shown)) : ''
  const problem = shown ? runErrorSentence(shown) : null
  const post = shown?.post ?? null
  const postState = postStateLabel(post)
  const when = shown ? formatWhen(shown.created_at, { zone: true }) : ''

  const accountsInfo = accountsView(agent, accounts)
  const accountsNote = accountsCaution(agent, accountsInfo)
  const sw = statusSwitch(agent)
  const deleteText = deleteWords(agent)
  const runText = runAutoWords(agent)
  const auto = agent.approval === 'auto'
  const on = agent.status === 'active'

  return (
    <li data-agent-id={agent.id} aria-busy={busy !== null} className="space-y-3 py-5 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <h3 id={nameId} className="min-w-0 break-words text-sm font-semibold text-foreground">{agent.name}</h3>
        <StatusBadge variant={on ? 'active' : 'inactive'} size="sm" className="shrink-0">{on ? 'Active' : 'Paused'}</StatusBadge>
      </div>

      <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-2.5 text-sm">
        <dt className={LABEL}>Products</dt>
        <dd className="min-w-0 break-words text-foreground">{productsLine(agent.product_keys, labels)}</dd>

        <dt className={LABEL}>Accounts</dt>
        <dd className="min-w-0 space-y-1">
          {accountsInfo.names.length > 0 ? (
            <span className="flex items-center gap-2">
              <PlatformStack platforms={accountsInfo.platforms} className="shrink-0" />
              <span className="min-w-0 break-words text-foreground">{accountsInfo.names.join(', ')}</span>
            </span>
          ) : (
            <span className="text-muted-foreground">No account</span>
          )}
          {accountsNote && <p className={cn('text-xs', TONE_TEXT.warning)}>{accountsNote}</p>}
        </dd>

        <dt className={LABEL}>Schedule</dt>
        <dd className="min-w-0">
          <span className="block text-foreground">{scheduleLine(agent)}</span>
          <span className="block text-xs text-muted-foreground">{nextRunLabel(agent, now)}</span>
        </dd>

        <dt className={LABEL}>Review</dt>
        <dd className="min-w-0 space-y-1">
          <StatusBadge variant={auto ? 'warning' : 'default'} size="sm">
            {auto ? <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" /> : <ClipboardCheck className="size-3.5 shrink-0" aria-hidden="true" />}
            {REVIEW_LABEL[agent.approval]}
          </StatusBadge>
          {auto && <p className={cn('text-xs', TONE_TEXT.warning)}>{AUTO_CAUTION}</p>}
        </dd>

        <dt className={LABEL}>Last run</dt>
        <dd className="min-w-0 space-y-1.5" aria-live="polite">
          {shown ? (
            <>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <RunChip status={shown.status} />
                {headline && <span className="min-w-0 break-words font-medium text-foreground">{headline}</span>}
              </div>
              {progress && (
                <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                  <Loader2 className="mt-0.5 size-3.5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  <span className="min-w-0 break-words">{progress}</span>
                </p>
              )}
              {progressError && <p className="text-xs text-muted-foreground">{`${progressError} It is being tried again.`}</p>}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {shown.image_provider && <StatusBadge variant="default" size="sm">{PICTURE_SOURCE_LABEL[shown.image_provider]}</StatusBadge>}
                {postState && <span>{`Post: ${postState}`}</span>}
                {when && <span>{when}</span>}
              </div>
              {problem && (
                <p className={cn('flex items-start gap-1.5 text-xs', TONE_TEXT.error)}>
                  <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 break-words">{problem}</span>
                </p>
              )}
              {post && onOpenPost && (
                <Button type="button" size="sm" variant="outline" aria-describedby={nameId} onClick={() => onOpenPost(post.id)}>Open post</Button>
              )}
            </>
          ) : (
            <span className="text-muted-foreground">{NOT_RUN_YET}</span>
          )}
        </dd>
      </dl>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button" size="lg" variant="outline" aria-describedby={nameId} disabled={busy !== null || working}
          onClick={(event) => {
            if (!auto) { void runNow(); return }
            returnFocus.remember(event.currentTarget)
            setAsking('run')
          }}
        >
          {busy === 'run' || working ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Play className="size-4" aria-hidden="true" />}
          {busy === 'run' ? 'Starting…' : working ? 'Running…' : 'Run now'}
        </Button>
        <Button type="button" size="lg" variant="outline" aria-describedby={nameId} disabled={busy !== null} onClick={() => void toggleStatus()}>
          {busy === 'status' ? sw.busy : sw.label}
        </Button>
        <Button
          type="button" size="lg" variant="ghost" aria-describedby={nameId} aria-expanded={historyOpen} aria-controls={historyOpen ? historyId : undefined}
          onClick={() => setHistoryOpen((open) => !open)}
        >
          History
          <ChevronDown className={cn('size-4 transition-transform duration-150 motion-reduce:transition-none', historyOpen && 'rotate-180')} aria-hidden="true" />
        </Button>
        <Button
          type="button" size="lg" variant="ghost" aria-describedby={nameId} disabled={busy !== null} className={cn('ml-auto hover:text-destructive', TONE_TEXT.error)}
          onClick={(event) => {
            returnFocus.remember(event.currentTarget)
            setAsking('delete')
          }}
        >
          <Trash2 className="size-4" aria-hidden="true" />
          {busy === 'delete' ? 'Deleting…' : 'Delete'}
        </Button>
      </div>

      {error && <p role="alert" className={cn('rounded-lg border px-3 py-2 text-sm text-foreground', TONE_BOX.error)}>{error}</p>}

      {historyOpen && (
        <SocialAgentDailyHistory
          id={historyId} context={context} agentId={agent.id} agentName={agent.name} onOpenPost={onOpenPost}
          version={`${agent.last_run?.id ?? 0}:${agent.last_run?.status ?? ''}:${agent.last_run?.post?.status ?? ''}`}
        />
      )}

      {asking === 'delete' && (
        <ConfirmDialog
          open onOpenChange={(next) => { if (!next) setAsking(null) }} title={deleteText.title} description={deleteText.description} confirmLabel={deleteText.label}
          onCloseAutoFocus={returnFocus.onCloseAutoFocus}
          onConfirm={() => {
            setAsking(null)
            void remove().then((gone) => { if (gone) onRemoved() })
          }}
        />
      )}
      {asking === 'run' && (
        <ConfirmDialog
          open onOpenChange={(next) => { if (!next) setAsking(null) }} title={runText.title} description={runText.description} confirmLabel={runText.label}
          tone="default" onCloseAutoFocus={returnFocus.onCloseAutoFocus}
          onConfirm={() => {
            setAsking(null)
            void runNow()
          }}
        />
      )}
    </li>
  )
}
