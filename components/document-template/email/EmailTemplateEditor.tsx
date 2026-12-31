'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Check, Loader2 } from 'lucide-react'

import { EmailThumbnail } from '@/components/document-template/email/EmailThumbnail'
import { Button } from '@/components/ui/button'
import {
  EMAIL_DEFAULT_LOOK,
  EMAIL_FOOTER_MAX,
  EMAIL_HEX,
  createTemplate,
  duplicateTemplate,
  encodeEmailContent,
  fetchEmailPreviews,
  fetchTemplate,
  parseEmailContent,
  previewEmailDesigns,
  setEmailTemplateInUse,
  updateTemplate,
  type EmailPreviews,
  type TemplateDetail,
} from '@/app/document-templates/api'

/**
 * One e-mail template (31 Dec 2026): the look of the organisation's outreach e-mail, edited the way a certificate is, on a page of its own.
 *
 * The person picks a design, an accent colour and, if they want one, a footer line. The organisation's own logo and name are put at the top of every e-mail by the server and every
 * e-mail ends with an Unsubscribe button; neither is something to set here. Every picture on this page is the real e-mail, built by the server with the organisation's logo and name
 * and an example message that uses everything a message can use, so what is shown is what is sent.
 */

const GALLERY = '/ai/prompts'
const EDITOR_BASE = '/document-templates'

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

export function EmailTemplateEditor({ templateId }: { templateId: string }) {
  const router = useRouter()
  const isNew = templateId === 'new'

  const [saved, setSaved] = useState<TemplateDetail | null>(null)
  const [info, setInfo] = useState<EmailPreviews | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const [name, setName] = useState('My email template')
  const [design, setDesign] = useState(EMAIL_DEFAULT_LOOK.design)
  const [accent, setAccent] = useState(EMAIL_DEFAULT_LOOK.accent)
  const [footerNote, setFooterNote] = useState('')
  const [pictures, setPictures] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<'' | 'save' | 'use' | 'copy'>('')
  const [note, setNote] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const asked = useRef(0)

  useEffect(() => {
    let live = true
    Promise.all([isNew ? Promise.resolve(null) : fetchTemplate(templateId), fetchEmailPreviews()])
      .then(([template, previews]) => {
        if (!live) return
        setInfo(previews)
        if (template) {
          if (template.category !== 'email') {
            setLoadError('This is not an email template.')
          } else {
            const look = parseEmailContent(template.content)
            setSaved(template)
            setName(template.name)
            setDesign(look.design)
            setAccent(look.accent)
            setFooterNote(look.footerNote)
          }
        }
        setLoading(false)
      })
      .catch((error: unknown) => {
        if (!live) return
        setLoadError(errorText(error, 'The email template could not be loaded.'))
        setLoading(false)
      })
    return () => {
      live = false
    }
  }, [isNew, templateId])

  // Every design is built again when the colour or the footer line changes; only the answer to the latest one is kept.
  const lookIsValid = EMAIL_HEX.test(accent) && footerNote.length <= EMAIL_FOOTER_MAX
  useEffect(() => {
    if (!info || !lookIsValid) return
    const mine = ++asked.current
    const timer = setTimeout(() => {
      previewEmailDesigns(accent, footerNote)
        .then((designs) => {
          if (mine === asked.current) setPictures(designs)
        })
        .catch(() => {
          /* the cards keep their last pictures; Save is not affected */
        })
    }, 250)
    return () => clearTimeout(timer)
  }, [info, accent, footerNote, lookIsValid])

  const savedLook = saved ? parseEmailContent(saved.content) : null
  const changed =
    isNew ||
    savedLook === null ||
    saved?.name !== name.trim() ||
    savedLook.design !== design ||
    savedLook.accent.toLowerCase() !== accent.toLowerCase() ||
    savedLook.footerNote.trim() !== footerNote.trim()
  const canSave = lookIsValid && name.trim().length > 0 && changed && busy === ''
  const inUse = saved !== null && info?.inUseTemplateId === saved.id

  /** Saves a new template, or the changes to an existing one; returns what is saved, or null when it was refused (the reason is on the screen). */
  const save = useCallback(async (): Promise<TemplateDetail | null> => {
    const input = { name: name.trim(), category: 'email' as const, description: saved?.description ?? '', content: encodeEmailContent({ design, accent, footerNote }), status: saved?.status ?? ('draft' as const) }
    try {
      const result = saved ? await updateTemplate(saved.id, input) : await createTemplate(input)
      setSaved(result)
      return result
    } catch (error) {
      setNote({ tone: 'error', text: errorText(error, 'The template could not be saved.') })
      return null
    }
  }, [name, saved, design, accent, footerNote])

  const onSave = async () => {
    setBusy('save')
    setNote(null)
    const result = await save()
    setBusy('')
    if (!result) return
    if (isNew) {
      router.replace(`${EDITOR_BASE}/email/${result.id}`)
      return
    }
    setNote({ tone: 'ok', text: 'Saved.' })
  }

  const onUse = async () => {
    setBusy('use')
    setNote(null)
    const result = changed || !saved ? await save() : saved
    if (!result) {
      setBusy('')
      return
    }
    try {
      const chosen = await setEmailTemplateInUse(result.id)
      setInfo((previous) => (previous ? { ...previous, inUseTemplateId: chosen } : previous))
      setNote({ tone: 'ok', text: 'Saved. Your next Outreach emails use this template.' })
      if (isNew) {
        router.replace(`${EDITOR_BASE}/email/${result.id}`)
        return
      }
    } catch (error) {
      setNote({ tone: 'error', text: errorText(error, 'The template could not be chosen for Outreach.') })
    } finally {
      setBusy('')
    }
  }

  const onCopy = async () => {
    if (!saved) return
    setBusy('copy')
    try {
      const copy = await duplicateTemplate(saved.id)
      router.replace(`${EDITOR_BASE}/email/${copy.id}`)
    } catch (error) {
      setNote({ tone: 'error', text: errorText(error, 'The copy could not be made.') })
      setBusy('')
    }
  }

  const back = (
    <Link href={GALLERY} className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
      <ArrowLeft className="size-3.5" />
      Template Management
    </Link>
  )

  if (loading) {
    return (
      <div className="mx-auto max-w-[1100px]">
        {back}
        <p role="status" className="mt-6 text-sm text-muted-foreground">Loading the email template…</p>
      </div>
    )
  }

  if (loadError || !info) {
    return (
      <div className="mx-auto max-w-[1100px]">
        {back}
        <p role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{loadError || 'The email designs could not be loaded.'}</p>
      </div>
    )
  }

  // A ready-made sample belongs to the platform and cannot be changed; "Customize" saves a copy for the organisation.
  if (saved?.isSample) {
    return (
      <div className="mx-auto max-w-[1100px]">
        {back}
        <h1 className="mt-3 text-2xl font-semibold text-foreground">{saved.name}</h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">This is a ready-made sample, so it cannot be changed. Make a copy for your organisation and change that.</p>
        <Button type="button" className="mt-4" onClick={() => void onCopy()} disabled={busy !== ''}>
          {busy === 'copy' ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
          Customize a copy
        </Button>
        {note?.tone === 'error' && <p role="alert" className="mt-3 text-sm text-red-700">{note.text}</p>}
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-[1100px] pb-10">
      {back}

      <header className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <label htmlFor="email-template-name" className="block text-xs font-medium text-muted-foreground">Template name</label>
          <input
            id="email-template-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={255}
            className="mt-1 h-10 w-full max-w-md rounded-lg border border-border bg-background px-3 text-base font-semibold text-foreground"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" onClick={() => void onSave()} disabled={!canSave}>
            {busy === 'save' ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            {isNew ? 'Create template' : 'Save'}
          </Button>
          {inUse ? (
            <span className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-50 px-3 text-xs font-semibold text-emerald-700">
              <Check className="size-3.5" aria-hidden="true" />
              Used for Outreach
            </span>
          ) : (
            <Button type="button" variant="outline" onClick={() => void onUse()} disabled={!lookIsValid || name.trim().length === 0 || busy !== ''}>
              {busy === 'use' ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              {changed ? 'Save and use for Outreach' : 'Use for Outreach'}
            </Button>
          )}
        </div>
      </header>
      <p role="status" aria-live="polite" className={`mt-2 min-h-5 text-sm ${note?.tone === 'error' ? 'text-red-700' : 'text-emerald-700'}`}>
        {note?.text ?? (changed && !isNew ? <span className="text-muted-foreground">Not saved yet.</span> : '')}
      </p>

      <div className="mt-4 grid gap-8 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
        <div className="space-y-6">
          <fieldset>
            <legend className="text-sm font-medium text-foreground">Design</legend>
            <div role="radiogroup" aria-label="Email design" className="mt-2 grid grid-cols-2 gap-3">
              {info.designs.map((option) => {
                const on = design === option.key
                return (
                  <label
                    key={option.key}
                    className={`flex cursor-pointer flex-col gap-2 rounded-xl border p-2.5 transition-colors focus-within:ring-2 focus-within:ring-ring ${on ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border hover:bg-muted/40'}`}
                  >
                    <input type="radio" name="email-design" value={option.key} checked={on} onChange={() => setDesign(option.key)} className="sr-only" />
                    <div className="overflow-hidden rounded-lg border border-border">
                      <EmailThumbnail html={pictures[option.key]} />
                    </div>
                    <span className="flex items-start gap-2">
                      <span aria-hidden="true" className={`mt-0.5 flex size-4 flex-none items-center justify-center rounded-full border ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-border'}`}>
                        {on && <Check className="size-2.5" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-foreground">{option.name}</span>
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">{info.designs.find((option) => option.key === design)?.description}</p>
          </fieldset>

          <div>
            <label htmlFor="email-accent" className="block text-sm font-medium text-foreground">Accent colour</label>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                id="email-accent"
                type="color"
                value={EMAIL_HEX.test(accent) ? accent : info.defaultAccent}
                onChange={(event) => setAccent(event.target.value)}
                className="h-10 w-12 cursor-pointer rounded-md border border-border bg-background p-1"
              />
              <input
                aria-label="Accent colour as a code"
                value={accent}
                onChange={(event) => setAccent(event.target.value.trim())}
                maxLength={7}
                spellCheck={false}
                aria-invalid={!EMAIL_HEX.test(accent) || undefined}
                className="h-10 w-28 rounded-md border border-border bg-background px-3 font-mono text-sm"
              />
              <button type="button" onClick={() => setAccent(info.defaultAccent)} className="text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
                Reset to blue
              </button>
            </div>
            {!EMAIL_HEX.test(accent) && <p role="alert" className="mt-1.5 text-xs text-red-700">Use a colour code like #2563eb.</p>}
          </div>

          <div>
            <label htmlFor="email-footer" className="block text-sm font-medium text-foreground">Footer line <span className="font-normal text-muted-foreground">(optional)</span></label>
            <textarea
              id="email-footer"
              value={footerNote}
              onChange={(event) => setFooterNote(event.target.value)}
              rows={2}
              placeholder="An address, a phone number or a tagline"
              className="mt-1.5 w-full resize-none rounded-md border border-border bg-background px-3 py-2 text-sm"
            />
            <p className={`mt-1 text-xs ${footerNote.length > EMAIL_FOOTER_MAX ? 'text-red-700' : 'text-muted-foreground'}`}>
              Shown under your organisation&apos;s name at the end of every email. {footerNote.length}/{EMAIL_FOOTER_MAX}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-muted/40 p-3.5 text-xs leading-5 text-muted-foreground">
            <p className="font-medium text-foreground">Always added for you</p>
            {info.branding.name || info.branding.logoUrl ? (
              <p className="mt-1.5 flex items-center gap-2">
                {info.branding.logoUrl && <img src={info.branding.logoUrl} alt="" className="h-8 w-auto max-w-[120px] rounded" />}
                <span className="text-sm font-semibold text-foreground">{info.branding.name}</span>
              </p>
            ) : (
              <p className="mt-1">Your organisation has no logo or name set, so the top of the email is left empty. Add them in your organisation profile.</p>
            )}
            <p className="mt-1.5">Your logo and name at the top, and an Unsubscribe button at the end of every email.</p>
          </div>

          <details className="rounded-xl border border-border bg-muted/40 p-3.5 text-xs leading-5 text-muted-foreground">
            <summary className="cursor-pointer font-medium text-foreground">Make a message look designed</summary>
            <ul className="mt-2 space-y-1">
              <li><code className="rounded bg-background px-1">- Title: a sentence</code> a list item</li>
              <li><code className="rounded bg-background px-1">1. Title: a sentence</code> a numbered step</li>
              <li><code className="rounded bg-background px-1">&gt; A quote — Name</code> a pull quote</li>
              <li><code className="rounded bg-background px-1">Button text | https://link</code> on its own line: a button</li>
              <li><code className="rounded bg-background px-1">**bold**</code> and <code className="rounded bg-background px-1">==highlight==</code></li>
            </ul>
          </details>
        </div>

        <div className="min-w-0 lg:sticky lg:top-4 lg:self-start">
          <p className="mb-2 text-xs font-medium text-muted-foreground">
            Preview: an example message in the {info.designs.find((option) => option.key === design)?.name ?? ''} design
          </p>
          <EmailThumbnail html={pictures[design]} scrollHeight={720} label="Preview of the email" />
        </div>
      </div>
    </div>
  )
}
