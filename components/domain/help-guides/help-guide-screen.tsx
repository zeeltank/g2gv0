'use client'

/**
 * Help guide, the central screen: find a short guide for any screen, read it here, then open the screen.
 *
 * ── HOW A FIRST-TIME READER USES IT, WITH NO EXPLANATION ────────────────────
 *
 *   1. The search box is the first thing on the page and says what to type.
 *   2. Modules sit beside the guides, each with how many guides it has: "where do I look" is answered by looking.
 *   3. A guide is one row: its name, what you will be able to do, and where it lives. One press opens it, on the right, in the same page.
 *   4. The open guide's one button is "Open this screen". The guide ends where the work starts.
 *
 * Nothing on the page is a card wall: the modules and the list sit on the page, and the guide being read is the one raised surface.
 *
 * ── THE ADDRESS IS THE STATE ────────────────────────────────────────────────
 *
 * `?module=` (a module link, or the short key the module strips use), `?guide=` (an entry id) and `?q=` (the search). A link to a guide or a
 * search can be copied, and the Back button steps through modules and guides. The search wording is written with `replace`, so typing never
 * fills the history.
 *
 * ── WHERE THE ROOM GOES ─────────────────────────────────────────────────────
 *
 * From `xl` up: modules, list and reader side by side. From `lg` up the modules become a select above the list. Below `lg` there is one pane at a
 * time: the list, or the guide with a way back to it. The guide is the part that needs the room, so it gets what the list and the rail do not.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { BookOpen, Plus, Search } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { SearchInput } from '@/components/ui/search-input'
import { Skeleton } from '@/components/ui/skeleton'
import { HELP_LIST_ALL, isDenied, useHelpAuthoring, useHelpGuides } from '@/hooks/use-help-guides'
import { sendHelpEvent } from '@/services/help-guides'
import type { HelpEntry, HelpModule } from '@/services/help-guides/types'

import { GuideList } from './guide-list'
import {
  buildHelpHref,
  countByModule,
  groupByContentType,
  groupByModule,
  isSearchable,
  nearestModules,
  orderGuides,
  parseHelpParams,
  resolveModuleParam,
  searchKey,
  shouldLogSearchZero,
  type GuideGroup,
} from './guide-model'
import { GuideReader } from './guide-reader'
import { HelpInsightsPanel } from './help-insights'
import { ModuleRail, ModuleSelect } from './module-nav'
import { ROOMY_SEARCH_QUERY, WIDE_QUERY, useDebounced, useMediaQuery } from './use-help-ui'

/** More than the server's default of 100, so a module is filtered from a complete list and not a truncated one. */
const LIMIT = 200

export function HelpGuideScreen() {
  const router = useRouter()
  const search = useSearchParams()
  const params = parseHelpParams(search)
  const wide = useMediaQuery(WIDE_QUERY)
  const roomySearch = useMediaQuery(ROOMY_SEARCH_QUERY)

  const [typed, setTyped] = useState(params.q)
  const q = useDebounced(typed, 300)
  const searching = isSearchable(q)
  const term = q.trim()

  // The same question the sheet asks, so the two share one answer. It is also where the module list and its counts come from.
  const all = useHelpGuides(HELP_LIST_ALL)
  const modules = useMemo(() => all.data?.modules ?? [], [all.data])
  const moduleLink = resolveModuleParam(params.module, modules)
  const moduleName = modules.find((module) => module.link === moduleLink)?.name ?? null

  const scoped = useHelpGuides({ module_link: moduleLink ?? undefined, q: searching ? term : undefined, limit: LIMIT })
  // While a search is on the numbers beside the modules count what was found, in every module, whichever one is open.
  const everywhere = useHelpGuides({ q: term, limit: LIMIT }, { enabled: searching })
  const railModules = useMemo(
    () => (searching && everywhere.data ? countByModule(modules, everywhere.data.entries) : modules),
    [searching, everywhere.data, modules],
  )

  // What the person may do comes with the list (the same request as `all`); nothing else is asked to find out.
  const { canAdd, canEdit } = useHelpAuthoring()

  const entries = useMemo(
    () => orderGuides(scoped.data?.entries ?? [], { relevance: searching, moduleOrder: modules.map((module) => module.link) }),
    [scoped.data, searching, modules],
  )

  const groups: GuideGroup[] = useMemo(() => {
    if (searching) return [{ key: 'results', label: '', entries }]

    return moduleLink ? groupByContentType(entries) : groupByModule(entries)
  }, [entries, searching, moduleLink])

  // A guide asked for by address is found in what was loaded, wherever the list is filtered to.
  const requested = params.guide === null ? null : (entries.find((entry) => entry.id === params.guide) ?? all.data?.entries.find((entry) => entry.id === params.guide) ?? null)
  // On a wide screen the first guide is open before anyone chooses, so the right-hand side is never an empty box.
  const autoOpened = requested === null && wide && params.guide === null
  const reading: HelpEntry | null = requested ?? (autoOpened ? (entries[0] ?? null) : null)
  const guideMissing = params.guide !== null && requested === null && !all.isLoading && !all.isFetching

  const go = (next: { module?: string | null; guide?: number | null; q?: string | null }, how: 'push' | 'replace' = 'push') => {
    const href = buildHelpHref({
      module: next.module === undefined ? params.module : next.module,
      guide: next.guide === undefined ? params.guide : next.guide,
      q: next.q === undefined ? typed : next.q,
    })

    if (how === 'replace') router.replace(href, { scroll: false })
    else router.push(href, { scroll: false })
  }

  // The wording of a search goes into the address once the person pauses. `replace`, so typing is not a history of its own.
  useEffect(() => {
    if (q.trim() !== params.q.trim()) router.replace(buildHelpHref({ module: params.module, guide: params.guide, q }), { scroll: false })
    // `params` is rebuilt from the address on every render; its parts are the real inputs.
  }, [q, params.module, params.guide, params.q, router])

  // A search that found nothing is worth knowing about, once per wording. It is sent only after the answer is in.
  const reported = useRef(new Set<string>())
  const settled = !scoped.isFetching && !scoped.isPlaceholderData

  useEffect(() => {
    if (!shouldLogSearchZero({ query: q, loading: !settled, count: entries.length, already: reported.current })) return

    reported.current.add(searchKey(q))
    void sendHelpEvent({ kind: 'search_zero', query: q.trim().slice(0, 191), module_link: moduleLink ?? undefined })
  }, [q, settled, entries.length, moduleLink])

  if (isDenied(all.error)) {
    return (
      <div className="mt-6">
        <EmptyState
          title="You do not have access to Help guide"
          description="Your role has no right for this. Ask an administrator to give it to your role."
        />
      </div>
    )
  }

  // Below `lg` there is room for one pane: the guide when one is chosen, otherwise the list.
  const showList = wide || params.guide === null
  const showReader = wide || params.guide !== null

  return (
    <div className="mt-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="w-full sm:max-w-xl">
          <SearchInput
            size="lg"
            name="q"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            icon={<Search className="size-4" aria-hidden="true" />}
            placeholder={roomySearch ? 'Search guides, for example: leave request…' : 'Search guides…'}
            aria-label="Search guides"
            autoComplete="off"
            className="h-10"
          />
        </div>

        {canAdd && (
          <Button asChild variant="outline" className="h-10 px-4">
            <Link href="/documents">
              <Plus aria-hidden="true" />
              Add a guide
            </Link>
          </Button>
        )}
      </div>

      <div className="grid gap-4 lg:h-[max(30rem,calc(100dvh-19rem))] lg:grid-cols-[20rem_minmax(0,1fr)] xl:grid-cols-[12rem_20rem_minmax(0,1fr)]">
        <aside className="hidden min-h-0 flex-col gap-4 overflow-y-auto xl:flex" aria-label="Modules and guide activity">
          {all.isLoading ? <RailSkeleton /> : <ModuleRail modules={railModules} selected={moduleLink} onSelect={(link) => go({ module: link, guide: null })} />}
          {canEdit && <HelpInsightsPanel />}
        </aside>

        {showList && (
          <section aria-label="Guides" className="flex min-h-0 flex-col lg:border-r lg:border-border lg:pr-2 xl:border-r-0 xl:pr-0">
            <h2 className="sr-only">Guides</h2>
            <ModuleSelect
              className="mb-3 xl:hidden"
              modules={railModules}
              selected={moduleLink}
              onSelect={(link) => go({ module: link, guide: null })}
            />

            <div className="min-h-0 flex-1 overflow-y-auto">
              <ListBody
                loading={all.isLoading || (scoped.isPending && !scoped.data)}
                failed={all.isError || scoped.isError}
                onRetry={() => void Promise.all([all.refetch(), scoped.refetch()])}
                entries={entries}
                groups={groups}
                searching={searching}
                term={term}
                moduleLink={moduleLink}
                moduleName={moduleName}
                // The real counts, not the ones a search leaves (which are all zero when nothing was found): they are what suggestions are chosen by.
                modules={modules}
                canAdd={canAdd}
                selectedId={reading?.id ?? null}
                onSelect={(entry) => go({ guide: entry.id })}
                onPickModule={(link) => go({ module: link, guide: null })}
              />
            </div>
          </section>
        )}

        {showReader && (
          <div className="h-[78dvh] min-h-0 min-w-0 lg:h-full">
            {reading ? (
              <GuideReader
                key={reading.id}
                entry={reading}
                showSummary={!wide}
                trackOpen={!autoOpened}
                onBack={wide ? undefined : () => go({ guide: null })}
              />
            ) : guideMissing ? (
              <EmptyState
                icon={<BookOpen className="size-8" aria-hidden="true" />}
                title="That guide is not available"
                description="It may have been removed, or it is not shared with your role."
                action={
                  <Button variant="outline" className="h-10 px-4" onClick={() => go({ guide: null })}>
                    See all guides
                  </Button>
                }
              />
            ) : (
              <ReaderPlaceholder loading={all.isLoading || scoped.isPending} />
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function RailSkeleton() {
  return (
    <div className="space-y-1" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((row) => (
        <Skeleton key={row} className="h-10 w-full motion-reduce:animate-none" />
      ))}
    </div>
  )
}

function ReaderPlaceholder({ loading }: { loading: boolean }) {
  if (loading) return <Skeleton className="h-full min-h-72 w-full motion-reduce:animate-none" aria-hidden="true" />

  return (
    <div className="flex h-full min-h-72 flex-col items-center justify-center rounded-lg border border-dashed border-border px-6 text-center">
      <BookOpen className="mb-3 size-8 text-muted-foreground" aria-hidden="true" />
      <p className="max-w-xs text-sm text-muted-foreground">Pick a guide on the left to read it here.</p>
    </div>
  )
}

interface ListBodyProps {
  loading: boolean
  failed: boolean
  onRetry: () => void
  entries: readonly HelpEntry[]
  groups: readonly GuideGroup[]
  searching: boolean
  term: string
  moduleLink: string | null
  moduleName: string | null
  modules: readonly HelpModule[]
  canAdd: boolean
  selectedId: number | null
  onSelect: (entry: HelpEntry) => void
  onPickModule: (link: string | null) => void
}

function ListBody(props: ListBodyProps) {
  const { loading, failed, entries, groups, searching, moduleLink, selectedId, onSelect } = props

  if (loading) {
    return (
      <div className="space-y-2" aria-hidden="true">
        {[0, 1, 2, 3, 4, 5].map((row) => (
          <Skeleton key={row} className="h-16 w-full motion-reduce:animate-none" />
        ))}
      </div>
    )
  }

  if (failed && entries.length === 0) {
    return (
      <Message title="The guides could not be loaded">
        <p>Check your connection, then try again.</p>
        <Button variant="outline" className="mt-3 h-10 px-4" onClick={props.onRetry}>
          Try again
        </Button>
      </Message>
    )
  }

  if (entries.length === 0) return <NothingFound {...props} />

  return (
    <>
      <p aria-live="polite" className="sr-only">
        {searching ? `${entries.length} ${entries.length === 1 ? 'guide' : 'guides'} found` : ''}
      </p>
      <GuideList
        groups={groups}
        selectedId={selectedId}
        onSelect={onSelect}
        meta={moduleLink && !searching ? 'screen' : 'module-and-type'}
        label={searching ? 'Search results' : (props.moduleName ?? 'All guides')}
      />
    </>
  )
}

function Message({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="px-3 py-6 text-sm text-muted-foreground" role="status">
      <p className="text-sm font-medium text-foreground">{title}</p>
      <div className="mt-1 max-w-xs">{children}</div>
    </div>
  )
}

/** The three ways a list can be empty, each with the next thing to try: a search, a module with nothing yet, and an organisation with no guides at all. */
function NothingFound({ searching, term, moduleLink, moduleName, modules, canAdd, onPickModule }: ListBodyProps) {
  if (searching) {
    const nearest = nearestModules(modules, term, 3).filter((module) => module.link !== moduleLink)

    return (
      <Message title={`No guide matches “${term}”`}>
        <p>Try fewer words, or the name of a screen, such as “leave” or “payslip”.</p>
        {moduleLink && (
          <Button variant="outline" className="mt-3 h-10 px-4" onClick={() => onPickModule(null)}>
            {`Search every module, not only ${moduleName ?? 'this one'}`}
          </Button>
        )}
        {nearest.length > 0 && (
          <>
            <p className="mt-4">Or look in a module:</p>
            <ul className="mt-1 space-y-0.5">
              {nearest.map((module) => (
                <li key={module.link}>
                  <button
                    type="button"
                    onClick={() => onPickModule(module.link)}
                    className="flex h-10 w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-sm text-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <span className="min-w-0 truncate">{module.name}</span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{module.count}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </Message>
    )
  }

  if (moduleLink) {
    return (
      <Message title={`No guides for ${moduleName ?? 'this module'} yet`}>
        <p>Guides appear here as soon as one is published for this module.</p>
        <Button variant="outline" className="mt-3 h-10 px-4" onClick={() => onPickModule(null)}>
          See all guides
        </Button>
      </Message>
    )
  }

  return (
    <Message title="No guides have been published yet">
      {canAdd ? (
        <p>
          Add a PDF in the <Link className="text-primary underline-offset-4 hover:underline" href="/documents">Document Library</Link> and choose
          “Help guide” while uploading. It shows here straight away.
        </p>
      ) : (
        <p>Ask an administrator to publish the first one.</p>
      )}
    </Message>
  )
}
