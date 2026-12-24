'use client'

import { useEffect, useState } from 'react'
import { Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { emptySisterForm, monogramOf, sisterFormOf, sisterInput, sisterProblem, type SisterForm } from './organization-profile-model'

/** A sister company as the profile read returns it. `logo_url` is the address of the stored logo, where the server gives one. */
export type SisterRecord = {
  id: number
  legal_name?: string | null
  cin?: string | null
  industry?: string | null
  registered_address?: string | null
  employee_count?: string | number | null
  logo?: string | null
  logo_url?: string | null
}

export type SisterLogoChoice = {
  /** A new picture, or null to leave the logo as it is. */
  file: File | null
  /** The stored logo is to be taken away. */
  remove: boolean
}

export type SisterSave = (input: ReturnType<typeof sisterInput>, logo: SisterLogoChoice) => void

const LOGO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
/** What the server accepts: a picture of at most 5 MB. */
const LOGO_LIMIT = 5 * 1024 * 1024

/**
 * One sister company: the same dialog adds a new one (`sister` is null) and changes one that exists.
 *
 * Only what a card shows is asked: the legal name (the one thing a card cannot be drawn without), the registration number, the industry, the registered address, how many
 * people work there, and a logo. Whatever else the record holds (tax numbers, phone, e-mail, website) is not touched by saving here: only the boxes below are sent.
 *
 * The dialog is mounted when it opens and removed when it closes, so each opening starts from the record, not from what was typed last time.
 */
export function SisterCompanyDialog({
  sister,
  saving,
  error,
  onCancel,
  onSave,
}: {
  sister: SisterRecord | null
  saving: boolean
  /** Why the last save was refused, in the server's words. */
  error: string | null
  onCancel: () => void
  onSave: SisterSave
}) {
  const editing = sister !== null
  const [form, setForm] = useState<SisterForm>(() => (sister ? sisterFormOf(sister) : emptySisterForm()))
  const [file, setFile] = useState<File | null>(null)
  const [removed, setRemoved] = useState(false)
  const [logoError, setLogoError] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [triedToSave, setTriedToSave] = useState(false)

  // Without this every picture somebody previews leaks for the life of the tab.
  useEffect(() => {
    if (!preview) return
    return () => URL.revokeObjectURL(preview)
  }, [preview])

  const set = (field: keyof SisterForm, value: string) => setForm((current) => ({ ...current, [field]: value }))

  const stored = !removed && Boolean(sister?.logo)
  const shown = file ? preview : stored ? (sister?.logo_url ?? null) : null
  const hasLogo = file !== null || stored
  const problem = triedToSave ? sisterProblem(form) : null

  function pick(picked: File | null) {
    if (!picked) return
    if (!LOGO_TYPES.includes(picked.type)) {
      setLogoError('The logo must be a JPG, PNG, WebP or GIF picture.')
      return
    }
    if (picked.size > LOGO_LIMIT) {
      setLogoError('The logo must be smaller than 5 MB.')
      return
    }
    let url: string | null = null
    try {
      url = URL.createObjectURL(picked)
    } catch {
      // A browser that cannot preview the picture still sends it.
    }
    setLogoError(null)
    setFile(picked)
    setRemoved(false)
    setPreview(url)
  }

  function takeAway() {
    setLogoError(null)
    setFile(null)
    setPreview(null)
    setRemoved(true)
  }

  function submit() {
    setTriedToSave(true)
    if (sisterProblem(form) !== null) return
    onSave(sisterInput(form), { file, remove: removed && Boolean(sister?.logo) })
  }

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !saving) onCancel() }}>
      <DialogContent className="max-w-lg">
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit sister company' : 'Add sister company'}</DialogTitle>
            <DialogDescription>A subsidiary or branch of this company.</DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-foreground">
                Legal name
                <span className="ml-0.5 text-primary" aria-hidden="true">*</span>
              </span>
              <Input
                value={form.legal_name}
                onChange={(event) => set('legal_name', event.target.value)}
                maxLength={191}
                autoComplete="off"
                aria-required="true"
                aria-invalid={problem ? true : undefined}
              />
              {problem && <span role="alert" className="text-xs text-destructive">{problem}</span>}
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5">
                <span className="text-sm font-medium text-foreground">Registration number</span>
                <Input value={form.cin} onChange={(event) => set('cin', event.target.value)} maxLength={191} autoComplete="off" />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-sm font-medium text-foreground">Industry</span>
                <Input value={form.industry} onChange={(event) => set('industry', event.target.value)} maxLength={191} autoComplete="off" />
              </label>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-foreground">Registered address</span>
              <Input value={form.registered_address} onChange={(event) => set('registered_address', event.target.value)} autoComplete="off" />
            </label>

            <label className="flex flex-col gap-1.5 sm:w-1/2">
              <span className="text-sm font-medium text-foreground">Employees</span>
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                value={form.employee_count}
                onChange={(event) => set('employee_count', event.target.value)}
              />
            </label>

            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-foreground">Logo</span>
              <div className="flex items-center gap-3">
                <div
                  className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-secondary text-sm font-semibold text-secondary-foreground"
                  aria-hidden="true"
                >
                  {shown ? <img src={shown} alt="" className="size-full bg-card object-contain" /> : monogramOf(form.legal_name)}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {/* A label drawn as a button: the file box inside it is the one control, so there is one tab stop and Enter or Space opens the picker. */}
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="relative overflow-hidden has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50"
                  >
                    <label>
                      <Upload aria-hidden="true" />
                      {hasLogo ? 'Replace logo' : 'Choose logo'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif"
                        aria-label="Logo file"
                        className="absolute inset-0 cursor-pointer opacity-0"
                        onChange={(event) => {
                          const picked = event.target.files?.[0] ?? null
                          // So picking the same file twice in a row still fires onChange.
                          event.target.value = ''
                          pick(picked)
                        }}
                      />
                    </label>
                  </Button>
                  {hasLogo && (
                    <Button type="button" variant="ghost" size="sm" onClick={takeAway}>
                      Remove logo
                    </Button>
                  )}
                </div>
              </div>
              {logoError && <p role="alert" className="text-xs text-destructive">{logoError}</p>}
              {file && !logoError && <p className="text-xs text-muted-foreground">{file.name} is saved when you press {editing ? 'Save' : 'Add sister company'}.</p>}
              {removed && sister?.logo && !file && <p className="text-xs text-muted-foreground">The logo is taken away when you press Save.</p>}
            </div>
          </div>

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? (editing ? 'Saving…' : 'Adding…') : editing ? 'Save' : 'Add sister company'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
