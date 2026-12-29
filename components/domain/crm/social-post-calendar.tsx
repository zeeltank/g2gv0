'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { LaravelContext } from '@/lib/laravel-context'
import { cn } from '@/lib/utils'
import { socialService, type SocialPost } from '@/services/social'
import { errorText, PlatformIcon, STATUS } from './social-post-meta'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
/** Enough for any real month; beyond it the calendar says it is incomplete. */
const MAX_PAGES = 5

/** The day a post belongs to: when it goes out, else when it went out, else when it was written. */
const dayOf = (post: SocialPost) => post.scheduled_for ?? post.targets.find((t) => t.published_at)?.published_at ?? post.created_at

export function SocialPostCalendar({ context, version, disabled, onOpen }: {
  context: LaravelContext
  /** Changes when a post changed, so the month is read again. */
  version: number
  disabled?: boolean
  onOpen: (id: number) => void
}) {
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1))
  const [result, setResult] = useState<{ month: number; posts: SocialPost[]; partial: boolean; error: string } | null>(null)
  // Only the newest request may fill the month.
  const request = useRef(0)

  const year = month.getFullYear()
  const index = month.getMonth()
  const lead = month.getDay()
  const cells = Math.ceil((lead + new Date(year, index + 1, 0).getDate()) / 7) * 7
  const days = Array.from({ length: cells }, (_, i) => new Date(year, index, i - lead + 1))

  useEffect(() => {
    const mine = ++request.current
    const from = new Date(year, index, 1 - lead)
    const to = new Date(new Date(year, index, cells - lead + 1).getTime() - 1)
    const key = new Date(year, index, 1).getTime()
    void (async () => {
      try {
        const posts: SocialPost[] = []
        let last = 1
        for (let page = 1; page <= Math.min(last, MAX_PAGES); page++) {
          const { data } = await socialService.postsBetween(context, from.toISOString(), to.toISOString(), page)
          if (mine !== request.current) return
          posts.push(...data.items)
          last = data.last_page
        }
        setResult({ month: key, posts, partial: last > MAX_PAGES, error: '' })
      } catch (reason) {
        if (mine === request.current) setResult({ month: key, posts: [], partial: false, error: errorText(reason, 'Unable to load the calendar.') })
      }
    })()
  }, [context, year, index, lead, cells, version])

  const current = result?.month === month.getTime() ? result : null
  const byDay = new Map<string, SocialPost[]>()
  for (const post of current?.posts ?? []) {
    const at = dayOf(post)
    if (!at) continue
    const key = new Date(at).toDateString()
    byDay.set(key, [...(byDay.get(key) ?? []), post])
  }
  for (const list of byDay.values()) list.sort((a, b) => new Date(dayOf(a)!).getTime() - new Date(dayOf(b)!).getTime())

  const title = month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  const today = new Date().toDateString()
  const inMonth = days.filter((day) => day.getMonth() === index)

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Button size="icon" variant="outline" aria-label="Previous month" onClick={() => setMonth(new Date(year, index - 1, 1))}><ChevronLeft /></Button>
        <p aria-live="polite" className="flex items-center gap-2 text-sm font-medium text-foreground">
          {title}
          {!current && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Loading" />}
        </p>
        <Button size="icon" variant="outline" aria-label="Next month" onClick={() => setMonth(new Date(year, index + 1, 1))}><ChevronRight /></Button>
      </div>

      {current?.error && <p role="alert" className="text-sm text-destructive">{current.error}</p>}
      {current?.partial && <p className="text-xs text-muted-foreground">This month has too many posts to show them all here. Use the list.</p>}
      {current && !current.error && !inMonth.some((day) => byDay.has(day.toDateString())) && <p className="text-sm text-muted-foreground sm:hidden">No posts this month.</p>}

      <div aria-hidden="true" className="hidden grid-cols-7 text-center text-xs text-muted-foreground sm:grid">
        {WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
      </div>
      <ol aria-label={title} className="grid grid-cols-1 overflow-hidden rounded-xl sm:grid-cols-7 sm:border-l sm:border-t sm:border-border">
        {days.map((day) => {
          const posts = byDay.get(day.toDateString()) ?? []
          const outside = day.getMonth() !== index
          return (
            <li key={day.toDateString()} className={cn('min-w-0 space-y-1 border-b border-border p-2 sm:min-h-24 sm:border-r sm:p-1.5',
              outside && 'sm:bg-muted/40', (posts.length === 0 || outside) && 'hidden sm:block')}>
              <p className={cn('text-xs', day.toDateString() === today ? 'font-bold text-primary' : 'text-muted-foreground')}>
                <span className="sm:hidden">{day.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                <span className="hidden sm:inline">{day.getDate()}</span>
              </p>
              {posts.map((post) => (
                <button key={post.id} type="button" disabled={disabled} onClick={() => onOpen(post.id)}
                  aria-label={`${new Date(dayOf(post)!).toLocaleString()}, ${STATUS[post.status].label}: ${post.message}`}
                  className="block w-full rounded-md border border-border bg-card p-1 text-left text-xs text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50">
                  <span className="flex items-center gap-1 text-muted-foreground">
                    {[...new Set(post.targets.map((t) => t.platform))].map((platform) => <PlatformIcon key={platform} platform={platform} className="text-sm" />)}
                    {new Date(dayOf(post)!).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                  </span>
                  <span className="block truncate">{post.message}</span>
                  <span className="block truncate text-muted-foreground">{STATUS[post.status].label}</span>
                </button>
              ))}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
