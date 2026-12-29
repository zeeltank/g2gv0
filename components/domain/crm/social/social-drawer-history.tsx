'use client'

/** What happened to the post, oldest first, so the last line is the latest. Plain sentences with the time in the viewer's own zone. */
import { cn } from '@/lib/utils'
import { historyLines, type HistoryTone } from '@/lib/social/workspace-events'
import type { SocialPost } from '@/services/social'
import { formatWhen } from './social-platform'

const DOT: Record<HistoryTone, string> = {
  neutral: 'bg-muted-foreground/50',
  good: 'bg-success',
  warn: 'bg-warning',
  bad: 'bg-destructive',
}

export function SocialDrawerHistory({ post, loading }: { post: Pick<SocialPost, 'events' | 'targets'>; loading: boolean }) {
  const lines = historyLines(post)
  if (lines.length === 0) {
    return <p className="text-sm text-muted-foreground">{loading ? 'Reading the history…' : 'Nothing has happened to this post yet.'}</p>
  }
  return (
    <ol className="relative space-y-3.5">
      {lines.map((line, index) => (
        <li key={line.key} className="relative flex gap-3">
          {/* the thin line that joins one dot to the next */}
          {index < lines.length - 1 && <span aria-hidden="true" className="absolute left-[5px] top-4 h-[calc(100%+0.875rem)] w-px bg-border" />}
          <span aria-hidden="true" className={cn('relative mt-1.5 size-[11px] shrink-0 rounded-full ring-2 ring-card', DOT[line.tone])} />
          <div className="min-w-0 flex-1">
            <p className="break-words text-sm text-foreground">{line.sentence}</p>
            {line.note && <p className="break-words text-xs text-muted-foreground">{line.note}</p>}
            <p className="text-xs text-muted-foreground">{formatWhen(line.at, { zone: true })}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}
