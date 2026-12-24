'use client'

import { useId, type ReactNode } from 'react'
import { Card } from '@/components/ui/card'

/** The card one chart of the Capability tab sits in: a title, one quiet line of what it answers, and the chart. The title is a level-4 heading under the tab's own. */
export function ChartCard({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  const titleId = useId()
  return (
    <Card role="region" aria-labelledby={titleId} className="flex min-w-0 flex-col gap-4 p-4 sm:p-5">
      <div className="space-y-0.5">
        <h4 id={titleId} className="text-sm font-medium text-foreground">{title}</h4>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      {children}
    </Card>
  )
}
