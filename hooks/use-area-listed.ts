'use client'

/**
 * Does the Master setup list name this area for this person? The Leave Configuration page asks, so its "Leave policy" tab appears only for a person who may open the screen: the
 * server decides (a right), never a role name in the browser.
 *
 * `known` is false until the list has been answered (or is not being asked for), so a page can tell "not listed" from "not heard yet". A failed read is "not listed": the person
 * sees the tabs exactly as before.
 */

import { areaListed } from '@/lib/master-setup/leave-door'
import { masterSetupClient, useRequest, type MasterSetupClient } from '@/hooks/use-master-setup'

export interface AreaListed {
  listed: boolean
  known: boolean
}

export function useAreaListed(areaKey: string, moduleKey: string, enabled = true, client: MasterSetupClient = masterSetupClient): AreaListed {
  const areas = useRequest(enabled ? `areas|${moduleKey}` : null, (signal) => client.getAreas(moduleKey, signal))

  if (!enabled) return { listed: false, known: true }

  return { listed: areas.phase === 'ready' && areaListed(areas.value, areaKey), known: areas.phase === 'ready' || areas.phase === 'error' }
}
