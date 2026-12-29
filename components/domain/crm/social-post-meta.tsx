import { cn } from '@/lib/utils'
import type { SocialPlatform, SocialStatus, SocialTarget } from '@/services/social'

export const STATUS: Record<SocialStatus, { label: string; variant: 'default' | 'active' | 'success' | 'inactive' }> = {
  draft: { label: 'Draft', variant: 'default' },
  pending_approval: { label: 'Waiting for approval', variant: 'active' },
  approved: { label: 'Approved', variant: 'active' },
  scheduled: { label: 'Scheduled', variant: 'active' },
  publishing: { label: 'Publishing', variant: 'active' },
  published: { label: 'Published', variant: 'success' },
  failed: { label: 'Failed', variant: 'inactive' },
  needs_check: { label: 'Needs checking', variant: 'inactive' },
}

export const TARGET_STATUS: Record<SocialTarget['status'], string> = {
  pending: 'Not posted yet', publishing: 'Publishing', published: 'Published', failed: 'Failed', needs_check: 'Needs checking',
}

export const PLATFORM: Record<SocialPlatform, string> = { facebook_page: 'Facebook', instagram_business: 'Instagram', linkedin: 'LinkedIn', youtube: 'YouTube' }

const ICON: Record<SocialPlatform, string> = { facebook_page: 'mdi-facebook', instagram_business: 'mdi-instagram', linkedin: 'mdi-linkedin', youtube: 'mdi-youtube' }

/** Decorative: the platform is always named in text beside it, or by `label` for a screen reader. */
export function PlatformIcon({ platform, label, className }: { platform: SocialPlatform; label?: boolean; className?: string }) {
  return (
    <>
      <span aria-hidden="true" className={cn('mdi text-base leading-none', ICON[platform], className)} />
      {label && <span className="sr-only">{PLATFORM[platform]}</span>}
    </>
  )
}

export const when = (value: string | null) => (value ? new Date(value).toLocaleString() : '')

export const errorText = (reason: unknown, fallback: string) => (reason instanceof Error && reason.message ? reason.message : fallback)
