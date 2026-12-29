'use client'

/**
 * Social Media Publishing: ONE screen with two views of the same posts (a content calendar and a list), a drawer that tells what happened to a post, and the composer, which takes
 * the whole main area while a post is written (never a dialog). This component owns what is chosen (the view, the month, the filters, the open post) and who may do what; the
 * reading is in use-social-data.ts and the rules are in lib/social.
 */
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import { isSameMonth, startOfDay, startOfMonth } from 'date-fns'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { getLaravelContext } from '@/lib/laravel-context'
import { periodLabel, stepAnchor, visibleRange, type CalendarView } from '@/lib/social/calendar-model'
import { isQueued } from '@/lib/social/workspace-actions'
import { publishingState } from '@/lib/social/workspace-accounts'
import { errorSentence } from '@/lib/social/workspace-errors'
import {
  EMPTY_FILTERS, calendarQuery, clearAll, clearScope, hasAnyFilter, hasScope, postsQuery, toggleAccount, type WorkspaceFilters,
} from '@/lib/social/workspace-filters'
import { socialService, type SocialCalendarItem, type SocialPost } from '@/services/social'
import { SocialAccountStrip } from './social-account-strip'
import { SocialCalendar } from './social-calendar'
import { SocialCalendarCompact } from './social-calendar-compact'
import { SocialCalendarLegend } from './social-calendar-legend'
import type { SocialComposerProps } from './social-composer'
import { SocialPostDrawer } from './social-post-drawer'
import { SocialPostList } from './social-post-list'
import { formatWhen } from './social-platform'
import {
  AccessDenied, CalendarSkeleton, ComposerLoading, LoadFailed, NoPublishingGuidance, RefreshProblem, TruncatedNotice, WorkspaceSkeleton,
} from './social-workspace-states'
import { useIsPhone, useLater, useNow, useRememberedChoice, useSettledValue } from './social-workspace-browser'
import { useCalendarMoves } from './social-workspace-moves'
import { SocialWorkspaceToast, useWorkspaceToast } from './social-workspace-toast'
import { SocialWorkspaceToolbar } from './social-workspace-toolbar'
import { useSocialAccounts, useSocialCalendar, useSocialPosts, useUnscheduledPosts } from './use-social-data'

/** The composer (with its previews and its media code) is only fetched when somebody starts a post, so the calendar opens without it. */
const LazyComposer = lazy(() => import('./social-composer').then((module) => ({ default: module.SocialComposer })))

const MODES = ['calendar', 'posts'] as const
const VIEWS = ['month', 'week'] as const
const KEY = ['open', 'closed'] as const

interface ComposerRequest {
  post: SocialPost | null
  plannedFor: Date | null
  connectorIds: number[]
}

export function SocialWorkspace({ composerComponent: Composer = LazyComposer }: { composerComponent?: ComponentType<SocialComposerProps> }) {
  const context = useMemo(() => getLaravelContext(), [])
  const now = useNow()
  const phone = useIsPhone()
  const accounts = useSocialAccounts(context)
  const mode = useRememberedChoice('g2g.social.mode', 'calendar', MODES)
  const viewChoice = useRememberedChoice('g2g.social.view', 'month', VIEWS)
  const legend = useRememberedChoice('g2g.social.key', 'open', KEY)
  const [anchor, setAnchor] = useState(() => new Date())
  const [selectedDay, setSelectedDay] = useState(() => startOfDay(new Date()))
  const [filters, setFilters] = useState<WorkspaceFilters>(EMPTY_FILTERS)
  const [page, setPage] = useState(1)
  const [composer, setComposer] = useState<ComposerRequest | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  const [openPreview, setOpenPreview] = useState<SocialPost | SocialCalendarItem | null>(null)
  const [trayOpen, setTrayOpen] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [openingId, setOpeningId] = useState<number | null>(null)
  const [toDelete, setToDelete] = useState<SocialPost | null>(null)
  const [deleting, setDeleting] = useState(false)
  const { toast, notify, dismiss: dismissToast } = useWorkspaceToast()
  const opener = useRef<{ id: number | null; element: Element | null }>({ id: null, element: null })
  const returnTo = useRef<number | null>(null)

  const boot = accounts.data
  const viewer = boot?.viewer ?? { userId: 0, canDecide: false, requireSecondApprover: false }
  const view: CalendarView = phone ? 'month' : viewChoice.value
  const showingComposer = composer !== null
  const calendarOn = mode.value === 'calendar' && !showingComposer && mode.restored && boot !== null
  const postsOn = mode.value === 'posts' && !showingComposer && mode.restored && boot !== null
  const settledQuery = useSettledValue(filters.q)

  const calendar = useSocialCalendar(context, calendarQuery(visibleRange(view, anchor), filters), { enabled: calendarOn, paused: dragging })
  // Typing waits a moment before it asks the server; clearing the box does not wait.
  const posts = useSocialPosts(context, postsQuery({ ...filters, q: filters.q === '' ? '' : settledQuery }, page), postsOn)
  const unscheduled = useUnscheduledPosts(context, { platforms: filters.platforms, connectorIds: filters.connectorIds }, calendarOn && trayOpen)

  const strandedOnPage = postsOn && posts.hasLoaded && posts.posts.length === 0 && posts.total > 0 && page > Math.max(1, posts.lastPage)
  const lastPage = Math.max(1, posts.lastPage)
  useEffect(() => {
    if (strandedOnPage) queueMicrotask(() => setPage(lastPage))
  }, [strandedOnPage, lastPage])

  const refreshLists = useCallback(() => {
    void calendar.reload()
    void posts.reload()
    void unscheduled.reload()
  }, [calendar, posts, unscheduled])

  // A post that was just sent to the server's clock (a video is never sent inside the request) changes on its own within a minute: look again after twenty seconds, then the usual
  // minute-by-minute refresh carries on.
  const refreshSoon = useLater(refreshLists, 20_000)
  const refreshSoonIfQueued = (post: SocialPost | null) => {
    if (post && (post.status === 'publishing' || isQueued(post, new Date()))) refreshSoon()
  }

  const { movingId, move } = useCalendarMoves({ context, items: calendar.items, replaceItem: calendar.replaceItem, reload: () => void calendar.reload(), notify })

  // ── what is chosen ────────────────────────────────────────────────────────────
  const changeFilters = (next: WorkspaceFilters) => { setFilters(next); setPage(1) }
  const scopeAccountIds = (): number[] => {
    if (filters.connectorIds.length > 0) return filters.connectorIds
    if (filters.platforms.length > 0) return (boot?.accounts ?? []).filter((account) => account.ready && filters.platforms.includes(account.platform)).map((account) => account.id)
    return []
  }

  // ── the composer ──────────────────────────────────────────────────────────────
  const startComposer = (request: ComposerRequest, comeBackTo: number | null = null) => {
    returnTo.current = comeBackTo
    setOpenId(null)
    setComposer(request)
  }
  const newPost = (plannedFor: Date | null = null) => startComposer({ post: null, plannedFor, connectorIds: scopeAccountIds() })
  const leaveComposer = () => {
    setComposer(null)
    const back = returnTo.current
    returnTo.current = null
    refreshLists()
    if (back !== null) setOpenId(back)
  }
  const editFromList = async (post: SocialPost) => {
    setOpeningId(post.id)
    try {
      startComposer({ post: (await socialService.post(context, post.id)).data, plannedFor: null, connectorIds: [] })
    } catch (reason) {
      notify(errorSentence(reason, 'The post could not be opened.'), 'error')
    } finally {
      setOpeningId(null)
    }
  }

  // ── the drawer ────────────────────────────────────────────────────────────────
  const openPost = (id: number, element: Element | null = null, preview: SocialPost | SocialCalendarItem | null = null) => {
    opener.current = { id, element }
    setOpenPreview(preview ?? calendar.items.find((item) => item.id === id) ?? posts.posts.find((post) => post.id === id) ?? null)
    setOpenId(id)
  }
  const restoreFocus = () => {
    const byPost = opener.current.id !== null ? document.querySelector<HTMLElement>(`[data-social-post-id="${opener.current.id}"]`) : null
    const fallback = opener.current.element instanceof HTMLElement && opener.current.element.isConnected ? opener.current.element : null
    // A post that is on neither the calendar nor the list (opened from the "Unscheduled" tray) gives focus back to the tray's button.
    return byPost ?? fallback ?? document.querySelector<HTMLElement>('[data-social-return="tray"]')
  }
  const copying = useRef(false)
  const duplicate = async (post: SocialPost) => {
    if (copying.current) return // a second click while the first copy is being made must not make a second copy
    copying.current = true
    try {
      const copy = (await socialService.duplicate(context, post.id)).data
      notify('Copied as a new draft.', 'success', { label: 'Open the copy', run: () => openPost(copy.id, null, copy) })
      refreshLists()
    } catch (reason) {
      notify(errorSentence(reason, 'The post could not be copied.'), 'error')
    } finally {
      copying.current = false
    }
  }
  const confirmDelete = async () => {
    if (!toDelete) return
    setDeleting(true)
    try {
      await socialService.remove(context, toDelete.id)
      notify('Post deleted.')
      refreshLists()
    } catch (reason) {
      notify(errorSentence(reason, 'The post could not be deleted.'), 'error')
    } finally {
      setDeleting(false)
      setToDelete(null)
    }
  }
  const planFromTray = async (id: number, at: Date): Promise<string | null> => {
    try {
      await socialService.plan(context, id, at.toISOString())
      notify(`Planned for ${formatWhen(at, { zone: true })}.`)
      refreshLists()
      return null
    } catch (reason) {
      return errorSentence(reason, 'The date could not be saved.')
    }
  }

  // ── the first screens ─────────────────────────────────────────────────────────
  if (accounts.denied) return <AccessDenied />
  if (accounts.sessionMissing) return <LoadFailed message="Your ERP session is unavailable. Please sign in again." onRetry={accounts.retry} />
  if (!boot) return accounts.error ? <LoadFailed message={accounts.error} onRetry={accounts.retry} /> : <WorkspaceSkeleton />

  if (composer) {
    return (
      <>
        <Suspense fallback={<ComposerLoading />}>
          <Composer post={composer.post} accounts={boot.accounts} viewer={viewer} limits={boot.limits} context={context} initialPlannedFor={composer.plannedFor} initialConnectorIds={composer.connectorIds}
            onSaved={(saved) => { if (saved === null) returnTo.current = null; refreshLists(); refreshSoonIfQueued(saved) }} onClose={leaveComposer} />
        </Suspense>
        <SocialWorkspaceToast toast={toast} onDismiss={dismissToast} />
      </>
    )
  }

  const available = Array.from(new Set(boot.accounts.map((account) => account.platform)))
  const state = publishingState(boot.accounts)
  const label = periodLabel(view, anchor)
  const filtered = hasAnyFilter(filters, mode.value === 'calendar' ? 'calendar' : 'posts')

  return (
    <div className="space-y-4">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold text-foreground">Social Media Publishing</h1>
          <p className="text-sm text-muted-foreground">Plan posts for your connected accounts, get them approved, and publish them at the right time.</p>
        </div>
        <Button type="button" size="lg" className="shrink-0 max-sm:h-11" onClick={() => newPost()}><Plus className="size-4" />New post</Button>
      </header>

      {state !== 'some_ready' && <NoPublishingGuidance state={state} canDecide={viewer.canDecide} />}

      <SocialAccountStrip
        accounts={boot.accounts}
        selectedIds={filters.connectorIds}
        now={now}
        canDecide={viewer.canDecide}
        onToggle={(id) => changeFilters(toggleAccount(filters, id))}
        onClear={() => changeFilters(clearScope(filters))}
      />

      <SocialWorkspaceToolbar
        mode={mode.value}
        onMode={mode.choose}
        view={view}
        viewChoice={viewChoice.value}
        onViewChoice={viewChoice.choose}
        phone={phone}
        periodLabel={label}
        busy={calendar.loading}
        onStep={(direction) => {
          const next = stepAnchor(view, anchor, direction)
          setAnchor(next)
          setSelectedDay(isSameMonth(next, new Date()) ? startOfDay(new Date()) : startOfMonth(next))
        }}
        onToday={() => { setAnchor(new Date()); setSelectedDay(startOfDay(new Date())) }}
        available={available}
        filters={filters}
        onFilters={changeFilters}
        tray={{
          count: calendar.unplannedCount,
          open: trayOpen,
          onOpenChange: setTrayOpen,
          posts: unscheduled.posts,
          loading: unscheduled.loading,
          error: unscheduled.error,
          now,
          onRetry: () => void unscheduled.retry(),
          onOpenPost: (unscheduledPost) => { setTrayOpen(false); openPost(unscheduledPost.id, null, unscheduledPost) },
          onPlan: planFromTray,
        }}
      />

      {mode.value === 'calendar' ? (
        <div className="space-y-3">
          {calendar.error && calendar.hasLoaded && <RefreshProblem message={calendar.error} onRetry={() => void calendar.retry()} />}
          {calendar.truncated && <TruncatedNotice />}
          {!calendar.hasLoaded ? (
            calendar.error ? <LoadFailed title="The calendar could not be loaded" message={calendar.error} onRetry={() => void calendar.retry()} /> : <CalendarSkeleton />
          ) : phone ? (
            <SocialCalendarCompact anchor={anchor} items={calendar.items} filters={filters} now={now} selectedDay={selectedDay} onSelectDay={setSelectedDay} onOpenPost={openPost} onCreateAt={newPost} />
          ) : (
            <SocialCalendar
              view={view}
              anchor={anchor}
              items={calendar.items}
              viewer={viewer}
              filters={filters}
              now={now}
              movingId={movingId}
              onOpenPost={openPost}
              onCreateAt={newPost}
              onRefuse={(message) => notify(message, 'error')}
              onMove={(request) => void move(request)}
              onDragging={setDragging}
            />
          )}
          {calendar.hasLoaded && calendar.items.length === 0 && !calendar.loading && (
            <p className="text-sm text-muted-foreground">
              {hasScope(filters) || filters.statuses.length > 0 ? 'No posts match these filters in this period.' : `Nothing is planned for ${label} yet. Click a day to start a post.`}
              {filtered && <Button type="button" variant="link" size="sm" onClick={() => changeFilters(clearAll(filters))}>Clear filters</Button>}
            </p>
          )}
          {!phone && calendar.hasLoaded && <SocialCalendarLegend open={legend.value === 'open'} onOpenChange={(open) => legend.choose(open ? 'open' : 'closed')} />}
        </div>
      ) : (
        <SocialPostList
          posts={posts.posts}
          total={posts.total}
          page={posts.page}
          lastPage={posts.lastPage}
          counts={posts.counts}
          hasLoaded={posts.hasLoaded}
          loading={posts.loading}
          error={posts.error}
          filters={filters}
          filtered={filtered}
          viewer={viewer}
          openingId={openingId}
          onFilters={(next) => changeFilters({ ...filters, ...next })}
          onPage={setPage}
          onClearFilters={() => changeFilters(clearAll(filters))}
          onRetry={() => void posts.retry()}
          onNewPost={() => newPost()}
          onOpen={(post, element) => openPost(post.id, element, post)}
          onEdit={(post) => void editFromList(post)}
          onDuplicate={(post) => void duplicate(post)}
          onDelete={setToDelete}
        />
      )}

      <SocialPostDrawer
        postId={openId}
        preview={openPreview}
        context={context}
        viewer={viewer}
        accounts={boot.accounts}
        now={now}
        onClose={() => setOpenId(null)}
        onChanged={(changed) => { refreshLists(); refreshSoonIfQueued(changed) }}
        onEdit={(post) => startComposer({ post, plannedFor: null, connectorIds: [] }, post.id)}
        onDuplicate={(post) => void duplicate(post)}
        onNotify={notify}
        restoreFocus={restoreFocus}
      />

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(next) => { if (!next && !deleting) setToDelete(null) }}
        title="Delete this post?"
        description="It and its history are removed for good."
        confirmLabel="Delete"
        busy={deleting}
        onConfirm={() => void confirmDelete()}
      />
      <SocialWorkspaceToast toast={toast} onDismiss={dismissToast} />
    </div>
  )
}
