'use client'

/**
 * On the dashboard: the first time, a person is taken to make their agent; after that their agents are waiting here. If the
 * server cannot say, the dashboard is simply shown as it was.
 */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import { personalHome, type PersonalAgent } from '@/lib/intelligence/personal-agent'

export function MyAgentCard() {
  const router = useRouter()
  const [agents, setAgents] = useState<PersonalAgent[]>([])

  useEffect(() => {
    let alive = true
    personalHome()
      .then((h) => {
        if (!alive) return
        if (h.needs_onboarding) router.push('/ai/welcome')
        else setAgents(h.agents)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [router])

  if (agents.length === 0) return null

  return (
    <div className="mx-6 mt-4 flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3" data-testid="my-agent-card">
      {agents.map((a) => (
        <Link key={a.id} href="/ai/my-agent" className="flex items-center gap-2 rounded-lg px-2 py-1 text-sm hover:bg-muted">
          <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-xl">{a.avatar || '🤖'}</span>
          <span className="font-medium text-foreground">{a.name}</span>
        </Link>
      ))}
      <Link href="/ai/my-agent" className="ml-auto text-sm text-primary hover:underline">Give it some work</Link>
    </div>
  )
}
