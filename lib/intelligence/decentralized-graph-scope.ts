/**
 * Which GraphSchema family (and, where a family is split between two of the
 * 7 decentralized modules, which labels within it) each Decentralized
 * Knowledge Graph module scopes to.
 *
 * Verified against `GraphSchema::FAMILY_FOR_LABEL` (`hp_erp`
 * `app/Services/Graph/GraphSchema.php`). Two GraphSchema families are each
 * split between two module keys, so family alone isn't precise enough for
 * those four:
 *
 *  - `competency` family -> `lms` claims [Course, Training]; `competency`
 *    claims the rest (JobRole, JobRoleTask, Framework, Competency,
 *    KasbaItem, ProficiencyLevel, Goal).
 *  - `people` family -> `hrms` claims [Person, LeaveRequest]; `task` claims
 *    the rest (Task).
 *
 * The other three (`organization`, `talent`, `crm` -> `sales_crm_gtm`) take
 * their whole family with no `labels` restriction.
 *
 * Typed against `DecentralizedModuleKey` (not restated as a literal union)
 * so an 8th module added to `DECENTRALIZED_MODULES` later fails the build
 * here until its scope is added too — the same "a module gets a scope entry
 * by being a real module, nothing more" rule `GraphModuleBrowser`'s own
 * family map follows on the backend.
 */

import type { DecentralizedModuleKey } from '@/lib/platform/access-links'

export interface DecentralizedGraphScope {
  /** The GraphSchema family this module's graph loads from. */
  family: string
  /** Restrict to these labels within the family; omitted means the whole family. */
  labels?: string[]
}

export const DECENTRALIZED_GRAPH_SCOPE: Record<DecentralizedModuleKey, DecentralizedGraphScope> = {
  organization: { family: 'organization' },
  hrms: { family: 'people', labels: ['Person', 'LeaveRequest'] },
  talent: { family: 'talent' },
  lms: { family: 'competency', labels: ['Course', 'Training'] },
  competency: {
    family: 'competency',
    labels: ['JobRole', 'JobRoleTask', 'Framework', 'Competency', 'KasbaItem', 'ProficiencyLevel', 'Goal'],
  },
  task: { family: 'people', labels: ['Task'] },
  crm: { family: 'sales_crm_gtm' },
}
