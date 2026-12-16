/**
 * Where a process belongs, as the screens need it: the tree of places, the filter a place stands for, the label a row shows, and the fields a new process is made with.
 *
 * The places come from the server's catalogue (the menu tables, CONTRACT section 5.1), never from a list in this file. What this file does hold is the one mapping the old
 * module tabs still use: they pin a screen with a short key (`?module=hrms`), while the catalogue names a module by the path of its menu row (`hrit-solutions`).
 */

import { MODULE_LABEL, MODULE_LANDING_HREF, isDecentralizedModule } from '@/lib/platform/access-links'
import type { Catalog, CatalogGroup, CatalogModule, CatalogTemplate, ProcessQuery, ProcessSummary, ScopeType } from './types'

/* ── the old short key, and the path the catalogue uses ───────────────────── */

/** `hrms` -> `hrit-solutions`: the part of the module's landing address after `/module/`. Null for a key the module tabs do not know. */
export function moduleSlugForKey(key: string | null | undefined): string | null {
  if (!isDecentralizedModule(key)) return null

  return /^\/module\/([^/?#]+)/.exec(MODULE_LANDING_HREF[key])?.[1] ?? null
}

export interface ModulePin {
  /** What the API is given: the short key as the tab wrote it (the server accepts a key or a path). */
  key: string
  /** The path the catalogue names the module by (`hrit-solutions`), whether or not the catalogue lists it: templates and groups are matched on it. */
  slug: string
  /** What the screen calls it. */
  label: string
  /** The catalogue's module, when the person's catalogue has it. */
  module: CatalogModule | null
}

/** The module a `?module=` pin names, found in the catalogue by its path or its short key. A pin the catalogue does not have still gets a label. */
export function resolvePin(catalog: Catalog | null, pin: string | null | undefined): ModulePin | null {
  if (!pin) return null
  const slug = moduleSlugForKey(pin)
  const found = catalog?.modules.find((candidate) => candidate.key === pin || (slug !== null && candidate.key === slug)) ?? null
  const label = found?.label ?? (isDecentralizedModule(pin) ? MODULE_LABEL[pin] : pin)

  return { key: pin, slug: found?.key ?? slug ?? pin, label, module: found }
}

/* ── the filter a place stands for ────────────────────────────────────────── */

export type WhereFilter =
  | { kind: 'all' }
  | { kind: 'organization' }
  | { kind: 'module'; key: string }
  | { kind: 'submodule'; key: string }
  | { kind: 'department'; id: number }

export const ALL_PLACES: WhereFilter = { kind: 'all' }

/** The short text a filter is kept as in the address (`m:hrit-solutions`, `s:crm/support`, `d:12`). */
export function whereValue(filter: WhereFilter): string {
  switch (filter.kind) {
    case 'organization':
      return 'org'
    case 'module':
      return `m:${filter.key}`
    case 'submodule':
      return `s:${filter.key}`
    case 'department':
      return `d:${filter.id}`
    default:
      return 'all'
  }
}

export function parseWhere(value: string | null | undefined): WhereFilter {
  if (!value || value === 'all') return ALL_PLACES
  if (value === 'org') return { kind: 'organization' }
  if (value.startsWith('m:') && value.length > 2) return { kind: 'module', key: value.slice(2) }
  if (value.startsWith('s:') && value.length > 2) return { kind: 'submodule', key: value.slice(2) }
  const id = value.startsWith('d:') ? Number(value.slice(2)) : NaN

  return Number.isInteger(id) && id > 0 ? { kind: 'department', id } : ALL_PLACES
}

/** The query parameters a place asks the list for. A sub-module also names its module, so the server never has to guess which one it is under. */
export function whereQuery(filter: WhereFilter, catalog: Catalog | null): Pick<ProcessQuery, 'scope' | 'module' | 'submodule' | 'department'> {
  switch (filter.kind) {
    case 'organization':
      return { scope: 'organization' }
    case 'module':
      return { scope: 'module', module: filter.key }
    case 'submodule': {
      const parent = catalog?.modules.find((module) => module.submodules.some((sub) => sub.key === filter.key))

      return { scope: 'module', ...(parent ? { module: parent.key } : {}), submodule: filter.key }
    }
    case 'department':
      return { scope: 'department', department: filter.id }
    default:
      return {}
  }
}

/* ── the tree of places ───────────────────────────────────────────────────── */

export interface WhereNode {
  value: string
  label: string
  count: number | null
  kind: 'all' | 'organization' | 'module' | 'submodule' | 'department'
  /** The value of the module a sub-module is under. */
  parent: string | null
}

export interface WhereSection {
  heading: string | null
  nodes: WhereNode[]
}

/** The places a person can look at, in the order the column shows them. With a pin, only that module and its sub-modules. */
export function whereSections(catalog: Catalog, pin: ModulePin | null = null): WhereSection[] {
  const moduleNodes = (modules: CatalogModule[]): WhereNode[] =>
    modules.flatMap((module) => [
      { value: `m:${module.key}`, label: module.label, count: module.process_count, kind: 'module' as const, parent: null },
      ...module.submodules.map((sub) => ({ value: `s:${sub.key}`, label: sub.label, count: sub.process_count, kind: 'submodule' as const, parent: `m:${module.key}` })),
    ])

  if (pin) {
    const pinned = pin.module
    const nodes: WhereNode[] = pinned
      ? [
          { value: `m:${pinned.key}`, label: `All of ${pinned.label}`, count: pinned.process_count, kind: 'module', parent: null },
          ...pinned.submodules.map((sub) => ({ value: `s:${sub.key}`, label: sub.label, count: sub.process_count, kind: 'submodule' as const, parent: `m:${pinned.key}` })),
        ]
      : []

    return nodes.length > 0 ? [{ heading: null, nodes }] : []
  }

  const sections: WhereSection[] = [
    {
      heading: null,
      nodes: [
        { value: 'all', label: 'All processes', count: null, kind: 'all', parent: null },
        { value: 'org', label: 'Whole organisation', count: catalog.organization_process_count, kind: 'organization', parent: null },
      ],
    },
  ]

  if (catalog.modules.length > 0) sections.push({ heading: 'Modules', nodes: moduleNodes(catalog.modules) })

  if (catalog.departments.length > 0) {
    sections.push({
      heading: 'Departments',
      nodes: catalog.departments.map((department) => ({ value: `d:${department.id}`, label: department.name, count: department.process_count, kind: 'department' as const, parent: null })),
    })
  }

  return sections
}

type Placed = Pick<ProcessSummary, 'scope_type' | 'module_key' | 'module_label' | 'submodule_label' | 'department_name'>

/** Where a process belongs, as one phrase for a row. */
export function whereLabel(process: Placed): string {
  if (process.scope_type === 'organization') return 'Whole organisation'
  if (process.scope_type === 'department') return process.department_name ? `Department: ${process.department_name}` : 'A department'

  const moduleName = process.module_label ?? process.module_key ?? 'A module'

  return process.submodule_label ? `${moduleName} › ${process.submodule_label}` : moduleName
}

/** Where a process belongs, as a phrase that stands on its own under the name: "In HRMS › Recruitment", "In the whole organisation", "In the department Finance". */
export function placeWords(process: Placed): string {
  if (process.scope_type === 'organization') return 'In the whole organisation'
  if (process.scope_type === 'department') return process.department_name ? `In the department ${process.department_name}` : 'In a department'
  // `whereLabel` would say "A module" here, which does not follow "In".
  if (!process.module_label && !process.module_key) return 'In a module'

  return `In ${whereLabel(process)}`
}

/* ── what a new process is made with ──────────────────────────────────────── */

export interface WhereChoice {
  kind: ScopeType
  moduleKey: string
  submoduleKey: string
  departmentId: number | null
}

export function emptyChoice(): WhereChoice {
  return { kind: 'organization', moduleKey: '', submoduleKey: '', departmentId: null }
}

/** Starts the choice where the person already is: the place they are looking at, or the one they are locked to. */
export function choiceFromFilter(filter: WhereFilter, catalog: Catalog | null, pin: ModulePin | null = null, departmentId: number | null = null): WhereChoice {
  if (departmentId) return { kind: 'department', moduleKey: '', submoduleKey: '', departmentId }
  if (pin) {
    const sub = filter.kind === 'submodule' ? filter.key : ''

    return { kind: 'module', moduleKey: pin.slug, submoduleKey: sub, departmentId: null }
  }

  switch (filter.kind) {
    case 'module':
      return { kind: 'module', moduleKey: filter.key, submoduleKey: '', departmentId: null }
    case 'submodule': {
      const parent = catalog?.modules.find((module) => module.submodules.some((sub) => sub.key === filter.key))

      return { kind: 'module', moduleKey: parent?.key ?? '', submoduleKey: filter.key, departmentId: null }
    }
    case 'department':
      return { kind: 'department', moduleKey: '', submoduleKey: '', departmentId: filter.id }
    default:
      return emptyChoice()
  }
}

export function choiceIsComplete(choice: WhereChoice): boolean {
  if (choice.kind === 'module') return choice.moduleKey !== ''
  if (choice.kind === 'department') return choice.departmentId !== null

  return true
}

/** The choice as a phrase: "the whole organisation", "HRMS › Recruitment", "People operations". */
export function choiceWords(choice: WhereChoice, catalog: Catalog | null): string {
  if (choice.kind === 'department') return catalog?.departments.find((department) => department.id === choice.departmentId)?.name ?? ''
  if (choice.kind === 'organization') return 'the whole organisation'
  const chosen = catalog?.modules.find((candidate) => candidate.key === choice.moduleKey)
  if (!chosen) return ''
  const part = chosen.submodules.find((sub) => sub.key === choice.submoduleKey)

  return part ? `${chosen.label} › ${part.label}` : chosen.label
}

/** The scope fields `POST /processes` takes, for a complete choice. */
export function scopeFields(choice: WhereChoice): { scope_type: ScopeType; module_key?: string; submodule_key?: string; department_id?: number } {
  if (choice.kind === 'module') {
    return { scope_type: 'module', module_key: choice.moduleKey, ...(choice.submoduleKey ? { submodule_key: choice.submoduleKey } : {}) }
  }
  if (choice.kind === 'department' && choice.departmentId !== null) return { scope_type: 'department', department_id: choice.departmentId }

  return { scope_type: 'organization' }
}

/* ── groups and templates ─────────────────────────────────────────────────── */

/** The groups a process in this place may be filed under: the standard ones, plus a custom group that is for everywhere or for this module. */
export function groupsFor(catalog: Catalog, moduleKey: string): CatalogGroup[] {
  return catalog.groups.filter((group) => group.module_key === null || (moduleKey !== '' && group.module_key === moduleKey))
}

export function groupLabel(catalog: Catalog | null, key: string | null | undefined): string {
  if (!key) return ''

  return catalog?.groups.find((group) => group.key === key)?.label ?? key
}

function moduleMatches(templateModule: string | null, moduleKey: string): boolean {
  if (templateModule === null || moduleKey === '') return true
  if (templateModule === moduleKey) return true
  const slug = moduleSlugForKey(templateModule)

  return slug !== null && slug === moduleKey
}

/** The templates that fit a place: those for everywhere and those for this module, the ones in the chosen group first. */
export function templatesFor(catalog: Catalog, moduleKey: string, groupKey = ''): CatalogTemplate[] {
  const fits = catalog.templates.filter((template) => moduleMatches(template.module_key, moduleKey))

  return [...fits].sort((a, b) => Number(b.group_key === groupKey && groupKey !== '') - Number(a.group_key === groupKey && groupKey !== ''))
}

/** Up to three templates for the empty screen: those that fit the module in view, or the first three of any module. */
export function starterTemplates(catalog: Catalog, moduleKey = '', count = 3): CatalogTemplate[] {
  const fitting = catalog.templates.filter((template) => template.module_key !== null && moduleKey !== '' && moduleMatches(template.module_key, moduleKey))
  const general = catalog.templates.filter((template) => template.module_key === null)
  const rest = catalog.templates.filter((template) => !fitting.includes(template) && !general.includes(template))

  return [...fitting, ...general, ...(moduleKey === '' ? rest : [])].slice(0, count)
}
