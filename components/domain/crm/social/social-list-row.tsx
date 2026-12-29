'use client'

/** One post in the Posts view: a picture of it, the first words, where it goes, when, who wrote it, and what happened if it did not work. The whole row opens the post. */
import { Copy, FileText, Loader2, MoreHorizontal, Pencil, Play, Trash2, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { timeLead } from '@/lib/social/calendar-model'
import { drawerOffer } from '@/lib/social/workspace-actions'
import { postHeadline, postUnderHeadline } from '@/lib/social/workspace-youtube'
import type { SocialPost, SocialTarget, SocialViewer } from '@/services/social'
import { PlatformIcon, PlatformStack, StatusChip, formatWhen, mediaSummary, platformLabel, postTime } from './social-platform'

const RED_TEXT = 'text-[color-mix(in_oklab,var(--destructive)_60%,var(--foreground))]'

function Thumb({ post }: { post: SocialPost }) {
  const media = post.media ?? (post.image_url ? { kind: 'image' as const, url: post.image_url, duration_ms: null } : null)
  if (media?.kind === 'image') return <img src={media.url} alt="" loading="lazy" className="size-16 shrink-0 rounded-lg border border-border object-cover max-sm:size-12" />
  if (media?.kind === 'video') {
    return (
      <span className="inline-flex size-16 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground max-sm:size-12" title={mediaSummary(post.media)}>
        <Play className="size-5" aria-hidden="true" />
        <span className="sr-only">Video</span>
      </span>
    )
  }
  const first = post.targets[0]
  return (
    <span className="inline-flex size-16 shrink-0 items-center justify-center rounded-lg bg-muted max-sm:size-12" aria-hidden="true">
      {first ? <PlatformIcon platform={first.platform} className="size-6 max-sm:size-5" /> : <FileText className="size-5 text-muted-foreground" />}
    </span>
  )
}

/** The first account that did not take the post, with its reason: "LinkedIn: The permission to publish ended." */
function firstProblem(targets: readonly SocialTarget[]): string | null {
  const bad = targets.find((target) => (target.status === 'failed' || target.status === 'needs_check') && target.error)
  return bad ? `${platformLabel(bad.platform)}: ${bad.error}` : null
}

export function SocialListRow({ post, viewer, busy, onOpen, onEdit, onDuplicate, onDelete }: {
  post: SocialPost
  viewer: SocialViewer
  busy: boolean
  onOpen: (post: SocialPost, opener: Element | null) => void
  onEdit: (post: SocialPost) => void
  onDuplicate: (post: SocialPost) => void
  onDelete: (post: SocialPost) => void
}) {
  const offer = drawerOffer(post, viewer)
  const { at, kind } = postTime(post)
  const problem = firstProblem(post.targets)
  const accounts = post.targets.map((target) => target.account_name || platformLabel(target.platform))
  const words = postHeadline(post, 220) || 'No words yet'
  const under = postUnderHeadline(post, 160)

  return (
    <li className="flex items-start gap-1 border-b border-border last:border-b-0">
      <button
        type="button"
        data-social-post-id={post.id}
        aria-busy={busy}
        onClick={(event) => onOpen(post, event.currentTarget)}
        className="flex min-w-0 flex-1 items-start gap-3 px-3 py-3 text-left transition-colors duration-150 hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50 sm:px-4"
      >
        <Thumb post={post} />
        <span className="min-w-0 flex-1 space-y-1.5">
          <span className="flex items-start justify-between gap-3 max-sm:flex-col max-sm:gap-1.5">
            <span className="min-w-0">
              <span className={cn('line-clamp-2 block text-sm text-foreground', under && 'font-medium')}>{words}</span>
              {under && <span className="line-clamp-1 block text-xs text-muted-foreground">{under}</span>}
            </span>
            <StatusChip status={post.status} size="sm" className="shrink-0" />
          </span>
          {problem && (
            <span className={cn('flex items-start gap-1.5 text-xs', RED_TEXT)}>
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">{problem}</span>
            </span>
          )}
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <PlatformStack platforms={post.targets.map((target) => target.platform)} />
              <span className="max-w-64 truncate max-md:hidden">{accounts.length > 0 ? accounts.join(', ') : 'No account chosen yet'}</span>
            </span>
            <span>{at ? `${timeLead(post.status, kind === 'none' ? 'planned' : kind)} ${formatWhen(at, { zone: true })}` : 'No date yet'}</span>
            {post.created_by_name && <span>by {post.created_by_name}</span>}
          </span>
        </span>
      </button>
      <div className="flex shrink-0 items-center py-2.5 pr-2 sm:pr-3">
        {busy ? (
          <span className="inline-flex size-8 items-center justify-center max-sm:size-11"><Loader2 className="size-4 animate-spin text-muted-foreground motion-reduce:animate-none" aria-label="Opening" /></span>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" size="icon" className="max-sm:size-11" aria-label={`Actions for “${postHeadline(post, 40)}”`}>
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onSelect={() => onOpen(post, null)}><FileText />Open</DropdownMenuItem>
              {offer.edit && <DropdownMenuItem onSelect={() => onEdit(post)}><Pencil />Edit</DropdownMenuItem>}
              <DropdownMenuItem onSelect={() => onDuplicate(post)}><Copy />Duplicate</DropdownMenuItem>
              {offer.remove && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => onDelete(post)} className={RED_TEXT}><Trash2 />Delete</DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </li>
  )
}
