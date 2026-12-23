'use client'

/**
 * AI guide — the whole flow, step by step, in plain words.
 *
 * Everything on this page is a description of what the screens do; the one live part is the box at the top, which asks the
 * server which agents this organisation can use right now, so the guide cannot promise something that is switched off.
 */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowRight } from 'lucide-react'

import { fetchEngineAgents, type EngineAgent } from '@/lib/intelligence/ai-agent-run'

interface Flow {
  title: string
  who: string
  href: string
  open: string
  steps: string[]
}

const FLOWS: Flow[] = [
  {
    title: 'Create courses from competencies',
    who: 'Administrator or HR',
    href: '/ai/content-engine',
    open: 'Courses to create',
    steps: [
      'Open the page. It lists the job roles and competencies that have no course yet, read from your own records.',
      'Pick one and press Preview. Nothing is created; you see what would be made.',
      'Press Create. Start with one so you can check the result.',
      'The course is saved as a draft. Open it, read it, and publish it yourself when you are happy.',
    ],
  },
  {
    title: 'Create tests from job roles',
    who: 'Administrator or HR',
    href: '/ai/assessment-engine',
    open: 'Tests to create',
    steps: [
      'Open the page. It lists the job roles that have no test yet.',
      'Pick a job role and press Preview. Nothing is created.',
      'Press Create. At most three tests are made in one go.',
      'The test is saved as a draft. Review it before anyone takes it.',
    ],
  },
  {
    title: 'Build an automation for a module',
    who: 'Administrator or HR',
    href: '/ai/automations',
    open: 'Automations',
    steps: [
      'Choose a module (for example Leave) and write what you want to know, in your own words.',
      'Press Propose. The AI plans the steps and checks them. Nothing is changed.',
      'Press Try on my data. It reads your real records and shows counts only — never a person’s details.',
      'Press Approve, then Switch on. It now appears in the AI agents list.',
      'To change data, use “Make a change”: choose the field and the new value, press Show affected, check the number, press Approve, then Apply now.',
      'Changed your mind? Press Undo. The old values were saved before anything was written.',
    ],
  },
]

const PROMISES = [
  'Everything is for your organisation only. Another organisation’s records are never read or changed.',
  'Nothing is written without you seeing how many records it affects and pressing Approve.',
  'Nothing is ever deleted. Removed automations are kept in an archive.',
  'Courses and tests are drafts until you publish them.',
  'Fields such as passwords, tokens, salary and bank details can never be changed by an automation.',
]

const PROBLEMS: [string, string][] = [
  ['“Only an administrator or HR can …”', 'Your role is not allowed to do this. Ask an administrator.'],
  ['“Run the preview first”', 'Press Try on my data, then Approve.'],
  ['“The rows changed since you previewed”', 'Someone edited the records meanwhile. Nothing was written; press Show affected again.'],
  ['“…not a module of this application”', 'Choose a module from the list instead of typing one.'],
  ['The list of courses or tests is empty', 'Everything already has one, or the competency or job-role records are missing for this organisation.'],
]

export default function AiGuidePage() {
  const [agents, setAgents] = useState<EngineAgent[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetchEngineAgents()
      .then((res) => !cancelled && setAgents(res.agents))
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [])

  const generated = agents?.filter((a) => a.agent_key.startsWith('generated:')) ?? []

  return (
    <div className="mx-auto max-w-[900px]">
      <Link href="/ai" className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" />
        AI and insights
      </Link>

      <h1 className="mt-3 text-2xl font-semibold text-foreground">How to use the AI agents</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
        Three things you can do, each one step at a time. The AI always shows you what it would do first, and you decide.
      </p>

      <p className="mt-4 rounded-lg border border-border bg-card px-4 py-3 text-sm text-muted-foreground" data-testid="guide-live">
        {failed && 'The agent list could not be loaded, so this page cannot say what is switched on for you.'}
        {!failed && !agents && 'Checking what is available for your organisation…'}
        {agents && (
          <>
            Available to your organisation now: <span className="font-medium text-foreground">{agents.length} agent(s)</span>
            {generated.length > 0 && <>, including {generated.length} automation(s) you switched on</>}.{' '}
            <Link href="/ai/agent-engine" className="font-medium text-primary hover:underline">See the list</Link>
          </>
        )}
      </p>

      <div className="mt-6 space-y-5">
        {FLOWS.map((flow) => (
          <section key={flow.title} className="rounded-lg border border-border bg-card p-4">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-sm font-semibold text-card-foreground">{flow.title}</h2>
              <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{flow.who}</span>
            </div>
            <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm leading-6 text-muted-foreground">
              {flow.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
            <Link href={flow.href} className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
              {flow.open}
              <ArrowRight className="size-3.5" />
            </Link>
          </section>
        ))}
      </div>

      <h2 className="mt-8 text-sm font-semibold text-foreground">What is always true</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-muted-foreground">
        {PROMISES.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>

      <h2 className="mt-8 text-sm font-semibold text-foreground">If something does not work</h2>
      <dl className="mt-2 space-y-2 text-sm leading-6">
        {PROBLEMS.map(([q, a]) => (
          <div key={q}>
            <dt className="font-medium text-foreground">{q}</dt>
            <dd className="text-muted-foreground">{a}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
