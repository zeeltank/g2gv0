'use client'

import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, PenLine, Plus, Send, Trash2 } from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { Textarea } from '@/components/ui/textarea'
import { ApiError } from '@/services/core'
import { aiAssessmentService, type AuthorResult, type ScopeOptions } from '@/services/competency/ai-assessment'
import {
  authoringStatus,
  blankQuestion,
  MAX_OPTIONS,
  MIN_OPTIONS,
  MIN_QUESTIONS_PER_ITEM,
  toAuthorPayload,
  type DraftQuestion,
} from '@/lib/competency/assessment-author'

/**
 * HR / ADMIN — WRITE a capability assessment by hand, with no AI call.
 *
 * Before this, the only way to make a test was "Generate", which needs a paid AI key. A tenant without it could not finish the loop gap -> course ->
 * assessment -> verified level. The test written here is stored as a DRAFT exactly like a generated one and goes through the same Review, Publish, take,
 * mark and automatic-rating path.
 *
 * MULTIPLE CHOICE ONLY, on purpose: it is marked automatically, so nothing here needs the AI. The rules (two answer options or more, one marked correct,
 * at least two questions for every item that is tested) are checked as you type by lib/competency/assessment-author.ts; the server enforces the same
 * and is the authority.
 *
 * SECURITY: the endpoint is route-guarded `profile:admin,hr`, and the tenant comes from the caller's token. This component renders controls; it does
 * not decide who may use them.
 */
type ScopeKind = 'competency' | 'jobrole'

interface ScopeItem {
  id: number
  label: string
  kasbaType: string
}

export function CmAssessmentAuthor({ embedded = false, onChanged }: {
  /** Inside the "New assessment" panel of the workspace, which supplies the title, the card and the way to close it: the form is open from the start. */
  embedded?: boolean
  /** Called after a draft was saved or published, so a list beside it can read again. */
  onChanged?: () => void
} = {}) {
  const { user } = useAuth()
  const [open, setOpen] = useState(embedded)
  const [roles, setRoles] = useState<{ id: number; name: string; department?: string | null; competency_count: number }[]>([])
  const [roleId, setRoleId] = useState('')
  const [scopeKind, setScopeKind] = useState<ScopeKind>('competency')
  const [competencyId, setCompetencyId] = useState('')
  // What was read for a role, and for WHICH role: the loading and failed states are worked out from this, not set from inside the effect.
  const [scopeRead, setScopeRead] = useState<{ roleId: string; data: ScopeOptions | null; failed: boolean } | null>(null)
  const [questions, setQuestions] = useState<DraftQuestion[]>([])
  const [title, setTitle] = useState('')
  const [titleEdited, setTitleEdited] = useState(false)
  const [timeLimit, setTimeLimit] = useState('')
  const [passPercent, setPassPercent] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<AuthorResult | null>(null)
  const [published, setPublished] = useState<string | null>(null)

  // The job roles are read only when the card is opened: most visits to this screen never write by hand.
  useEffect(() => {
    if (!open) return
    let active = true
    aiAssessmentService.jobroles(getLaravelContext(user))
      .then((res) => { if (active) setRoles(res.roles ?? []) })
      .catch((e) => { if (active) setError(e instanceof Error ? e.message : 'Job roles could not be loaded.') })
    return () => { active = false }
  }, [open, user])

  // One request per role, holding the competencies and items the questions are written against.
  useEffect(() => {
    if (!roleId) return
    let active = true
    aiAssessmentService.scopeOptions(Number(roleId), getLaravelContext(user))
      .then((r) => { if (active) setScopeRead({ roleId, data: r.data, failed: false }) })
      // A failed lookup is not an empty role; they are said differently below.
      .catch(() => { if (active) setScopeRead({ roleId, data: null, failed: true }) })
    return () => { active = false }
  }, [roleId, user])

  const current = scopeRead?.roleId === roleId ? scopeRead : null
  const scope = current?.data ?? null
  const scopeFailed = Boolean(current?.failed)
  const scopeLoading = Boolean(roleId) && current === null

  function chooseRole(id: string) {
    if (id === roleId) return // the same role again must not wipe what was typed
    setRoleId(id); setCompetencyId(''); setQuestions([])
  }

  const competencies = useMemo(() => scope?.competencies ?? [], [scope])
  const chosenCompetency = competencies.find((c) => String(c.id) === competencyId)
  const roleName = roles.find((r) => String(r.id) === roleId)?.name ?? ''

  const items: ScopeItem[] = useMemo(() => {
    const from = scopeKind === 'jobrole' ? competencies : chosenCompetency ? [chosenCompetency] : []
    return from.flatMap((c) => c.items.map((it) => ({ id: it.id, label: it.label, kasbaType: it.kasba_type })))
  }, [scopeKind, competencies, chosenCompetency])

  const status = useMemo(() => authoringStatus(items.map((i) => ({ id: i.id, label: i.label })), questions), [items, questions])

  // The default name says what the test is about, the same wording the generator uses; typing your own keeps it.
  const defaultTitle = `Capability assessment — ${scopeKind === 'competency' ? (chosenCompetency?.name ?? '') : roleName}`.replace(/ — $/, '')
  const shownTitle = titleEdited ? title : defaultTitle

  const scopeChosen = Boolean(roleId) && (scopeKind === 'jobrole' || Boolean(competencyId))
  const canSave = scopeChosen && status.ready && shownTitle.trim() !== '' && !busy && result === null

  function pickScope(kind: ScopeKind) {
    if (kind === scopeKind) return
    setScopeKind(kind); setCompetencyId(''); setQuestions([])
  }

  // Questions stay grouped in the order the items are listed, so "Question N" here is the number the server will use in any refusal.
  function addQuestion(itemId: number) {
    const rank = (id: number) => items.findIndex((i) => i.id === id)
    setQuestions((prev) => [...prev, blankQuestion(itemId)].sort((a, b) => rank(a.itemId) - rank(b.itemId)))
  }

  function change(index: number, next: Partial<DraftQuestion>) {
    setQuestions((prev) => prev.map((q, i) => (i === index ? { ...q, ...next } : q)))
  }

  function setOption(index: number, optionIndex: number, value: string) {
    setQuestions((prev) => prev.map((q, i) => (i === index
      ? { ...q, options: q.options.map((o, j) => (j === optionIndex ? value : o)) }
      : q)))
  }

  function addOption(index: number) {
    setQuestions((prev) => prev.map((q, i) => (i === index && q.options.length < MAX_OPTIONS ? { ...q, options: [...q.options, ''] } : q)))
  }

  function removeOption(index: number, optionIndex: number) {
    setQuestions((prev) => prev.map((q, i) => {
      if (i !== index || q.options.length <= MIN_OPTIONS) return q
      const options = q.options.filter((_, j) => j !== optionIndex)
      // The marked answer follows its option; removing the marked one leaves nothing marked, so it has to be chosen again.
      const correct = q.correct === null ? null : q.correct === optionIndex ? null : q.correct > optionIndex ? q.correct - 1 : q.correct
      return { ...q, options, correct }
    }))
  }

  async function save() {
    if (!canSave) return
    setBusy(true); setError(null); setResult(null); setPublished(null)
    try {
      const res = await aiAssessmentService.author({
        jobrole_id: Number(roleId),
        title: shownTitle.trim(),
        questions: toAuthorPayload(questions),
        scope_type: scopeKind,
        competency_id: scopeKind === 'competency' ? Number(competencyId) : null,
        time_limit_minutes: timeLimit ? Number(timeLimit) : null,
        pass_percent: passPercent === '' ? null : Number(passPercent),
        is_open: isOpen,
      }, getLaravelContext(user))
      setResult(res)
      onChanged?.()
    } catch (e) {
      // The server names the question that is wrong and saved nothing; that sentence is shown as it was said.
      setError(e instanceof ApiError ? e.fullMessage : e instanceof Error ? e.message : 'The assessment could not be saved.')
    } finally { setBusy(false) }
  }

  // A saved draft stays as it is (there is no edit endpoint), so the next test starts from a clean paper on the same role and scope.
  function writeAnother() {
    setQuestions([]); setResult(null); setPublished(null); setError(null); setTitle(''); setTitleEdited(false)
  }

  async function publish() {
    if (!result) return
    setBusy(true); setError(null)
    try {
      const res = await aiAssessmentService.publish({ test_id: result.test_id }, getLaravelContext(user))
      // Publishing retires the previous test for this job role, so what it said is shown.
      setPublished(res.message)
      onChanged?.()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The assessment could not be published.')
    } finally { setBusy(false) }
  }

  return (
    <section className={embedded ? undefined : 'rounded-xl border border-border bg-card p-4'} data-testid="assessment-author">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          {!embedded && <h2 className="text-base font-medium text-foreground">Write an assessment by hand</h2>}
          <p className="text-xs text-muted-foreground">
            You write the questions, so there is no AI call and no cost. Multiple choice only: it is marked automatically.
          </p>
        </div>
        {!embedded && (
          <Button type="button" variant="outline" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
            <PenLine className="size-4" aria-hidden="true" />
            {open ? 'Close' : 'Write by hand'}
          </Button>
        )}
      </div>

      {open && (
        <div className="mt-5 flex flex-col gap-5">
          {/* ─────────────────── 1 · WHO IT IS FOR AND WHAT IT COVERS ─────────────────── */}
          <div className="rounded-lg border border-border p-4">
            <p className="mb-3 text-sm font-semibold text-foreground">1 · Who it is for</p>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="space-y-2">
                <label className="text-sm font-semibold text-foreground" htmlFor="author-role">
                  Job role<span className="text-destructive"> *</span>
                </label>
                <SearchableSelect
                  value={roleId}
                  onChange={chooseRole}
                  options={roles.map((r) => ({
                    value: String(r.id),
                    label: r.name,
                    hint: [r.department, r.competency_count > 0
                      ? `${r.competency_count} competenc${r.competency_count === 1 ? 'y' : 'ies'}`
                      : 'nothing mapped yet'].filter(Boolean).join(' · '),
                  }))}
                  placeholder="Search job roles…"
                  aria-label="Job role"
                  className="bg-background"
                />
              </div>

              <div className="space-y-2">
                <span className="block text-sm font-semibold text-foreground">What it covers</span>
                <div className="flex flex-wrap gap-2">
                  {([['competency', 'One competency'], ['jobrole', 'The whole job role']] as const).map(([kind, label]) => (
                    <button key={kind} type="button" aria-pressed={scopeKind === kind} onClick={() => pickScope(kind)}
                      className={cn('rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        scopeKind === kind ? 'border-primary bg-muted/40 text-foreground' : 'border-border bg-background text-foreground hover:bg-accent')}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {roleId && scopeKind === 'competency' && (
              <div className="mt-4">
                {scopeLoading ? (
                  <div className="flex flex-col gap-2">{[0, 1].map((i) => <Skeleton key={i} className="h-11 w-full rounded-lg" />)}</div>
                ) : scopeFailed ? (
                  <p className="text-sm text-muted-foreground">What this role covers could not be read. This is a connection problem, not an empty role.</p>
                ) : competencies.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nothing is mapped to this job role yet, so there is nothing to write a test about.</p>
                ) : (
                  <ul className="flex flex-col gap-1.5" aria-label="Competency">
                    {competencies.map((c) => {
                      const active = String(c.id) === competencyId
                      return (
                        <li key={c.id}>
                          <button type="button" aria-pressed={active} onClick={() => { if (active) return; setCompetencyId(String(c.id)); setQuestions([]) }}
                            className={cn('flex w-full flex-col rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                              active ? 'border-primary bg-muted/40' : 'border-border hover:bg-accent')}>
                            <span className="text-sm font-medium text-foreground">{c.name}</span>
                            <span className="text-xs tabular-nums text-muted-foreground">
                              {c.items.length} item{c.items.length === 1 ? '' : 's'}
                              {c.required_proficiency ? ` · needs level ${c.required_proficiency}` : ''}
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* ─────────────────── 2 · THE QUESTIONS, ITEM BY ITEM ─────────────────── */}
          <div className="rounded-lg border border-border p-4">
            <p className="mb-1 text-sm font-semibold text-foreground">2 · The questions</p>
            <p className="mb-3 text-xs text-muted-foreground">
              Write at least {MIN_QUESTIONS_PER_ITEM} for every item you want to test. An item with fewer cannot change anyone&apos;s level, and an item you leave empty is simply not tested.
            </p>
            {!scopeChosen || scopeLoading ? (
              <p className="text-sm text-muted-foreground">Choose a job role{scopeKind === 'competency' ? ' and a competency' : ''} first.</p>
            ) : scopeFailed ? (
              <p className="text-sm text-muted-foreground">What this role covers could not be read. This is a connection problem, not an empty role.</p>
            ) : competencies.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing is mapped to this job role yet, so there is nothing to write a test about.</p>
            ) : items.length === 0 ? (
              <p className="text-sm text-muted-foreground">There are no items to write questions about.</p>
            ) : (
              <ul className="flex flex-col gap-4">
                {items.map((item) => {
                  const count = status.perItem.find((p) => p.itemId === item.id)?.count ?? 0
                  return (
                    <li key={item.id} className="rounded-lg border border-border bg-background p-3" data-testid="author-item">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-2">
                          <StatusBadge variant="default" label={item.kasbaType} size="sm" className="mt-0.5 shrink-0 capitalize" />
                          <p className="text-sm font-medium text-foreground">{item.label}</p>
                        </div>
                        <span className={cn('shrink-0 text-xs tabular-nums', count === 0 ? 'text-muted-foreground' : count < MIN_QUESTIONS_PER_ITEM ? 'text-warning' : 'text-success')}>
                          {count === 0 ? 'not tested' : `${count} of ${MIN_QUESTIONS_PER_ITEM} needed`}
                        </span>
                      </div>

                      <div className="mt-3 flex flex-col gap-3">
                        {questions.map((q, index) => {
                          if (q.itemId !== item.id) return null
                          const number = index + 1
                          return (
                            <fieldset key={index} className="rounded-lg border border-border p-3" data-testid="author-question">
                              <legend className="px-1 text-xs font-semibold text-muted-foreground">Question {number}</legend>
                              <Textarea
                                value={q.text}
                                onChange={(e) => change(index, { text: e.target.value })}
                                aria-label={`Question ${number} text`}
                                placeholder="What do you want to ask?"
                                rows={2}
                                className="bg-background"
                              />
                              <ul className="mt-2 flex flex-col gap-2">
                                {q.options.map((option, optionIndex) => (
                                  <li key={optionIndex} className="flex items-center gap-2">
                                    <input
                                      type="radio"
                                      name={`author-correct-${index}`}
                                      checked={q.correct === optionIndex}
                                      onChange={() => change(index, { correct: optionIndex })}
                                      aria-label={`Question ${number} answer ${optionIndex + 1} is the correct answer`}
                                      className="size-4"
                                    />
                                    <Input
                                      value={option}
                                      onChange={(e) => setOption(index, optionIndex, e.target.value)}
                                      aria-label={`Question ${number} answer ${optionIndex + 1}`}
                                      placeholder={`Answer ${optionIndex + 1}`}
                                      className="h-9 flex-1 bg-background"
                                    />
                                    {q.options.length > MIN_OPTIONS && (
                                      <Button type="button" variant="ghost" size="sm" onClick={() => removeOption(index, optionIndex)}
                                        aria-label={`Remove question ${number} answer ${optionIndex + 1}`} className="size-8 p-0">
                                        <Trash2 className="size-3.5" aria-hidden="true" />
                                      </Button>
                                    )}
                                  </li>
                                ))}
                              </ul>
                              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                                <Button type="button" variant="ghost" size="sm" onClick={() => addOption(index)} disabled={q.options.length >= MAX_OPTIONS} className="h-8 gap-1.5">
                                  <Plus className="size-3.5" aria-hidden="true" /> Add an answer option
                                </Button>
                                <Button type="button" variant="ghost" size="sm" onClick={() => setQuestions((prev) => prev.filter((_, i) => i !== index))}
                                  aria-label={`Remove question ${number}`} className="h-8 gap-1.5 text-muted-foreground">
                                  <Trash2 className="size-3.5" aria-hidden="true" /> Remove question
                                </Button>
                              </div>
                            </fieldset>
                          )
                        })}
                      </div>

                      <Button type="button" variant="outline" size="sm" onClick={() => addQuestion(item.id)} className="mt-3 h-8 gap-1.5">
                        <Plus className="size-3.5" aria-hidden="true" /> Add a question
                      </Button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          {/* ─────────────────── 3 · HOW IT IS SAT ─────────────────── */}
          <div className="rounded-lg border border-border p-4">
            <p className="mb-3 text-sm font-semibold text-foreground">3 · Name and how it is sat</p>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              <div className="space-y-2 md:col-span-3">
                <label className="text-sm font-semibold text-foreground" htmlFor="author-title">Title<span className="text-destructive"> *</span></label>
                <Input id="author-title" value={shownTitle} maxLength={191} className="h-9 border-border bg-background"
                  onChange={(e) => { setTitle(e.target.value); setTitleEdited(true) }} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-foreground" htmlFor="author-time">
                  Time limit <span className="font-normal text-muted-foreground">(minutes)</span>
                </label>
                <Input id="author-time" type="number" min={1} max={480} value={timeLimit} onChange={(e) => setTimeLimit(e.target.value)}
                  placeholder="untimed" className="h-9 border-border bg-background" />
                <p className="text-xs text-muted-foreground">Blank means no limit.</p>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-foreground" htmlFor="author-pass">
                  Pass mark <span className="font-normal text-muted-foreground">(%)</span>
                </label>
                <Input id="author-pass" type="number" min={0} max={100} value={passPercent} onChange={(e) => setPassPercent(e.target.value)}
                  placeholder="none" className="h-9 border-border bg-background" />
                <p className="text-xs text-muted-foreground">Blank reports a score and claims no pass or fail.</p>
              </div>
              <label className="flex items-start gap-2.5">
                <input type="checkbox" checked={isOpen} onChange={(e) => setIsOpen(e.target.checked)} className="mt-0.5 size-4 rounded border-border" />
                <span>
                  <span className="block text-sm font-semibold text-foreground">Open to everyone</span>
                  <span className="block text-xs text-muted-foreground">Off means the target job role, plus anyone you assign it to.</span>
                </span>
              </label>
            </div>
          </div>

          {/* ─────────────────── WHAT IS STILL WRONG, THEN THE BUTTON ─────────────────── */}
          <div className="flex flex-col gap-3 border-t border-border pt-4">
            {scopeChosen && status.messages.length > 0 && questions.length > 0 && (
              <ul className="flex flex-col gap-1 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-foreground" aria-live="polite" data-testid="author-problems">
                {status.messages.map((m) => (
                  <li key={m} className="flex items-start gap-2"><AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden="true" />{m}</li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                {questions.length > 0
                  ? <><strong className="tabular-nums text-foreground">{questions.length}</strong> question{questions.length === 1 ? '' : 's'} written</>
                  : 'Nothing written yet.'}
              </p>
              <Button onClick={() => void save()} disabled={!canSave}>
                <PenLine className="size-4" aria-hidden="true" />
                {busy ? 'Saving…' : 'Save as draft'}
              </Button>
            </div>
          </div>

          {error && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>
          )}

          {result && (
            <div className="rounded-lg border border-border bg-background p-4" data-testid="author-saved">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-medium text-foreground">Draft saved</p>
                <span className="font-mono text-xs text-muted-foreground">test #{result.test_id} · {result.questions_saved} question{result.questions_saved === 1 ? '' : 's'}</span>
              </div>
              {result.items_without_questions.length > 0 && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Not tested by this paper (their ratings stay as they are): {result.items_without_questions.join('; ')}.
                </p>
              )}
              <Button type="button" variant="outline" onClick={writeAnother} className="mt-3">Write another</Button>
              {published ? (
                <p role="status" className="mt-3 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-foreground">{published}</p>
              ) : (
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <Button onClick={() => void publish()} disabled={busy}>
                    <Send className="size-4" aria-hidden="true" />
                    {busy ? 'Publishing…' : 'Publish to employees'}
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    Open it in the list below first if you want to read it. Publishing retires any previous assessment for this job role.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
