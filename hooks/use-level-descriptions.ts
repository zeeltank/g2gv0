'use client'

import { useEffect, useMemo, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import type { LevelDescriptions } from '@/lib/competency/level-display'
import { BATCH_MAX, competencyLevelsService, toLevelDescriptions } from '@/services/competency/competency-levels'

const NONE: LevelDescriptions = {}

/**
 * What each level looks like, for the competencies a rating screen is showing (FO7): ONE read for all of them, never one per row.
 *
 * The answer holds authored descriptions only, so a competency nobody described is simply absent and the screen shows nothing new for it. If the read fails for ANY reason - an older back end
 * that has no such route, a refusal, a network error - the answer is "none" and the screen works exactly as it did: a description line is an aid, never a requirement.
 *
 * The effect depends on the sorted list of ids as ONE STRING, not on the array the caller builds on every render: a bare array dependency here would re-run the read after every render, which
 * is a silent fetch loop that shows no error. A different list of ids reads again; the same list does not.
 */
export function useLevelDescriptions(competencyIds: number[]): LevelDescriptions {
  const { user } = useAuth()
  const key = useMemo(
    () => Array.from(new Set(competencyIds.filter((id) => Number.isInteger(id) && id > 0))).sort((a, b) => a - b).join(','),
    [competencyIds],
  )
  // What was read is stored with the list it was read for, so an answer for an earlier list is never shown for a later one.
  const [read, setRead] = useState<{ key: string; descriptions: LevelDescriptions } | null>(null)

  useEffect(() => {
    if (key === '') return
    const context = getLaravelContext(user)
    if (!isLaravelContextReady(context)) return
    let cancelled = false
    const ids = key.split(',').map(Number)
    const pieces: number[][] = []
    for (let i = 0; i < ids.length; i += BATCH_MAX) pieces.push(ids.slice(i, i + BATCH_MAX))

    queueMicrotask(() => {
      void Promise.all(pieces.map((piece) => competencyLevelsService.descriptions(context, piece).then((res) => toLevelDescriptions(res.data?.descriptions))))
        .then((answers) => {
          if (!cancelled) setRead({ key, descriptions: Object.assign({}, ...answers) as LevelDescriptions })
        })
        .catch(() => {
          if (!cancelled) setRead({ key, descriptions: NONE })
        })
    })
    return () => {
      cancelled = true
    }
  }, [key, user])

  return read !== null && read.key === key ? read.descriptions : NONE
}
