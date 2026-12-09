'use client'

/**
 * THE VERSION PANEL OF THE COURSE BUILDER (S2, 9 Dec 2026): which version the course is on, when it was published, and the history of every version with its note, who published
 * it, what it did to people who had completed the course, and how many lessons it had.
 *
 * It sits in the right rail under Live Preview and draws what GET /api/lms/courses/{id}/versions says. The badge ("v3") is the one signature this feature has: the same short tag in
 * tabular numerals in the Builder, the Catalogue sheet and My Learning.
 *
 * States: saving-first (the course has no id yet), loading (rows of skeleton, nothing else moves), error (the server's sentence, announced, with Retry; the last good copy stays), empty
 * (a draft that was never published says when version 1 is made), populated (the newest three, then "Show all N"), long notes (wrapped, never cut off in the history), a course that was
 * published and then taken down (says so, the version stays on record).
 */

import React, { useState } from 'react'
import { AlertCircle, History, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { effectLabel, shortDate, versionBadge, versionLine } from '@/lib/lms/course-versions'
import type { CourseVersionHistory } from '@/services/lms'

/** How many versions show before "Show all". */
const FIRST = 3

export function VersionBadge({ version, className }: { version: number | null | undefined; className?: string }) {
  const text = versionBadge(version)
  if (!text) return null

  return (
    <span
      className={
        'inline-flex h-5 items-center rounded-md border border-border bg-muted/40 px-1.5 font-mono text-[11px] font-medium tabular-nums text-foreground ' + (className ?? '')
      }
      aria-label={`Version ${version}`}
    >
      {text}
    </span>
  )
}

export function CourseVersionPanel({
  courseSaved,
  published,
  history,
  loading,
  error,
  onRetry,
}: {
  /** The course has an id (it has been saved at least once). */
  courseSaved: boolean
  /** sub_std_map.status is 1. */
  published: boolean
  history: CourseVersionHistory | null
  loading: boolean
  error: string | null
  onRetry: () => void
}) {
  const [all, setAll] = useState(false)

  const versions = history?.versions ?? []
  const latest = versions[0] ?? null
  const shown = all ? versions : versions.slice(0, FIRST)

  return (
    <Card className="rounded-xl border border-border/80 bg-card shadow-sm" aria-busy={loading}>
      <CardHeader className="border-b border-border/40 bg-muted/10 px-5 py-4">
        <CardTitle className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
          <History className="size-4" aria-hidden="true" /> Version
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 p-5">
        {!courseSaved ? (
          <p className="text-sm text-muted-foreground">The version history starts when the course is published.</p>
        ) : loading && !history ? (
          <div className="flex flex-col gap-2" aria-label="Loading the version history">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ) : error && !history ? (
          <ErrorLine message={error} onRetry={onRetry} loading={loading} />
        ) : !latest ? (
          <p className="text-sm text-muted-foreground">
            Not published yet. Version <span className="tabular-nums">1</span> is made the first time you publish.
          </p>
        ) : (
          <>
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <VersionBadge version={latest.version} />
                <span className="text-sm font-medium text-foreground">{versionLine(latest.version, latest.published_at)}</span>
              </div>
              {!published && (
                <p className="text-xs text-muted-foreground">Unpublished now. Learners do not see it, and version {latest.version} stays on record.</p>
              )}
              {latest.change_note && <p className="line-clamp-3 break-words text-sm text-muted-foreground">{latest.change_note}</p>}
            </div>

            {error && <ErrorLine message={error} onRetry={onRetry} loading={loading} />}

            <section aria-label="Version history" className="flex flex-col">
              <h3 className="text-sm font-semibold text-foreground">Version history</h3>
              <ol className="mt-2 flex flex-col divide-y divide-border/50">
                {shown.map((row) => {
                  const date = shortDate(row.published_at)
                  return (
                    <li key={row.version} className="flex min-w-0 flex-col gap-1 py-2.5 first:pt-0 last:pb-0">
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <VersionBadge version={row.version} />
                        {date && <span>{date}</span>}
                        {row.published_by_name && <span className="min-w-0 break-words">{row.published_by_name}</span>}
                      </div>
                      {row.change_note && <p className="break-words text-sm text-foreground">{row.change_note}</p>}
                      <p className="text-xs text-muted-foreground">
                        {effectLabel(row.after_completion)}
                        <span aria-hidden="true"> · </span>
                        <span className="tabular-nums">{row.lesson_count}</span> {row.lesson_count === 1 ? 'lesson' : 'lessons'}
                      </p>
                    </li>
                  )
                })}
              </ol>
              {versions.length > FIRST && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="mt-2 self-start px-2"
                  aria-expanded={all}
                  onClick={() => setAll((current) => !current)}
                >
                  {all ? 'Show fewer' : `Show all ${versions.length}`}
                </Button>
              )}
            </section>
          </>
        )}
      </CardContent>
    </Card>
  )
}

function ErrorLine({ message, onRetry, loading }: { message: string; onRetry: () => void; loading: boolean }) {
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
      <span className="flex items-start gap-2">
        <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-words font-medium">{message}</span>
      </span>
      <Button type="button" variant="outline" size="sm" className="self-start gap-2" disabled={loading} onClick={onRetry}>
        {loading && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
        Try again
      </Button>
    </div>
  )
}
