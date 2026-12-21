'use client'

import { COPY } from '@/components/domain/master-setup/copy'
import { EmbeddedArea } from '@/components/domain/master-setup/embedded-area'
import { LEAVE_POLICY_AREA, LEAVE_POLICY_MODULE } from '@/lib/master-setup/leave-door'

/**
 * The sixth tab of Leave Configuration: the Master setup screen of the leave policy, inside the module the person is already working in. The page shows this tab only to a person
 * the Master setup list names the area for, and passes `onDirtyChange` so that leaving the tab with unsaved rules asks first.
 */
export default function LeavePolicyTab({ onDirtyChange }: { onDirtyChange?: (dirty: boolean) => void } = {}) {
  return <EmbeddedArea areaKey={LEAVE_POLICY_AREA} moduleKey={LEAVE_POLICY_MODULE} label={COPY.leavePolicyTab} onDirtyChange={onDirtyChange} />
}
