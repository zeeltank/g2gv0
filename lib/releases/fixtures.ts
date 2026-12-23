/**
 * Typed fixtures for the Releases tests: answers in the shapes of CONTRACT.md section 6, built with the same types the screen reads them with, so a fixture that stops matching the
 * contract stops compiling. Imported only by tests.
 */
import { emptyCounts } from './group'
import type {
  DocIndex,
  DocPage,
  DocWithBody,
  KindCounts,
  LineKind,
  Release,
  ReleaseDetail,
  ReleaseDetailWithDocs,
  ReleaseLine,
  ReleaseSummary,
} from '@/services/releases/types'

export const counts = (over: Partial<KindCounts> = {}): KindCounts => ({ ...emptyCounts(), ...over })

/** One row of the list. */
export const release = (version: string, over: Partial<Release> = {}): Release => ({
  id: Number(version.replace(/\./g, '')) || 1,
  version,
  title: `Release ${version}`,
  summary: null,
  status: 'published',
  release_date: '2026-12-23',
  published_at: '2026-12-23T06:00:00Z',
  revised_at: null,
  is_current: false,
  counts: counts(),
  admin_actions: 0,
  docs: 0,
  ...over,
})

let lineIds = 0

export const line = (kind: LineKind, title: string, over: Partial<ReleaseLine> = {}): ReleaseLine => ({
  id: (lineIds += 1),
  kind,
  module_link: null,
  module_label: null,
  title,
  detail: null,
  admin_action: null,
  refs: null,
  sort_order: lineIds,
  ...over,
})

export const docIndex = (slug: string, title: string, over: Partial<DocIndex> = {}): DocIndex => ({
  id: slug.length * 7 + title.length,
  slug,
  title,
  module_link: null,
  module_label: null,
  sort_order: 1,
  ...over,
})

/** A release with its lines and docs. `counts` and the number of lines agree unless a test says otherwise. */
export function detail(version: string, items: ReleaseLine[] = [], docs: DocIndex[] = [], over: Partial<ReleaseDetail> = {}): ReleaseDetail {
  const tally = counts()

  for (const item of items) tally[item.kind] += 1

  return {
    ...release(version, { counts: tally, admin_actions: items.filter((item) => item.admin_action).length }),
    rev: null,
    withdrawn_at: null,
    withdraw_reason: null,
    items,
    docs,
    ...over,
  }
}

/** What a platform owner reads for the editor: `rev` and the body of every doc. */
export function detailForEdit(version: string, items: ReleaseLine[] = [], docs: DocWithBody[] = [], over: Partial<ReleaseDetailWithDocs> = {}): ReleaseDetailWithDocs {
  return { ...detail(version, items, [], { rev: 3 }), docs, ...over } as ReleaseDetailWithDocs
}

export const docPage = (version: string, slug: string, title: string, body: string, over: Partial<DocPage> = {}): DocPage => ({
  ...docIndex(slug, title),
  body,
  version,
  prev: null,
  next: null,
  ...over,
})

export const summary = (over: Partial<ReleaseSummary> = {}): ReleaseSummary => ({
  viewer: { can_manage: false },
  current: null,
  upcoming: [],
  total_published: 0,
  modules: [],
  ...over,
})

/** The module links the product has (level-1 menu rows) for the fixtures that need a few. */
export const MODULE = {
  hrms: { link: '/module/hrit-solutions', label: 'HRMS' },
  tasks: { link: '/module/task-management', label: 'Task management' },
  crm: { link: '/module/crm', label: 'Sales and marketing' },
  platform: { link: '/platform-services', label: 'Platform services' },
} as const
