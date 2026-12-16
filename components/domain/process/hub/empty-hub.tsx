'use client'

import { useId } from 'react'
import { Plus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { plural } from '@/lib/process/labels'
import type { CatalogTemplate } from '@/lib/process/types'
import { Glyph } from '../glyph'

/**
 * What a person sees the first time: the button that starts a process and up to three templates that fit the module they are in, so the quickest way in is already on the screen.
 * The page's own header says what a process is, so this does not say it again. Nothing else: no tour, no illustration. A person who may not make processes is told so
 * instead of being shown a button.
 */
export function EmptyHub({ starters, canManage, onNew, onStart }: { starters: CatalogTemplate[]; canManage: boolean; onNew: () => void; onStart: (templateKey: string) => void }) {
  const headingId = useId()

  return (
    <section aria-labelledby={headingId} className="rounded-lg border border-dashed border-border bg-card p-6 sm:p-8">
      <h2 id={headingId} className="text-lg font-medium text-foreground">
        No processes yet
      </h2>

      {canManage ? (
        <Button type="button" className="mt-4" onClick={onNew}>
          <Glyph icon={Plus} />
          New process
        </Button>
      ) : (
        <p className="mt-4 text-sm text-foreground">Ask someone who manages processes to make the first one.</p>
      )}

      {canManage && starters.length > 0 ? (
        <div className="mt-8">
          <h3 className="text-sm font-medium text-foreground">Or start from one of these</h3>
          <ul className="mt-3 grid gap-3 sm:grid-cols-3">
            {starters.map((template) => (
              <li key={template.key} className="flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-background p-4">
                <p className="truncate text-sm font-medium text-foreground" title={template.name}>
                  {template.name}
                </p>
                <p className="text-xs tabular-nums text-muted-foreground">{plural(template.step_count, 'step')}</p>
                {template.steps.length > 0 ? (
                  <p className="line-clamp-2 text-xs text-muted-foreground">
                    {template.steps.slice(0, 3).map((step) => step.title).join(', ')}
                    {template.steps.length > 3 ? ` and ${template.steps.length - 3} more` : ''}
                  </p>
                ) : null}
                <Button type="button" variant="outline" size="sm" className="mt-auto w-fit" onClick={() => onStart(template.key)} aria-label={`Use this template: ${template.name}`}>
                  Use this template
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}
