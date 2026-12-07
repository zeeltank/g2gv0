'use client'

import type { ReactNode } from 'react'

import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/hooks/use-auth'
import { useGroupWeights } from '@/hooks/use-group-weights'
import { GroupWeightsPanel } from './group-weights-panel'

/**
 * The weight of each competency group on the Weighting & Configuration tab of the Competency Framework screen (FO8, 7 Dec 2026): no new screen and no new menu row. It takes the place of
 * the "Weighting: not active yet" card whenever the back end can answer.
 *
 * When it cannot - an older deploy, no right to read, a network error, or a database that has no competency taxonomy yet - `fallback` is shown instead (the card that says plainly that no
 * weight is read today), so the tab is never empty and never claims more than the back end can do. See hooks/use-group-weights.ts.
 *
 * The server lets every role except Employee and Recruiter read the weights (`subject:record_readers`), so those two never ask: a plain employee who opens this tab would otherwise meet a
 * refused request on every visit (the same rule as the engine switches beside it).
 */
const ROLES_WITHOUT_READ = ['employee', 'recruiter']

export function CmGroupWeights({ fallback = null }: { fallback?: ReactNode }) {
  const { user } = useAuth()
  const mayRead = !!user?.role && !ROLES_WITHOUT_READ.includes(user.role)
  const { available, loading, data, preview, canEdit, saving, message, error, save } = useGroupWeights(mayRead)

  // no right to read: nothing at all - not the card either, which would claim that no weight is read today when this organisation may well have switched it on
  if (!mayRead) return null
  if (loading) return <Skeleton className="h-48 w-full rounded-2xl" />
  if (!available || !data) return <>{fallback}</>

  return (
    <GroupWeightsPanel
      data={data}
      canEdit={canEdit}
      saving={saving}
      preview={preview}
      message={message}
      error={error}
      onSave={(patch) => {
        void save(patch)
      }}
    />
  )
}
