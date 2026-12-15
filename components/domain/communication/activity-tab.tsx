'use client'

import { useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { NativeSelect } from '@/components/shared/scaffolds'
import { CHANNEL_LABEL, STATE_FILTER_OPTIONS, channelLabel } from '@/lib/communication/states'
import type { MessageFilters, MessagesPayload } from '@/lib/communication/types'
import { createDebouncer } from '@/lib/communication/variables'
import { MODULE_LABEL } from '@/lib/platform/access-links'
import { fetchMessages } from '@/services/communication'

import { MessageDrawer } from './message-drawer'
import { MessageStateBadge } from './state-badge'
import { useLoad } from './use-load'

const SEARCH_WAIT_MS = 300

interface Draft {
  state: string
  channel: string
  module: string
  from: string
  to: string
}

const EMPTY_DRAFT: Draft = { state: '', channel: '', module: '', from: '', to: '' }

/**
 * Activity: every message the platform has handled, newest first, with filters, and a drawer for one message.
 *
 * The filters are local state, not the address: `useListQuery` reserves `q`, `sort`, `dir` and `page`, and the address carries only `?tab=` and `?module=`. A page
 * that is pinned to one module (`module` given) has no module filter, because the filter would contradict the pin.
 */
export function ActivityTab({ module: pinnedModule }: { module?: string }) {
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)
  const [typed, setTyped] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [openId, setOpenId] = useState<number | string | null>(null)
  const opener = useRef<HTMLElement | null>(null)

  const filters: MessageFilters = {
    module: pinnedModule ?? (draft.module || undefined),
    state: draft.state || undefined,
    channel: draft.channel || undefined,
    from: draft.from || undefined,
    to: draft.to || undefined,
    q: query || undefined,
    page,
  }

  const messages = useLoad<MessagesPayload>(() => fetchMessages(filters), 'The messages could not be loaded.', JSON.stringify(filters))

  useEffect(() => {
    const debouncer = createDebouncer(SEARCH_WAIT_MS)
    debouncer.call(() => {
      setQuery(typed.trim())
      setPage(1)
    })

    return () => debouncer.cancel()
  }, [typed])

  const change = (patch: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...patch }))
    setPage(1)
  }

  const filtered = Object.values(draft).some(Boolean) || query !== ''
  const data = messages.data
  const rows = data?.rows ?? []
  const firstShown = data && rows.length > 0 ? (data.page - 1) * data.per_page + 1 : 0
  const lastShown = data && rows.length > 0 ? firstShown + rows.length - 1 : 0
  const hasMore = data ? (data.has_more ?? lastShown < data.total) : false

  function clearFilters() {
    setDraft(EMPTY_DRAFT)
    setTyped('')
    setQuery('')
    setPage(1)
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            aria-label="Search by recipient or message"
            placeholder="Recipient or message"
            className="h-10 pl-9"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>
        <NativeSelect aria-label="State" className="h-10" value={draft.state} onChange={(event) => change({ state: event.target.value })}>
          <option value="">Any state</option>
          {STATE_FILTER_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </NativeSelect>
        <NativeSelect aria-label="Channel" className="h-10" value={draft.channel} onChange={(event) => change({ channel: event.target.value })}>
          <option value="">Any channel</option>
          {Object.entries(CHANNEL_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </NativeSelect>
        {pinnedModule === undefined && (
          <NativeSelect aria-label="Module" className="h-10" value={draft.module} onChange={(event) => change({ module: event.target.value })}>
            <option value="">Any module</option>
            {Object.entries(MODULE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </NativeSelect>
        )}
        <Input type="date" aria-label="From date" className="h-10" value={draft.from} max={draft.to || undefined} onChange={(event) => change({ from: event.target.value })} />
        <Input type="date" aria-label="To date" className="h-10" value={draft.to} min={draft.from || undefined} onChange={(event) => change({ to: event.target.value })} />
      </div>

      {messages.loading && !data && (
        <div className="space-y-2" aria-busy="true">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      )}

      {!data && !messages.loading && (
        <ErrorState title="The messages could not be loaded" description={messages.error ?? 'Check your connection and try again.'} retry={messages.reload} />
      )}

      {data && rows.length === 0 && (
        <EmptyState
          title={filtered ? 'No message matches these filters' : 'No messages yet'}
          description={filtered ? 'Change or clear the filters to see more.' : 'Messages appear here as soon as the platform sends or holds one.'}
          action={filtered ? <Button type="button" variant="outline" className="min-h-10" onClick={clearFilters}>Clear the filters</Button> : undefined}
        />
      )}

      {data && rows.length > 0 && (
        <>
          {messages.error && <p className="text-sm text-muted-foreground">The list could not be refreshed. What is shown may be out of date.</p>}

          {/* A phone: one card to a message. The table below needs about 44rem, which made the whole page scroll sideways at 390 px. */}
          <ul className="space-y-3 md:hidden">
            {rows.map((row) => (
              <li key={row.id} className="space-y-2 rounded-lg border border-border p-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-medium text-foreground">{row.type_label}</p>
                  <MessageStateBadge state={row.state} channel={row.channel} label={row.state_label} />
                </div>
                <p className="text-sm text-muted-foreground">
                  {channelLabel(row.channel)} to <span className="text-foreground [overflow-wrap:anywhere]">{row.recipient_label}</span>
                </p>
                <p className="text-xs text-muted-foreground">{row.created_at_label}</p>
                {row.reason_sentence && <p className="text-sm text-muted-foreground">{row.reason_sentence}</p>}
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-10"
                  aria-label={`Open the ${row.type_label} message to ${row.recipient_label}`}
                  onClick={(event) => {
                    opener.current = event.currentTarget
                    setOpenId(row.id)
                  }}
                >
                  Details
                </Button>
              </li>
            ))}
          </ul>

          <div className="hidden overflow-x-auto rounded-lg border border-border md:block">
            <table className="w-full min-w-[44rem] text-sm">
              <thead>
                <tr className="border-b border-border text-left">
                  {['Time', 'Message', 'Channel', 'Sent to', 'State', 'Why'].map((heading) => (
                    <th key={heading} scope="col" className="h-11 px-3 text-left align-middle text-xs font-medium normal-case tracking-normal text-muted-foreground">{heading}</th>
                  ))}
                  <th scope="col" className="h-11 px-3"><span className="sr-only">Open</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-b border-border last:border-0 hover:bg-muted/40">
                    <td className="whitespace-nowrap px-3 py-2 align-top text-muted-foreground">{row.created_at_label}</td>
                    <td className="px-3 py-2 align-top text-foreground">{row.type_label}</td>
                    <td className="whitespace-nowrap px-3 py-2 align-top text-foreground">{channelLabel(row.channel)}</td>
                    <td className="px-3 py-2 align-top text-foreground [overflow-wrap:anywhere]">{row.recipient_label}</td>
                    <td className="px-3 py-2 align-top"><MessageStateBadge state={row.state} channel={row.channel} label={row.state_label} /></td>
                    <td className="px-3 py-2 align-top text-muted-foreground">{row.reason_sentence ?? ''}</td>
                    <td className="px-3 py-2 align-top">
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-10"
                        aria-label={`Open the ${row.type_label} message to ${row.recipient_label}`}
                        onClick={(event) => {
                          opener.current = event.currentTarget
                          setOpenId(row.id)
                        }}
                      >
                        Details
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">Showing {firstShown} to {lastShown} of {data.total}</p>
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="min-h-10" disabled={page <= 1 || messages.loading} onClick={() => setPage((current) => Math.max(1, current - 1))}>
                Previous
              </Button>
              <Button type="button" variant="outline" className="min-h-10" disabled={!hasMore || messages.loading} onClick={() => setPage((current) => current + 1)}>
                Next
              </Button>
            </div>
          </div>
        </>
      )}

      {openId !== null && (
        <MessageDrawer
          id={openId}
          moduleKey={pinnedModule}
          onClose={() => {
            setOpenId(null)
            // Focus goes back to the row's button, which the drawer's own focus trap would otherwise leave on the page body.
            requestAnimationFrame(() => opener.current?.focus())
          }}
          onChanged={messages.reload}
        />
      )}
    </div>
  )
}
