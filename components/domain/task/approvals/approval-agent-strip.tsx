'use client'

/** The approval agent, on the screen where approvals are done. Shown only once the organisation has the agent. */

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'

import { taskReviewStatus, type TaskReview } from '@/lib/intelligence/ai-engine'
import { TaskReviewPanel } from '@/components/ai-stack/task-review-panel'

export function ApprovalAgentStrip({ onChanged }: { onChanged: () => void }) {
  const [data, setData] = useState<TaskReview | null>(null)
  const lastRun = useRef<string | null | undefined>(undefined)
  const changed = useRef(onChanged)

  useEffect(() => {
    changed.current = onChanged
  }, [onChanged])

  useEffect(() => {
    // Someone who may not use the agent gets an error here and simply sees the screen as before.
    const read = () =>
      void taskReviewStatus()
        .then((r) => {
          // Only the agent's own approvals reload the list: a decision made by hand never does.
          const run = r.last_auto?.at ?? null
          if (lastRun.current !== undefined && lastRun.current !== run && (r.last_auto?.approved ?? 0) > 0) changed.current()
          lastRun.current = run
          setData(r)
        })
        .catch(() => undefined)
    read()
    const timer = setInterval(read, 20000)
    return () => clearInterval(timer)
  }, [])

  if (data === null) return null
  if (!data.agent_name) {
    return (
      <p className="text-sm text-muted-foreground">
        An agent can check and approve these for you. <Link href="/ai/engine" className="text-primary hover:underline">Ask the AI engine</Link>
      </p>
    )
  }

  return (
    <details className="rounded-xl border bg-card p-3 text-sm" data-testid="approval-agent">
      <summary className="cursor-pointer font-medium text-foreground">
        {data.agent_name}:{' '}
        {!data.auto
          ? data.active ? 'active, automation off' : 'not active'
          : data.last_auto
            ? `on · last run ${data.last_auto.at}: ${data.last_auto.approved} approved, ${data.last_auto.left} left for you${data.last_auto.error ? ' · stopped with an error, open to read it' : ''}`
            : 'on, but it has not run yet'}
      </summary>
      <div className="mt-3">
        <TaskReviewPanel initial={data} />
      </div>
    </details>
  )
}
