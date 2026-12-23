'use client'

/**
 * Tests to create — job roles whose competencies have no assessment yet, and a safe way to draft them.
 *
 * WHAT THIS SCREEN PROMISES, IN PLAIN WORDS
 *
 * Everything is read from the organisation's own job roles and their competency items (skills, knowledge, abilities,
 * attitudes and behaviours). Every question the AI writes must point at one of those items; a question that does not
 * is thrown away. Nothing is stored to remember what is pending: a role leaves the list the moment it has a test.
 *
 * "Create draft tests" is the only button that does anything. It asks first, says how many tests it will make, and
 * says each stays a draft until somebody publishes it. At most three at a time, because every test is an AI call that
 * costs money. A static route, so it sits inside the same AI layout as the content engine.
 */

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, ArrowLeft, Check, Loader2, RefreshCw, Sparkles } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { describeAiError } from '@/lib/intelligence/client'
import { runAgent } from '@/lib/intelligence/ai-agent-run'

const AGENT = 'g2g:assessment_generation'
/** How many tests one click may create. The server enforces the same cap. */
const BATCH = 3

interface PendingRole {
  jobrole_id: number
  jobrole_name: string
  item_count: number
  competency_count: number
}

interface Listing {
  pending_total: number
  items: PendingRole[]
}

interface Outcome {
  generated_count?: number
  failed_count?: number
  items: Array<{ status?: string; message?: string; jobrole_id?: number; questions_saved?: number; questions_dropped?: number }>
}

export default function AssessmentEnginePage() {
  const [data, setData] = useState<Listing | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Outcome | null>(null)
  const [resultError, setResultError] = useState('')
  const [reload, setReload] = useState(0)

  const load = useCallback(() => setReload((n) => n + 1), [])

  useEffect(() => {
    let cancelled = false

    runAgent<Listing>(AGENT, { limit: 20 })
      .then((next) => {
        if (cancelled) return
        setData(next.result)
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
      const out = await runAgent<Outcome>(AGENT, { generate: true, limit: BATCH })
      setResult(out.result)
      load()
    } catch (cause) {
      setResultError(describeAiError(cause, 'The tests could not be created.'))
    } finally {
      setBusy(false)
      setAsking(false)
    }
  }

  return (
    <div className="mx-auto max-w-[1100px]">
      <Link
        href="/ai/agent-engine"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        AI agents
      </Link>

      <header className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold text-foreground">Tests to create</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            These job roles have competencies with skills and knowledge items, but no assessment test yet. You can have
            the AI draft one test per role, using only that role&apos;s own items. A drafted test stays hidden from
            employees until you publish it.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={load} disabled={loading || busy}>
            <RefreshCw className="size-4" />
            Refresh
          </Button>
          <Button onClick={() => setAsking(true)} disabled={loading || busy || willMake === 0}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            Create draft tests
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
          <h2 className="text-sm font-semibold text-card-foreground">Job roles without a test</h2>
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
            Every job role that has competency items already has a test. A role with no competencies mapped to it is
            not listed, because there would be nothing to ask about.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[32rem] border-collapse text-left text-sm">
              <thead>
                <tr>
                  {['Job role', 'Competencies', 'Items to ask about'].map((heading) => (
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
                  <tr key={item.jobrole_id} className="transition-colors hover:bg-muted/40">
                    <td className="px-4 py-3 font-medium text-card-foreground">{item.jobrole_name}</td>
                    <td className="px-4 py-3 tabular-nums text-card-foreground">{item.competency_count}</td>
                    <td className="px-4 py-3 tabular-nums text-card-foreground">{item.item_count}</td>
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
        title={`Create ${willMake} draft test${willMake === 1 ? '' : 's'}?`}
        description={
          <>
            The AI will write one test for each of the first {willMake} job role{willMake === 1 ? '' : 's'} in this
            list, asking only about the role&apos;s own competency items. This uses AI credit and can take a minute.
            Each test is saved as a draft: employees cannot see it until you publish it, and nothing that already
            exists is changed.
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

/** What the last run did, one line per role, in words rather than status codes. */
function ResultPanel({ result }: { result: Outcome }) {
  const made = result.generated_count ?? 0
  const failed = result.failed_count ?? 0

  return (
    <section className="mt-5 rounded-lg border border-border bg-card p-4" aria-live="polite">
      <p className="flex items-center gap-2 text-sm font-medium text-card-foreground">
        <Check className="size-4 text-primary" />
        {made} draft test{made === 1 ? '' : 's'} created{failed > 0 ? `, ${failed} could not be created` : ''}.
        {made > 0 && ' Review and publish them from the assessments screen.'}
      </p>
      <ul className="mt-3 space-y-1.5">
        {result.items.map((row, index) => (
          <li key={index} className="text-sm leading-6 text-muted-foreground">
            <span className={row.status === 'failed' ? 'text-destructive' : 'text-foreground'}>
              {row.status === 'failed' ? 'Not created' : `${row.questions_saved ?? 0} questions`}
            </span>
            {' — '}
            {row.message}
          </li>
        ))}
      </ul>
    </section>
  )
}
