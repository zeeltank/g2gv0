'use client'

/**
 * Automations — describe what you want to know about a module, and the AI builds a report for it.
 *
 * WHAT THIS SCREEN PROMISES, IN PLAIN WORDS
 *
 * 1. Pick a module and say what you want. The AI proposes the steps; nothing is changed.
 * 2. "Try on my data" reads this organisation's real records (counts only, never a person's details) and shows the result.
 * 3. You approve it, then switch it on. It then appears in the AI agents list and can be run any time.
 *
 * An automation reports on its own. A change to your records only happens after you see how many records it affects and
 * approve it, and it can be undone. Nothing is ever deleted.
 */

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, ArrowLeft, Check, Loader2, X } from 'lucide-react'

import { describeAiError } from '@/lib/intelligence/client'
import {
  askAutomation,
  fetchAutomationModules,
  fetchAutomations,
  previewAutomation,
  proposeChange,
  stepChange,
  removeAutomation,
  stepAutomation,
  type AskResult,
  type Automation,
  type AutomationModule,
  type AutomationReport,
} from '@/lib/intelligence/ai-automation'

/** The agents that have a screen of their own: "use the existing agent" opens that screen. */
const AGENT_SCREENS: Record<string, { href: string; label: string; takesRequirement?: boolean }> = {
  'g2g:course_builder': { href: '/ai/course-agent', label: 'Open the course agent', takesRequirement: true },
  'g2g:content_generation': { href: '/ai/content-engine', label: 'Open Courses to create' },
  'g2g:assessment_generation': { href: '/ai/assessment-engine', label: 'Open Tests to create' },
}

const STATUS_LABEL: Record<string, string> = {
  proposed: 'Waiting for your check',
  approved: 'Approved, not yet on',
  active: 'On',
  paused: 'Paused',
}

function ReportView({ report }: { report: AutomationReport }) {
  return (
    <div className="mt-3 rounded-lg border border-border bg-muted/40 p-3">
      <p className="text-sm font-medium text-foreground">{report.summary}</p>
      <ul className="mt-2 space-y-3">
        {report.tables.map((t) => (
          <li key={t.name} className="text-xs leading-5 text-muted-foreground">
            <span className="font-medium text-foreground">{t.name}</span> — {t.total.toLocaleString()} records
            {t.breakdown && (
              <span>
                {' '}
                · by {t.breakdown.by}: {t.breakdown.values.map((v) => `${v.value} ${v.count}`).join(', ')}
              </span>
            )}
            {t.missing.length > 0 && (
              <span className="block">
                Often empty: {t.missing.map((m) => `${m.column} (${m.percent}%)`).join(', ')}
              </span>
            )}
          </li>
        ))}
      </ul>
      {report.refused.length > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">Skipped for safety: {report.refused.join('; ')}</p>
      )}
    </div>
  )
}

function ChangesView({ a, busy, act }: { a: Automation; busy: string; act: (key: string, work: () => Promise<unknown>) => Promise<void> }) {
  const [table, setTable] = useState('')
  const [column, setColumn] = useState('')
  const [value, setValue] = useState('')
  const [whereCol, setWhereCol] = useState('')
  const cols = a.writable_tables.find((t) => t.name === table)?.columns ?? []
  const ready = table && column && whereCol && value.trim() !== '' && busy === ''

  if (a.writable_tables.length === 0) return null

  return (
    <div className="mt-4 rounded-lg border border-border p-3">
      <h4 className="text-sm font-semibold text-foreground">Make a change (asks you first)</h4>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">
        Fill one field where it is empty. You see exactly how many records are affected before anything is written, and
        you can undo it afterwards.
      </p>

      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <select value={table} onChange={(e) => { setTable(e.target.value); setColumn(''); setWhereCol('') }} className="rounded-md border border-border bg-background px-2 py-1.5 text-sm" aria-label="Table">
          <option value="">Table…</option>
          {a.writable_tables.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
        </select>
        <select value={column} onChange={(e) => { setColumn(e.target.value); setWhereCol(e.target.value) }} className="rounded-md border border-border bg-background px-2 py-1.5 text-sm" aria-label="Field to fill">
          <option value="">Field to fill (only where empty)…</option>
          {cols.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <input value={value} onChange={(e) => setValue(e.target.value)} maxLength={255} placeholder="New value" className="rounded-md border border-border bg-background px-2 py-1.5 text-sm sm:col-span-2" aria-label="New value" />
      </div>
      <button
        type="button"
        disabled={!ready}
        onClick={() => act(`c:${a.id}`, () => proposeChange(a.id, { table, column, value: value.trim(), where: [{ column: whereCol, op: 'empty' }] }))}
        className="mt-2 rounded-md border border-border px-3 py-1.5 text-sm disabled:opacity-50"
      >
        Propose change
      </button>

      <ul className="mt-3 space-y-2">
        {a.changes.map((c) => (
          <li key={c.id} className="rounded-md bg-muted/40 p-2 text-xs leading-5 text-muted-foreground">
            <span className="font-medium text-foreground">{c.table}.{c.column}</span> → “{String(c.value)}” where empty ·{' '}
            <span className="font-medium text-foreground">{c.status}</span>
            {c.preview && <span> · {c.preview.too_many ? 'too many records, narrow it' : `${c.preview.count} record(s)`}</span>}
            {c.applied && <span> · written to {c.applied.count}</span>}
            {c.undone && <span> · restored {c.undone.restored}, skipped {c.undone.skipped_because_edited_since} edited since</span>}
            <span className="mt-1 flex flex-wrap gap-2">
              {(c.status === 'proposed' || c.status === 'approved') && (
                <button type="button" disabled={busy !== ''} onClick={() => act(`cp:${c.id}`, () => stepChange(a.id, c.id, 'preview'))} className="rounded border border-border px-2 py-0.5 disabled:opacity-50">Show affected</button>
              )}
              {c.status === 'proposed' && c.preview && !c.preview.too_many && c.preview.count > 0 && (
                <button type="button" disabled={busy !== ''} onClick={() => act(`ca:${c.id}`, () => stepChange(a.id, c.id, 'approve'))} className="rounded bg-primary px-2 py-0.5 text-primary-foreground disabled:opacity-50">Approve</button>
              )}
              {c.status === 'approved' && (
                <button
                  type="button"
                  disabled={busy !== ''}
                  onClick={() => { if (window.confirm(`Write to ${c.preview?.count ?? 0} record(s)? The old values are saved so you can undo.`)) void act(`cw:${c.id}`, () => stepChange(a.id, c.id, 'apply')) }}
                  className="rounded bg-primary px-2 py-0.5 text-primary-foreground disabled:opacity-50"
                >
                  Apply now
                </button>
              )}
              {c.status === 'applied' && (
                <button type="button" disabled={busy !== ''} onClick={() => act(`cu:${c.id}`, () => stepChange(a.id, c.id, 'undo'))} className="rounded border border-border px-2 py-0.5 disabled:opacity-50">Undo</button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function AutomationsPage() {
  const [modules, setModules] = useState<AutomationModule[]>([])
  const [items, setItems] = useState<Automation[]>([])
  const [module, setModule] = useState('')
  const [instruction, setInstruction] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [reports, setReports] = useState<Record<string, AutomationReport>>({})
  const [answer, setAnswer] = useState<AskResult | null>(null)
  const [replies, setReplies] = useState<string[]>([])

  const reload = useCallback(async () => {
    const res = await fetchAutomations()
    setItems(res.automations)
  }, [])

  useEffect(() => {
    let cancelled = false
    Promise.all([fetchAutomationModules(), fetchAutomations()])
      .then(([m, a]) => {
        if (cancelled) return
        setModules(m.modules)
        setItems(a.automations)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(describeAiError(cause, 'Automations could not be loaded.'))
      })
      .finally(() => {
        if (!cancelled) setLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  async function act(key: string, work: () => Promise<unknown>) {
    setBusy(key)
    setError('')
    try {
      await work()
      await reload()
    } catch (cause) {
      setError(describeAiError(cause, 'That did not work.'))
    } finally {
      setBusy('')
    }
  }

  async function ask(answers: { question: string; answer: string }[], buildAnyway: boolean, requirement?: string) {
    setBusy('ask')
    setError('')
    try {
      const res = await askAutomation(module, (requirement ?? instruction).trim(), answers, buildAnyway)
      setAnswer(res)
      setReplies([])
      if (res.decision === 'proposal') {
        await reload()
        setInstruction('')
      }
    } catch (cause) {
      setError(describeAiError(cause, 'That did not work.'))
    } finally {
      setBusy('')
    }
  }

  const canPropose = module !== '' && instruction.trim().length >= 10 && busy === ''
  const canSuggest = module !== '' && busy === ''

  return (
    <div className="mx-auto max-w-[900px]">
      <Link
        href="/ai/agent-engine"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        AI agents
      </Link>

      <h1 className="mt-3 text-2xl font-semibold text-foreground">Build an agent for any module</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
        Choose a module and say what you want to know. The AI uses an agent that already exists, asks you if something is
        missing, or builds a new one from your own data. You try it first, and only then switch it on. It reports first; to change data you must approve every change, and it can be undone.
      </p>

      {error && (
        <p role="alert" className="mt-5 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}

      <section className="mt-6 rounded-lg border border-border bg-card p-4">
        <h2 className="text-sm font-semibold text-card-foreground">1. Choose a module and tell the AI what you need</h2>
        <label className="mt-3 block text-xs font-medium text-muted-foreground" htmlFor="auto-module">
          Module
        </label>
        <select
          id="auto-module"
          value={module}
          onChange={(e) => setModule(e.target.value)}
          className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
        >
          <option value="">Choose a module…</option>
          {modules.map((m) => (
            <option key={m.module} value={m.module}>
              {m.label}
              {m.has_agents ? ' (already has agents)' : ''}
            </option>
          ))}
        </select>

        <label className="mt-3 block text-xs font-medium text-muted-foreground" htmlFor="auto-text">
          What do you want to know?
        </label>
        <textarea
          id="auto-text"
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="For example: show leave requests by status and which details are missing"
          className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
        />

        <button
          type="button"
          disabled={!canPropose}
          onClick={() => void ask([], false)}
          className="mt-3 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {busy === 'ask' && <Loader2 className="size-4 animate-spin" />}
          Ask the AI
        </button>
        <button
          type="button"
          disabled={!canSuggest}
          onClick={() => void ask([], false, '')}
          className="mt-3 ml-2 inline-flex items-center gap-2 rounded-md border border-border px-4 py-2 text-sm disabled:opacity-50"
        >
          Not sure? Suggest what I can build
        </button>

        {answer && (
          <div className="mt-4 rounded-lg border border-border bg-muted/40 p-3 text-sm" data-testid="ask-answer">
            <p className="font-medium text-foreground">{answer.message}</p>

            {answer.decision === 'use_existing' && (
              <div className="mt-2">
                <p className="text-muted-foreground">
                  <span className="font-medium text-foreground">{answer.agent.name}</span> — {answer.agent.purpose}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Link
                    href={
                      AGENT_SCREENS[answer.agent.agent_key]
                        ? `${AGENT_SCREENS[answer.agent.agent_key].href}${AGENT_SCREENS[answer.agent.agent_key].takesRequirement ? `?requirement=${encodeURIComponent(instruction.trim())}` : ''}`
                        : '/ai/agent-engine'
                    }
                    className="rounded-md bg-primary px-3 py-1.5 font-medium text-primary-foreground"
                  >
                    {AGENT_SCREENS[answer.agent.agent_key]?.label ?? 'Open AI agents'}
                  </Link>
                  <button type="button" disabled={busy !== ''} onClick={() => void ask([], true)} className="rounded-md border border-border px-3 py-1.5 disabled:opacity-50">
                    Build a new one anyway
                  </button>
                </div>
              </div>
            )}

            {answer.decision === 'suggest' && (
              <ul className="mt-2 space-y-2">
                {answer.suggestions.map((s) => (
                  <li key={s.title} className="rounded-md border border-border bg-background p-2">
                    <p className="font-medium text-foreground">{s.title}</p>
                    {s.description && <p className="text-xs text-muted-foreground">{s.description}</p>}
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {s.agent_key && AGENT_SCREENS[s.agent_key] && (
                        <Link href={AGENT_SCREENS[s.agent_key].href} className="rounded border border-border px-2 py-0.5 text-xs">
                          Agent already exists — {AGENT_SCREENS[s.agent_key].label}
                        </Link>
                      )}
                      <button
                        type="button"
                        disabled={busy !== ''}
                        onClick={() => {
                          const text = s.description ? `${s.title}. ${s.description}` : s.title
                          setInstruction(text)
                          void ask([], false, text)
                        }}
                        className="rounded bg-primary px-2 py-0.5 text-xs text-primary-foreground disabled:opacity-50"
                      >
                        Do this
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {answer.decision === 'need_info' && (
              <div className="mt-2 space-y-2">
                {answer.questions.map((q, i) => (
                  <label key={q.question} className="block text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{q.question}</span>
                    {q.why && <span> — {q.why}</span>}
                    <input
                      value={replies[i] ?? ''}
                      onChange={(e) => setReplies((r) => Object.assign([...r], { [i]: e.target.value }))}
                      maxLength={400}
                      className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm"
                    />
                  </label>
                ))}
                <button
                  type="button"
                  disabled={busy !== '' || answer.questions.some((_, i) => !(replies[i] ?? '').trim())}
                  onClick={() => void ask(answer.questions.map((q, i) => ({ question: q.question, answer: (replies[i] ?? '').trim() })), false)}
                  className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
                >
                  Continue
                </button>
              </div>
            )}

            {answer.decision === 'proposal' && (
              <p className="mt-1 text-xs text-muted-foreground">Built from: {answer.tables.join(', ')}. See it below, try it on your data, then switch it on.</p>
            )}
          </div>
        )}
      </section>

      <h2 className="mt-8 text-sm font-semibold text-foreground">2. Your automations</h2>
      {!loaded && (
        <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading…
        </p>
      )}
      {loaded && items.length === 0 && <p className="mt-3 text-sm text-muted-foreground">None yet.</p>}

      <ul className="mt-3 space-y-4">
        {items.map((a) => {
          const report = reports[a.id] ?? a.preview
          const failed = a.validation.checks.filter((c) => !c.passed)

          return (
            <li key={a.id} className="rounded-lg border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-sm font-semibold text-card-foreground">
                  {a.module} — {a.instruction}
                </h3>
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                  {STATUS_LABEL[a.status] ?? a.status}
                </span>
              </div>

              <ol className="mt-3 space-y-1 text-xs leading-5 text-muted-foreground">
                {a.agents.map((g) => (
                  <li key={g.name}>
                    <span className="font-medium text-card-foreground">{g.role}:</span> {g.responsibility}
                  </li>
                ))}
              </ol>

              <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                {a.validation.valid ? <Check className="size-3.5 text-primary" /> : <X className="size-3.5 text-destructive" />}
                {a.validation.valid ? 'All safety checks passed.' : `Not safe to use: ${failed.map((c) => c.detail).join(' ')}`}
              </p>

              {report && <ReportView report={report} />}

              {a.status === 'active' && <ChangesView a={a} busy={busy} act={act} />}

              <div className="mt-3 flex flex-wrap gap-2">
                {(a.status === 'proposed' || a.status === 'approved') && (
                  <button
                    type="button"
                    disabled={busy !== ''}
                    onClick={() =>
                      act(`p:${a.id}`, async () => {
                        const r = await previewAutomation(a.id)
                        setReports((prev) => ({ ...prev, [a.id]: r }))
                      })
                    }
                    className="rounded-md border border-border px-3 py-1.5 text-sm disabled:opacity-50"
                  >
                    {busy === `p:${a.id}` ? 'Reading…' : 'Try on my data'}
                  </button>
                )}
                {a.status === 'proposed' && a.validation.valid && a.preview?.ok && (
                  <button type="button" disabled={busy !== ''} onClick={() => act(`a:${a.id}`, () => stepAutomation(a.id, 'approve'))} className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50">
                    Approve
                  </button>
                )}
                {a.status === 'approved' && (
                  <button type="button" disabled={busy !== ''} onClick={() => act(`a:${a.id}`, () => stepAutomation(a.id, 'activate'))} className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50">
                    Switch on
                  </button>
                )}
                {a.status === 'active' && (
                  <button type="button" disabled={busy !== ''} onClick={() => act(`a:${a.id}`, () => stepAutomation(a.id, 'pause'))} className="rounded-md border border-border px-3 py-1.5 text-sm disabled:opacity-50">
                    Pause
                  </button>
                )}
                {a.status === 'paused' && (
                  <button type="button" disabled={busy !== ''} onClick={() => act(`a:${a.id}`, () => stepAutomation(a.id, 'resume'))} className="rounded-md border border-border px-3 py-1.5 text-sm disabled:opacity-50">
                    Resume
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy !== ''}
                  onClick={() => {
                    if (window.confirm('Remove this automation? A copy is kept in the archive.')) {
                      void act(`d:${a.id}`, () => removeAutomation(a.id))
                    }
                  }}
                  className="rounded-md px-3 py-1.5 text-sm text-destructive disabled:opacity-50"
                >
                  Remove
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
