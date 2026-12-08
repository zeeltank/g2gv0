/**
 * What a job role (or a task) needs, by Knowledge, Ability, Skill, Behaviour, Attitude (FO6, 5 Dec 2026; owner point 7, decision DEC2: competencies stay what is rated and
 * this breakdown is DERIVED from them). Read only.
 *
 *   GET /competency/role-needs?jobrole_id=       a job role of this organisation (the id the Role Requirements panel holds)
 *   GET /competency/task-needs?jobrole_task_id=  a task of the shared catalogue (the id the Task Competencies panel holds)
 *
 * Both are gated like the reads of what a role requires: any signed-in person of the organisation, the organisation taken from the login. Another organisation's role id
 * answers 404 ("Job role not found."). The rules - which competencies count, what "the same item" means, why a task has no level - are written in the server's
 * App\Services\Competency\RoleNeeds.
 *
 * The front end must keep working against an older backend: if these routes do not exist yet the call fails and the panel shows its plain "could not load" line, nothing else.
 */

import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { withLaravelParams } from '@/lib/laravel-context'

/** The five kinds, in the owner's order, with his words. The keys are the values the server groups by. */
export type NeedsKind = 'knowledge' | 'ability' | 'skill' | 'behaviour' | 'attitude'

export const NEEDS_KINDS: ReadonlyArray<{ kind: NeedsKind; label: string }> = [
  { kind: 'knowledge', label: 'Knowledge' },
  { kind: 'ability', label: 'Ability' },
  { kind: 'skill', label: 'Skill' },
  { kind: 'behaviour', label: 'Behaviour' },
  { kind: 'attitude', label: 'Attitude' },
]

/** One competency an item belongs to, with the level the ROLE requires of that competency (null for a task, or for a requirement that has no level). */
export interface NeedsItemCompetency {
  competency_id: number
  competency_name: string
  required_level: number | null
  /** null for a task: "mandatory" is a property of a role's requirement */
  is_mandatory: boolean | null
}

/** One item, once: an item shared by several competencies lists every one of them. */
export interface NeedsItem {
  /** Unique within the answer, safe as a React key. */
  key: string
  /** The library row, or null when the item is held by its own wording. */
  item_id: number | null
  /** The library's current title, else the stored wording; null when neither exists (see name_missing). */
  name: string | null
  name_missing: boolean
  competencies: NeedsItemCompetency[]
}

export interface NeedsGroup {
  kind: NeedsKind
  label: string
  items: NeedsItem[]
}

/** A competency counted in the breakdown (the same rows the requirements table / the task's list shows). */
export interface NeedsRequirement {
  competency_id: number
  competency_name: string
  competency_code: string | null
  required_level: number | null
  is_mandatory: boolean | null
  /** How many items this competency contributes. 0 = the competency has no Knowledge, Ability, Skill, Behaviour or Attitude recorded. */
  item_count: number
}

export interface Needs {
  scope: 'role' | 'task'
  /** The role (context = its department) or the task (context = the catalogue role it belongs to). */
  subject: { id: number; name: string | null; context: string | null }
  /** 'empty' = nothing is required of this role / mapped to this task in this organisation: a real answer, not a blank success. */
  state: 'ready' | 'empty'
  /** false for a task: it carries no level of its own, the role sets the level. */
  levels: boolean
  requirements: NeedsRequirement[]
  /** Requirement rows that name a competency this organisation does not have (so they could not be counted). */
  not_counted: number
  /** Always the five kinds in the owner's order; an empty kind has an empty `items`. */
  groups: NeedsGroup[]
  counts: {
    competencies: number
    items: number
    /** Items that belong to more than one competency. */
    shared_items: number
    by_kind: Record<NeedsKind, number>
  }
}

export interface NeedsResponse {
  status: number
  data: Needs
}

export const roleNeedsService = {
  /** GET /competency/role-needs - what one job role needs, by kind. */
  forRole: (context: LaravelContext, jobroleId: number) =>
    apiClient.get<NeedsResponse>('/competency/role-needs', withLaravelParams(context, { jobrole_id: String(jobroleId) })),

  /** GET /competency/task-needs - what one catalogue task needs, by kind (no level: a task has none). */
  forTask: (context: LaravelContext, jobroleTaskId: number) =>
    apiClient.get<NeedsResponse>('/competency/task-needs', withLaravelParams(context, { jobrole_task_id: String(jobroleTaskId) })),
}
