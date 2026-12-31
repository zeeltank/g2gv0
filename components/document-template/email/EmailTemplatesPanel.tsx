'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Loader2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { AiApiError, aiRequest } from '@/lib/intelligence/client'

/**
 * Email templates (Template Management, 31 Dec 2026): how the organisation's outreach e-mail looks.
 *
 * The organisation picks one of the designs and an accent colour. Its own logo and name are put at the top of every e-mail for it by the server, and every e-mail ends with an
 * Unsubscribe button; neither is something to set here. Every picture on this screen is the real e-mail, built by the server with this organisation's logo and name and an example
 * message that uses everything a message can use, so what is shown is what is sent. Saving needs an administrator (the server says so in words when it is refused).
 */

interface Design { key: string; name: string; description: string }

interface Overview {
  designs: Design[]
  current: { design: string; accent: string }
  branding: { name: string | null; logo_url: string | null }
  default_accent: string
}

const HEX = /^#[0-9a-fA-F]{6}$/

/** The small picture of a design: the whole e-mail, shrunk, not clickable and hidden from a screen reader (the card's own text names it). */
function Thumbnail({ html }: { html: string }) {
  return (
    <div aria-hidden="true" className="relative h-48 w-full overflow-hidden rounded-lg border border-border bg-muted">
      {html ? (
        <iframe title="" tabIndex={-1} sandbox="" srcDoc={html} className="pointer-events-none absolute left-1/2 top-0 h-[1300px] w-[640px] origin-top -translate-x-1/2 scale-[0.29] border-0" />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center"><Loader2 className="size-4 animate-spin text-muted-foreground" /></span>
      )}
    </div>
  )
}

export function EmailTemplatesPanel() {
  const [data, setData] = useState<Overview | null>(null)
  const [error, setError] = useState('')
  const [design, setDesign] = useState('editorial')
  const [accent, setAccent] = useState('#2563eb')
  const [pictures, setPictures] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [note, setNote] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const asked = useRef(0)

  useEffect(() => {
    let live = true
    aiRequest<Overview>('/email-templates')
      .then((overview) => {
        if (!live) return
        setData(overview)
        setDesign(overview.current.design)
        setAccent(overview.current.accent)
      })
      .catch((e: unknown) => {
        if (live) setError(e instanceof Error ? e.message : 'The email designs could not be loaded.')
      })
    return () => { live = false }
  }, [])

  // Every design is built again when the colour changes; only the answer to the latest colour is kept.
  useEffect(() => {
    if (!data || !HEX.test(accent)) return
    const mine = ++asked.current
    const timer = setTimeout(() => {
      aiRequest<{ designs: Record<string, string> }>('/email-templates/previews', 'POST', { accent })
        .then((answer) => { if (mine === asked.current) setPictures(answer.designs) })
        .catch(() => { /* the cards keep their last pictures; Save is not affected */ })
    }, 250)
    return () => clearTimeout(timer)
  }, [data, accent])

  const changed = data !== null && (data.current.design !== design || data.current.accent.toLowerCase() !== accent.toLowerCase())

  const save = async () => {
    setSaving(true)
    setNote(null)
    try {
      const saved = await aiRequest<{ current: { design: string; accent: string } }>('/email-templates/outreach', 'PUT', { design, accent })
      setData((previous) => (previous ? { ...previous, current: saved.current } : previous))
      setNote({ tone: 'ok', text: 'Saved. Your next outreach emails use this design.' })
    } catch (e) {
      setNote({ tone: 'error', text: e instanceof AiApiError && e.status === 403 ? 'Only an administrator can change the email design.' : e instanceof Error ? e.message : 'The design could not be saved.' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section aria-labelledby="email-templates-heading" className="mb-10 rounded-2xl border border-border bg-card p-5 sm:p-6">
      <h2 id="email-templates-heading" className="text-lg font-semibold text-foreground">Email templates</h2>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
        How the emails you send from Outreach look. Your organisation&apos;s logo and name go at the top of every email for you, and every email has an Unsubscribe button.
      </p>

      {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {!data && !error && <p role="status" className="mt-4 text-sm text-muted-foreground">Loading the email designs…</p>}

      {data && (
        <>
          <div role="radiogroup" aria-label="Email design" className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {data.designs.map((d) => {
              const on = design === d.key
              return (
                <label key={d.key} className={`flex cursor-pointer flex-col gap-3 rounded-xl border p-3 transition-colors focus-within:ring-2 focus-within:ring-ring ${on ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border hover:bg-muted/40'}`}>
                  <input type="radio" name="email-design" value={d.key} checked={on} onChange={() => setDesign(d.key)} className="sr-only" />
                  <Thumbnail html={pictures[d.key] ?? ''} />
                  <span className="flex items-start gap-2">
                    <span aria-hidden="true" className={`mt-0.5 flex size-4 flex-none items-center justify-center rounded-full border ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-border'}`}>{on && <Check className="size-2.5" />}</span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-foreground">{d.name}</span>
                      <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">{d.description}</span>
                    </span>
                  </span>
                </label>
              )
            })}
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
            <div className="space-y-5">
              <div>
                <label htmlFor="email-accent" className="block text-sm font-medium text-foreground">Accent colour</label>
                <div className="mt-1.5 flex items-center gap-2">
                  <input id="email-accent" type="color" value={HEX.test(accent) ? accent : data.default_accent} onChange={(e) => setAccent(e.target.value)} className="h-10 w-12 cursor-pointer rounded-md border border-border bg-background p-1" />
                  <input aria-label="Accent colour as a code" value={accent} onChange={(e) => setAccent(e.target.value.trim())} maxLength={7} spellCheck={false} aria-invalid={!HEX.test(accent) || undefined} className="h-10 w-28 rounded-md border border-border bg-background px-3 font-mono text-sm" />
                  <button type="button" onClick={() => setAccent(data.default_accent)} className="text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">Reset to blue</button>
                </div>
                {!HEX.test(accent) && <p role="alert" className="mt-1.5 text-xs text-red-700">Use a colour code like #2563eb.</p>}
              </div>

              <div className="rounded-xl border border-border bg-muted/40 p-3.5 text-xs leading-5 text-muted-foreground">
                <p className="font-medium text-foreground">Shown at the top of your emails</p>
                {data.branding.name || data.branding.logo_url ? (
                  <p className="mt-1.5 flex items-center gap-2">
                    {data.branding.logo_url && <img src={data.branding.logo_url} alt="" className="h-8 w-auto max-w-[120px] rounded" />}
                    <span className="text-sm font-semibold text-foreground">{data.branding.name}</span>
                  </p>
                ) : (
                  <p className="mt-1">Your organisation has no logo or name set, so the top of the email is left empty. Add them in your organisation profile.</p>
                )}
                {data.branding.name && !data.branding.logo_url && <p className="mt-1">No logo is set; the name is shown on its own.</p>}
              </div>

              <div className="rounded-xl border border-border bg-muted/40 p-3.5 text-xs leading-5 text-muted-foreground">
                <p className="font-medium text-foreground">Make a message look designed</p>
                <ul className="mt-1.5 space-y-1">
                  <li><code className="rounded bg-background px-1">- Title: a sentence</code> a list item</li>
                  <li><code className="rounded bg-background px-1">1. Title: a sentence</code> a numbered step</li>
                  <li><code className="rounded bg-background px-1">&gt; A quote — Name</code> a pull quote</li>
                  <li><code className="rounded bg-background px-1">Button text | https://link</code> on its own line: a button</li>
                  <li><code className="rounded bg-background px-1">**bold**</code> and <code className="rounded bg-background px-1">==highlight==</code></li>
                </ul>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" onClick={() => void save()} disabled={saving || !changed || !HEX.test(accent)}>
                  {saving ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" /> : null}
                  Save design
                </Button>
                <p role="status" aria-live="polite" className={`text-sm ${note?.tone === 'error' ? 'text-red-700' : 'text-emerald-700'}`}>{note?.text ?? (changed ? 'Not saved yet.' : '')}</p>
              </div>
            </div>

            <div className="min-w-0">
              <p className="mb-2 text-xs font-medium text-muted-foreground">Preview: an example message in the {data.designs.find((d) => d.key === design)?.name ?? ''} design</p>
              <iframe title="Preview of the outreach email" sandbox="" srcDoc={pictures[design] ?? ''} className="h-[760px] w-full rounded-xl border border-border bg-muted" />
            </div>
          </div>
        </>
      )}
    </section>
  )
}
