'use client'

import { useCallback, useMemo } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

import { useUrlTab } from '@/components/shared/scaffolds'
import { isLineKind } from '@/lib/releases/group'
import { isValidVersion } from '@/lib/releases/version'
import type { LineKind } from '@/services/releases/types'

export type ReleaseTab = 'notes' | 'docs'

/** A module-level constant: `useUrlTab` takes it as a dependency. The first id is the default tab. */
export const TAB_IDS: readonly string[] = ['notes', 'docs']

export interface ReleaseParams {
  /** The version asked for in the address, exactly as written (it may not be a version at all). */
  asked: string | null
  doc: string | null
  module: string | null
  kind: LineKind | null
}

/** What `go` changes. A key left out keeps its value; null removes it from the address. */
export interface ParamPatch {
  v?: string | null
  doc?: string | null
  module?: string | null
  kind?: LineKind | null
  tab?: ReleaseTab
}

const NAMES = { v: 'v', doc: 'doc', module: 'module', kind: 'kind' } as const

/**
 * The state of the Releases screen, kept in the address so that a link opens the same place and the Back button works:
 * `?v=<version>&tab=notes|docs&doc=<slug>&module=<link>&kind=<kind>`.
 *
 * `tab` is the scaffold's own `useUrlTab`; the rest is read here. Everything is written together by `go`, so a search result that names a version, a tab and a doc changes them in one
 * step. A kind the screen has no word for is read as none. Needs a Suspense boundary above it, like any component that calls `useSearchParams`.
 */
export function useReleaseParams() {
  const router = useRouter()
  const pathname = usePathname()
  const search = useSearchParams()
  const [tab, setTab] = useUrlTab(TAB_IDS)

  const params = useMemo<ReleaseParams>(() => {
    const kind = search.get(NAMES.kind)

    return { asked: search.get(NAMES.v), doc: search.get(NAMES.doc), module: search.get(NAMES.module), kind: isLineKind(kind) ? kind : null }
  }, [search])

  const go = useCallback((patch: ParamPatch, how: 'push' | 'replace' = 'push') => {
    const next = new URLSearchParams(search.toString())

    for (const name of ['v', 'doc', 'module', 'kind'] as const) {
      const value = patch[name]

      if (value === undefined) continue
      if (value === null || value === '') next.delete(NAMES[name])
      else next.set(NAMES[name], value)
    }

    if (patch.tab !== undefined) {
      if (patch.tab === 'notes') next.delete('tab')
      else next.set('tab', patch.tab)
    }

    const query = next.toString()

    router[how](query ? `${pathname}?${query}` : pathname, { scroll: false })
  }, [search, router, pathname])

  return { params, tab: (tab === 'docs' ? 'docs' : 'notes') as ReleaseTab, setTab, go }
}

/** The version in the address when it is written like a version, otherwise null (the screen then says it was not found and shows the current one). */
export const requestedVersion = (asked: string | null): string | null => (asked !== null && isValidVersion(asked) ? asked : null)
