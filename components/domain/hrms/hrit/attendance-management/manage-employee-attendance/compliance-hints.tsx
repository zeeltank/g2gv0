'use client'

import * as React from 'react'
import { AlertTriangle, Check, ExternalLink } from 'lucide-react'

import type { ComplianceWarning } from '@/services/organization/shifts'

/** How many hints show before "Show more": one long day can trip four or five rules at once. */
const VISIBLE = 3

/** Rule ids of the Gujarat Shops and Establishments Act pack (config/shift_compliance.php): `GJ-SEA-...`. */
const SHOPS_ACT_RULE_PREFIX = 'GJ-SEA'

/**
 * What the working-hours rules say about a week. It only warns: nothing here blocks a save.
 *
 * The server writes each message with its own clause ("Over 10 hours on Monday. Gujarat Shops and
 * Establishments Act 2019 s.12 (as amended 2026).") and never says which law governs, so this draws the
 * sentence as it comes and adds a link to the source when there is one. `aria-live` because the list
 * changes while somebody types a time.
 */
export function ComplianceHints({
  warnings,
  checking,
  checked,
}: {
  warnings: ReadonlyArray<ComplianceWarning>
  checking: boolean
  /** The server has answered for this week. False with no hints means "could not check", which says nothing. */
  checked: boolean
}) {
  const [expanded, setExpanded] = React.useState(false)

  if (warnings.length === 0) {
    if (checking) return <p className="text-xs text-muted-foreground" aria-live="polite">Checking the hours…</p>
    if (!checked) return null
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
        <Check className="size-3.5 text-success" aria-hidden="true" />
        No hints for this week
      </p>
    )
  }

  return (
    <section aria-label="Working-hours hints" aria-live="polite" className="rounded-lg border border-warning/40 bg-warning/5 p-3">
      <h4 className="flex items-center gap-1.5 text-xs font-medium text-foreground">
        <AlertTriangle className="size-3.5 text-warning" aria-hidden="true" />
        {warnings.length} {warnings.length === 1 ? 'hint' : 'hints'}
        <span className="font-normal text-muted-foreground">· saving is never blocked</span>
      </h4>
      <ul className="mt-2 flex flex-col gap-1.5">
        {(expanded ? warnings : warnings.slice(0, VISIBLE)).map((warning, index) => (
          <li key={`${warning.rule_id}-${warning.weekday ?? 'week'}-${index}`} className="text-xs leading-snug text-foreground">
            {warning.message}
            {warning.source_url && (
              <a
                href={warning.source_url}
                target="_blank"
                rel="noreferrer"
                className="ml-1.5 inline-flex items-center gap-0.5 text-muted-foreground underline underline-offset-2 hover:text-foreground"
              >
                Source
                <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            )}
          </li>
        ))}
      </ul>
      {warnings.length > VISIBLE && (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          className="mt-2 rounded-sm text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {expanded ? 'Show fewer' : `Show ${warnings.length - VISIBLE} more`}
        </button>
      )}
      {warnings.some((warning) => warning.rule_id.startsWith(SHOPS_ACT_RULE_PREFIX)) && (
        // The server does not know how many people work in the organisation, so it cannot hold these back for a small one.
        <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
          The Shops Act hours rules cover establishments with 20 or more workers. These are hints, not legal advice.
        </p>
      )}
    </section>
  )
}

/** The weekday of each hint, so a row of the week editor can carry a dot. */
export function hintsByDay(warnings: ReadonlyArray<ComplianceWarning>): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const warning of warnings) {
    const day = typeof warning.weekday === 'string' ? warning.weekday.toLowerCase() : ''
    if (!day) continue
    ;(out[day] ??= []).push(warning.message)
  }
  return out
}
