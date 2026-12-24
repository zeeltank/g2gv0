'use client'

/**
 * Courses to create — competencies that no course develops yet, and a safe way to draft them.
 *
 * WHAT THIS SCREEN PROMISES, IN PLAIN WORDS
 *
 * Everything here is read from the organisation's own competencies and courses. Nothing is invented and nothing is
 * stored to remember what is pending: a competency leaves the list the moment a course covers it.
 *
 * "Create draft courses" is the only button that does anything. It asks first, says how many courses it will make,
 * and says that each one stays hidden from learners until somebody publishes it. It makes at most five at a time
 * because every course is an AI call that costs money. A static route, so it takes precedence over
 * `app/ai/[capability]/page.tsx` and sits inside the same AI layout.
 */

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, ArrowLeft, Check, Loader2, RefreshCw, Sparkles } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { describeAiError } from '@/lib/intelligence/client'
import {
  draftCourses,
  fetchCompetenciesWithoutCourse,
  type DraftResult,
  type PendingCompetencies,
} from '@/lib/intelligence/ai-content-engine'

/** How many courses one click may create. The server enforces the same cap. */
const BATCH = 5

export default function ContentEnginePage() {
  const [data, setData] = useState<PendingCompetencies | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<DraftResult | null>(null)
  const [resultError, setResultError] = useState('')
  const [reload, setReload] = useState(0)

  const load = useCallback(() => setReload((n) => n + 1), [])

  useEffect(() => {
    let cancelled = false

    fetchCompetenciesWithoutCourse(20)
      .then((next) => {
        if (cancelled) return
        setData(next)
        setError('')
        setLoading(false)
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        setError(describeAiError(cause, 'The list could not be loaded.'))
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [reload])

  const willMake = Math.min(BATCH, data?.items.length ?? 0)

  async function createDrafts() {
    setBusy(true)
    setResultError('')
    try {
      setResult(await draftCourses(BATCH, true))
      load()
    } catch (cause) {
      setResultError(describeAiError(cause, 'The courses could not be created.'))
    } finally {
      setBusy(false)
      setAsking(false)
    }
  }

  return (
    <div className="mx-auto max-w-[1100px]">
      <Link
        href="/ai"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        AI and insights
      </Link>

      <header className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold text-foreground">Courses to create</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            These competencies belong to a job role in your organisation, but no course develops them yet. You can
            have the AI draft a course for each one. A drafted course stays hidden from learners until you publish it.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={load} disabled={loading || busy}>
            <RefreshCw className="size-4" />
            Refresh
          </Button>
          <Button onClick={() => setAsking(true)} disabled={loading || busy || willMake === 0}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            Create draft courses
          </Button>
        </div>
      </header>

      {error && (
        <p role="alert" className="mt-5 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}

      {resultError && (
        <p role="alert" className="mt-5 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {resultError}
        </p>
      )}

      {result && <ResultPanel result={result} />}

      <section className="mt-6 rounded-lg border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold text-card-foreground">Competencies without a course</h2>
          <span className="text-xs text-muted-foreground">
            {data ? `${data.pending_total.toLocaleString('en-IN')} in total` : ''}
          </span>
        </div>

        {loading ? (
          <p className="flex items-center gap-2 px-4 py-6 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading…
          </p>
        ) : data && data.items.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            Every competency that belongs to a job role already has a course. Competencies that no job role uses are
            not listed, because a course needs a department to belong to.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] border-collapse text-left text-sm">
              <thead>
                <tr>
                  {['Competency', 'Department', 'Job roles', 'Level needed'].map((heading) => (
                    <th
                      key={heading}
                      className="border-b border-border px-4 py-2.5 text-[11px] font-semibold tracking-widest whitespace-nowrap text-muted-foreground uppercase"
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data?.items.map((item) => (
                  <tr key={item.competency_id} className="align-top transition-colors hover:bg-muted/40">
                    <td className="px-4 py-3">
                      <p className="font-medium text-card-foreground">{item.competency_name}</p>
                      {item.competency_description && (
                        <p className="mt-1 max-w-md text-xs leading-5 text-muted-foreground">
                          {item.competency_description}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-card-foreground">{item.department_name}</td>
                    <td className="px-4 py-3 text-muted-foreground">{item.jobrole_names.join(', ') || '—'}</td>
                    <td className="px-4 py-3 tabular-nums text-card-foreground">
                      {item.required_proficiency > 0 ? item.required_proficiency : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={asking}
        onOpenChange={(open) => !busy && setAsking(open)}
        title={`Create ${willMake} draft course${willMake === 1 ? '' : 's'}?`}
        description={
          <>
            The AI will write one course for each of the first {willMake} competenc{willMake === 1 ? 'y' : 'ies'} in
            this list. This uses AI credit and can take a minute. Each course is saved as a draft: learners cannot see
            it until you publish it, and nothing that already exists is changed.
          </>
        }
        confirmLabel={busy ? 'Creating…' : `Create ${willMake}`}
        tone="default"
        busy={busy}
        onConfirm={createDrafts}
      />
    </div>
  )
}

/** What the last run did, one line per competency, in words rather than status codes. */
function ResultPanel({ result }: { result: DraftResult }) {
  const made = result.generated_count ?? 0
  const failed = result.failed_count ?? 0

  return (
    <section className="mt-5 rounded-lg border border-border bg-card p-4" aria-live="polite">
      <p className="flex items-center gap-2 text-sm font-medium text-card-foreground">
        <Check className="size-4 text-primary" />
        {made} draft course{made === 1 ? '' : 's'} created{failed > 0 ? `, ${failed} could not be created` : ''}.
        {made > 0 && ' Find them in the course catalogue; they are hidden until published.'}
      </p>
      <ul className="mt-3 space-y-1.5">
        {result.items.map((row, index) => (
          <li key={index} className="text-sm leading-6 text-muted-foreground">
            <span className={row.status === 'failed' ? 'text-destructive' : 'text-foreground'}>
              {row.course_title ?? (row.status === 'failed' ? 'Not created' : 'Course')}
            </span>
            {' — '}
            {row.message}
          </li>
        ))}
      </ul>
    </section>
  )
}
