'use client'

import { useState } from 'react'
import { Bookmark, Heart, ImagePlus, MessageCircle, MoreHorizontal, Send } from 'lucide-react'
import { cutCaption } from '@/lib/social/composer-preview'
import { PreviewAvatar, PreviewMedia, previewTime, type PreviewPost } from './social-preview-parts'

/** Instagram shows the first 125 characters of a caption, then "more". */
const CAPTION_CHARACTERS = 125

/**
 * An Instagram post: the account, a square photo (a video is shown as a tall 9:16 Reel frame), the heart, comment and send row, and the caption cut after 125 characters. A post with no
 * file is not allowed on Instagram, so the empty frame says so.
 */
export function InstagramPreview({ post }: { post: PreviewPost }) {
  const [open, setOpen] = useState(false)
  const caption = cutCaption(post.text, CAPTION_CHARACTERS)
  const shown = open || !caption.cut ? post.text : caption.shown
  return (
    <article aria-label="Instagram preview" className="w-full overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-sm">
      <header className="flex items-center gap-3 px-3 py-2.5">
        <span className="rounded-full p-0.5 ring-2 ring-social-instagram">
          <PreviewAvatar name={post.accountName} className="size-8 rounded-full" />
        </span>
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{post.accountName}</p>
        <MoreHorizontal className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </header>

      {post.media ? (
        post.media.kind === 'video' ? (
          <div className="bg-muted">
            <PreviewMedia media={post.media} frameClass="mx-auto h-[30rem] w-auto max-w-full aspect-[9/16]" label="The video of the post, as a Reel" />
          </div>
        ) : (
          <PreviewMedia media={post.media} frameClass="aspect-square" label="The photo of the post, cropped to a square" />
        )
      ) : (
        <div className="flex aspect-square w-full flex-col items-center justify-center gap-2 border-y border-dashed border-border bg-muted/50 px-6 text-center text-sm text-muted-foreground">
          <ImagePlus className="size-6" aria-hidden="true" />
          Instagram posts need a photo or a video.
        </div>
      )}

      <div aria-hidden="true" className="flex items-center gap-4 px-3 pt-2.5 text-foreground">
        <Heart className="size-6" />
        <MessageCircle className="size-6" />
        <Send className="size-6" />
        <Bookmark className="ml-auto size-6" />
      </div>
      <div className="space-y-1 px-3 pb-3 pt-2 text-sm leading-snug text-foreground">
        {post.text ? (
          <p className="whitespace-pre-wrap break-words">
            <span className="font-semibold">{post.accountName}</span>{' '}
            {shown}
            {caption.cut && !open && <>{'… '}<button type="button" aria-expanded={false} onClick={() => setOpen(true)} className="rounded-sm text-muted-foreground outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">more</button></>}
            {caption.cut && open && <>{' '}<button type="button" aria-expanded onClick={() => setOpen(false)} className="rounded-sm text-muted-foreground outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">less</button></>}
          </p>
        ) : (
          <p className="text-muted-foreground">Your caption appears here as you type.</p>
        )}
        <p className="text-xs text-muted-foreground">{previewTime(post.when)}</p>
      </div>
    </article>
  )
}
