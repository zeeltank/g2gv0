'use client'

/**
 * Master setup: one area, inside the page of the module a person is already working in.
 *
 * It is the SAME console and the SAME screen as the central page (the same server records), without the list and without a way back: the host's tab bar and the screen's own header
 * are all the chrome there is. The host passes `onDirtyChange` so that switching to another of its tabs asks before unsaved rules are thrown away.
 */

import type { MasterSetupClient } from '@/hooks/use-master-setup'
import { MasterSetupConsole } from './master-setup-console'

export interface EmbeddedAreaProps {
  areaKey: string
  moduleKey: string
  /** What the region is called to a screen reader: the host's own name for the tab. */
  label: string
  /** Called whenever the area starts or stops holding changes that are not saved. */
  onDirtyChange?: (dirty: boolean) => void
  /** Another client, for a test. */
  client?: MasterSetupClient
  /** How long after the last change the server is asked what it does. 400 ms on screen. */
  previewDelayMs?: number
}

export function EmbeddedArea({ areaKey, moduleKey, label, onDirtyChange, client, previewDelayMs }: EmbeddedAreaProps) {
  return (
    <section aria-label={label} data-embedded-area={areaKey}>
      <MasterSetupConsole moduleKey={moduleKey} areaKey={areaKey} onDirtyChange={onDirtyChange} client={client} previewDelayMs={previewDelayMs} />
    </section>
  )
}
