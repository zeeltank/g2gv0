'use client'

import { Globe, MessageSquare, MoreHorizontal, Repeat2, Send, ThumbsUp } from 'lucide-react'
import { ClampedText, EmptyWords, FakeActions, PreviewAvatar, PreviewLinkCard, PreviewMedia, previewTime, type PreviewPost } from './social-preview-parts'

const ACTIONS = [{ Icon: ThumbsUp, label: 'Like' }, { Icon: MessageSquare, label: 'Comment' }, { Icon: Repeat2, label: 'Repost' }, { Icon: Send, label: 'Send' }]

/** A LinkedIn company page post: a square logo, the page's name, the words cut after three lines with "…see more", then the photo, the video or the link card, and the reaction row. */
export function LinkedInPreview({ post }: { post: PreviewPost }) {
  return (
    <article aria-label="LinkedIn preview" className="w-full overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-sm">
      <header className="flex items-start gap-3 px-4 pt-3">
        <PreviewAvatar name={post.accountName} className="size-12 rounded-sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold leading-tight text-foreground">{post.accountName}</p>
          <p className="truncate text-xs text-muted-foreground">Company page</p>
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            {previewTime(post.when)}
            <span aria-hidden="true">·</span>
            <Globe className="size-3" aria-hidden="true" />
          </p>
        </div>
        <MoreHorizontal className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </header>
      <div className="px-4 py-3 text-sm leading-snug text-foreground">
        {post.text ? <ClampedText text={post.text} lines={3} lead="" moreLabel="…see more" /> : <EmptyWords>Your words appear here as you type.</EmptyWords>}
      </div>
      {post.media ? (
        <PreviewMedia media={post.media} frameClass={post.media.kind === 'video' ? 'aspect-video' : 'max-h-[28rem]'} label="The file of the post, as LinkedIn shows it" />
      ) : post.card ? (
        <PreviewLinkCard url={post.card} className="border-x-0" />
      ) : null}
      <FakeActions items={ACTIONS} className="mx-2 border-t border-border" />
    </article>
  )
}
