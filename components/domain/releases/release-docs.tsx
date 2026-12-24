'use client'

import { useEffect, useId, useMemo, useRef, type ReactNode, type RefObject } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { useReleaseDoc } from '@/hooks/use-releases'
import { isNotFound, sentenceOf } from '@/lib/releases/errors'
import { docGroupLabel, groupDocs, pickDoc } from '@/lib/releases/group'
import { headingsOf, parseMarkdown } from '@/lib/releases/markdown'
import { cn } from '@/lib/utils'
import type { DocLink, DocPage, ReleaseDetail } from '@/services/releases/types'
import { LoadingBlocks, Notice } from './release-parts'
import { MarkdownBlocks } from './safe-markdown'
import { FOCUS, HEIGHT, ICON } from './styles'

const SELECT = cn('w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground', HEIGHT, FOCUS)

/**
 * The docs of one release: the list of them grouped by module on the left, the doc being read in the middle at a measure of about seventy characters, "On this page" on the right,
 * and the doc before and after at the foot.
 *
 * The room decides what is drawn, and the room is the width of this panel, not the window: the app's own sidebar and the version rail both take some, and a window of the same width
 * leaves very different space for a doc depending on them. Below 48rem the list is a select; from 64rem the contents sit beside the doc; in between they are folded above it.
 * A reader never loses the way forward: previous and next are always at the foot.
 */
export function ReleaseDocs({ release, slug, onPick, trailing }: {
  release: ReleaseDetail
  slug: string | null
  onPick: (slug: string) => void
  /** The search button, which sits at the end of the top row. */
  trailing?: ReactNode
}) {
  const chosen = pickDoc(release.docs, slug)
  const doc = useReleaseDoc(release.version, chosen?.slug ?? null)
  const groups = useMemo(() => groupDocs(release.docs), [release.docs])
  const selectId = useId()
  const select = useRef<HTMLSelectElement>(null)

  if (release.docs.length === 0) {
    return (
      <div data-docs={release.version}>
        {trailing && <div className="flex justify-end">{trailing}</div>}
        <p className="mt-8 text-sm text-muted-foreground">No docs are written for this version</p>
      </div>
    )
  }

  return (
    <div data-docs={release.version} className="@container">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 basis-56 @3xl:hidden">
          <label htmlFor={selectId} className="mb-1 block text-xs text-muted-foreground">
            Doc
          </label>
          <select ref={select} id={selectId} value={chosen?.slug ?? ''} onChange={(event) => onPick(event.target.value)} className={SELECT}>
            {groups.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.docs.map((entry) => (
                  <option key={entry.id} value={entry.slug}>
                    {entry.title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        {trailing && <div className="ml-auto">{trailing}</div>}
      </div>

      <div className="mt-6 grid gap-x-8 gap-y-6 @3xl:grid-cols-[14rem_minmax(0,1fr)] @5xl:grid-cols-[14rem_minmax(0,1fr)_12.5rem]">
        <nav aria-label="Docs in this version" className="hidden @3xl:sticky @3xl:top-4 @3xl:block @3xl:self-start">
          {groups.map((group, index) => (
            <div key={group.label} className={index === 0 ? undefined : 'mt-6'}>
              <h3 className="mb-2 px-3 text-xs text-muted-foreground">{group.label}</h3>
              <ul className="flex flex-col gap-1">
                {group.docs.map((entry) => {
                  const active = entry.slug === chosen?.slug

                  return (
                    <li key={entry.id}>
                      <button
                        type="button"
                        data-doc={entry.slug}
                        aria-current={active ? 'true' : undefined}
                        onClick={() => onPick(entry.slug)}
                        className={cn(
                          'flex min-h-10 w-full items-center rounded-lg px-3 py-2 text-left text-sm text-foreground transition-colors sm:min-h-8',
                          FOCUS,
                          active ? 'bg-primary/10 font-medium ring-1 ring-primary/25 ring-inset' : 'hover:bg-muted',
                        )}
                      >
                        {entry.title}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </nav>

        <Reader release={release} state={doc} first={release.docs[0]?.slug ?? null} onPick={onPick} select={select} />
      </div>
    </div>
  )
}

function Reader({ release, state, first, onPick, select }: {
  release: ReleaseDetail
  state: ReturnType<typeof useReleaseDoc>
  first: string | null
  onPick: (slug: string) => void
  /** The Doc select of a narrow window. While it has the keyboard the reader leaves it there: an arrow key on a closed select changes its value, and the next one must still reach it. */
  select: RefObject<HTMLSelectElement | null>
}) {
  const data = state.data
  const blocks = useMemo(() => (data ? parseMarkdown(data.body) : []), [data])
  const headings = useMemo(() => headingsOf(blocks), [blocks])
  const titleRef = useRef<HTMLHeadingElement>(null)
  const shown = useRef<string | null>(null)

  // Moving to another doc starts at its title, for the keyboard and for a screen reader, not wherever the last doc was scrolled to. The first doc shown takes no focus, and neither does a
  // doc chosen with the Doc select: the keyboard stays on the select (and the select stays in view), so the arrow keys can step through the docs one after another.
  useEffect(() => {
    const now = data?.slug ?? null

    if (now === null) return
    if (shown.current !== null && shown.current !== now && document.activeElement !== select.current) {
      titleRef.current?.focus({ preventScroll: true })
      titleRef.current?.scrollIntoView({ block: 'start' })
    }
    shown.current = now
  }, [data?.slug, select])

  if (state.isPending && !data) return <div className="min-w-0"><LoadingBlocks rows={4} label="Loading the doc" /></div>

  if (state.isError && !data) {
    return (
      <div className="min-w-0">
        {isNotFound(state.error) ? (
          <Notice tone="plain" message="That page is not available" action={first ? { label: 'Show the first page', onClick: () => onPick(first) } : undefined} />
        ) : (
          <Notice tone="error" message={sentenceOf(state.error, 'The doc could not be loaded')} action={{ label: 'Try again', onClick: () => void state.refetch() }} />
        )}
      </div>
    )
  }

  if (!data) return null

  return (
    <>
      <article data-reading={data.slug} className="min-w-0 @5xl:col-start-2">
        <header>
          <h3 ref={titleRef} tabIndex={-1} className="text-2xl font-medium text-foreground outline-none">
            {data.title}
          </h3>
          <p className="mt-2 text-sm text-muted-foreground tabular-nums">
            {docGroupLabel(data)} · {release.version}
          </p>
        </header>

        {headings.length >= 3 && (
          <details className="mt-6 rounded-lg border border-border px-4 py-1 @5xl:hidden">
            <summary className={cn('flex min-h-10 cursor-pointer items-center rounded-md text-sm font-medium text-foreground sm:min-h-8', FOCUS)}>On this page</summary>
            <Contents headings={headings} className="pb-3" />
          </details>
        )}

        <div className="mt-6 max-w-[68ch]">
          <MarkdownBlocks blocks={blocks} headingOffset={2} />
        </div>

        <Neighbours prev={data.prev} next={data.next} onPick={onPick} />
      </article>

      {headings.length > 0 && (
        <aside aria-label="On this page" className="hidden @5xl:sticky @5xl:top-4 @5xl:col-start-3 @5xl:row-start-1 @5xl:block @5xl:self-start">
          <h3 className="mb-2 px-3 text-xs text-muted-foreground">On this page</h3>
          <Contents headings={headings} />
        </aside>
      )}
    </>
  )
}

function Contents({ headings, className }: { headings: ReturnType<typeof headingsOf>; className?: string }) {
  return (
    <ul className={cn('flex flex-col gap-1', className)}>
      {headings.map((heading) => (
        <li key={heading.id}>
          <a
            href={`#doc-${heading.id}`}
            className={cn('flex min-h-10 items-center rounded-md px-3 py-2 text-sm text-muted-foreground hover:text-foreground sm:min-h-8', FOCUS, heading.level > 2 && 'ps-6')}
          >
            {heading.text}
          </a>
        </li>
      ))}
    </ul>
  )
}

function Neighbours({ prev, next, onPick }: { prev: DocPage['prev']; next: DocPage['next']; onPick: (slug: string) => void }) {
  if (!prev && !next) return null

  const step = (link: DocLink, direction: 'prev' | 'next') => (
    <Button
      type="button"
      variant="outline"
      data-step={direction}
      className={cn('h-auto min-h-10 max-w-full justify-start gap-3 whitespace-normal py-2 text-left sm:min-h-8', direction === 'next' && 'ml-auto flex-row-reverse text-right')}
      onClick={() => onPick(link.slug)}
    >
      {direction === 'prev' ? <ArrowLeft {...ICON} /> : <ArrowRight {...ICON} />}
      <span className="min-w-0">
        <span className="block text-xs text-muted-foreground">{direction === 'prev' ? 'Previous' : 'Next'}</span>
        <span className="block break-words">{link.title}</span>
      </span>
    </Button>
  )

  return (
    <nav aria-label="Previous and next doc" className="mt-12 flex flex-wrap items-stretch justify-between gap-3 border-t border-border pt-6">
      {prev && step(prev, 'prev')}
      {next && step(next, 'next')}
    </nav>
  )
}
