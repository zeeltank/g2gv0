'use client'

import { useEffect, useState } from 'react'
import { competencyStudioService } from '@/services/competency/studio'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { DEFAULT_LEVEL_NAMES, engineScale, levelNames } from '@/lib/competency/proficiency-scale'

/**
 * The words for proficiency levels 1-5 as this organisation has them (QF18, owner points 6 and 19), for a legend, a tooltip or a select option.
 *
 * Starts with the five default words (Awareness ... Strategic Leadership), so a control never renders a bare number while the scale loads or if it cannot be read, then
 * switches to the organisation's own words. Reading the scale needs no special role, so an employee's self-rating panel can use it too. One read per organisation per page
 * load, shared by every control on the screen; the effect sets state only after the read comes back.
 */
const reads = new Map<string, Promise<Record<number, string>>>()

export function useProficiencyNames(): Record<number, string> {
  const [names, setNames] = useState<Record<number, string>>(DEFAULT_LEVEL_NAMES)

  useEffect(() => {
    const context = getLaravelContext()
    if (!isLaravelContextReady(context)) return
    let cancelled = false
    let read = reads.get(context.subInstituteId)
    if (!read) {
      read = competencyStudioService
        .getProficiencyScale(context)
        .then((res) => levelNames(engineScale(res.data?.levels)))
        .catch(() => {
          reads.delete(context.subInstituteId) // try again next time rather than remember a failure
          return DEFAULT_LEVEL_NAMES
        })
      reads.set(context.subInstituteId, read)
    }
    void read.then((n) => {
      if (!cancelled) setNames(n)
    })
    return () => {
      cancelled = true
    }
  }, [])

  return names
}
