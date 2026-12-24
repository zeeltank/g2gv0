/**
 * Platform Services > Releases: the client of `/api/platform/releases/*` (CONTRACT.md section 6 of the Releases effort).
 *
 * Identity is the token `platformRequest` sends; nothing here names a person or an organisation, so this file cannot ask for somebody else's view. What a reader may see is decided by the
 * server, and every answer is read through `lib/releases/normalise.ts` once, so a screen draws a field the contract allows to be null without a guard of its own.
 *
 * Errors are `PlatformApiError` with the server's own sentence and status: 401 no token, 404 an unknown or hidden version or doc (and, on the owners' routes, "you are not a platform
 * owner": the server never says 403, so a reader cannot tell a hidden release from one that does not exist), 409 someone else saved first, 422 a refused change with the reason per field.
 */
import { platformRequest, type PlatformPage } from '@/lib/platform/client'
import {
  normaliseDetail,
  normaliseDetailWithDocs,
  normaliseDoc,
  normaliseModules,
  normalisePage,
  normaliseSearch,
  normaliseSummary,
} from '@/lib/releases/normalise'
import type {
  CreateReleaseInput,
  DocPage,
  ModuleOption,
  Release,
  ReleaseDetail,
  ReleaseDetailWithDocs,
  ReleaseListParams,
  ReleaseStatus,
  ReleaseSummary,
  SearchResponse,
  StatusInput,
  UpdateReleaseInput,
} from './types'

const BASE = '/releases'

const at = (version: string) => `${BASE}/${encodeURIComponent(version)}`

/** The current release, what is upcoming, the module filter and whether the viewer may publish. The first thing the screen asks. */
export async function fetchSummary(): Promise<ReleaseSummary> {
  return normaliseSummary(await platformRequest<unknown>(`${BASE}/summary`))
}

/** Releases, one page of up to `per_page` (default 50, at most 100). Readers get upcoming first and then published, newest first. */
export async function fetchReleases(params: ReleaseListParams = {}): Promise<PlatformPage<Release>> {
  return normalisePage(await platformRequest<unknown>(BASE, { status: params.status, page: params.page, per_page: params.per_page }))
}

/** One release with its lines and the list of its docs. 404 when there is no such version or the reader may not see it. */
export async function fetchRelease(version: string): Promise<ReleaseDetail> {
  return normaliseDetail(await platformRequest<unknown>(at(version)))
}

/** The same for a platform owner, with the body of every doc: what the editor works on. */
export async function fetchReleaseForEdit(version: string): Promise<ReleaseDetailWithDocs> {
  return normaliseDetailWithDocs(await platformRequest<unknown>(at(version), { include: 'docs' }))
}

/** One doc of a release, with the docs before and after it. 404 when the reader may not open it. */
export async function fetchDoc(version: string, slug: string): Promise<DocPage> {
  return normaliseDoc(await platformRequest<unknown>(`${at(version)}/docs/${encodeURIComponent(slug)}`))
}

/** Lines and docs that match `query` (2 to 80 characters), in the releases and modules the reader may see. `version` narrows it to one release. */
export async function searchReleases(query: string, version?: string): Promise<SearchResponse> {
  return normaliseSearch(await platformRequest<unknown>(`${BASE}/search`, { q: query, version }))
}

/** The modules a change or a doc can be filed under. Platform owners only (404 for anyone else). */
export async function fetchModules(): Promise<ModuleOption[]> {
  return normaliseModules(await platformRequest<unknown>(`${BASE}/modules`))
}

/** A new release, as a draft. `copy_docs_from` copies the docs, not the changes, of that version. */
export async function createRelease(input: CreateReleaseInput): Promise<ReleaseDetail> {
  return normaliseDetail(await platformRequest<unknown>(BASE, undefined, { method: 'POST', body: input }))
}

/** Saves the details, and the changes and docs when they are in `input`. A `rev` that is no longer the server's answers 409. */
export async function updateRelease(id: number, input: UpdateReleaseInput): Promise<ReleaseDetailWithDocs> {
  return normaliseDetailWithDocs(await platformRequest<unknown>(`${BASE}/${id}`, undefined, { method: 'PUT', body: input }))
}

/**
 * Moves a release to another status. `reason` is for withdrawing. `rev` is the revision the caller holds: sent when given, and a different one on the server answers 409 and changes
 * nothing. Left out, the server does not check (the way it behaved before the check existed).
 */
export async function changeStatus(id: number, to: ReleaseStatus, reason?: string, rev?: number): Promise<ReleaseDetail> {
  const trimmed = reason?.trim()
  const body: StatusInput = { to, ...(trimmed ? { reason: trimmed } : {}), ...(typeof rev === 'number' ? { rev } : {}) }

  return normaliseDetail(await platformRequest<unknown>(`${BASE}/${id}/status`, undefined, { method: 'POST', body }))
}

/** Deletes a draft, with its changes and docs. Anything that is not a draft answers 422. */
export async function deleteRelease(id: number): Promise<void> {
  await platformRequest<unknown>(`${BASE}/${id}`, undefined, { method: 'DELETE' })
}
