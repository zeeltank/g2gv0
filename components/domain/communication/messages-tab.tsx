'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { groupTypesByModule } from '@/lib/communication/modules'
import type { MessageTypeRow } from '@/lib/communication/types'
import { createDebouncer } from '@/lib/communication/variables'
import { cn } from '@/lib/utils'
import { fetchMessageTypes } from '@/services/communication'

import { TemplateEditor } from './template-editor'
import { useLoad } from './use-load'

const SEARCH_WAIT_MS = 300

/**
 * Messages: the kinds of message the platform sends, grouped by module, and for the one chosen the text it uses on each channel.
 *
 * `module` is the page's `?module=` (the module's own view of the same screen); the search box is local, so typing in it never rewrites the address.
 */
export function MessagesTab({ module: moduleKey }: { module?: string }) {
  const [typed, setTyped] = useState('')
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState<string | null>(null)
  const editorHeading = useRef<HTMLHeadingElement>(null)

  const types = useLoad(() => fetchMessageTypes({ module: moduleKey, q: query }), 'The messages could not be loaded.', `${moduleKey ?? ''}|${query}`)

  // The search runs when typing pauses: one request for a word, not one per key.
  useEffect(() => {
    const debouncer = createDebouncer(SEARCH_WAIT_MS)
    debouncer.call(() => setQuery(typed.trim()))

    return () => debouncer.cancel()
  }, [typed])

  const rows = useMemo(() => types.data?.types ?? [], [types.data])
  const groups = useMemo(() => groupTypesByModule(rows), [rows])
  // Nothing chosen yet: the first message as the list SHOWS it (grouped by module), not the first the API sent.
  const selected: MessageTypeRow | null = rows.find((row) => row.key === chosen) ?? groups[0]?.types[0] ?? null

  function choose(row: MessageTypeRow) {
    setChosen(row.key)
    // Focus moves to the editor's heading, which also brings it into view when the list sits above it on a narrow screen.
    requestAnimationFrame(() => editorHeading.current?.focus())
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
      <div className="min-w-0 space-y-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            aria-label="Search messages"
            placeholder="Search messages"
            className="h-10 pl-9"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>

        {types.loading && !types.data && (
          <div className="space-y-2" aria-busy="true">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        )}

        {!types.loading && !types.data && (
          <ErrorState className="py-8" title="The messages could not be loaded" description={types.error ?? 'Check your connection and try again.'} retry={types.reload} />
        )}

        {types.data && rows.length === 0 && (
          <EmptyState
            className="py-8"
            title={query !== '' ? 'No message matches' : 'No messages here yet'}
            description={query !== '' ? `Nothing is called anything like "${query}".` : 'This module has no messages that can be edited.'}
            action={query !== '' ? <Button type="button" variant="outline" className="min-h-10" onClick={() => setTyped('')}>Clear the search</Button> : undefined}
          />
        )}

        {groups.map((group) => (
          <section key={group.module} aria-labelledby={`message-group-${group.module}`}>
            <h2 id={`message-group-${group.module}`} className="mb-1 text-sm font-semibold text-foreground">{group.label}</h2>
            <ul className="space-y-1">
              {group.types.map((row) => {
                const isSelected = selected?.key === row.key
                const customised = Object.values(row.customised ?? {}).some(Boolean)

                return (
                  <li key={row.key}>
                    <button
                      type="button"
                      aria-current={isSelected ? 'true' : undefined}
                      onClick={() => choose(row)}
                      className={cn(
                        'flex min-h-10 w-full flex-col items-start rounded-lg border px-3 py-2 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                        isSelected ? 'border-primary bg-primary/5 text-foreground' : 'border-transparent text-foreground hover:bg-muted',
                      )}
                    >
                      <span className="font-medium">{row.label}</span>
                      {customised && <span className="text-xs text-muted-foreground">Customised for your organisation</span>}
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>

      <div className="min-w-0">
        {selected ? (
          <div className="space-y-4">
            <h2 ref={editorHeading} tabIndex={-1} className="text-lg font-semibold text-foreground outline-none">{selected.label}</h2>
            <TemplateEditor key={selected.key} type={selected} moduleKey={moduleKey} onChanged={types.reload} />
          </div>
        ) : (
          types.data && <p className="text-sm text-muted-foreground">Choose a message on the left to see and change its text.</p>
        )}
      </div>
    </div>
  )
}
