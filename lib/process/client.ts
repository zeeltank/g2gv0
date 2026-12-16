/**
 * The Process builder's API client: `/api/platform/process-builder` (CONTRACT section 5).
 *
 * Everything goes through the Platform Services transport (`platformRequest`: the bearer token, the `{success, message, data, errors}` envelope, a thrown `PlatformApiError` with
 * the server's sentence). Each call reads its answer with `read.ts`, so a screen never sees a half-formed payload. The tenant comes from the token, never from anything here.
 */

import { platformRequest } from '@/lib/platform/client'
import {
  readCatalog, readDetail, readGroup, readPage, readPreview, readPublish, readQueueItem, readRun, readRunSummary, readSaveResult, readSummary, readVersion,
} from './read'
import type { EdgePayload, StepPayload } from './steps'
import type {
  Catalog, CatalogGroup, CompleteStepInput, CreateProcessInput, ImportPreview, Page, ProcessDetail, ProcessQuery, ProcessSummary, PublishResult, QueueItem, Run, RunStatus,
  RunSummary, SaveResult, StartRunInput, StartPolicy, VersionRow,
} from './types'

const BASE = '/process-builder'

function call(path: string, params?: Record<string, string | number | undefined>, init?: { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; body?: unknown }): Promise<unknown> {
  return platformRequest<unknown>(`${BASE}${path}`, params, init)
}

const id = (value: number | string) => encodeURIComponent(String(value))

/* ── the catalogue and the lists ──────────────────────────────────────────── */

export const fetchCatalog = (): Promise<Catalog> => call('/catalog').then(readCatalog)

/** The list's query as the address the server reads. Empty values are left out; the server filters and pages. */
export function processParams(query: ProcessQuery): Record<string, string | number | undefined> {
  return {
    scope: query.scope,
    module: query.module,
    submodule: query.submodule,
    department: query.department,
    group: query.group,
    status: query.status,
    q: query.q?.trim() || undefined,
    templates: query.templates ? 1 : undefined,
    page: query.page && query.page > 1 ? query.page : undefined,
    limit: query.limit,
  }
}

export function fetchProcesses(query: ProcessQuery = {}): Promise<Page<ProcessSummary>> {
  return call('/processes', processParams(query)).then((raw) => readPage(raw, readSummary))
}

/* ── one process ──────────────────────────────────────────────────────────── */

export const fetchProcess = (processId: number): Promise<ProcessDetail> => call(`/processes/${id(processId)}`).then(readDetail)

export const createProcess = (input: CreateProcessInput): Promise<ProcessDetail> => call('/processes', undefined, { method: 'POST', body: input }).then(readDetail)

export function previewImport(sourceText: string, scope: { scope_type?: string; department_id?: number } = {}): Promise<ImportPreview> {
  return call('/import-preview', undefined, { method: 'POST', body: { source_text: sourceText, ...scope } }).then(readPreview)
}

/** Replaces the steps and edges in one go. `etag` is the version of the process the editor loaded: if somebody saved since, the server answers 409. */
export function saveGraph(processId: number, graph: { steps: StepPayload[]; edges: EdgePayload[] }, etag: string): Promise<SaveResult> {
  return call(`/processes/${id(processId)}/graph`, undefined, { method: 'PUT', body: { ...graph, etag } }).then(readSaveResult)
}

export interface DetailsPatch {
  name?: string
  description?: string | null
  group_key?: string | null
  start_policy?: StartPolicy
}

export function saveDetails(processId: number, patch: DetailsPatch, etag: string): Promise<SaveResult> {
  return call(`/processes/${id(processId)}`, undefined, { method: 'PUT', body: { ...patch, etag } }).then(readSaveResult)
}

export const publishProcess = (processId: number): Promise<PublishResult> => call(`/processes/${id(processId)}/publish`, undefined, { method: 'POST', body: {} }).then(readPublish)

export async function fetchVersions(processId: number): Promise<VersionRow[]> {
  const raw = (await call(`/processes/${id(processId)}/versions`)) as { versions?: unknown[]; rows?: unknown[] } | unknown[] | null
  const list = Array.isArray(raw) ? raw : (raw?.versions ?? raw?.rows ?? [])

  return list.map(readVersion).sort((a, b) => b.version - a.version)
}

export const restoreVersion = (processId: number, version: number): Promise<unknown> => call(`/processes/${id(processId)}/versions/${id(version)}/restore`, undefined, { method: 'POST', body: {} })

export const duplicateProcess = (processId: number): Promise<ProcessDetail> => call(`/processes/${id(processId)}/duplicate`, undefined, { method: 'POST', body: {} }).then(readDetail)

export async function deleteProcess(processId: number): Promise<{ archived: boolean }> {
  const raw = (await call(`/processes/${id(processId)}`, undefined, { method: 'DELETE' })) as { archived?: unknown } | null

  return { archived: raw?.archived === true }
}

export const createGroup = (input: { label: string; module_key?: string }): Promise<CatalogGroup> => call('/groups', undefined, { method: 'POST', body: input }).then(readGroup)

/* ── runs ─────────────────────────────────────────────────────────────────── */

export interface RunQuery {
  process_id?: number
  status?: RunStatus
  mine?: boolean
  page?: number
  limit?: number
}

export function fetchRuns(query: RunQuery = {}): Promise<Page<RunSummary>> {
  return call('/runs', { process_id: query.process_id, status: query.status, mine: query.mine ? 1 : undefined, page: query.page && query.page > 1 ? query.page : undefined, limit: query.limit }).then((raw) => readPage(raw, readRunSummary))
}

export const fetchRun = (runId: number): Promise<Run> => call(`/runs/${id(runId)}`).then(readRun)

export async function fetchQueue(): Promise<QueueItem[]> {
  const raw = (await call('/queue')) as { rows?: unknown[]; items?: unknown[] } | unknown[] | null
  const list = Array.isArray(raw) ? raw : (raw?.rows ?? raw?.items ?? [])

  return list.map(readQueueItem)
}

/** Starts a run and answers with its id. The same `idempotency_key` twice answers with the first run, so a double click starts one. */
export async function startRun(processId: number, input: StartRunInput): Promise<number> {
  const body: Record<string, unknown> = { idempotency_key: input.idempotency_key }
  if (input.subject_label?.trim()) body.subject_label = input.subject_label.trim()
  if (input.name?.trim()) body.name = input.name.trim()

  const raw = (await call(`/processes/${id(processId)}/runs`, undefined, { method: 'POST', body })) as { id?: unknown; run_id?: unknown; run?: { id?: unknown } } | null

  return Number(raw?.id ?? raw?.run_id ?? raw?.run?.id ?? 0)
}

function stepCall(runId: number, node: string, action: 'complete' | 'claim' | 'skip' | 'reassign', body: Record<string, unknown>): Promise<unknown> {
  return call(`/runs/${id(runId)}/steps/${id(node)}/${action}`, undefined, { method: 'POST', body })
}

export const completeStep = (runId: number, node: string, input: CompleteStepInput = {}): Promise<unknown> => stepCall(runId, node, 'complete', clean(input))
export const claimStep = (runId: number, node: string): Promise<unknown> => stepCall(runId, node, 'claim', {})
export const skipStep = (runId: number, node: string, reason?: string): Promise<unknown> => stepCall(runId, node, 'skip', clean({ reason }))
export const reassignStep = (runId: number, node: string, userId: number, reason?: string): Promise<unknown> => stepCall(runId, node, 'reassign', { user_id: userId, ...clean({ reason }) })
export const cancelRun = (runId: number, reason?: string): Promise<unknown> => call(`/runs/${id(runId)}/cancel`, undefined, { method: 'POST', body: clean({ reason }) })

/** A body without the fields a person left empty. */
function clean(fields: object): Record<string, string> {
  const out: Record<string, string> = {}

  for (const [key, value] of Object.entries(fields as Record<string, unknown>)) {
    if (typeof value === 'string' && value.trim() !== '') out[key] = value.trim()
  }

  return out
}
