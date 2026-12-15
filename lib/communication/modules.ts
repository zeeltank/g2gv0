/**
 * Module names for the Messages list, and the grouping of message types under them.
 */

import { MODULE_LABEL, isDecentralizedModule } from '@/lib/platform/access-links'

import type { MessageTypeRow } from './types'

/** The name a person knows a module by. A key this screen does not know is shown as a readable word rather than dropped. */
export function moduleLabel(key: string): string {
  if (isDecentralizedModule(key)) return MODULE_LABEL[key]

  const words = key.replace(/[._-]+/g, ' ').trim()

  return words === '' ? 'Other' : words.charAt(0).toUpperCase() + words.slice(1)
}

export interface TypeGroup {
  module: string
  label: string
  types: MessageTypeRow[]
}

/** Message types under their module, modules in alphabetical order of their names and the types in each in the order the API sent them. */
export function groupTypesByModule(types: readonly MessageTypeRow[]): TypeGroup[] {
  const buckets = new Map<string, MessageTypeRow[]>()

  for (const type of types) buckets.set(type.module, [...(buckets.get(type.module) ?? []), type])

  return [...buckets.entries()]
    .map(([module, rows]) => ({ module, label: moduleLabel(module), types: rows }))
    .sort((a, b) => a.label.localeCompare(b.label))
}
