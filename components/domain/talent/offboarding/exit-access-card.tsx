'use client'

/**
 * Talent Management -> Offboarding -> an exit case: the "two doors" card.
 *
 * Once the last working day has passed a person who left can open only their own payslips and documents (the first door, "Work access"), and when the days after it are over their login is
 * switched off (the second door, "Login"). This card says where each door stands, who closed it and when, and gives HR the three things the server lets them do: close work access now, switch
 * the login off now, and give access back when the exit was withdrawn. The server decides which of the three are allowed (`can`) and says why when one is not (`why_not`); this only shows it.
 *
 * Every button asks one plain question first and does nothing until it is answered. A good answer replaces the card with the fresh one the server sends and shows the server's sentence quietly;
 * a refusal shows the server's sentence and leaves the card as it was. The card has its own four states: loading, nothing to show (the server has not got this yet), failed (the server's
 * own sentence and "Try again"), and no permission (one plain sentence, and no way to press anything).
 */

import * as React from 'react'
import { DoorClosed, DoorOpen, KeyRound, Lock, LockKeyhole } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import { useReturnFocus } from '@/hooks/use-return-focus'
import type { LaravelContext } from '@/lib/laravel-context'
import {
  ACTION_LABEL,
  NOT_SET_UP,
  NO_PERMISSION_ACCESS,
  accessLines,
  actionState,
  confirmWords,
  failureView,
  personName,
  restoredLine,
  type ActionState,
  type DoorLine,
  type DoorTone,
  type FailureView,
} from '@/lib/talent/exit-access'
import { exitAccessService, type AccessAction, type ExitAccess, type ExitAccessService } from '@/services/talent/exit-access'

type Loaded = { caseId: string; phase: 'ready'; card: ExitAccess } | { caseId: string; phase: 'failed'; failure: FailureView }

const TONE: Record<DoorTone, 'default' | 'warning' | 'inactive'> = { neutral: 'default', warning: 'warning', quiet: 'inactive' }

/** A pressable button, 44 pixels high so a thumb can reach it; the server's sentence in its place when it is not allowed. */
function ActionSlot({ state, action, busy, onPress }: { state: ActionState; action: AccessAction; busy: boolean; onPress: (action: AccessAction, event: React.MouseEvent<HTMLButtonElement>) => void }) {
  if (state.allowed) {
    return (
      <Button type="button" variant="outline" className="h-11 w-full sm:w-auto" disabled={busy} onClick={(event) => onPress(action, event)}>
        {ACTION_LABEL[action]}
      </Button>
    )
  }

  return state.why ? <p className="text-xs text-muted-foreground">{state.why}</p> : null
}

function Door({ line, icon, children }: { line: DoorLine; icon: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-background p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-muted-foreground" aria-hidden="true">{icon}</span>
          <h5 className="text-sm font-semibold text-foreground">{line.title}</h5>
        </div>
        <StatusBadge variant={TONE[line.tone]} size="sm">{line.word}</StatusBadge>
      </div>
      {line.sentence !== '' && <p className="break-words text-sm text-muted-foreground">{line.sentence}</p>}
      {line.note && <p className="break-words text-xs text-muted-foreground">{line.note}</p>}
      {children}
    </div>
  )
}

export interface ExitAccessCardProps {
  context: LaravelContext
  /** The exit case this is about (the id the offboarding endpoints take). */
  caseId: string | number
  /** Another service, for a test. */
  service?: ExitAccessService
  /** Called after one of the three buttons worked, so what sits beside the card can read itself again. */
  onChanged?: () => void
}

export function ExitAccessCard({ context, caseId, service = exitAccessService, onChanged }: ExitAccessCardProps) {
  const key = String(caseId)
  const headingId = React.useId()
  const focus = useReturnFocus()

  const [loaded, setLoaded] = React.useState<Loaded | null>(null)
  const [attempt, setAttempt] = React.useState(0)
  const [asking, setAsking] = React.useState<AccessAction | null>(null)
  // The question keeps its words while it fades out, so they do not vanish a moment before the box does.
  const [lastAsked, setLastAsked] = React.useState<AccessAction>('close_work')
  const [busy, setBusy] = React.useState(false)
  const [done, setDone] = React.useState<string | null>(null)
  const [trouble, setTrouble] = React.useState<string | null>(null)

  React.useEffect(() => {
    let alive = true

    service.getExitAccess(context, key).then(
      (response) => {
        if (alive) setLoaded({ caseId: key, phase: 'ready', card: response.data })
      },
      (error: unknown) => {
        if (alive) setLoaded({ caseId: key, phase: 'failed', failure: failureView(error, 'The access for this exit could not be loaded.') })
      },
    )

    return () => {
      alive = false
    }
  }, [service, context, key, attempt])

  // What is on screen is the answer for THIS case; for any other it is still loading.
  const current = loaded !== null && loaded.caseId === key ? loaded : null

  const retry = () => {
    setLoaded(null)
    setAttempt((count) => count + 1)
  }

  const ask = (action: AccessAction, event: React.MouseEvent<HTMLButtonElement>) => {
    focus.remember(event.currentTarget)
    setDone(null)
    setTrouble(null)
    setLastAsked(action)
    setAsking(action)
  }

  const press = async () => {
    const action = asking
    if (action === null || busy) return

    setBusy(true)
    setDone(null)
    setTrouble(null)

    try {
      const response =
        action === 'close_work'
          ? await service.closeWorkAccess(context, key)
          : action === 'switch_off_login'
            ? await service.switchOffLogin(context, key)
            : await service.restoreAccess(context, key)

      if (response.data && typeof response.data === 'object') setLoaded({ caseId: key, phase: 'ready', card: response.data })
      else retry()

      setDone((response.message ?? '').trim() || 'Done.')
      onChanged?.()
    } catch (error) {
      setTrouble(failureView(error, 'That did not work, and nothing was changed.').sentence)
    } finally {
      setBusy(false)
      setAsking(null)
    }
  }

  const card = current?.phase === 'ready' ? current.card : null
  const name = card ? personName(card) : 'this person'
  const words = confirmWords(lastAsked, name)

  let body: React.ReactNode

  if (current === null) {
    body = (
      <div role="status" aria-busy="true" aria-label="Loading access" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Skeleton className="h-24 w-full motion-reduce:animate-none" />
        <Skeleton className="h-24 w-full motion-reduce:animate-none" />
      </div>
    )
  } else if (current.phase === 'failed') {
    body =
      current.failure.kind === 'permission' ? (
        <p role="status" className="flex items-start gap-2 text-sm text-muted-foreground">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{NO_PERMISSION_ACCESS}</span>
        </p>
      ) : (
        <div role="alert" className="flex flex-col gap-3 rounded-lg border border-destructive/30 bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="break-words text-sm text-foreground">{current.failure.sentence}</p>
          <Button type="button" variant="outline" className="h-11 w-full sm:w-auto" onClick={retry}>
            Try again
          </Button>
        </div>
      )
  } else if (!current.card.available) {
    body = <p className="text-sm text-muted-foreground">{NOT_SET_UP}</p>
  } else {
    const lines = accessLines(current.card)
    const restored = restoredLine(current.card)
    const restore = actionState(current.card, 'restore')

    body = (
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {lines.work && (
            <Door line={lines.work} icon={current.card.work_access?.state === 'open' ? <DoorOpen className="size-4" /> : <DoorClosed className="size-4" />}>
              <ActionSlot state={actionState(current.card, 'close_work')} action="close_work" busy={busy} onPress={ask} />
            </Door>
          )}
          {lines.login && (
            <Door line={lines.login} icon={current.card.login?.state === 'on' ? <KeyRound className="size-4" /> : <LockKeyhole className="size-4" />}>
              <ActionSlot state={actionState(current.card, 'switch_off_login')} action="switch_off_login" busy={busy} onPress={ask} />
            </Door>
          )}
        </div>

        <p className="text-sm text-muted-foreground">{lines.rule}</p>
        {restored && <p className="text-xs text-muted-foreground">{restored}</p>}
        <ActionSlot state={restore} action="restore" busy={busy} onPress={ask} />
      </div>
    )
  }

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3">
      <h4 id={headingId} className="text-sm font-bold text-foreground">
        Access after leaving
      </h4>

      <div className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-sm">
        {body}

        {done && (
          <p role="status" className="text-sm text-muted-foreground">
            {done}
          </p>
        )}
        {trouble && (
          <p role="alert" className="break-words rounded-md border border-destructive/30 bg-card px-3 py-2 text-sm text-foreground">
            {trouble}
          </p>
        )}
      </div>

      <ConfirmDialog
        open={asking !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setAsking(null)
        }}
        title={words.title}
        description={words.description}
        confirmLabel={words.confirmLabel}
        tone={words.tone}
        busy={busy}
        onConfirm={() => void press()}
        onCloseAutoFocus={focus.onCloseAutoFocus}
      />
    </section>
  )
}
