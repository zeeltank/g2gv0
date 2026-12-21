/**
 * Master setup: what a module is called on the list. Pure.
 *
 * The product already names its modules (`MODULE_LABEL`); an area of a module that has no entry there is named from its key, so a new module appears with a readable name and not
 * with a blank one.
 */

import { isDecentralizedModule, MODULE_LABEL } from '@/lib/platform/access-links'
import type { AreaSummary, HubLink } from '@/types/master-setup'

export function moduleLabel(key: string): string {
  if (isDecentralizedModule(key)) return MODULE_LABEL[key]

  const words = key.replace(/[_-]+/g, ' ').trim()

  return words === '' ? key : words.charAt(0).toUpperCase() + words.slice(1)
}

/** The modules that have at least one area, in the order the server listed them. Hubs alone do not make a chip: a chip filters what can be set up here. */
export function modulesWithAreas(areas: readonly AreaSummary[]): string[] {
  const seen: string[] = []
  for (const area of areas) {
    if (!seen.includes(area.module)) seen.push(area.module)
  }

  return seen
}

export interface Group {
  module: string
  label: string
  areas: AreaSummary[]
}

/** The areas under their module's name, for the one grouped list. A module chosen on a chip leaves only its own group. */
export function groupAreas(areas: readonly AreaSummary[], only: string | null): Group[] {
  const groups: Group[] = []
  for (const area of areas) {
    if (only !== null && area.module !== only) continue

    let group = groups.find((candidate) => candidate.module === area.module)
    if (!group) {
      group = { module: area.module, label: moduleLabel(area.module), areas: [] }
      groups.push(group)
    }
    group.areas.push(area)
  }

  return groups
}

export function hubsFor(hubs: readonly HubLink[], only: string | null): HubLink[] {
  return only === null ? [...hubs] : hubs.filter((hub) => hub.module === only)
}
