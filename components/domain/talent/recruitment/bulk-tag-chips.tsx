/**
 * A candidate's tags, as small plain labels: the first few, then "+2 more". Shared by the Candidates table, the Kanban card and the candidate panel so a tag
 * looks the same wherever it is shown. Draws nothing when there are none (the table cell says so with a dash, the card simply has no line).
 */

import { cn } from '@/lib/utils'

export function CandidateTags({ tags, max = 3, dashWhenEmpty = true, className }: { tags: string[]; max?: number; dashWhenEmpty?: boolean; className?: string }) {
  if (tags.length === 0) return dashWhenEmpty ? <span className="text-sm text-muted-foreground">—</span> : null
  const shown = tags.slice(0, max)
  const rest = tags.length - shown.length
  return (
    <ul aria-label="Tags" className={cn('flex flex-wrap gap-1', className)}>
      {shown.map((tag) => (
        <li key={tag} className="max-w-[9rem] truncate rounded border border-border bg-background px-1.5 py-0.5 text-[11px] leading-4 text-foreground" title={tag}>
          {tag}
        </li>
      ))}
      {rest > 0 && <li className="px-1 py-0.5 text-[11px] leading-4 text-muted-foreground">{`+${rest} more`}</li>}
    </ul>
  )
}
