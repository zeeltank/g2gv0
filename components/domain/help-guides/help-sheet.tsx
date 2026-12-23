'use client'

/**
 * Help beside the screen you are working on: a panel that slides in from the right, lists the guides for this screen first, then this module,
 * then the rest, and reads the one you pick without taking you off the page.
 *
 * It asks the same endpoint as the central Help guide screen, with the screen's address (`path`), so there is no second list to keep in step:
 * what the server says matches "this screen" and "this module" is what is shown (contract 4.2).
 *
 * Two doors use it. The strip above every module's screens opens it for the screen in use (`HelpGuidePill`). The Document Library opens the
 * whole list, with no screen in mind (`HelpGuidesFolderPanel`), for an organisation that reads platform guides it does not hold itself.
 */

import { useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LifeBuoy, Search } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { SearchInput } from '@/components/ui/search-input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { HELP_LIST_ALL, isDenied, useHelpGuides } from '@/hooks/use-help-guides'
import { usePlatformServicesAccess } from '@/hooks/use-platform-services-access'
import { cn } from '@/lib/utils'
import type { HelpEntry } from '@/services/help-guides/types'

import { GuideList } from './guide-list'
import {
  HELP_GUIDE_HREF,
  buildHelpHref,
  groupByModule,
  groupByMatch,
  isSearchable,
  moduleForPath,
  orderGuides,
  type GuideGroup,
} from './guide-model'
import { GuideReader } from './guide-reader'
import { useDebounced } from './use-help-ui'

/** How many guides "All help" shows before it points at the full screen. The rest are one press away, and a long list in a side panel is a list nobody reads. */
const ALL_HELP_SHOWN = 5

type Door = { kind: 'screen'; path: string } | { kind: 'library' }

/** The pill in the strip above a module's screens. Hidden for a person without the Help guide right: the pill must never lead to a refusal. */
export function HelpGuidePill() {
  const access = usePlatformServicesAccess()
  const pathname = usePathname() ?? ''

  // The sheet is open only on the address it was opened on, so moving to another screen closes it (the strip stays mounted across navigation).
  const [openedOn, setOpenedOn] = useState<string | null>(null)
  const open = openedOn !== null && openedOn === pathname

  if (!access.helpGuide) return null

  return (
    <Sheet open={open} onOpenChange={(next) => setOpenedOn(next ? pathname : null)}>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          className="inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <LifeBuoy className="size-4" aria-hidden="true" />
          Help guide
        </button>
      </SheetTrigger>
      {open && <HelpPanel door={{ kind: 'screen', path: pathname }} onClose={() => setOpenedOn(null)} />}
    </Sheet>
  )
}

/** The Document Library's read-only "Help guides" panel: the same panel, with no screen in mind, so it lists everything by module. */
export function HelpGuidesFolderPanel({ trigger }: { trigger: ReactNode }) {
  const [open, setOpen] = useState(false)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      {open && <HelpPanel door={{ kind: 'library' }} onClose={() => setOpen(false)} />}
    </Sheet>
  )
}

/**
 * The row in the Document Library's left rail that opens the panel above. It reads like its neighbours (Recent, Starred, Bin) and is one list item, so the
 * library's own file needs one line to carry it. Nothing renders for a person without the Help guide right, and nothing for the master organisation, which
 * holds the guides as ordinary documents in its own folders (`is_master` in the list answer). The row waits for that answer, so it never appears and goes.
 */
export function HelpGuidesRailItem() {
  const access = usePlatformServicesAccess()
  const list = useHelpGuides(HELP_LIST_ALL, { enabled: access.helpGuide })

  if (!access.helpGuide || !list.data || list.data.is_master) return null

  return (
    <li>
      <HelpGuidesFolderPanel
        trigger={
          <button
            type="button"
            aria-haspopup="dialog"
            className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-sm text-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <LifeBuoy className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            Help guides
          </button>
        }
      />
    </li>
  )
}

function HelpPanel({ door, onClose }: { door: Door; onClose: () => void }) {
  const [typed, setTyped] = useState('')
  const q = useDebounced(typed, 300)
  const searching = isSearchable(q)
  const [readingId, setReadingId] = useState<number | null>(null)

  const path = door.kind === 'screen' ? door.path : undefined
  const list = useHelpGuides({ path, q: searching ? q.trim() : undefined, limit: 200 })
  const modules = useMemo(() => list.data?.modules ?? [], [list.data])
  const entries = useMemo(
    () => orderGuides(list.data?.entries ?? [], { path, relevance: searching, moduleOrder: modules.map((module) => module.link) }),
    [list.data, path, searching, modules],
  )

  const here = path ? moduleForPath(modules, path) : null
  const reading = readingId === null ? null : (entries.find((entry) => entry.id === readingId) ?? null)
  const seeAllHref = buildHelpHref({ module: here?.link ?? null, q: searching ? q : null })

  const { groups, noScreenGuide } = useMemo(() => buildGroups(entries, { path, searching }), [entries, path, searching])

  return (
    <SheetContent side="right" className={cn('flex w-full flex-col gap-0 p-0', reading ? 'sm:max-w-2xl' : 'sm:max-w-md')}>
      <SheetHeader className="mb-0 shrink-0 gap-1 border-b border-border px-4 py-4 pr-12">
        <SheetTitle>{here ? `Help for ${here.name}` : 'Help guide'}</SheetTitle>
        <SheetDescription>
          {door.kind === 'screen' ? 'Guides for the screen you are on come first.' : 'Short guides for every module. Search, or pick one to read.'}
        </SheetDescription>
      </SheetHeader>

      {reading ? (
        <div className="min-h-0 flex-1 p-3">
          <GuideReader
            key={reading.id}
            entry={reading}
            showSummary
            onBack={() => setReadingId(null)}
            backLabel={here ? `All help for ${here.name}` : 'All guides'}
            onNavigate={onClose}
            className="h-full"
          />
        </div>
      ) : (
        <>
          <div className="shrink-0 px-4 pt-3 pb-1">
            <SearchInput
              size="lg"
              name="q"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              icon={<Search className="size-4" aria-hidden="true" />}
              placeholder="Search guides…"
              aria-label="Search guides"
              autoComplete="off"
              className="h-10"
            />
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2 [overscroll-behavior:contain]">
            {list.isLoading ? (
              <div className="space-y-2 px-2 pt-3" aria-hidden="true">
                {[0, 1, 2, 3].map((row) => (
                  <Skeleton key={row} className="h-16 w-full motion-reduce:animate-none" />
                ))}
              </div>
            ) : list.isError && entries.length === 0 ? (
              <div className="px-3 py-6 text-sm text-muted-foreground" role="status">
                <p className="font-medium text-foreground">{isDenied(list.error) ? 'You do not have access to Help guide' : 'The guides could not be loaded'}</p>
                {!isDenied(list.error) && (
                  <Button variant="outline" className="mt-3 h-10 px-4" onClick={() => void list.refetch()}>
                    Try again
                  </Button>
                )}
              </div>
            ) : entries.length === 0 ? (
              <p role="status" className="px-3 py-6 text-sm text-muted-foreground">
                {searching ? `No guide matches “${q.trim()}”. Try fewer words.` : 'No guides have been published yet.'}
              </p>
            ) : (
              <>
                {noScreenGuide && <p className="px-3 pt-3 text-sm text-muted-foreground">No guide for this screen yet. Guides for this module come first.</p>}
                <GuideList
                  groups={groups}
                  selectedId={null}
                  onSelect={(entry) => setReadingId(entry.id)}
                  meta="module-and-type"
                  label={searching ? 'Search results' : 'Guides'}
                />
              </>
            )}
          </div>

          <div className="shrink-0 border-t border-border px-4 py-2">
            <Button asChild variant="ghost" className="h-10 px-2 text-primary hover:text-primary">
              <Link href={door.kind === 'screen' ? seeAllHref : HELP_GUIDE_HREF} onClick={onClose}>
                See all help
              </Link>
            </Button>
          </div>
        </>
      )}
    </SheetContent>
  )
}

/**
 * "This screen", "This module", "All help" for a screen; a flat list for a search; one group per module when there is no screen to be near.
 * "All help" is cut short on purpose (see `ALL_HELP_SHOWN`); "See all help" is the rest.
 */
function buildGroups(entries: readonly HelpEntry[], context: { path?: string; searching: boolean }): { groups: GuideGroup[]; noScreenGuide: boolean } {
  if (context.searching) return { groups: [{ key: 'results', label: '', entries: [...entries] }], noScreenGuide: false }
  if (!context.path) return { groups: groupByModule(entries), noScreenGuide: false }

  const byMatch = groupByMatch(entries, context.path)
  const groups: GuideGroup[] = []

  if (byMatch.screen.length > 0) groups.push({ key: 'screen', label: 'This screen', entries: byMatch.screen })
  if (byMatch.module.length > 0) groups.push({ key: 'module', label: 'This module', entries: byMatch.module })
  if (byMatch.other.length > 0) groups.push({ key: 'other', label: 'All help', entries: byMatch.other.slice(0, ALL_HELP_SHOWN) })

  return { groups, noScreenGuide: byMatch.screen.length === 0 && byMatch.module.length > 0 }
}
