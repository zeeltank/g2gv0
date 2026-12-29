/**
 * The look an account has wherever accounts are listed (the strip above the calendar, the composer's "Post to"): the network's logo on a soft tint of its colour, one short status word
 * with a dot, and the small pill for an account that cannot be chosen. Written once so the two places read as one family: same badge size (40 px), same words, same tones.
 * The class names are written out in full because Tailwind only generates a class it can read in the source.
 */
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import type { AccountHealthKind } from '@/lib/social/workspace-accounts'
import type { SocialPlatform } from '@/services/social'
import { PLATFORM_META } from './social-platform'
import { TONE_BOX, TONE_TEXT } from './social-composer-tones'

/** A hairline in the network's own colour, so the tint keeps its edge on a white card and on a dark one. */
const EDGE: Record<SocialPlatform, string> = {
  facebook_page: 'ring-social-facebook/20',
  instagram_business: 'ring-social-instagram/20',
  linkedin: 'ring-social-linkedin/20',
  youtube: 'ring-social-youtube/20',
}

/** The logo on its tint. Decorative: the network is named in words next to it (and in the control's own label). */
export function AccountBadge({ platform, muted = false, className }: { platform: SocialPlatform; muted?: boolean; className?: string }) {
  const meta = PLATFORM_META[platform]
  if (!meta) return null
  const { Icon } = meta
  return (
    <span aria-hidden="true" className={cn('inline-flex size-10 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset', meta.tint, EDGE[platform], muted && 'opacity-60', className)}>
      <Icon className={cn('size-5', meta.tone)} />
    </span>
  )
}

const HEALTH_LOOK: Record<AccountHealthKind, { dot: string; text: string }> = {
  ready: { dot: 'bg-success', text: TONE_TEXT.success },
  expiring: { dot: 'bg-warning', text: TONE_TEXT.warning },
  renew: { dot: 'bg-warning', text: TONE_TEXT.warning },
  // Hollow, so the difference from "Ready" is also a shape and not only a colour.
  not_enabled: { dot: 'border border-muted-foreground/70', text: TONE_TEXT.neutral },
}

/** One status word with its dot: "Ready", "Not enabled", "Renew", "Expires in 5 days". One line, never wraps. */
export function HealthMark({ kind, children }: { kind: AccountHealthKind; children: ReactNode }) {
  const look = HEALTH_LOOK[kind]
  return (
    <span className={cn('flex min-w-0 items-center gap-1.5 text-xs leading-4', look.text)}>
      <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', look.dot)} />
      <span className="truncate">{children}</span>
    </span>
  )
}

const PILL: Record<'neutral' | 'warning', string> = {
  neutral: 'border-border bg-background text-muted-foreground',
  warning: cn(TONE_BOX.warning, TONE_TEXT.warning),
}

/** The small word on the right of a card whose account cannot be chosen. The sentence behind it is the tooltip (and a screen reader's description). */
export function AccountPill({ tone, title, children }: { tone: 'neutral' | 'warning'; title?: string; children: ReactNode }) {
  return (
    <span title={title} className={cn('inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-full border px-2 text-xs font-medium', PILL[tone])}>
      {children}
    </span>
  )
}
