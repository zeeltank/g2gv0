'use client'

import { useEffect, useId, useState, type KeyboardEvent } from 'react'
import { Search } from 'lucide-react'

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { SearchInput } from '@/components/ui/search-input'
import { SEARCH_MAX, SEARCH_MIN, useReleaseSearch } from '@/hooks/use-releases'
import { GENERAL, KIND_WORD } from '@/lib/releases/group'
import { sentenceOf } from '@/lib/releases/errors'
import { cn } from '@/lib/utils'
import type { SearchResult } from '@/services/releases/types'
import { ICON } from './styles'

function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value)

  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)

    return () => clearTimeout(timer)
  }, [value, ms])

  return settled
}

/**
 * Search over the changes and docs of every version the person may see, in a dialog: Radix keeps the keyboard inside it while it is open and `onCloseAutoFocus` hands focus back
 * to what opened it. The box keeps the focus, and the arrow keys move a highlight through the results (`aria-activedescendant`), so a person can type, press down, and press Enter
 * without leaving it. Escape closes. What is found is only ever what the server says this person may see.
 */
export function SearchDialog({ open, onOpenChange, version, onPick, onCloseAutoFocus }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The version on screen, which "Only in …" narrows the search to. */
  version: string | null
  onPick: (result: SearchResult) => void
  onCloseAutoFocus: (event: Event) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onCloseAutoFocus={onCloseAutoFocus}
        // The dialog's own close button is 16px wide. This enlarges its target to 40px without touching the shared component.
        className="flex max-h-[85dvh] w-[calc(100%-2rem)] max-w-xl flex-col gap-3 overflow-hidden p-4 sm:p-6 [&>button:last-child]:right-2 [&>button:last-child]:top-2 [&>button:last-child]:flex [&>button:last-child]:size-10 [&>button:last-child]:items-center [&>button:last-child]:justify-center"
      >
        <DialogHeader className="mb-0 pe-8">
          <DialogTitle className="text-base font-medium tracking-normal">Search releases</DialogTitle>
          <DialogDescription className="sr-only">Search the changes and docs of every version you can see. Use the arrow keys to move through the results and Enter to open one.</DialogDescription>
        </DialogHeader>
        <SearchBody version={version} onPick={onPick} />
      </DialogContent>
    </Dialog>
  )
}

function SearchBody({ version, onPick }: { version: string | null; onPick: (result: SearchResult) => void }) {
  const listId = useId()
  const [typed, setTyped] = useState('')
  const [only, setOnly] = useState(false)
  const [active, setActive] = useState(0)
  const query = useDebounced(typed.trim(), 250)
  const search = useReleaseSearch(query, only ? version : null)

  const results = search.data?.results ?? []
  const long = typed.trim().length >= SEARCH_MIN
  const current = Math.min(active, results.length - 1)
  // What is on screen answers `query`, which trails what has been typed by the pause above.
  const settled = long && query === typed.trim() && !search.isFetching

  const status = !long
    ? `Type at least ${SEARCH_MIN} characters`
    : search.isError && results.length === 0
      ? sentenceOf(search.error, 'Search is not available right now')
      : !settled
        ? 'Searching'
        : results.length === 0
          ? `No results for “${query}”`
          : `${results.length} ${results.length === 1 ? 'result' : 'results'}${search.data?.truncated ? `, showing the first ${results.length}. Try more specific words` : ''}`

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (results.length === 0) return
      event.preventDefault()
      setActive(event.key === 'ArrowDown' ? Math.min(current + 1, results.length - 1) : Math.max(current - 1, 0))
    } else if (event.key === 'Enter' && results[current]) {
      event.preventDefault()
      onPick(results[current])
    }
  }

  return (
    <>
      <SearchInput
        role="combobox"
        aria-label="Search releases"
        aria-expanded={results.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={results[current] ? `${listId}-${current}` : undefined}
        icon={<Search {...ICON} />}
        placeholder="Search"
        autoComplete="off"
        maxLength={SEARCH_MAX}
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value)
          setActive(0)
        }}
        onKeyDown={onKeyDown}
        className="h-10"
      />

      {version && (
        <label className="flex min-h-10 items-center gap-3 text-sm text-muted-foreground sm:min-h-8">
          <input type="checkbox" checked={only} onChange={(event) => setOnly(event.target.checked)} className="size-4 accent-primary" />
          <span>
            Only in <span className="tabular-nums">{version}</span>
          </span>
        </label>
      )}

      <p aria-live="polite" data-search-status className="text-sm text-muted-foreground">
        {status}
      </p>

      <ul id={listId} role="listbox" aria-label="Results" className={cn('-mx-2 flex min-h-0 flex-col gap-1 overflow-y-auto', results.length === 0 && 'hidden')}>
        {results.map((result, index) => (
          <li
            key={`${result.type}-${result.version}-${result.slug ?? index}-${index}`}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === current}
            data-result={result.type}
            onMouseMove={() => setActive(index)}
            onClick={() => onPick(result)}
            className={cn('grid cursor-pointer grid-cols-[5rem_minmax(0,1fr)] gap-x-3 rounded-lg px-2 py-2', index === current && 'bg-muted')}
          >
            <span className="text-sm font-medium text-muted-foreground tabular-nums">{result.version}</span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-foreground">{result.title}</span>
              <span className="mt-1 block text-xs text-muted-foreground">
                {result.type === 'doc' ? 'Doc' : result.kind ? KIND_WORD[result.kind] : 'Change'} · {result.module_label ?? GENERAL}
              </span>
              {result.excerpt && <span className="mt-1 line-clamp-2 block text-sm text-muted-foreground">{result.excerpt}</span>}
            </span>
          </li>
        ))}
      </ul>
    </>
  )
}
