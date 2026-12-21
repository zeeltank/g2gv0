'use client'

/**
 * What a Talent lifecycle screen says when the server REFUSES it.
 *
 * A signed-in person whose profile cannot use a screen still opens it (the menu
 * right exists), and every data call comes back 403 "You do not have permission
 * to perform this action." The screens used to render that as a generic load
 * failure with a "Try again" button: pressing it can only produce the same
 * refusal. A refusal is not a fault, so it gets its own sentence and no retry;
 * a network failure or a 500 keeps "Try again".
 *
 * `isPermissionRefusal` takes the ApiError itself (status 403) or the message
 * string a hook already flattened, because several data hooks only keep the text.
 */

import * as React from 'react'
import { AlertCircle, Lock } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { ApiError } from '@/services/core'
import { cn } from '@/lib/utils'

const REFUSAL_TEXT =
  /do(?:es)? not have (?:the )?(?:permission|access|right)|not authori[sz]ed|unauthori[sz]ed|forbidden|access denied|permission denied|not permitted/i

/** True for a 403, or for the message text a 403 produces. */
export function isPermissionRefusal(failure: unknown): boolean {
  if (!failure) return false
  if (failure instanceof ApiError) return failure.status === 403 || REFUSAL_TEXT.test(failure.message)
  if (failure instanceof Error) return REFUSAL_TEXT.test(failure.message)
  if (typeof failure === 'string') return REFUSAL_TEXT.test(failure)
  return false
}

/** The one sentence every refused screen shows. */
export function accessDeniedText(screen: string): string {
  return `You do not have access to ${screen}. Ask an administrator for the permission.`
}

/**
 * A load failure, told apart: a refusal explains itself and offers nothing to
 * press; any other failure shows the server's words and "Try again".
 */
export function ScreenLoadError({
  screen,
  message,
  onRetry,
  className,
  compact = false,
}: {
  /** What was being opened, in sentence case: "Onboarding", "the audit log". */
  screen: string
  message: string | null | undefined
  onRetry?: () => void
  className?: string
  /** Inline strip for a panel inside a screen, rather than a full-height notice. */
  compact?: boolean
}) {
  if (!message) return null
  const refused = isPermissionRefusal(message)

  if (compact) {
    return (
      <div
        role="alert"
        className={cn(
          'flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm',
          refused ? 'border-border bg-muted/30 text-foreground' : 'border-destructive/30 bg-destructive/5 text-destructive',
          className,
        )}
      >
        <span>{refused ? accessDeniedText(screen) : message}</span>
        {!refused && onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        )}
      </div>
    )
  }

  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center gap-2 rounded-lg border px-6 py-16 text-center',
        refused ? 'border-border bg-muted/20' : 'border-destructive/30 bg-destructive/5',
        className,
      )}
    >
      {refused ? (
        <Lock className="size-6 text-muted-foreground" aria-hidden="true" />
      ) : (
        <AlertCircle className="size-6 text-destructive" aria-hidden="true" />
      )}
      <p className="text-sm font-semibold text-foreground">
        {refused ? accessDeniedText(screen) : `${screen} could not be loaded`}
      </p>
      {!refused && <p className="max-w-md text-sm text-muted-foreground">{message}</p>}
      {!refused && onRetry && (
        <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  )
}
