'use client'

import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { ScanEye, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'
import { accountLabel } from '@/lib/social/composer-state'
import { sentText } from '@/lib/social/content-rules'
import type { SocialAccount, SocialPlatform } from '@/services/social'
import { FacebookPreview } from './social-preview-facebook'
import { InstagramPreview } from './social-preview-instagram'
import { LinkedInPreview } from './social-preview-linkedin'
import type { PreviewPost } from './social-preview-parts'
import { YouTubePreview } from './social-preview-youtube'
import { PLATFORM_META, PLATFORM_ORDER, PlatformIcon } from './social-platform'
import { EASE, FOCUS_RING, TONE_TEXT } from './social-composer-tones'

export interface PreviewPanelProps {
  /** The accounts the post goes to, in the order they were chosen. */
  accounts: readonly SocialAccount[]
  message: string
  linkUrl: string
  /** The video's title (YouTube); '' when none was written. */
  title?: string
  /** The file that would be on the post (a picked file shows at once, from the browser's own copy). */
  media: PreviewPost['media']
  /** When it goes out; null = as soon as it is sent. */
  when: Date | null
  /** Networks that have something to fix: their tab carries a warning. */
  problems: readonly SocialPlatform[]
}

/**
 * The live preview: one tab per chosen network, each drawing the post the way that network will show it. Everything comes from what is typed and picked, nothing from the server, so it
 * changes as the person types.
 */
export function SocialPreviewPanel({ accounts, message, linkUrl, title = '', media, when, problems }: PreviewPanelProps) {
  const base = useId()
  const [active, setActive] = useState<SocialPlatform | null>(null)
  const tabs = useRef<Record<string, HTMLButtonElement | null>>({})
  const platforms = PLATFORM_ORDER.filter((platform) => accounts.some((account) => account.platform === platform))

  if (platforms.length === 0) {
    return (
      <div className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-border bg-muted/30 px-6 py-12 text-center">
        <ScanEye className="size-8 text-muted-foreground" aria-hidden="true" />
        <p className="text-sm font-medium text-foreground">Choose an account to see how it will look.</p>
        <p className="max-w-64 text-sm text-muted-foreground">Each network shows a post a little differently, so the preview follows the accounts you choose.</p>
      </div>
    )
  }

  const current = active && platforms.includes(active) ? active : platforms[0]
  const ofPlatform = accounts.filter((account) => account.platform === current)
  const account = ofPlatform[0]
  const text = sentText({ message, linkUrl }, current, media !== null)
  // Facebook and LinkedIn keep the link out of the words (a card under them) until a file is attached; Instagram and YouTube never have a card.
  const card = (current === 'facebook_page' || current === 'linkedin') && media === null ? linkUrl.trim() : ''
  const post: PreviewPost = { accountName: accountLabel(account), text, card, media, when, title }

  const moveTo = (index: number) => {
    const next = platforms[(index + platforms.length) % platforms.length]
    setActive(next)
    tabs.current[next]?.focus()
  }
  const onKeyDown = (event: KeyboardEvent, index: number) => {
    if (event.key === 'ArrowRight') { event.preventDefault(); moveTo(index + 1) }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); moveTo(index - 1) }
    else if (event.key === 'Home') { event.preventDefault(); moveTo(0) }
    else if (event.key === 'End') { event.preventDefault(); moveTo(platforms.length - 1) }
  }

  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Preview by network" className="flex gap-1 overflow-x-auto rounded-lg border border-border bg-muted p-0.5">
        {platforms.map((platform, index) => {
          const selected = platform === current
          const hasProblem = problems.includes(platform)
          return (
            <button
              key={platform}
              ref={(element) => { tabs.current[platform] = element }}
              type="button"
              role="tab"
              id={`${base}-tab-${platform}`}
              aria-selected={selected}
              aria-controls={`${base}-panel`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(platform)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={cn(
                'inline-flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md px-3 text-sm font-medium md:min-h-9',
                EASE, FOCUS_RING,
                selected ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <PlatformIcon platform={platform} />
              {PLATFORM_META[platform].label}
              {hasProblem && (
                <>
                  <TriangleAlert className={cn('size-4', TONE_TEXT.warning)} aria-hidden="true" />
                  <span className="sr-only">has something to fix</span>
                </>
              )}
            </button>
          )
        })}
      </div>

      <div role="tabpanel" id={`${base}-panel`} aria-labelledby={`${base}-tab-${current}`} tabIndex={0} className={cn('rounded-lg', FOCUS_RING)}>
        <div className="mx-auto w-full max-w-[30rem]">
          {current === 'facebook_page' && <FacebookPreview post={post} />}
          {current === 'instagram_business' && <InstagramPreview post={post} />}
          {current === 'linkedin' && <LinkedInPreview post={post} />}
          {current === 'youtube' && <YouTubePreview post={post} />}
        </div>
      </div>

      <p className="text-center text-xs text-muted-foreground">
        {ofPlatform.length > 1 ? `Shown for ${accountLabel(account)}. The other ${PLATFORM_META[current].label} ${ofPlatform.length === 2 ? 'account gets' : 'accounts get'} the same post. ` : ''}
        This is a preview: each network may crop or cut it a little differently.
      </p>
    </div>
  )
}
