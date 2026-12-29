'use client'

import { useId } from 'react'
import Link from 'next/link'
import { CircleAlert, TriangleAlert } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { cn } from '@/lib/utils'
import { accountLabel, accountState } from '@/lib/social/composer-state'
import type { SocialAccount, SocialTarget } from '@/services/social'
import { PLATFORM_META, PlatformIcon, platformLabel } from './social-platform'
import { EASE, FOCUS_RING, TONE_BOX, TONE_TEXT } from './social-composer-tones'

export interface AccountPickerProps {
  accounts: readonly SocialAccount[]
  selected: readonly number[]
  onToggle: (id: number) => void
  /** Accounts one post may go to. */
  max: number
  now: Date
  /** An administrator can fix a stopped account on the Connectors screen, so they are given the link. */
  canDecide: boolean
  /** Accounts of the post being edited that are no longer connected. */
  removed?: readonly SocialTarget[]
  disabled?: boolean
}

/** Where the person chooses the accounts. A row that cannot be chosen says why, in one sentence, where the person is looking. */
export function SocialAccountPicker({ accounts, selected, onToggle, max, now, canDecide, removed = [], disabled = false }: AccountPickerProps) {
  const base = useId()

  if (accounts.length === 0) {
    return (
      <div className="rounded-lg border-2 border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
        <p className="font-medium text-foreground">No account is connected yet.</p>
        <p className="mt-1">An administrator connects a Facebook Page, an Instagram account or a LinkedIn page on the Connectors screen.</p>
        {canDecide && <Link href="/ingestion" className="mt-2 inline-block font-medium text-primary underline underline-offset-4">Open Connectors</Link>}
      </div>
    )
  }

  const full = selected.length >= max
  return (
    <div className="space-y-3">
      {removed.length > 0 && (
        <p role="status" className={cn('flex items-start gap-2 rounded-lg border px-3 py-2 text-sm text-foreground', TONE_BOX.error)}>
          <CircleAlert className={cn('mt-0.5 size-4 shrink-0', TONE_TEXT.error)} aria-hidden="true" />
          <span>
            No longer connected: {removed.map((target) => `${platformLabel(target.platform)} ${target.account_name ?? ''}`.trim()).join(', ')}. Choose an account and save.
          </span>
        </p>
      )}
      <ul className={cn('grid grid-cols-1 gap-2', accounts.length > 3 && '@xl:grid-cols-2')}>
        {accounts.map((account) => {
          const state = accountState(account, now)
          const isChosen = selected.includes(account.id)
          const blockedByLimit = !isChosen && full && state.selectable
          const unavailable = !isChosen && (!state.selectable || blockedByLimit)
          const rowDisabled = disabled || unavailable
          const meta = PLATFORM_META[account.platform]
          const note = state.reason ?? (blockedByLimit ? `You can post to up to ${max} accounts at once.` : null)
          const noteId = `${base}-${account.id}-note`
          return (
            <li key={account.id}>
              <label
                className={cn(
                  'flex min-h-14 items-start gap-3 rounded-lg border px-3 py-2.5',
                  EASE,
                  'focus-within:ring-3 focus-within:ring-ring/50',
                  isChosen ? 'border-primary bg-primary/5' : 'border-border bg-card',
                  rowDisabled ? 'cursor-not-allowed bg-muted/40' : 'cursor-pointer hover:border-primary/50 hover:bg-accent/40',
                )}
              >
                <Checkbox
                  checked={isChosen}
                  disabled={rowDisabled}
                  onCheckedChange={() => onToggle(account.id)}
                  aria-describedby={note || state.warning ? noteId : undefined}
                  className="mt-0.5 focus-visible:ring-offset-0"
                />
                <PlatformIcon platform={account.platform} boxed className="mt-px" />
                <span className="min-w-0 flex-1">
                  <span className={cn('block truncate text-sm font-medium', rowDisabled && !isChosen ? 'text-muted-foreground' : 'text-foreground')}>{accountLabel(account)}</span>
                  <span className="block text-xs text-muted-foreground">{meta.label} {meta.accountNoun}</span>
                  {(note || state.warning) && (
                    <span id={noteId} className={cn('mt-1 flex items-start gap-1.5 text-xs', note ? 'text-muted-foreground' : TONE_TEXT.warning)}>
                      {!note && <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />}
                      <span>{note ?? state.warning}</span>
                    </span>
                  )}
                </span>
              </label>
              {canDecide && state.fixOnConnectors && (
                <Link href="/ingestion" className={cn('ml-3 inline-flex min-h-11 items-center rounded-sm px-1 text-xs font-medium text-primary underline underline-offset-4 md:min-h-0 md:pt-1', FOCUS_RING)}>
                  Open Connectors
                </Link>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
