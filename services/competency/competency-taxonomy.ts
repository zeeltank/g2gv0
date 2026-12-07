/**
 * The Competency Taxonomy service (FO2, 5 Dec 2026; decisions DEC5 = A and DEC16 = A): a small managed two-level tree - group, then category - that competencies are filed under.
 *
 *   GET    /competency/competency-taxonomy                       the tree with counts, and how many competencies still need a category
 *   GET    /competency/competency-taxonomy/assignments?ids=1,2   where each of those competencies is filed (one page of the library at a time)
 *   GET    /competency/competency-taxonomy/competencies          library-list rows: category_id=none is the "needs a category" queue, category_id=<id> one category's members
 *   POST   /competency/competency-taxonomy/nodes                 {name, parent_id?}   add a group, or a category inside a group
 *   PUT    /competency/competency-taxonomy/nodes/{id}            {name?, parent_id?}  rename, and / or move a category to another group
 *   DELETE /competency/competency-taxonomy/nodes/{id}            remove an EMPTY group or category
 *   POST   /competency/competency-taxonomy/assign                {competency_ids, category_id | null}   file (or, with null, un-file) one or many competencies
 *
 * Filing goes through ITS OWN endpoint, never through the competency's own save: filing a competency classifies it, it does not change what it means, so it does not re-open approval.
 * The old free-text `competency_type` is never written; it stays visible until a category is assigned.
 *
 * The front end must keep working against an older back end and against a database that has not been updated yet: the tree read then answers `available: false` (or the route is missing and the
 * call fails), and the screen shows nothing new.
 */

import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { withLaravelParams } from '@/lib/laravel-context'
import type { CompetencyLibraryItem } from '@/services/competency/library'

const BASE = '/competency/competency-taxonomy'

export interface TaxonomyCategory {
  id: number
  name: string
  /** Competencies (not deleted) filed under it. */
  competencies: number
}

export interface TaxonomyGroup {
  id: number
  name: string
  /** All the competencies filed under its categories. */
  competencies: number
  categories: TaxonomyCategory[]
}

export interface TaxonomyTree {
  /** false while the back end has no taxonomy yet (older back end, or the database update has not run). */
  available: boolean
  groups: TaxonomyGroup[]
  /** Competencies (not deleted, not archived) with no category. null while the taxonomy is not available. */
  needs_category: number | null
  /** The whole that `needs_category` is a part of: the competencies that could be filed. */
  competencies_total: number | null
}

/** Where one competency is filed. */
export interface TaxonomyAssignment {
  competency_id: number
  category_id: number
  category: string
  group_id: number
  group: string
}

/** The place a list row says it is filed in (the competency's id is the row's own). */
export interface TaxonomyFiling {
  category_id: number
  category: string
  group_id: number
  group: string
}

/** A row of the "needs a category" queue: the library list's own row, plus where it is filed (null while it is not). */
export type TaxonomyListRow = CompetencyLibraryItem & { taxonomy: TaxonomyFiling | null }

export interface TaxonomyEnvelope<T> {
  status: boolean | number
  message: string
  data: T
}

export interface TaxonomyListResponse {
  status: boolean | number
  message: string
  available: boolean
  data: TaxonomyListRow[]
  pagination: { total: number; per_page: number; current_page: number; page: number; last_page: number }
}

export interface TaxonomyNode {
  id: number
  name: string
  level: 'group' | 'category'
  parent_id?: number
  changed?: boolean
}

export interface TaxonomyFilingResult {
  /** How many competencies really moved. */
  changed: number
  /** How many were already where they were asked to go. */
  unchanged: number
  /** "Technical › General" - null when they were taken out of their category. */
  category: string | null
}

export interface TaxonomyListParams {
  /** 'none' = the "needs a category" queue; a number = the members of that category. */
  category_id: 'none' | number
  search?: string
  page?: number
  per_page?: number
}

function toStringParams(input: Record<string, string | number | undefined | null>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || value === null) continue
    const text = String(value).trim()
    if (text === '') continue
    out[key] = text
  }
  return out
}

export const competencyTaxonomyService = {
  tree: (context: LaravelContext) =>
    apiClient.get<TaxonomyEnvelope<TaxonomyTree>>(BASE, withLaravelParams(context)),

  assignments: (context: LaravelContext, competencyIds: number[]) =>
    apiClient.get<TaxonomyEnvelope<{ available: boolean; assignments: TaxonomyAssignment[] }>>(
      `${BASE}/assignments`,
      withLaravelParams(context, { ids: competencyIds.join(',') }),
    ),

  competencies: (context: LaravelContext, params: TaxonomyListParams) =>
    apiClient.get<TaxonomyListResponse>(
      `${BASE}/competencies`,
      withLaravelParams(context, toStringParams({ ...params })),
    ),

  createNode: (context: LaravelContext, payload: { name: string; parent_id?: number }) =>
    apiClient.post<TaxonomyEnvelope<TaxonomyNode>>(`${BASE}/nodes`, { ...withLaravelParams(context), ...payload }),

  /** Only the keys present are changed: send `name`, `parent_id`, or both. */
  updateNode: (context: LaravelContext, id: number, payload: { name?: string; parent_id?: number }) =>
    apiClient.put<TaxonomyEnvelope<TaxonomyNode>>(`${BASE}/nodes/${id}`, { ...withLaravelParams(context), ...payload }),

  deleteNode: (context: LaravelContext, id: number) =>
    apiClient.delete<TaxonomyEnvelope<TaxonomyNode>>(`${BASE}/nodes/${id}`, withLaravelParams(context)),

  /** `categoryId` null takes the competencies out of their category (they are in the queue again). The key is always sent: the server refuses a request that does not say where to file. */
  assign: (context: LaravelContext, competencyIds: number[], categoryId: number | null) =>
    apiClient.post<TaxonomyEnvelope<TaxonomyFilingResult>>(`${BASE}/assign`, {
      ...withLaravelParams(context),
      competency_ids: competencyIds,
      category_id: categoryId,
    }),
}
