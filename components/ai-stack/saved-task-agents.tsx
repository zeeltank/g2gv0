'use client'

/** The task agents this organisation already has, so a person opens them again without typing the requirement. */

import { useEffect, useState } from 'react'

import { taskMappingStatus, taskReviewStatus, type TaskMapping, type TaskReview } from '@/lib/intelligence/ai-engine'
import { TaskMappingPanel } from '@/components/ai-stack/task-mapping-panel'
import { TaskReviewPanel } from '@/components/ai-stack/task-review-panel'

export function SavedTaskAgents({ onlyRunning = false }: { onlyRunning?: boolean }) {
  const [mapping, setMapping] = useState<TaskMapping | null>(null)
  const [review, setReview] = useState<TaskReview | null>(null)

  useEffect(() => {
    let alive = true
    taskMappingStatus().then((r) => alive && setMapping(r)).catch(() => undefined)
    taskReviewStatus().then((r) => alive && setReview(r)).catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])

  return (
    <>
      {mapping?.agent_name && (!onlyRunning || mapping.auto) && <TaskMappingPanel initial={mapping} />}
      {review?.agent_name && (!onlyRunning || review.auto) && <TaskReviewPanel initial={review} />}
    </>
  )
}
