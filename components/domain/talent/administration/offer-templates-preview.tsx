'use client'

/**
 * The live preview beside the letter text: the whole letter, as the candidate will receive it, with sample details.
 *
 * The text is sent to POST /talent/admin/offer-templates/preview a moment after the person stops typing, and the server answers with a complete HTML document.
 * That document goes ONLY into a sandboxed frame (`sandbox=""` allows no scripts, no forms, no navigation and gives it its own empty origin) through `srcDoc`.
 * It is never put into this page as markup: the page does not trust it, however the server built it.
 */

import * as React from 'react'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  describeOfferTemplateFailure,
  offerTemplatesService,
  type OfferTemplateFailure,
} from '@/services/talent/offer-templates'

/** How long the text must sit still before it is previewed. */
export const PREVIEW_DELAY_MS = 400

/**
 * The letter is made for an A4 page (96 dpi: 794 x 1123 px) and the PDF is laid out at that width. Showing it in a narrower frame would wrap the company name and the
 * sidebar differently from the PDF the candidate receives, so the frame keeps the page's own width and is scaled down to fit the pane.
 */
export const LETTER_PAGE_WIDTH = 794
export const LETTER_PAGE_HEIGHT = 1123

/** The scale that fits the page into a pane of this width (never enlarged). */
export function pageScale(paneWidth: number): number {
  return paneWidth > 0 ? Math.min(1, paneWidth / LETTER_PAGE_WIDTH) : 1
}

/** The letter page in its sandboxed frame, scaled to the width of the space it is in. */
function LetterPage({ html }: { html: string }) {
  const paneRef = React.useRef<HTMLDivElement>(null)
  const [scale, setScale] = React.useState(1)

  React.useLayoutEffect(() => {
    const pane = paneRef.current
    if (!pane) return
    const measure = () => setScale(pageScale(pane.clientWidth))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(pane)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={paneRef} className="w-full overflow-hidden rounded-lg border border-border bg-white" style={{ height: LETTER_PAGE_HEIGHT * scale }}>
      <iframe
        title="Preview of the offer letter"
        sandbox=""
        srcDoc={html}
        className="block border-0 bg-white"
        style={{ width: LETTER_PAGE_WIDTH, height: LETTER_PAGE_HEIGHT, transform: `scale(${scale})`, transformOrigin: 'top left' }}
      />
    </div>
  )
}

export const PREVIEW_REFUSED = 'The preview is only available to an administrator or HR.'
export const PREVIEW_EMPTY = 'Start writing and the whole letter appears here, with sample details.'

interface Shown {
  forBody: string
  html: string
  unknown: string[]
}

interface Problem {
  forBody: string
  failure: OfferTemplateFailure
}

/** "{foo}" whether the server sent "foo" or "{foo}". */
export const unknownToken = (name: string) => (/^\{.*\}$/.test(name) ? name : `{${name}}`)

export function LetterPreview({ body }: { body: string }) {
  const [shown, setShown] = React.useState<Shown | null>(null)
  const [problem, setProblem] = React.useState<Problem | null>(null)
  // A refused preview is not asked again until the person presses Retry: the answer would be the same on every keystroke.
  const [refused, setRefused] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  // Retry asks straight away; only typing waits for a pause.
  const asapRef = React.useRef(false)
  const blank = body.trim() === ''

  React.useEffect(() => {
    if (blank || refused) return
    let cancelled = false
    const wait = asapRef.current ? 0 : PREVIEW_DELAY_MS
    asapRef.current = false
    const timer = setTimeout(() => {
      void offerTemplatesService.preview(body).then(
        (result) => {
          if (cancelled) return
          setShown({ forBody: body, html: result.html, unknown: result.unknown_placeholders })
          setProblem(null)
        },
        (error: unknown) => {
          if (cancelled) return
          const failure = describeOfferTemplateFailure(error, 'The preview could not be made.')
          if (failure.kind === 'refused') setRefused(true)
          else setProblem({ forBody: body, failure })
        },
      )
    }, wait)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [body, blank, refused, attempt])

  const retry = () => {
    asapRef.current = true
    setProblem(null)
    setRefused(false)
    setAttempt((count) => count + 1)
  }

  const current = shown !== null && shown.forBody === body
  const failed = problem !== null && problem.forBody === body

  let content: React.ReactNode
  if (refused) {
    content = <PreviewNotice message={PREVIEW_REFUSED} onRetry={retry} />
  } else if (blank) {
    content = <p className="rounded-lg border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">{PREVIEW_EMPTY}</p>
  } else if (failed) {
    content = <PreviewNotice message={problem.failure.message} onRetry={retry} />
  } else if (shown) {
    content = (
      <>
        <LetterPage html={shown.html} />
        {!current && (
          <p role="status" className="text-xs text-muted-foreground">
            Updating the preview…
          </p>
        )}
        {shown.unknown.length > 0 && (
          <div className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-foreground">
            <p>
              {shown.unknown.length === 1
                ? 'This detail is not one the letter knows. Change it or remove it before you save:'
                : 'These details are not ones the letter knows. Change or remove them before you save:'}
            </p>
            <ul className="mt-1 list-disc pl-5">
              {shown.unknown.map((name) => (
                <li key={name}>{unknownToken(name)}</li>
              ))}
            </ul>
          </div>
        )}
      </>
    )
  } else {
    content = (
      <div aria-busy="true" className="flex flex-col gap-2">
        <span className="sr-only">Making the preview…</span>
        <Skeleton className="h-[34rem] w-full" />
      </div>
    )
  }

  return <div className="flex flex-col gap-2">{content}</div>
}

function PreviewNotice({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm text-foreground">
      <span>{message}</span>
      <Button variant="outline" size="sm" onClick={onRetry}>
        Retry
      </Button>
    </div>
  )
}
