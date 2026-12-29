'use client'

import { ImageIcon } from 'lucide-react'
import type { SocialAccount } from '@/services/social'
import { PLATFORM, PlatformIcon } from './social-post-meta'

export interface PreviewMedia {
  type: 'image' | 'video'
  url: string
}

/** An approximation of how the post will look on one account; the platforms decide the final layout. */
export function SocialPostPreview({ account, message, linkUrl, title, media }: {
  account: SocialAccount
  message: string
  linkUrl: string
  title: string
  media: PreviewMedia | null
}) {
  const name = account.account_name || account.name
  const youtube = account.platform === 'youtube'
  const mediaFirst = youtube || account.platform === 'instagram_business'

  const picture = media?.type === 'video'
    ? <video src={media.url || undefined} controls preload="metadata" aria-label="Video preview" className="aspect-video w-full bg-muted" />
    : media
      ? <img src={media.url} alt="Preview of the chosen image" className={account.platform === 'instagram_business' ? 'aspect-square w-full bg-muted object-cover' : 'max-h-72 w-full bg-muted object-contain'} />
      : mediaFirst
        ? (
          <div className="flex aspect-video w-full items-center justify-center gap-2 bg-muted text-xs text-muted-foreground">
            <ImageIcon className="size-4" aria-hidden="true" /> {youtube ? 'No video yet' : 'No image yet'}
          </div>
        )
        : null

  const text = (
    <div className="space-y-1 p-3">
      {youtube && <p className="break-words text-sm font-semibold text-foreground">{title.trim() || 'Video title'}</p>}
      <p className="line-clamp-6 whitespace-pre-wrap break-words text-sm text-foreground">{message || <span className="text-muted-foreground">Your text appears here.</span>}</p>
      {linkUrl.trim() && !youtube && <p className="truncate text-xs text-primary">{linkUrl.trim()}</p>}
    </div>
  )

  return (
    <article aria-label={`${PLATFORM[account.platform]} preview for ${name}`} className="overflow-hidden rounded-xl border border-border bg-card">
      <header className="flex items-center gap-2 border-b border-border p-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-foreground">
          <PlatformIcon platform={account.platform} />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-foreground">{name}</span>
          <span className="block text-xs text-muted-foreground">{PLATFORM[account.platform]}</span>
        </span>
      </header>
      {mediaFirst ? <>{picture}{text}</> : <>{text}{picture}</>}
    </article>
  )
}
