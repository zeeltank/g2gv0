/**
 * Shared look of Social Media Publishing: the three networks (logo, name, colour), the nine post statuses (word, icon, tone) and the time helpers. EVERY screen of the module
 * (calendar, list, drawer, composer, previews) takes its platform and status look from here, so a status is the same chip everywhere. Written once, before the tracks split;
 * change it only through the caller (the main session).
 *
 * Status tones come from `StatusBadge` (text on a tint that measures 4.5:1), platform colours from the `--social-*` tokens in app/globals.css (logo and small chips only).
 */
import type { ComponentType, ReactNode } from 'react'
import { format } from 'date-fns'
import { CalendarClock, CheckCircle2, ClipboardCheck, Hourglass, Loader2, PencilLine, SearchCheck, Trash2, TriangleAlert } from 'lucide-react'
import { StatusBadge } from '@/components/ui/status-badge'
import { cn } from '@/lib/utils'
import type { SocialMedia, SocialPlatform, SocialPost, SocialStatus, SocialTargetStatus } from '@/services/social'

type IconProps = { className?: string }

export function FacebookIcon({ className = 'size-4' }: IconProps) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
    </svg>
  )
}

export function InstagramIcon({ className = 'size-4' }: IconProps) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
    </svg>
  )
}

export function LinkedInIcon({ className = 'size-4' }: IconProps) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 8.76a1.63 1.63 0 0 0 1.63-1.63A1.63 1.63 0 0 0 6.46 5.5a1.63 1.63 0 0 0-1.62 1.63c0 .9.73 1.63 1.62 1.63m1.4 9.74v-8.37H5.06v8.37h2.8z" />
    </svg>
  )
}

export function YouTubeIcon({ className = 'size-4' }: IconProps) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.5 12 3.5 12 3.5s-7.505 0-9.377.55a3.016 3.016 0 0 0-2.122 2.136C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.55 9.376.55 9.376.55s7.505 0 9.377-.55a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
    </svg>
  )
}

export interface PlatformMeta {
  id: SocialPlatform
  label: string
  /** What the account is called on that network ("Page", "Professional account", "Company page"). */
  accountNoun: string
  Icon: ComponentType<IconProps>
  /** The network's own colour as a text colour (logo only). */
  tone: string
  /** A soft tint of it, for a small chip behind the logo. */
  tint: string
}

export const PLATFORM_ORDER: SocialPlatform[] = ['facebook_page', 'instagram_business', 'linkedin', 'youtube']

export const PLATFORM_META: Record<SocialPlatform, PlatformMeta> = {
  facebook_page: { id: 'facebook_page', label: 'Facebook', accountNoun: 'Page', Icon: FacebookIcon, tone: 'text-social-facebook', tint: 'bg-social-facebook/10' },
  instagram_business: { id: 'instagram_business', label: 'Instagram', accountNoun: 'Professional account', Icon: InstagramIcon, tone: 'text-social-instagram', tint: 'bg-social-instagram/10' },
  linkedin: { id: 'linkedin', label: 'LinkedIn', accountNoun: 'Company page', Icon: LinkedInIcon, tone: 'text-social-linkedin', tint: 'bg-social-linkedin/10' },
  youtube: { id: 'youtube', label: 'YouTube', accountNoun: 'Channel', Icon: YouTubeIcon, tone: 'text-social-youtube', tint: 'bg-social-youtube/10' },
}

export function platformLabel(platform: string): string {
  return PLATFORM_META[platform as SocialPlatform]?.label ?? platform
}

/** The logo in the network's own colour. `boxed` puts it on a small tinted square. */
export function PlatformIcon({ platform, className, boxed = false }: { platform: SocialPlatform; className?: string; boxed?: boolean }) {
  const meta = PLATFORM_META[platform]
  if (!meta) return null
  const { Icon } = meta
  if (!boxed) return <Icon className={cn('size-4 shrink-0', meta.tone, className)} />
  return (
    <span className={cn('inline-flex size-7 shrink-0 items-center justify-center rounded-md', meta.tint, className)} title={meta.label}>
      <Icon className={cn('size-4', meta.tone)} />
    </span>
  )
}

/** Overlapping round logos for the accounts of a post: "Facebook, LinkedIn". Shows `max` and a "+n" after that. */
export function PlatformStack({ platforms, max = 3, className }: { platforms: SocialPlatform[]; max?: number; className?: string }) {
  const unique = PLATFORM_ORDER.filter((platform) => platforms.includes(platform))
  const shown = unique.slice(0, max)
  const extra = unique.length - shown.length
  return (
    <span className={cn('inline-flex items-center', className)} role="img" aria-label={unique.map(platformLabel).join(', ') || 'No account'}>
      {shown.map((platform, index) => (
        <span key={platform} className={cn('inline-flex size-5 items-center justify-center rounded-full bg-background ring-2 ring-background', index > 0 && '-ml-0.5')}>
          <PlatformIcon platform={platform} className="size-3.5" />
        </span>
      ))}
      {extra > 0 && <span className="-ml-0.5 inline-flex size-5 items-center justify-center rounded-full bg-muted text-[10px] font-medium text-muted-foreground ring-2 ring-background">+{extra}</span>}
    </span>
  )
}

type StatusVariant = 'default' | 'inactive' | 'pending' | 'warning' | 'error' | 'processing' | 'primary' | 'success' | 'active'

export interface StatusMeta {
  label: string
  /** One plain sentence for a tooltip or an empty state. */
  hint: string
  variant: StatusVariant
  Icon: ComponentType<IconProps>
  spin?: boolean
}

export const STATUS_ORDER: SocialStatus[] = ['draft', 'pending_approval', 'approved', 'scheduled', 'publishing', 'published', 'failed', 'needs_check', 'removed']

export const STATUS_META: Record<SocialStatus, StatusMeta> = {
  draft: { label: 'Draft', hint: 'Still being written. Nobody has to act yet.', variant: 'inactive', Icon: PencilLine },
  pending_approval: { label: 'Waiting for approval', hint: 'Written and sent to an administrator, who has to approve it before it can go out.', variant: 'pending', Icon: Hourglass },
  approved: { label: 'Approved', hint: 'Approved, but no time is set yet.', variant: 'primary', Icon: ClipboardCheck },
  scheduled: { label: 'Scheduled', hint: 'Approved and set to go out by itself at its time.', variant: 'primary', Icon: CalendarClock },
  publishing: { label: 'Publishing', hint: 'Being sent to the accounts right now.', variant: 'processing', Icon: Loader2, spin: true },
  published: { label: 'Published', hint: 'Live on every chosen account.', variant: 'success', Icon: CheckCircle2 },
  failed: { label: 'Failed', hint: 'At least one account did not take it. Nothing went out twice.', variant: 'error', Icon: TriangleAlert },
  needs_check: { label: 'Needs checking', hint: 'The network did not say whether it posted. Look at the account before doing anything else.', variant: 'warning', Icon: SearchCheck },
  removed: { label: 'Removed', hint: 'Deleted from its accounts. The history is kept.', variant: 'inactive', Icon: Trash2 },
}

export const TARGET_STATUS_META: Record<SocialTargetStatus, { label: string; variant: StatusVariant }> = {
  pending: { label: 'Waiting', variant: 'inactive' },
  publishing: { label: 'Publishing', variant: 'processing' },
  published: { label: 'Live', variant: 'success' },
  failed: { label: 'Failed', variant: 'error' },
  needs_check: { label: 'Needs checking', variant: 'warning' },
  removed: { label: 'Removed', variant: 'inactive' },
}

/** The one status chip of the module: icon + word, so colour is never the only signal. */
export function StatusChip({ status, size = 'default', className }: { status: SocialStatus; size?: 'sm' | 'default' | 'lg'; className?: string }) {
  const meta = STATUS_META[status]
  if (!meta) return null
  const { Icon } = meta
  return (
    <StatusBadge variant={meta.variant} size={size} className={className} title={meta.hint}>
      <Icon className={cn('size-3.5 shrink-0', meta.spin && 'animate-spin motion-reduce:animate-none')} aria-hidden="true" />
      {meta.label}
    </StatusBadge>
  )
}

/** The same chip for one account of a post ("Live", "Failed" ...). */
export function TargetStatusChip({ status, className }: { status: SocialTargetStatus; className?: string }): ReactNode {
  const meta = TARGET_STATUS_META[status]
  return meta ? <StatusBadge variant={meta.variant} size="sm" className={className}>{meta.label}</StatusBadge> : null
}

// ── time ──────────────────────────────────────────────────────────────────────

export type PostTimeKind = 'scheduled' | 'planned' | 'published' | 'none'

/** Where a post sits in time: published (or later removed) = when it went live, scheduled/in progress = its time, a draft or approved post = the date its author wants. */
export function postTime(post: Pick<SocialPost, 'status' | 'scheduled_for' | 'planned_for' | 'targets'>): { at: Date | null; kind: PostTimeKind } {
  if (post.status === 'published' || post.status === 'removed') {
    const times = post.targets.map((target) => (target.published_at ? new Date(target.published_at).getTime() : NaN)).filter((value) => !Number.isNaN(value))
    if (times.length > 0) return { at: new Date(Math.max(...times)), kind: 'published' }
  }
  if (['scheduled', 'publishing', 'published', 'failed', 'needs_check', 'removed'].includes(post.status) && post.scheduled_for) return { at: new Date(post.scheduled_for), kind: 'scheduled' }
  if (post.planned_for) return { at: new Date(post.planned_for), kind: 'planned' }
  if (post.scheduled_for) return { at: new Date(post.scheduled_for), kind: 'scheduled' }
  return { at: null, kind: 'none' }
}

/** "GMT+5:30" / "IST": the viewer's own zone, short. */
export function zoneName(at: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' }).formatToParts(at).find((part) => part.type === 'timeZoneName')?.value ?? ''
  } catch {
    return ''
  }
}

/** The viewer's zone as a sentence fragment for a time picker: "Asia/Calcutta (GMT+5:30)". */
export function zoneLabel(at: Date = new Date()): string {
  let name = ''
  try { name = Intl.DateTimeFormat().resolvedOptions().timeZone } catch { name = '' }
  const short = zoneName(at)
  return [name, short && `(${short})`].filter(Boolean).join(' ')
}

/** "Tue 12 Jan, 10:30 am" in the viewer's own zone; `zone` adds the zone name at the end. */
export function formatWhen(value: string | Date | null | undefined, options: { zone?: boolean; year?: boolean } = {}): string {
  if (!value) return ''
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const text = format(date, options.year ? 'EEE d MMM yyyy, h:mm a' : 'EEE d MMM, h:mm a')
  return options.zone ? `${text} ${zoneName(date)}`.trim() : text
}

/** Value for <input type="datetime-local"> (the viewer's local time, no zone). */
export function toLocalInputValue(value: string | Date | null | undefined): string {
  if (!value) return ''
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? '' : format(date, "yyyy-MM-dd'T'HH:mm")
}

/** An ISO instant from a datetime-local value read in the viewer's zone; null when empty or not a date. */
export function fromLocalInputValue(value: string): string | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

export function excerpt(text: string, length = 120): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > length ? `${flat.slice(0, length - 1).trimEnd()}…` : flat
}

export function mediaSummary(media: SocialMedia | null): string {
  if (!media) return ''
  const parts: string[] = [media.kind === 'video' ? 'Video' : 'Image']
  if (media.kind === 'video' && media.duration_ms) {
    const seconds = Math.round(media.duration_ms / 1000)
    parts.push(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`)
  }
  if (media.width && media.height) parts.push(`${media.width}×${media.height}`)
  if (media.size) parts.push(media.size >= 1024 * 1024 ? `${(media.size / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(media.size / 1024))} KB`)
  return parts.join(' · ')
}
