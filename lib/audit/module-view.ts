/**
 * The module view of the Audit Log: `/platform-services/audit-log?module=talent&section=recruitment`, the central log asked a narrower question
 * (hp_erp `docs/platform-services/audit-log/module-views/CONTRACT-MODULE-VIEWS.md`).
 *
 * Pure: no React, no network. The screen asks four questions of this file and nothing else:
 *   - what do the URL's `module` and `section` start the filters as?             `initialFiltersFromUrl`
 *   - may this server be trusted to answer that question?                         `resolveModuleView`
 *   - which filters actually go to the server, and which actions does it list?    `effectiveFilters`, `actionsForView`
 *   - what did the server say a module view is?                                   `normaliseScopes`
 *
 * THE ONE RULE THAT CANNOT BE BROKEN. A server that has not been deployed with module views ignores `scope` and answers the whole central list. If the screen sent
 * `scope=talent` to it and showed the answer under a "Talent" chip, a person would read the whole organisation's log as Talent's records. So a module view is
 * trusted only when `facets.scopes` lists its key, and until facets arrive nothing is requested at all. The names of a module and of its sections come only from
 * `facets.scopes`: this file keeps no second copy of them, nor of which audit module belongs to which scope.
 */

import { isDecentralizedModule } from '../platform/access-links'
import type { AuditFacets, AuditFilters, AuditScope } from '../../services/audit/types'
import { EMPTY_FILTERS } from './format'

/** What `useAuditFacets` hands the screen. */
export interface FacetsState {
  facets: AuditFacets | null
  failed: boolean
  loading: boolean
}

export type ModuleView =
  /** No module was asked for: the central log, exactly as before. */
  | { state: 'none' }
  /** A module was asked for and the server has not said yet whether it has module views: nothing is requested. */
  | { state: 'resolving' }
  /** A module was asked for and this server cannot answer it (not deployed yet, or its facets could not be read): the central log, with a line saying so. */
  | { state: 'unavailable'; why: 'not-offered' | 'failed' }
  /** The server lists this module view. */
  | { state: 'ready'; scope: AuditScope }

/** One plain line, shown under the filters of the central log when the module view that was asked for cannot be answered. */
export const UNAVAILABLE_LINE: Record<'not-offered' | 'failed', string> = {
  'not-offered': 'The module view is not available on this server yet. This is the whole log.',
  failed: 'The module view could not be loaded. This is the whole log.',
}

/** A section key as the server writes one: lower-case words joined by underscores. Anything else in the address is not a section. */
const SECTION_KEY = /^[a-z][a-z0-9_]{0,39}$/

/**
 * The filters the screen starts with, from its address. `?module=` is a platform module (the same guard every `?module=` console uses, so an unknown value is the
 * central log, not an error) and `?section=` an audit module key inside it. A section with no module means nothing, so it is dropped.
 */
export function initialFiltersFromUrl(params: { get(name: string): string | null } | null | undefined): AuditFilters {
  const requested = params?.get('module')

  if (!isDecentralizedModule(requested)) return EMPTY_FILTERS

  const section = (params?.get('section') ?? '').trim()

  return { ...EMPTY_FILTERS, scope: requested, section: SECTION_KEY.test(section) ? section : '' }
}

/** What the server offers for the module that was asked for. */
export function resolveModuleView(scope: string, facets: FacetsState): ModuleView {
  if (!scope) return { state: 'none' }

  if (facets.facets) {
    const offered = facets.facets.scopes?.find((candidate) => candidate.key === scope)

    return offered ? { state: 'ready', scope: offered } : { state: 'unavailable', why: 'not-offered' }
  }

  return facets.loading ? { state: 'resolving' } : { state: 'unavailable', why: 'failed' }
}

/** The section to send: the one asked for, only when the server lists it inside this module. A key from an old bookmark that no longer exists means the whole module. */
export function validSection(scope: AuditScope, section: string): string {
  return scope.sections.some((candidate) => candidate.key === section) ? section : ''
}

/**
 * The filters as the screen shows them and, once the view is not `resolving`, as they go to the server. Only a module view the server listed keeps its `scope`; when the
 * server cannot answer it, `scope` and `section` are dropped and the request is the plain central one the person's other filters describe. While `resolving` the
 * filters are left as they are (nothing is requested yet), so a click made in that moment does not lose the module.
 */
export function effectiveFilters(filters: AuditFilters, view: ModuleView): AuditFilters {
  if (view.state === 'ready') return { ...filters, section: validSection(view.scope, filters.section) }
  if (view.state === 'unavailable') return { ...filters, scope: '', section: '' }

  return filters
}

/**
 * The actions the Action list offers. Inside a module view, only those of the module's own sections (or of the one section picked); otherwise those of the module picked
 * in the central list. An action belongs to one audit module, and the server says which.
 */
export function actionsForView(actions: AuditFacets['actions'], filters: Pick<AuditFilters, 'module' | 'section'>, view: ModuleView): AuditFacets['actions'] {
  if (view.state === 'ready') {
    const inside = new Set(view.scope.sections.map((section) => section.key))
    const picked = validSection(view.scope, filters.section)

    return actions.filter((action) => action.module !== null && (picked ? action.module === picked : inside.has(action.module)))
  }

  return actions.filter((action) => !filters.module || action.module === filters.module)
}

/** The empty list of a module view, in the words of the central one. */
export function emptyCopyFor(scope: AuditScope): { title: string; description: string } {
  return { title: `Nothing recorded for ${scope.name} yet`, description: 'Entries appear here as people work in this module, for what your role may read.' }
}

/**
 * `facets.scopes` as the screen holds it. Anything that is not a well-formed module view is left out, so a half-written answer cannot make the screen trust a module it
 * cannot name. `undefined` (no `scopes` at all) is what an old server answers.
 */
export function normaliseScopes(raw: unknown): AuditScope[] | undefined {
  if (!Array.isArray(raw)) return undefined

  const text = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''
  const scopes: AuditScope[] = []

  for (const item of raw) {
    const candidate = (item ?? {}) as { key?: unknown; name?: unknown; sections?: unknown }

    if (!text(candidate.key) || !text(candidate.name) || !Array.isArray(candidate.sections)) continue

    const sections = candidate.sections.flatMap((section) => {
      const entry = (section ?? {}) as { key?: unknown; name?: unknown }

      return text(entry.key) && text(entry.name) ? [{ key: entry.key, name: entry.name }] : []
    })

    scopes.push({ key: candidate.key, name: candidate.name, sections })
  }

  return scopes
}
