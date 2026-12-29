'use client'

/** What the post says: its words, its link, and the picture or video, as the person who wrote it left them. */
import { ExternalLink, Link2 } from 'lucide-react'
import type { SocialPost } from '@/services/social'
import { goesToYouTube, madeForKidsLine, postTitle, YOUTUBE_PUBLIC_NOTE } from '@/lib/social/workspace-youtube'
import { mediaSummary } from './social-platform'

function shortLink(url: string): string {
  try {
    const parsed = new URL(url)
    const path = `${parsed.pathname}${parsed.search}`.replace(/\/$/, '')
    return `${parsed.hostname.replace(/^www\./, '')}${path.length > 28 ? `${path.slice(0, 27)}…` : path}`
  } catch {
    return url
  }
}

export function SocialDrawerContent({ post }: { post: Pick<SocialPost, 'message' | 'link_url' | 'media' | 'image_url' | 'status' | 'decision_note' | 'title' | 'made_for_kids' | 'targets'> }) {
  const title = postTitle(post)
  const kids = madeForKidsLine(post)
  const media = post.media ?? (post.image_url ? { kind: 'image' as const, url: post.image_url, mime: null, size: null, width: null, height: null, duration_ms: null } : null)
  return (
    <section aria-label="The post" className="space-y-3">
      {post.decision_note && post.status === 'draft' && (
        <p className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm text-foreground">
          <span className="font-medium">Sent back:</span> {post.decision_note}
        </p>
      )}
      {title && <h3 className="break-words text-base font-semibold leading-snug text-foreground">{title}</h3>}
      {post.message.trim() ? (
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">{post.message}</p>
      ) : (
        <p className="text-sm text-muted-foreground">There are no words in this post yet.</p>
      )}
      {post.link_url && (
        <a
          href={post.link_url}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex max-w-full items-center gap-1.5 text-sm text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Link2 className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{shortLink(post.link_url)}</span>
          <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      )}
      {media?.kind === 'image' && (
        <img src={media.url} alt="The picture of this post" className="max-h-56 w-full rounded-lg border border-border bg-muted object-contain" />
      )}
      {media?.kind === 'video' && (
        <video src={media.url} controls preload="metadata" playsInline aria-label="The video of this post" className="max-h-64 w-full rounded-lg border border-border bg-muted" />
      )}
      {post.media && <p className="text-xs text-muted-foreground">{mediaSummary(post.media)}</p>}
      {goesToYouTube(post) && (
        <div className="space-y-0.5 text-sm">
          {kids && <p className="text-foreground">{kids}</p>}
          <p className="text-xs text-muted-foreground">{YOUTUBE_PUBLIC_NOTE}</p>
        </div>
      )}
    </section>
  )
}
