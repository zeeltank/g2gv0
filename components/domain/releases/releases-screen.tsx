'use client'

import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Search } from 'lucide-react'

import { PageTabs, TabPanel } from '@/components/shared/scaffolds'
import { Button } from '@/components/ui/button'
import { useRelease, useReleaseForEdit, useReleaseList, useReleaseSummary } from '@/hooks/use-releases'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { isNotFound, isUnavailable, sentenceOf } from '@/lib/releases/errors'
import { railSections, type LineFilter } from '@/lib/releases/group'
import type { SearchResult } from '@/services/releases/types'
import { ReleaseDocs } from './release-docs'
import { ReleaseEditor } from './release-editor'
import { ReleaseNotes } from './release-notes'
import { EmptyReleases, LoadingBlocks, Notice, UnavailableNotice } from './release-parts'
import { ReleaseRail } from './release-rail'
import { ReleaseStrip } from './release-strip'
import { SearchDialog } from './search-dialog'
import { HEIGHT, ICON } from './styles'
import { requestedVersion, useReleaseParams } from './use-release-params'

const ID_PREFIX = 'releases'

type Editing = { mode: 'create' } | { mode: 'edit'; version: string }

const Frame = ({ children }: { children: ReactNode }) => <div data-releases className="mt-6">{children}</div>

/** What the address asked for, cut short: it is shown back to the person, and an address can say anything. */
const shortened = (text: string): string => (text.length > 24 ? `${text.slice(0, 24)}...` : text)

/**
 * Platform Services > Releases: what changed in each version of the product, which modules it touches, and the docs of that version. A rail of versions, a strip that says where the
 * person is, and two tabs: the changes (Release notes) and the writing (Version docs). A platform owner also gets the editor, in place of all that.
 *
 * Everything a person may see is decided by the server: this screen reads, groups and draws what arrives, and has no list of its own that a release could be missing from. The address
 * keeps the version, the tab, the doc and the filters (`use-release-params.ts`), so a link opens the same place and Back works. An address that names a version that is not there, or
 * is not for this person to see, opens the current version and says so in one sentence.
 *
 * `now` is the day the screen counts "this year" from; it is the clock's, and a prop only so a test can fix it.
 */
export function ReleasesScreen({ now }: { now?: Date }) {
  const summary = useReleaseSummary()
  const list = useReleaseList(undefined, summary.isSuccess)
  const { params, tab, setTab, go } = useReleaseParams()
  const [editing, setEditing] = useState<Editing | null>(null)
  const [searching, setSearching] = useState(false)
  const opener = useReturnFocus()
  // When the editor closes, the page it leaves comes back without the button that opened it: the keyboard goes to the heading of the version (or to the sentence of an empty page), once.
  const [returning, setReturning] = useState(false)
  const arrived = useCallback(() => setReturning(false), [])

  const data = summary.data
  const canManage = data?.viewer.can_manage === true
  const rows = list.rows

  // The version shown when the address names none: the current one, or else the first the rail lists (an upcoming one, or for a platform owner a draft).
  const defaultVersion = data?.current?.version ?? railSections(rows)[0]?.rows[0]?.version ?? null
  const requested = requestedVersion(params.asked)
  const detail = useRelease(requested ?? defaultVersion, data !== undefined)
  const notFound = requested !== null && requested !== defaultVersion && isNotFound(detail.error)
  const fallback = useRelease(defaultVersion, notFound)
  const shown = notFound ? fallback : detail
  const shownVersion = notFound ? defaultVersion : (requested ?? defaultVersion)
  const lost = defaultVersion && params.asked !== null && (requested === null || notFound) ? `Version ${shortened(params.asked)} was not found, so ${defaultVersion} is shown` : null

  const editVersion = editing?.mode === 'edit' ? editing.version : null
  const editRead = useReleaseForEdit(editVersion, editVersion !== null)

  const openSearch = useCallback((from?: Element | null) => {
    opener.remember(from)
    setSearching(true)
  }, [opener])

  const searchable = data !== undefined && editing === null

  // Ctrl+K (or Command+K) opens the search from anywhere on the page, and "/" does when nothing is being typed into.
  useEffect(() => {
    if (!searchable) return

    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey) return

      const target = event.target instanceof HTMLElement ? event.target : null
      const typing = target !== null && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      const combo = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k'
      const slash = event.key === '/' && !event.ctrlKey && !event.metaKey && !typing

      if (!combo && !slash) return

      event.preventDefault()
      openSearch(document.activeElement)
    }

    document.addEventListener('keydown', onKey)

    return () => document.removeEventListener('keydown', onKey)
  }, [searchable, openSearch])

  if (summary.isPending) {
    return <Frame><LoadingBlocks rows={5} label="Loading releases" /></Frame>
  }

  // `data` is what the last good read returned. A refresh that fails after a good read keeps it (react-query does), and the screen keeps drawing it: only a screen that never had
  // an answer says it is not available.
  if (!data) {
    return (
      <Frame>
        {isUnavailable(summary.error) ? (
          <UnavailableNotice onRetry={() => void summary.refetch()} />
        ) : (
          <Notice tone="error" message={sentenceOf(summary.error, 'Releases could not be loaded')} action={{ label: 'Try again', onClick: () => void summary.refetch() }} />
        )}
      </Frame>
    )
  }

  const leave = (show: string | null) => {
    setEditing(null)
    setReturning(true)
    if (show) go({ v: show }, 'replace')
  }

  const created = (version: string) => {
    setEditing({ mode: 'edit', version })
    go({ v: version }, 'replace')
  }

  if (editing?.mode === 'create') {
    return (
      <Frame>
        <ReleaseEditor key="new" target={{ mode: 'create' }} knownReleases={rows} onLeave={leave} onCreated={created} onReload={() => undefined} />
      </Frame>
    )
  }

  if (editing?.mode === 'edit') {
    if (editRead.isPending) return <Frame><LoadingBlocks rows={4} label="Loading the release" /></Frame>

    if (!editRead.data) {
      return (
        <Frame>
          <Notice
            tone="error"
            message={isUnavailable(editRead.error) ? 'This release could not be opened for editing' : sentenceOf(editRead.error, 'This release could not be opened for editing')}
            action={{ label: 'Try again', onClick: () => void editRead.refetch() }}
          />
          <Button type="button" variant="ghost" className={`${HEIGHT} mt-3`} onClick={() => leave(null)}>
            Back to the release
          </Button>
        </Frame>
      )
    }

    return (
      <Frame>
        <ReleaseEditor
          key={editRead.data.id}
          target={{ mode: 'edit', release: editRead.data }}
          knownReleases={rows}
          onLeave={leave}
          onCreated={created}
          onReload={() => void editRead.refetch()}
        />
      </Frame>
    )
  }

  if (list.isPending) {
    return <Frame><LoadingBlocks rows={5} label="Loading releases" /></Frame>
  }

  const nothing = rows.length === 0 && !data.current && data.upcoming.length === 0

  if (nothing && list.isError) {
    return <Frame>{isUnavailable(list.error) ? <UnavailableNotice onRetry={() => void list.refetch()} /> : <Notice tone="error" message={sentenceOf(list.error, 'Releases could not be loaded')} action={{ label: 'Try again', onClick: () => void list.refetch() }} />}</Frame>
  }

  if (nothing) {
    return <Frame><EmptyReleases canManage={canManage} onNew={() => setEditing({ mode: 'create' })} takeFocus={returning} onFocused={arrived} /></Frame>
  }

  const filter: LineFilter = { module: params.module, kind: params.kind }
  const release = shown.data

  const pick = (result: SearchResult) => {
    setSearching(false)

    if (result.type === 'doc' && result.slug) go({ v: result.version, tab: 'docs', doc: result.slug, module: null, kind: null })
    else go({ v: result.version, tab: 'notes', module: null, kind: null })
  }

  const searchButton = (
    <Button type="button" variant="outline" className={HEIGHT} aria-keyshortcuts="Control+K Meta+K /" onClick={(event) => openSearch(event.currentTarget)}>
      <Search {...ICON} />
      Search
      <kbd aria-hidden="true" className="ml-1 hidden rounded border border-border bg-muted px-1 font-mono text-xs text-muted-foreground sm:inline">Ctrl K</kbd>
    </Button>
  )

  return (
    <Frame>
      <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <ReleaseRail
          rows={rows}
          selected={shownVersion}
          canManage={canManage}
          onSelect={(version) => go({ v: version })}
          onNew={() => setEditing({ mode: 'create' })}
          loading={list.isPending}
          failed={list.isError}
          onRetry={() => void list.refetch()}
          hasMore={list.hasNextPage}
          loadingMore={list.isFetchingNextPage}
          onMore={() => void list.fetchNextPage()}
          now={now}
        />

        <div className="min-w-0 max-w-[68rem]">
          {lost && <Notice tone="plain" message={lost} className="mb-4" />}

          {shown.isPending && <LoadingBlocks rows={4} label="Loading the release" />}

          {shown.isError && !release && (
            <Notice
              tone="error"
              message={isUnavailable(shown.error) ? 'This version is not available right now' : sentenceOf(shown.error, 'This version could not be loaded')}
              action={{ label: 'Try again', onClick: () => void shown.refetch() }}
            />
          )}

          {release && (
            <>
              <ReleaseStrip release={release} canManage={canManage} onEdit={() => setEditing({ mode: 'edit', version: release.version })} now={now} takeFocus={returning} onFocused={arrived} />

              <div className="mt-6">
                <PageTabs
                  tabs={[
                    { id: 'notes', label: 'Release notes' },
                    { id: 'docs', label: 'Version docs', count: release.docs.length },
                  ]}
                  active={tab}
                  onChange={setTab}
                  label="Release sections"
                  idPrefix={ID_PREFIX}
                />
              </div>

              <div className="mt-4">
                <TabPanel id="notes" active={tab} idPrefix={ID_PREFIX}>
                  <ReleaseNotes
                    release={release}
                    modules={data.modules}
                    filter={filter}
                    onFilter={(patch) => go({ ...(patch.module !== undefined ? { module: patch.module } : {}), ...(patch.kind !== undefined ? { kind: patch.kind } : {}) }, 'replace')}
                    canManage={canManage}
                    trailing={searchButton}
                  />
                </TabPanel>
                <TabPanel id="docs" active={tab} idPrefix={ID_PREFIX}>
                  <ReleaseDocs release={release} slug={params.doc} onPick={(slug) => go({ doc: slug })} trailing={searchButton} />
                </TabPanel>
              </div>
            </>
          )}
        </div>
      </div>

      <SearchDialog open={searching} onOpenChange={setSearching} version={shownVersion} onPick={pick} onCloseAutoFocus={opener.onCloseAutoFocus} />
    </Frame>
  )
}
