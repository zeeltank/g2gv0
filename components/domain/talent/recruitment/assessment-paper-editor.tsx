'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ClipboardPaste, Loader2, Plus, Sparkles, Trash2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import {
  blankPaperQuestion,
  fromPaperQuestions,
  MAX_OPTIONS,
  MAX_PAPER_QUESTIONS,
  MIN_OPTIONS,
  paperStatus,
  toPaperPayload,
  type DraftQuestionBase,
} from '@/lib/competency/assessment-author'
import { parsePastedQuestions, type PasteResult } from '@/lib/competency/assessment-paste'
import { recruitmentService } from '@/services/talent/recruitment'
import type { AssessmentBlueprintApi, AssessmentPaperApi } from '@/types/recruitment'

/**
 * THE PAPER OF A TEST (Recruitment > Candidate assessments > a test > Paper).
 *
 * A test has ONE paper and every candidate of the test sits it, in an order of their own. This is where HR writes it by hand (a "simple" test: multiple choice, marks per question, a total that must
 * match the test's), pastes it in (a document or a spreadsheet, read in the browser and previewed row by row before anything is added), saves it as a draft and publishes it; and where HR reviews the
 * paper that was written from the role's competencies (a "competency" test) and asks for it to be written now.
 *
 * The question rules are the server's (lib/competency/assessment-author.ts says them while a question is typed; the server refuses the same things). A paper candidates have already sat is
 * never changed: saving it makes a new version, and the dialog says so before it is pressed.
 */

export interface AssessmentPaperEditorProps {
  /** The test whose paper this is; null = closed. */
  blueprint: AssessmentBlueprintApi | null
  onClose: () => void
  /** The paper changed (saved, published, written): the plan behind the dialog should be read again. */
  onChanged: () => void
  onCloseAutoFocus?: (event: Event) => void
}

const DEFAULT_MARKS = 1

export function AssessmentPaperEditor({ blueprint, onClose, onChanged, onCloseAutoFocus }: AssessmentPaperEditorProps) {
  if (!blueprint) return null

  // keyed on the test so each opening starts clean
  return <PaperDialog key={blueprint.id} blueprint={blueprint} onClose={onClose} onChanged={onChanged} onCloseAutoFocus={onCloseAutoFocus} />
}

function PaperDialog({ blueprint, onClose, onChanged, onCloseAutoFocus }: Omit<AssessmentPaperEditorProps, 'blueprint'> & { blueprint: AssessmentBlueprintApi }) {
  const simple = blueprint.kind === 'simple'
  const [paper, setPaper] = useState<AssessmentPaperApi | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [title, setTitle] = useState(blueprint.title ?? '')
  const [questions, setQuestions] = useState<DraftQuestionBase[]>([blankPaperQuestion(DEFAULT_MARKS)])
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState<'save' | 'publish' | 'generate' | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [reload, setReload] = useState(0)

  const total = blueprint.total_marks
  const status = useMemo(() => paperStatus(questions, total), [questions, total])
  const paste: PasteResult | null = useMemo(() => (pasteOpen && pasteText.trim() !== '' ? parsePastedQuestions(pasteText, DEFAULT_MARKS) : null), [pasteOpen, pasteText])

  useEffect(() => {
    let active = true

    void (async () => {
      try {
        const response = await recruitmentService.getAssessmentPaper(blueprint.id)
        if (!active) return
        setPaper(response.data.paper)
        setLoadError(null)
        if (response.data.paper) {
          if (simple) setQuestions(response.data.paper.questions.length > 0 ? fromPaperQuestions(response.data.paper.questions.map((q) => ({ ...q, correct_option: q.correct_option ?? null }))) : [blankPaperQuestion(DEFAULT_MARKS)])
          setTitle(response.data.paper.title ?? blueprint.title ?? '')
          setDirty(false)
        }
      } catch (cause) {
        if (active) setLoadError(cause instanceof Error ? cause.message : 'The paper could not be loaded.')
      } finally {
        if (active) setLoading(false)
      }
    })()

    return () => {
      active = false
    }
  }, [blueprint.id, blueprint.title, simple, reload])

  const change = useCallback((next: DraftQuestionBase[]) => {
    setQuestions(next)
    setDirty(true)
    setMessage(null)
  }, [])

  const patch = (index: number, partial: Partial<DraftQuestionBase>) => change(questions.map((question, i) => (i === index ? { ...question, ...partial } : question)))

  const setOption = (index: number, optionIndex: number, value: string) => {
    patch(index, { options: questions[index].options.map((option, i) => (i === optionIndex ? value : option)) })
  }

  const removeOption = (index: number, optionIndex: number) => {
    const question = questions[index]
    const options = question.options.filter((_, i) => i !== optionIndex)
    const correct = question.correct === null ? null : question.correct === optionIndex ? null : question.correct > optionIndex ? question.correct - 1 : question.correct
    patch(index, { options, correct })
  }

  const save = useCallback(async (): Promise<AssessmentPaperApi | null> => {
    setBusy('save')
    setMessage(null)
    try {
      const response = await recruitmentService.saveAssessmentPaper(blueprint.id, { title: title.trim() || undefined, questions: toPaperPayload(questions) })
      setPaper(response.data.paper)
      setDirty(false)
      setMessage({ ok: true, text: response.message })
      onChanged()

      return response.data.paper
    } catch (cause) {
      setMessage({ ok: false, text: cause instanceof Error ? cause.message : 'The paper could not be saved.' })

      return null
    } finally {
      setBusy(null)
    }
  }, [blueprint.id, onChanged, questions, title])

  const publish = useCallback(async () => {
    // unsaved changes are saved first: what is published is what is on the screen
    if (dirty) {
      const saved = await save()
      if (!saved) return
    }

    setBusy('publish')
    try {
      const response = await recruitmentService.publishAssessmentPaper(blueprint.id)
      setPaper(response.data.paper)
      setMessage({ ok: true, text: response.message })
      onChanged()
    } catch (cause) {
      setMessage({ ok: false, text: cause instanceof Error ? cause.message : 'The paper could not be published.' })
    } finally {
      setBusy(null)
    }
  }, [blueprint.id, dirty, onChanged, save])

  const generate = useCallback(async () => {
    setBusy('generate')
    setMessage(null)
    try {
      const response = await recruitmentService.generateAssessmentPaper(blueprint.id)
      setPaper(response.data.paper)
      setMessage({ ok: true, text: response.message })
      onChanged()
    } catch (cause) {
      setMessage({ ok: false, text: cause instanceof Error ? cause.message : 'The paper could not be written.' })
    } finally {
      setBusy(null)
    }
  }, [blueprint.id, onChanged])

  const addPasted = () => {
    if (!paste) return
    const fresh = paste.rows.filter((row) => row.problem === null).map((row) => row.question)
    // an untouched blank first question makes way for the pasted ones
    const base = questions.length === 1 && questions[0].text.trim() === '' && questions[0].options.every((o) => o.trim() === '') ? [] : questions

    change([...base, ...fresh].slice(0, MAX_PAPER_QUESTIONS))
    setPasteOpen(false)
    setPasteText('')
  }

  const title2 = `${simple ? 'Paper of' : 'Paper for'} ${blueprint.title || `Test ${blueprint.round_no ?? 1}`}`
  const lockedNote = paper?.locked

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[88vh] max-w-3xl overflow-y-auto" onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>{title2}</DialogTitle>
          <DialogDescription>
            {simple
              ? 'Every candidate of this test sits this one paper, with the questions in an order of their own. Multiple choice only, so it is marked straight away.'
              : 'Written once from the role\'s competencies. Every candidate of this test sits this one paper. Read it before anybody is sent it.'}
          </DialogDescription>
        </DialogHeader>

        {loading && <Skeleton className="h-32 w-full" />}

        {loadError && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 bg-card px-3 py-2 text-sm text-foreground">
            <span>{loadError}</span>
            <Button type="button" variant="outline" size="sm" onClick={() => { setLoading(true); setReload((value) => value + 1) }}>Try again</Button>
          </div>
        )}

        {!loading && !loadError && lockedNote && (
          <p className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            Candidates have already been sent this paper, so it is never changed. Saving makes a new version; until you publish it nobody new can be sent this test.
          </p>
        )}

        {!loading && !loadError && !simple && (
          <div className="flex flex-col gap-3">
            {!paper ? (
              <p className="rounded-md bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
                No paper has been written yet. It is written automatically when the first candidate is sent this test, or now, so you can read it first.
              </p>
            ) : (
              <ol className="flex flex-col gap-2" aria-label="Questions of the paper">
                {paper.questions.map((question, index) => (
                  <li key={question.id ?? index} className="rounded-md border border-border/60 p-3 text-sm">
                    <p className="font-medium text-foreground">{index + 1}. {question.question_text}</p>
                    {question.about && <p className="text-xs text-muted-foreground">About {question.about.item}{question.about.competency ? ` (${question.about.competency})` : ''}</p>}
                    <ul className="mt-1 text-xs text-muted-foreground">
                      {question.options.map((option) => (
                        <li key={option} className={cn(option === question.correct_option && 'font-medium text-foreground')}>
                          {option}{option === question.correct_option ? ' (correct)' : ''}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-1 text-xs text-muted-foreground">{question.max_score} {question.max_score === 1 ? 'mark' : 'marks'}</p>
                  </li>
                ))}
              </ol>
            )}
            <div className="flex justify-end">
              <Button type="button" size="sm" disabled={busy !== null} onClick={() => void generate()}>
                {busy === 'generate' ? <Loader2 className="mr-1.5 size-3.5 animate-spin" aria-hidden="true" /> : <Sparkles className="mr-1.5 size-3.5" aria-hidden="true" />}
                {busy === 'generate' ? 'Writing the questions…' : paper ? 'Write a new paper' : 'Generate paper'}
              </Button>
            </div>
          </div>
        )}

        {!loading && !loadError && simple && (
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-foreground">Name of the paper</span>
              <Input className="h-9 text-sm" value={title} onChange={(event) => { setTitle(event.target.value); setDirty(true) }} placeholder="e.g. Numerical reasoning" />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className={cn('text-sm tabular-nums', status.marksMatch ? 'text-foreground' : 'text-muted-foreground')} aria-live="polite">
                {questions.length} {questions.length === 1 ? 'question' : 'questions'} · {status.total} of {total} marks
              </p>
              <Button type="button" variant="outline" size="sm" onClick={() => setPasteOpen((open) => !open)}>
                <ClipboardPaste className="mr-1.5 size-3.5" aria-hidden="true" />
                Paste questions
              </Button>
            </div>

            {pasteOpen && (
              <div className="flex flex-col gap-2 rounded-md border border-border/60 p-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-foreground">Paste questions</span>
                  <textarea
                    className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    value={pasteText}
                    onChange={(event) => setPasteText(event.target.value)}
                    placeholder={'1. What is 2 + 2?\na) 3\nb) 4 *\nc) 5\n\nOr rows from a spreadsheet: question, A, B, C, D, correct answer, marks'}
                  />
                </label>
                <p className="text-xs text-muted-foreground">Mark the right answer with a star, or add a line such as &ldquo;Answer: B&rdquo;. Nothing is added until you press Add.</p>

                {paste && (
                  <div className="flex flex-col gap-1" aria-label="What was found">
                    <p className="text-xs font-medium text-foreground">
                      Found {paste.rows.length} {paste.rows.length === 1 ? 'question' : 'questions'}
                      {paste.rows.some((row) => row.problem) ? `, ${paste.rows.filter((row) => row.problem).length} to fix` : ''}
                    </p>
                    <ol className="flex flex-col gap-1">
                      {paste.rows.map((row) => (
                        <li key={row.number} className={cn('rounded-md border px-2 py-1.5 text-xs', row.problem ? 'border-destructive/40 bg-card text-foreground' : 'border-border/60 text-foreground')}>
                          <span className="font-medium">{row.number}. {row.question.text || '(no text)'}</span>
                          <span className="text-muted-foreground"> · {row.question.options.length} options · {row.question.marks} {row.question.marks === 1 ? 'mark' : 'marks'}</span>
                          {row.problem && <span className="block text-destructive">Question {row.number}: {row.problem}</span>}
                        </li>
                      ))}
                    </ol>
                    {paste.ignored.length > 0 && <p className="text-xs text-muted-foreground">Left out: {paste.ignored.join(' | ')}</p>}
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => { setPasteOpen(false); setPasteText('') }}>Cancel</Button>
                  <Button type="button" size="sm" disabled={!paste || paste.rows.every((row) => row.problem !== null)} onClick={addPasted}>
                    Add {paste ? paste.rows.filter((row) => row.problem === null).length : 0} {paste && paste.rows.filter((row) => row.problem === null).length === 1 ? 'question' : 'questions'}
                  </Button>
                </div>
              </div>
            )}

            <ol className="flex flex-col gap-3" aria-label="Questions of the paper">
              {questions.map((question, index) => {
                const problem = status.messages.find((line) => line.startsWith(`Question ${index + 1}:`))

                return (
                  <li key={index} className="flex flex-col gap-2 rounded-md border border-border/60 p-3">
                    <div className="flex items-start gap-2">
                      <span className="mt-2 text-sm font-medium tabular-nums text-foreground">{index + 1}.</span>
                      <textarea
                        aria-label={`Question ${index + 1}`}
                        className="min-h-16 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        value={question.text}
                        onChange={(event) => patch(index, { text: event.target.value })}
                      />
                      <Button type="button" variant="ghost" size="sm" aria-label={`Remove question ${index + 1}`} disabled={questions.length === 1} onClick={() => change(questions.filter((_, i) => i !== index))}>
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </Button>
                    </div>

                    <div role="radiogroup" aria-label={`Correct answer of question ${index + 1}`} className="flex flex-col gap-1.5 pl-6">
                      {question.options.map((option, optionIndex) => (
                        <div key={optionIndex} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name={`correct-${index}`}
                            className="size-4"
                            checked={question.correct === optionIndex}
                            aria-label={`Option ${optionIndex + 1} of question ${index + 1} is the correct answer`}
                            onChange={() => patch(index, { correct: optionIndex })}
                          />
                          <Input
                            className="h-8 flex-1 text-sm"
                            aria-label={`Option ${optionIndex + 1} of question ${index + 1}`}
                            value={option}
                            onChange={(event) => setOption(index, optionIndex, event.target.value)}
                          />
                          <Button type="button" variant="ghost" size="sm" aria-label={`Remove option ${optionIndex + 1} of question ${index + 1}`} disabled={question.options.length <= MIN_OPTIONS} onClick={() => removeOption(index, optionIndex)}>
                            <Trash2 className="size-3" aria-hidden="true" />
                          </Button>
                        </div>
                      ))}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Button type="button" variant="ghost" size="sm" disabled={question.options.length >= MAX_OPTIONS} onClick={() => patch(index, { options: [...question.options, ''] })}>
                          <Plus className="mr-1.5 size-3" aria-hidden="true" />
                          Add an option
                        </Button>
                        <label className="flex items-center gap-2 text-xs text-muted-foreground">
                          Marks
                          <Input
                            type="number"
                            min={1}
                            max={100}
                            className="h-8 w-20 text-sm"
                            aria-label={`Marks of question ${index + 1}`}
                            value={Number.isFinite(question.marks) ? question.marks : ''}
                            onChange={(event) => patch(index, { marks: event.target.value === '' ? Number.NaN : Number(event.target.value) })}
                          />
                        </label>
                      </div>
                    </div>

                    {problem && <p className="pl-6 text-xs text-destructive">{problem}</p>}
                  </li>
                )
              })}
            </ol>

            <div className="flex justify-between">
              <Button type="button" variant="outline" size="sm" disabled={questions.length >= MAX_PAPER_QUESTIONS} onClick={() => change([...questions, blankPaperQuestion(DEFAULT_MARKS)])}>
                <Plus className="mr-1.5 size-3.5" aria-hidden="true" />
                Add a question
              </Button>
              <span className="text-xs text-muted-foreground">{paper ? (paper.published ? 'Published' : 'Draft') : 'Not saved yet'}</span>
            </div>

            {status.messages.filter((line) => !line.startsWith('Question ')).map((line) => (
              <p key={line} className="rounded-md border border-border/60 bg-card px-3 py-2 text-xs text-foreground">{line}</p>
            ))}
          </div>
        )}

        {message && (
          <p role="status" className={cn('rounded-md border px-3 py-2 text-xs', message.ok ? 'border-success/40 bg-card text-foreground' : 'border-destructive/40 bg-card text-foreground')}>
            {message.text}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-2 border-t border-border/60 pt-3">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>Close</Button>
          {simple && !loading && !loadError && (
            <>
              <Button type="button" variant="outline" size="sm" disabled={busy !== null || !status.canSave || (!dirty && paper !== null)} onClick={() => void save()}>
                {busy === 'save' ? 'Saving…' : 'Save draft'}
              </Button>
              <Button type="button" size="sm" disabled={busy !== null || !status.canPublish || (paper?.published === true && !dirty)} onClick={() => void publish()}>
                {busy === 'publish' ? 'Publishing…' : 'Publish'}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
