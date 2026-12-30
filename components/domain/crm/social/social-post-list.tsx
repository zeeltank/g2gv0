'use client'

/**
 * The Posts view: a tab per status with its count from the server, a search box, a sort, the list, and its pages. The workspace owns the filters and the data; this draws them and
 * reports what the person did.
 */
import { ChevronLeft, ChevronRight, FileText, Search, SearchX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { POSTS_PER_PAGE, type PostSort, type StatusTab, type WorkspaceFilters } from '@/lib/social/workspace-filters'
import type { SocialPost, SocialStatusCounts, SocialViewer } from '@/services/social'
import { STATUS_META, STATUS_ORDER } from './social-platform'
import { SocialListRow } from './social-list-row'

/** One tab per status, "Removed" last. "Publishing" lasts seconds, so its tab appears only while a post is in it (or while it is the chosen one). */
function tabsFor(counts: SocialStatusCounts | null, chosen: StatusTab): { value: StatusTab; label: string }[] {
  return [
    { value: '' as StatusTab, label: 'All' },
    ...STATUS_ORDER
      .filter((status) => status !== 'publishing' || chosen === 'publishing' || (counts?.publishing ?? 0) > 0)
      .map((status) => ({ value: status as StatusTab, label: tabLabel(status) })),
  ]
}

function tabLabel(status: (typeof STATUS_ORDER)[number]): string {
  if (status === 'draft') return 'Drafts'
  return STATUS_META[status].label
}

const SORTS: { value: PostSort; label: string }[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'schedule', label: 'By date' },
]

interface Props {
  posts: readonly SocialPost[]
  total: number
  page: number
  lastPage: number
  counts: SocialStatusCounts | null
  hasLoaded: boolean
  loading: boolean
  error: string
  filters: WorkspaceFilters
  filtered: boolean
  viewer: SocialViewer
  openingId: number | null
  onFilters: (next: Partial<Pick<WorkspaceFilters, 'tab' | 'q' | 'sort'>>) => void
  onPage: (page: number) => void
  onClearFilters: () => void
  onRetry: () => void
  onNewPost: () => void
  onOpen: (post: SocialPost, opener: Element | null) => void
  onEdit: (post: SocialPost) => void
  onDuplicate: (post: SocialPost) => void
  onDelete: (post: SocialPost) => void
}

function Skeletons() {
  return (
    <ul aria-hidden="true" className="divide-y divide-border">
      {Array.from({ length: 6 }, (_, index) => (
        <li key={index} className="flex gap-3 px-4 py-3">
          <Skeleton className="size-16 shrink-0 max-sm:size-14" />
          <div className="flex-1 space-y-2.5 pt-1">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </li>
      ))}
    </ul>
  )
}

export function SocialPostList(props: Props) {
  const { posts, total, page, lastPage, counts, hasLoaded, loading, error, filters, filtered, viewer, openingId } = props
  const first = total === 0 ? 0 : (page - 1) * POSTS_PER_PAGE + 1
  const last = Math.min(total, (page - 1) * POSTS_PER_PAGE + posts.length)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-56 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            value={filters.q}
            onChange={(event) => props.onFilters({ q: event.target.value })}
            placeholder="Search the words of a post"
            aria-label="Search posts"
            className="flex h-9 w-full rounded-lg border border-input bg-transparent pl-9 pr-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-primary/50 focus-visible:ring-4 focus-visible:ring-primary/10 max-sm:h-11"
          />
        </div>
        <div className="w-40 max-sm:w-full">
          <Select size="lg" aria-label="Sort posts" value={filters.sort} onChange={(value) => props.onFilters({ sort: value as PostSort })} options={SORTS} />
        </div>
      </div>

      <div className="-mx-1 overflow-x-auto border-b border-border px-1" role="group" aria-label="Filter by status">
        <div className="flex min-w-max gap-1">
          {tabsFor(counts, filters.tab).map((tab) => {
            // An older server sends no count for Removed: it reads as none.
            const count = counts ? (tab.value === '' ? counts.all : (counts[tab.value] ?? 0)) : null
            const active = filters.tab === tab.value
            return (
              <button
                key={tab.value || 'all'}
                type="button"
                aria-pressed={active}
                onClick={() => props.onFilters({ tab: tab.value })}
                className={cn(
                  '-mb-px inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 max-sm:min-h-11',
                  active ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {tab.label}
                {count !== null && <span className={cn('inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-xs tabular-nums', active ? 'bg-primary/10 text-foreground' : 'bg-muted text-muted-foreground')}>{count}</span>}
              </button>
            )
          })}
        </div>
      </div>

      {error && hasLoaded && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          <span>{error}</span>
          <Button type="button" size="sm" variant="outline" className="max-sm:h-10" onClick={props.onRetry}>Try again</Button>
        </div>
      )}

      {!hasLoaded && error ? (
        <ErrorState title="The posts could not be loaded" description={error} retry={props.onRetry} />
      ) : !hasLoaded ? (
        <div className="rounded-xl border border-border bg-card"><Skeletons /></div>
      ) : posts.length === 0 && !loading ? (
        filtered ? (
          <EmptyState
            icon={<SearchX className="size-8" />}
            title="Nothing matches these filters"
            description="Try a different status, or show every network and account again."
            action={<Button type="button" variant="outline" onClick={props.onClearFilters}>Clear filters</Button>}
          />
        ) : (
          <EmptyState
            icon={<FileText className="size-8" />}
            title="No posts yet"
            description={viewer.canDecide ? 'Write the first post, then schedule it or publish it at once.' : 'Write the first post. An administrator approves it before it goes out.'}
            action={<Button type="button" onClick={props.onNewPost}>New post</Button>}
          />
        )
      ) : (
        <div className={cn('rounded-xl border border-border bg-card transition-opacity duration-150', loading && 'opacity-60')} aria-busy={loading}>
          <ul>
            {posts.map((post) => (
              <SocialListRow
                key={post.id}
                post={post}
                viewer={viewer}
                busy={openingId === post.id}
                onOpen={props.onOpen}
                onEdit={props.onEdit}
                onDuplicate={props.onDuplicate}
                onDelete={props.onDelete}
              />
            ))}
          </ul>
        </div>
      )}

      {hasLoaded && total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <p aria-live="polite">Showing {first}-{last} of {total}</p>
          {lastPage > 1 && (
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="lg" className="max-sm:h-11" disabled={page <= 1 || loading} onClick={() => props.onPage(page - 1)}>
                <ChevronLeft className="size-4" />
                Previous
              </Button>
              <span className="tabular-nums">Page {page} of {lastPage}</span>
              <Button type="button" variant="outline" size="lg" className="max-sm:h-11" disabled={page >= lastPage || loading} onClick={() => props.onPage(page + 1)}>
                Next
                <ChevronRight className="size-4" />
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
