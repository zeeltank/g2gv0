'use client'

import { MoreVertical, ThumbsUp, ThumbsDown, Share2 } from 'lucide-react'
import { clockText } from '@/lib/social/composer-preview'
import { ClampedText, EmptyWords, FakeActions, PlayBadge, PreviewAvatar, PreviewMedia, previewTime, type PreviewPost } from './social-preview-parts'

const ACTIONS = [{ Icon: ThumbsUp, label: 'Like' }, { Icon: ThumbsDown, label: 'Dislike' }, { Icon: Share2, label: 'Share' }]

/**
 * A YouTube video as its page shows it: the video in a 16:9 frame (the play mark, and its length when it is known), the title in at most two lines, the channel with its round initial,
 * "0 views" and when, and the description cut after three lines with its own "…more".
 */
export function YouTubePreview({ post }: { post: PreviewPost }) {
  const title = (post.title ?? '').trim()
  const length = post.media?.kind === 'video' ? clockText(post.media.durationMs) : ''
  return (
    <article aria-label="YouTube preview" className="w-full overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-sm">
      {post.media?.kind === 'video' ? (
        <div className="relative">
          <PreviewMedia media={post.media} frameClass="aspect-video" label="The video of the post, as YouTube shows it" />
          {length && (
            <span className="absolute bottom-2 right-2 rounded bg-foreground/80 px-1.5 py-0.5 text-xs font-medium tabular-nums text-background">
              <span className="sr-only">Length </span>{length}
            </span>
          )}
        </div>
      ) : (
        <div className="relative aspect-video w-full bg-muted">
          <PlayBadge />
          <p className="absolute inset-x-0 bottom-3 px-3 text-center text-sm text-muted-foreground">{post.media ? 'YouTube needs a video, not a photo.' : 'Your video appears here.'}</p>
        </div>
      )}
      <div className="flex items-start gap-3 px-3 pt-3">
        <PreviewAvatar name={post.accountName} className="size-9 rounded-full" />
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="line-clamp-2 break-words text-sm font-semibold leading-snug text-foreground">
            {title || <span className="font-normal text-muted-foreground">Your title appears here.</span>}
          </p>
          <p className="truncate text-xs text-muted-foreground">{post.accountName}</p>
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            0 views
            <span aria-hidden="true">·</span>
            {previewTime(post.when)}
          </p>
        </div>
        <MoreVertical className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </div>
      <div className="mx-3 mt-3 rounded-lg bg-muted px-3 py-2 text-xs leading-snug text-foreground">
        {post.text ? <ClampedText text={post.text} lines={3} lead="" moreLabel="…more" /> : <EmptyWords>The description appears here as you type.</EmptyWords>}
      </div>
      <FakeActions items={ACTIONS} className="mt-1 border-t border-border" />
    </article>
  )
}
