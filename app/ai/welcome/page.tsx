'use client'

/**
 * The first visit: a few questions, one at a time, and the person has their own agent. Every question can be skipped, and the
 * whole thing can be left for later. What is offered comes from the person's own job role where it is recorded.
 */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Bot, Check, Loader2, Users } from 'lucide-react'

import { describeAiError } from '@/lib/intelligence/client'
import { createPersonal, designPersonal, personalHome, skipPersonal, type PersonalAnswers, type PersonalHome } from '@/lib/intelligence/personal-agent'

const AVATARS = ['🤖', '🦉', '🐕', '🚀', '🧭', '🌿']
const STEPS = ['about', 'helps', 'priorities', 'areas', 'look', 'meet'] as const

export default function WelcomePage() {
  const router = useRouter()
  const [home, setHome] = useState<PersonalHome | null>(null)
  const [step, setStep] = useState(-1)
  const [a, setA] = useState<PersonalAnswers>({ about: '', helps: [], priorities: [], areas: [], style: '', avatar: AVATARS[0] })
  const [other, setOther] = useState('')
  const [ideas, setIdeas] = useState<string[]>([])
  const [name, setName] = useState('')
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    personalHome()
      .then((h) => {
        setHome(h)
        setA((old) => ({ ...old, about: old.about || [h.name, h.job].filter(Boolean).join(', ') }))
      })
      .catch((e) => setError(describeAiError(e)))
  }, [])

  const current = STEPS[step]

  async function next(answers = a) {
    setError('')
    if (current !== 'look') return setStep(step + 1)
    setBusy(true)
    try {
      const d = await designPersonal(answers)
      setIdeas(d.names)
      setName(d.names[0] ?? '')
      setTitle(d.title)
      setStep(step + 1)
    } catch (e) {
      setError(describeAiError(e))
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    setBusy(true)
    setError('')
    try {
      await createPersonal({ ...a, name: name.trim(), title })
      router.push('/ai/my-agent?new=1')
    } catch (e) {
      setError(describeAiError(e))
      setBusy(false)
    }
  }

  async function later() {
    await skipPersonal().catch(() => undefined)
    router.push('/dashboard')
  }

  /** A question answered by ticking any number of choices, plus one in the person's own words. */
  const choices = (key: 'helps' | 'priorities' | 'areas', question: string, options: string[]) => {
    const picked = a[key]
    const toggle = (v: string) => setA({ ...a, [key]: picked.includes(v) ? picked.filter((x) => x !== v) : [...picked, v].slice(0, 8) })
    const add = () => {
      if (other.trim() === '') return
      setA({ ...a, [key]: [...picked, other.trim()].slice(0, 8) })
      setOther('')
    }

    return (
      <>
        <h2 className="text-xl font-semibold text-foreground">{question}</h2>
        <ul className="mt-4 space-y-2">
          {[...options, ...picked.filter((p) => !options.includes(p))].map((o) => (
            <li key={o}>
              <button
                type="button"
                aria-pressed={picked.includes(o)}
                onClick={() => toggle(o)}
                className={`flex w-full items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-left text-sm ${picked.includes(o) ? 'border-primary bg-primary/5 font-medium' : 'border-border hover:bg-muted'}`}
              >
                {o}
                {picked.includes(o) && <Check className="size-4 shrink-0 text-primary" />}
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex gap-2">
          <input value={other} onChange={(e) => setOther(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} maxLength={140} placeholder="Type something else…" className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          <button type="button" onClick={add} disabled={other.trim() === ''} className="rounded-lg border border-border px-3 text-sm disabled:opacity-50">Add</button>
        </div>
      </>
    )
  }

  if (home === null) {
    return <main className="mx-auto max-w-2xl p-8 text-sm text-muted-foreground">{error || 'Loading…'}</main>
  }

  return (
    <main className="mx-auto max-w-2xl p-6">
      {step === -1 ? (
        <section className="space-y-4">
          <h1 className="text-2xl font-semibold text-foreground">Welcome{home.name ? `, ${home.name.split(' ')[0]}` : ''}. Let’s get to work.</h1>
          <p className="text-sm text-muted-foreground">Pick where to start. Nothing changes in your data while you set this up.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <button type="button" onClick={() => setStep(0)} className="rounded-xl border bg-card p-5 text-left hover:border-primary">
              <Bot className="size-5 text-primary" />
              <p className="mt-2 font-medium text-foreground">Build your personal agent</p>
              <p className="mt-1 text-sm text-muted-foreground">Answer a few questions once. It remembers how you work.</p>
            </button>
            <Link href="/ai/engine" className="rounded-xl border bg-card p-5 text-left hover:border-primary">
              <Users className="size-5 text-primary" />
              <p className="mt-2 font-medium text-foreground">Say what you need</p>
              <p className="mt-1 text-sm text-muted-foreground">Describe any piece of work and the engine finds or makes the agent.</p>
            </Link>
          </div>
          <button type="button" onClick={later} className="text-sm text-muted-foreground hover:underline">Skip for now</button>
        </section>
      ) : (
        <section className="rounded-2xl border bg-card p-6">
          <div className="mb-5 flex items-center justify-between">
            <button type="button" disabled={busy} onClick={() => setStep(step - 1)} className="inline-flex items-center gap-1 text-sm text-muted-foreground disabled:opacity-50">
              <ArrowLeft className="size-4" /> Back
            </button>
            <div className="flex gap-1.5" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
              {STEPS.map((s, i) => <span key={s} className={`h-1.5 w-6 rounded-full ${i <= step ? 'bg-primary' : 'bg-muted'}`} />)}
            </div>
          </div>

          {current === 'about' && (
            <>
              <h2 className="text-xl font-semibold text-foreground">What’s your name, and what do you do?</h2>
              <textarea value={a.about} onChange={(e) => setA({ ...a, about: e.target.value })} maxLength={300} rows={3} className="mt-4 w-full rounded-lg border border-border bg-background p-3 text-sm" />
            </>
          )}
          {current === 'helps' && choices('helps', 'What should this agent help you with?', home.options.helps)}
          {current === 'priorities' && choices('priorities', 'What must it get right?', home.options.priorities)}
          {current === 'areas' && choices('areas', 'Which parts of your work should it look at?', home.options.areas)}
          {current === 'look' && (
            <>
              <h2 className="text-xl font-semibold text-foreground">Pick a face and a way of talking</h2>
              <div className="mt-4 flex flex-wrap gap-2">
                {AVATARS.map((v) => (
                  <button key={v} type="button" aria-pressed={a.avatar === v} onClick={() => setA({ ...a, avatar: v })} className={`size-14 rounded-xl border text-2xl ${a.avatar === v ? 'border-primary bg-primary/5' : 'border-border'}`}>{v}</button>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {home.options.styles.map((s) => (
                  <button key={s} type="button" aria-pressed={a.style === s} onClick={() => setA({ ...a, style: s })} className={`rounded-full border px-4 py-1.5 text-sm ${a.style === s ? 'border-primary bg-primary/5 font-medium' : 'border-border'}`}>{s}</button>
                ))}
              </div>
            </>
          )}
          {current === 'meet' && (
            <div className="text-center">
              <h2 className="text-xl font-semibold text-foreground">It’s time to meet your agent</h2>
              <div className="mx-auto mt-4 flex max-w-sm items-center gap-4 rounded-xl border p-4 text-left">
                <span className="flex size-16 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-3xl">{a.avatar}</span>
                <div className="min-w-0">
                  <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label="Agent name" className="w-full bg-transparent text-lg font-semibold text-foreground outline-none" />
                  <p className="text-sm text-muted-foreground">{title}</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {ideas.map((n) => <button key={n} type="button" onClick={() => setName(n)} className="rounded-full border border-border px-3 py-1 text-xs">{n}</button>)}
              </div>
              <button type="button" disabled={busy || name.trim() === ''} onClick={save} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-50">
                {busy && <Loader2 className="size-4 animate-spin" />} Save my agent
              </button>
            </div>
          )}

          {current !== 'meet' && (
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" disabled={busy} onClick={() => next()} className="text-sm text-muted-foreground disabled:opacity-50">Skip</button>
              <button type="button" disabled={busy} onClick={() => next()} className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
                {busy && <Loader2 className="size-4 animate-spin" />} Next
              </button>
            </div>
          )}
        </section>
      )}
      {error && <p className="mt-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p>}
    </main>
  )
}
