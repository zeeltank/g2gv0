import { cn } from '@/lib/utils'
import type { Tile } from '@/lib/automation/tiles'
import type { Tone } from '@/lib/automation/status'

/**
 * The few figures at the top of a screen. Each tile is a label, a figure and one short line; a tile that wants a look takes a coloured BORDER and nothing else, the same rule the
 * chips and notices of these screens follow (lib/workflows/tones.ts): the words carry the meaning, the colour only helps a reader who can see it, and the text stays the foreground
 * colour on a solid surface so the contrast is the one the theme already measures.
 *
 * A description list, because that is what it is: a name and its value. `label` names the row for a screen reader ("Workflow figures").
 */
const BORDER: Record<Tone, string> = {
  neutral: 'border-border',
  good: 'border-border',
  warning: 'border-amber-500',
  bad: 'border-destructive',
}

export function SummaryTiles({ tiles, label, className }: { tiles: readonly Tile[]; label: string; className?: string }) {
  return (
    <section aria-label={label} className={className}>
      {/* Two to a row on a phone (three or four tall tiles one under the other would push the list off the first screen); the odd one out of three takes the whole row. */}
      <dl className={cn('grid grid-cols-2 gap-3', tiles.length === 3 ? 'sm:grid-cols-3' : 'lg:grid-cols-4')}>
        {tiles.map((tile) => (
          <div key={tile.id} data-tile={tile.id} className={cn('min-w-0 rounded-xl border bg-card px-4 py-3', tiles.length === 3 && 'last:col-span-2 sm:last:col-span-1', BORDER[tile.tone])}>
            <dt className="text-sm text-muted-foreground">{tile.label}</dt>
            <dd className="mt-1 text-2xl font-medium tabular-nums text-foreground">{tile.value}</dd>
            {tile.hint && <dd className="mt-0.5 break-words text-xs text-muted-foreground">{tile.hint}</dd>}
          </div>
        ))}
      </dl>
    </section>
  )
}
