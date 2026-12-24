'use client'

import Link from 'next/link'
import { ChevronRight } from 'lucide-react'

import { useHelpInsights } from '@/hooks/use-help-guides'
import { buildHelpHref } from './guide-model'

/**
 * What readers did, for the people who write guides (and only them: the server answers `/insights` to Help edit alone, so for anybody else this renders nothing).
 *
 * It answers the two questions an author has: "what are people looking for that we do not have?" (searches that found nothing) and "which guide is not
 * helping?" (the ones marked No). Closed until asked for: a reader of guides never needs it, and an author needs it now and then, not on every visit.
 */
export function HelpInsightsPanel() {
  const insights = useHelpInsights()

  if (!insights.data) return null

  return (
    <details className="group rounded-lg border border-border">
      <summary className="flex h-10 cursor-pointer list-none items-center gap-1.5 rounded-lg px-3 text-sm text-muted-foreground transition-colors marker:hidden hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
        <ChevronRight className="size-4 shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
        How guides are doing
      </summary>

      <div className="space-y-4 px-3 pt-1 pb-3">
        <Block title="Searches with no result" empty="Every search found something.">
          {insights.data.zero_result_queries.map((row) => (
            <Row key={row.query} label={row.query} count={row.count} />
          ))}
        </Block>

        <Block title="Marked not useful" empty="No guide has been marked not useful.">
          {insights.data.not_helpful.map((row) => (
            <Row key={row.entry_id} label={row.title} count={row.count} href={buildHelpHref({ guide: row.entry_id })} />
          ))}
        </Block>

        <Block title="Read most" empty="No guide has been opened yet.">
          {insights.data.most_opened.map((row) => (
            <Row key={row.entry_id} label={row.title} count={row.count} href={buildHelpHref({ guide: row.entry_id })} />
          ))}
        </Block>

        <p className="text-xs text-muted-foreground">Last 90 days, this organisation only.</p>
      </div>
    </details>
  )
}

function Block({ title, empty, children }: { title: string; empty: string; children: React.ReactNode[] }) {
  return (
    <section aria-label={title}>
      <h3 className="mb-1 text-xs font-medium text-muted-foreground">{title}</h3>
      {children.length > 0 ? <ul className="space-y-1">{children}</ul> : <p className="text-sm text-muted-foreground">{empty}</p>}
    </section>
  )
}

function Row({ label, count, href }: { label: string; count: number; href?: string }) {
  return (
    <li className="flex items-baseline justify-between gap-2 text-sm">
      {href ? (
        <Link href={href} className="min-w-0 break-words text-foreground underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
          {label}
        </Link>
      ) : (
        <span className="min-w-0 break-words text-foreground">{label}</span>
      )}
      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{count}</span>
    </li>
  )
}
