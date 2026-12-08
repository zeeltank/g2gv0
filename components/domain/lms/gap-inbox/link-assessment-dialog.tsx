'use client'

/**
 * "Link an existing assessment" — attaches one of the organisation's own assessments to a course that has none (Track EV-B, 7 Dec 2026).
 *
 * The list is what the server offers: assessments of THIS organisation that have questions and are not already another course's assessment, so nothing
 * that is doing a job today can be taken away from it. The server decides whether the link made the course valid; this dialog says what it answered, in
 * the server's words, and never claims more than that.
 */

import { useEffect, useRef, useState } from 'react'
import { Loader2, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import type { LinkableAssessment } from '@/services/lms/capability-gap'

export function LinkAssessmentDialog({
  open,
  onOpenChange,
  courseName,
  loadPapers,
  onLink,
  busy,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  courseName: string
  loadPapers: (search: string) => Promise<LinkableAssessment[]>
  /** Resolves with what the server answered; `ok` false carries its message. */
  onLink: (paperId: number) => Promise<{ ok: boolean; message?: string }>
  busy: boolean
}) {
  const [query, setQuery] = useState('')
  const [papers, setPapers] = useState<LinkableAssessment[] | null>(null)
  const [chosen, setChosen] = useState<number | null>(null)
  const [answer, setAnswer] = useState<{ ok: boolean; message: string } | null>(null)
  // the latest load wins: a slow answer for an old search must not overwrite a newer one
  const latest = useRef(0)
  // the caller passes a new function every render; the effect below must not restart because of that (it would load, set state, render, and load again for ever)
  const loadRef = useRef(loadPapers)
  useEffect(() => {
    loadRef.current = loadPapers
  })

  useEffect(() => {
    if (!open) return
    queueMicrotask(() => {
      setQuery('')
      setPapers(null)
      setChosen(null)
      setAnswer(null)
    })
  }, [open])

  useEffect(() => {
    if (!open) return
    const ticket = ++latest.current
    const timer = setTimeout(() => {
      void loadRef.current(query.trim()).then((found) => {
        if (latest.current === ticket) setPapers(found)
      })
    }, query ? 300 : 0)
    return () => clearTimeout(timer)
  }, [open, query])

  const confirm = async () => {
    if (chosen === null) return
    const result = await onLink(chosen)
    setAnswer({ ok: result.ok, message: result.message ?? (result.ok ? 'Assessment linked.' : 'Could not link this assessment.') })
    if (result.ok) setPapers(null)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Link an existing assessment</DialogTitle>
          <DialogDescription>
            Choose one of your organisation&apos;s assessments to give <span className="font-semibold text-foreground">{courseName}</span>. Assessments that already belong to another
            course are not listed.
          </DialogDescription>
        </DialogHeader>

        {answer ? (
          <div
            role="status"
            className={cn(
              'rounded-lg border px-3 py-2 text-sm font-medium',
              answer.ok ? 'border-success/30 bg-success/10 text-success' : 'border-destructive/30 bg-destructive/10 text-destructive',
            )}
          >
            {answer.message}
          </div>
        ) : null}

        {answer?.ok ? null : (
          <div className="space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" aria-label="Search assessments" placeholder="Search assessments" value={query} onChange={(event) => setQuery(event.target.value)} />
            </div>

            <div className="max-h-64 overflow-y-auto rounded-lg border border-border/60" role="listbox" aria-label="Assessments you can link">
              {papers === null ? (
                <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" /> Loading assessments
                </p>
              ) : papers.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">
                  {query.trim() ? 'No assessment matches that search.' : 'None of your assessments is free to link. Create a new one for this course instead.'}
                </p>
              ) : (
                papers.map((paper) => (
                  <button
                    key={paper.id}
                    type="button"
                    role="option"
                    aria-selected={chosen === paper.id}
                    onClick={() => setChosen(paper.id)}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 border-b border-border/40 px-4 py-2.5 text-left text-sm last:border-b-0 hover:bg-muted/60',
                      chosen === paper.id && 'bg-primary/10',
                    )}
                  >
                    <span className="min-w-0 truncate font-semibold text-foreground">{paper.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {paper.questions} {paper.questions === 1 ? 'question' : 'questions'}
                      {paper.visible ? '' : ', hidden'}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {answer?.ok ? 'Close' : 'Cancel'}
          </Button>
          {answer?.ok ? null : (
            <Button className="gap-2" disabled={busy || chosen === null} onClick={() => void confirm()}>
              {busy && <Loader2 className="size-4 animate-spin" />}
              Link assessment
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
