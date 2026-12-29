'use client'

import { Globe, MessageSquare, MoreHorizontal, Share2, ThumbsUp } from 'lucide-react'
import { ClampedText, EmptyWords, FakeActions, PreviewAvatar, PreviewLinkCard, PreviewMedia, previewTime, type PreviewPost } from './social-preview-parts'

const ACTIONS = [{ Icon: ThumbsUp, label: 'Like' }, { Icon: MessageSquare, label: 'Comment' }, { Icon: Share2, label: 'Share' }]

/** A Facebook Page post: the page's name and time, the words cut after five lines, then the photo, the video or the link card, and the Like, Comment, Share row. */
export function FacebookPreview({ post }: { post: PreviewPost }) {
  return (
    <article aria-label="Facebook preview" className="w-full overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-sm">
      <header className="flex items-center gap-3 px-4 pt-3">
        <PreviewAvatar name={post.accountName} className="size-10 rounded-full" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold leading-tight text-foreground">{post.accountName}</p>
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            {previewTime(post.when)}
            <span aria-hidden="true">·</span>
            <Globe className="size-3" aria-hidden="true" />
          </p>
        </div>
        <MoreHorizontal className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </header>
      <div className="px-4 py-3 text-[15px] leading-snug text-foreground">
        {post.text ? <ClampedText text={post.text} lines={5} lead="… " moreLabel="See more" /> : <EmptyWords>Your words appear here as you type.</EmptyWords>}
      </div>
      {post.media ? (
        <PreviewMedia media={post.media} frameClass={post.media.kind === 'video' ? 'aspect-video' : 'max-h-[28rem]'} label="The file of the post, as Facebook shows it" />
      ) : post.card ? (
        <PreviewLinkCard url={post.card} className="mx-4 mb-3 rounded-lg" />
      ) : null}
      <FakeActions items={ACTIONS} className="mx-2 border-t border-border" />
    </article>
  )
}
