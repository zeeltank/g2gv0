'use client'

import { useEffect, useId, useState, type KeyboardEvent } from 'react'
import Link from 'next/link'
import { ChevronDown, CircleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { cn } from '@/lib/utils'
import { accountLabel } from '@/lib/social/account-label'
import { accountState } from '@/lib/social/composer-state'
import { accountHealth, accountName, accountNotice, expiresIn } from '@/lib/social/workspace-accounts'
import type { SocialAccount, SocialTarget } from '@/services/social'
import { PLATFORM_META, platformLabel } from './social-platform'
import { AccountBadge, AccountPill } from './social-account-badge'
import { SocialAccountsNotice } from './social-accounts-notice'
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
  /** Whether the post being written has a video. Only `false` says anything: a ready account that takes only a video (YouTube) then carries the quiet note "Needs a video". Left out = no note. */
  hasVideo?: boolean
}

/** An account that takes only a video (YouTube): a picture or words alone cannot go to it. */
const takesOnlyVideo = (account: SocialAccount) => account.capabilities.video && !account.capabilities.image && !account.capabilities.text

/**
 * Where the person chooses the accounts: equal cards (checkbox, logo, name, network), two to a row, for the accounts that can publish. The accounts that cannot are not laid out as a block
 * of cards: ONE quiet line under the cards says how many, and "Show" lays them out as muted cards. Pressing a muted card (it never becomes chosen) says in one line why and who fixes it.
 * An account that is already chosen stays among the cards whatever its state, so it can always be taken off.
 */
export function SocialAccountPicker({ accounts, selected, onToggle, max, now, canDecide, removed = [], disabled = false, hasVideo }: AccountPickerProps) {
  const base = useId()
  const [open, setOpen] = useState(false)
  const [pressed, setPressed] = useState<number | null>(null)

  // The one-line notice goes away when the person presses anywhere else.
  useEffect(() => {
    if (pressed === null) return
    const away = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('[data-muted-card], [data-accounts-notice]')) return
      setPressed(null)
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [pressed])

  if (accounts.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-4 py-6 text-center">
        <div className="space-y-1 text-sm">
          <p className="font-medium text-foreground">No account is connected yet.</p>
          <p className="text-muted-foreground">An administrator connects a Facebook Page, an Instagram account or a LinkedIn page on the Connectors screen.</p>
        </div>
        {canDecide && <Button asChild variant="outline" size="lg" className="max-sm:h-11"><Link href="/ingestion">Open Connectors</Link></Button>}
      </div>
    )
  }

  const full = selected.length >= max
  // Cannot publish and not chosen: kept out of the cards, behind the quiet line.
  const aside = accounts.filter((account) => !accountState(account, now).selectable && !selected.includes(account.id))
  const cards = accounts.filter((account) => !aside.includes(account))
  const listId = `${base}-aside`
  const noticeId = `${base}-notice`
  const asideAccount = aside.find((account) => account.id === pressed) ?? null
  const notice = asideAccount ? accountNotice(asideAccount, now, canDecide) : null
  const count = aside.length
  const sentence = count === accounts.length
    ? (count === 1 ? 'The connected account is not enabled for publishing' : `All ${count} connected accounts are not enabled for publishing`)
    : `${count} more ${count === 1 ? 'account is' : 'accounts are'} not enabled for publishing`

  const press = (id: number) => setPressed((current) => (current === id ? null : id))
  const pressKey = (event: KeyboardEvent, id: number) => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); press(id) }
    else if (event.key === 'Escape') setPressed(null)
  }

  return (
    // Its own container: two cards to a row only when the picker itself is wide enough for a name beside a word, whatever the screen around it is.
    <div className="@container space-y-3">
      {removed.length > 0 && (
        <p role="status" className={cn('flex items-start gap-2 rounded-lg border px-3 py-2 text-sm text-foreground', TONE_BOX.error)}>
          <CircleAlert className={cn('mt-0.5 size-4 shrink-0', TONE_TEXT.error)} aria-hidden="true" />
          <span>
            No longer connected: {removed.map((target) => `${platformLabel(target.platform)} ${target.account_name ?? ''}`.trim()).join(', ')}. Choose an account and save.
          </span>
        </p>
      )}

      {cards.length > 0 && (
        <ul className="grid auto-rows-fr grid-cols-1 gap-2 @xl:grid-cols-2">
          {cards.map((account) => {
            const state = accountState(account, now)
            const health = accountHealth(account, now)
            const isChosen = selected.includes(account.id)
            const blockedByLimit = !isChosen && full && state.selectable
            const unavailable = !isChosen && (!state.selectable || blockedByLimit)
            const rowDisabled = disabled || unavailable
            const meta = PLATFORM_META[account.platform]
            const note = state.reason ?? (blockedByLimit ? `You can post to up to ${max} accounts at once.` : null)
            const needsVideo = hasVideo === false && state.selectable && takesOnlyVideo(account)
            const description = [note ?? state.warning, needsVideo ? 'Needs a video.' : null].filter(Boolean).join(' ') || null
            const descriptionId = `${base}-${account.id}-note`
            const name = accountName(account)
            const shown = accountLabel(name)
            const muted = rowDisabled && !isChosen
            // The small word on the right: only for an account that cannot be chosen, or one whose permission ends soon. A normal account carries nothing.
            const pill = !state.selectable
              ? { text: health.label, tone: health.kind === 'renew' ? ('warning' as const) : ('neutral' as const), hint: state.reason }
              : blockedByLimit
                ? { text: 'Limit reached', tone: 'neutral' as const, hint: note }
                : state.warning
                  ? { text: `Ends ${expiresIn(account.publish_expires_at, now) ?? 'soon'}`, tone: 'warning' as const, hint: state.warning }
                  : null
            return (
              <li key={account.id} className="flex min-w-0">
                <label
                  className={cn(
                    'flex min-h-16 w-full min-w-0 items-center gap-3 rounded-xl border p-3',
                    EASE,
                    'has-[:focus-visible]:border-primary has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50',
                    isChosen ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/25' : muted ? 'border-border bg-muted/40' : 'border-border bg-card',
                    !isChosen && !rowDisabled && 'hover:border-input hover:bg-accent/50',
                    rowDisabled ? 'cursor-not-allowed' : 'cursor-pointer',
                  )}
                >
                  <Checkbox
                    checked={isChosen}
                    disabled={rowDisabled}
                    aria-disabled={rowDisabled || undefined}
                    onCheckedChange={() => onToggle(account.id)}
                    aria-describedby={description ? descriptionId : undefined}
                    className="shrink-0 focus-visible:ring-0 focus-visible:ring-offset-0 motion-reduce:transition-none motion-reduce:hover:scale-100 motion-reduce:active:scale-100"
                  />
                  <AccountBadge platform={account.platform} muted={muted} />
                  <span className="min-w-0 flex-1">
                    <span translate="no" title={shown === name ? undefined : name} className={cn('block truncate text-sm font-medium leading-5', muted ? 'text-muted-foreground' : 'text-foreground')}>{shown}</span>
                    <span className="block truncate text-xs leading-4 text-muted-foreground">{meta ? `${meta.label} ${meta.accountNoun.toLowerCase()}` : platformLabel(account.platform)}</span>
                  </span>
                  {pill
                    ? <AccountPill tone={pill.tone} title={pill.hint ?? undefined}>{pill.text}</AccountPill>
                    : needsVideo && <span className="shrink-0 whitespace-nowrap text-xs text-muted-foreground">Needs a video</span>}
                </label>
                {description && <span id={descriptionId} className="sr-only">{description}</span>}
              </li>
            )
          })}
        </ul>
      )}

      {count > 0 && (
        <div className="space-y-2">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            onClick={() => { setOpen((current) => !current); setPressed(null) }}
            className={cn('flex w-full items-center justify-between gap-3 rounded-lg px-1 py-2 text-left text-sm text-muted-foreground hover:text-foreground max-sm:min-h-11', EASE, FOCUS_RING)}
          >
            <span>{sentence}</span>
            <span className="inline-flex shrink-0 items-center gap-1 font-medium text-primary">
              {open ? 'Hide' : 'Show'}
              <ChevronDown aria-hidden="true" className={cn('size-4 transition-transform duration-150 motion-reduce:transition-none', open && 'rotate-180')} />
            </span>
          </button>

          {open && (
            <>
              <ul id={listId} className="grid auto-rows-fr grid-cols-1 gap-2 @xl:grid-cols-2">
                {aside.map((account) => {
                  const health = accountHealth(account, now)
                  const meta = PLATFORM_META[account.platform]
                  const name = accountName(account)
                  const shown = accountLabel(name)
                  const active = pressed === account.id
                  return (
                    <li key={account.id} className="flex min-w-0">
                      {/* Pressing it never chooses it: its box stays empty and cannot be ticked. It only says why. */}
                      <label
                        data-muted-card=""
                        tabIndex={0}
                        aria-describedby={active ? noticeId : undefined}
                        onClick={() => press(account.id)}
                        onKeyDown={(event) => pressKey(event, account.id)}
                        className={cn(
                          'flex min-h-16 w-full min-w-0 cursor-pointer items-center gap-3 rounded-xl border bg-muted/40 p-3',
                          EASE,
                          FOCUS_RING,
                          active ? 'border-warning/50 ring-1 ring-warning/30' : 'border-border hover:border-input',
                        )}
                      >
                        <Checkbox checked={false} disabled aria-disabled tabIndex={-1} onCheckedChange={() => undefined} className="pointer-events-none shrink-0" />
                        <AccountBadge platform={account.platform} muted />
                        <span className="min-w-0 flex-1">
                          <span translate="no" title={shown === name ? undefined : name} className="block truncate text-sm font-medium leading-5 text-muted-foreground">{shown}</span>
                          <span className="block truncate text-xs leading-4 text-muted-foreground">{meta ? `${meta.label} ${meta.accountNoun.toLowerCase()}` : platformLabel(account.platform)}</span>
                        </span>
                        <AccountPill tone={health.kind === 'renew' ? 'warning' : 'neutral'}>{health.label}</AccountPill>
                      </label>
                    </li>
                  )
                })}
              </ul>
              {notice && <SocialAccountsNotice id={noticeId} lead={notice.lead} follow={notice.follow} fix={notice.canFix} />}
            </>
          )}
        </div>
      )}
    </div>
  )
}
