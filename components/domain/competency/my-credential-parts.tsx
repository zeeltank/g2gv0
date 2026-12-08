'use client'

import React, { useState } from 'react'
import { FileCheck2, Paperclip, Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select } from '@/components/ui/select'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { StatusBadge } from '@/components/ui/status-badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { NEVER_EXPIRES_HELP } from '@/lib/competency/expiry-window'
import {
  ATTACHMENT_HELP,
  CREDENTIAL_TYPE_OPTIONS,
  formFrom,
  formProblem,
  canChange,
  lockReason,
  payloadFrom,
  standingOf,
  type CredentialForm,
} from '@/lib/competency/my-credentials'
import { CERTIFICATE_BUTTON, canIssueCertificate, type CertificateSubject } from '@/lib/competency/credential-certificate'
import type { MyCertificationItem, MyCredentialPayload } from '@/services/competency/my-certifications'
import type { MyCredentialAttachment, MyCredentialResult } from '@/hooks/use-my-certifications'
import type { CertificateFailure } from '@/hooks/use-credential-certificate'

/**
 * THE PARTS OF "ADD A CREDENTIAL" ON MY CERTIFICATIONS (PL4a, 7 Dec 2026), as props-only components so they are tested without a server.
 *
 * `MyCredentialStatus` says where a credential stands with HR (waiting / verified / rejected with HR's reason) in one chip and one sentence. `MyCredentialDialog` is the add / edit
 * form, in the words of HR's own dialog (QF14: "Credential name", "Issuing authority", "Valid from", "Valid until", "Leave empty if it never expires."). The rules it mirrors and the
 * wording are in lib/competency/my-credentials.ts; the server is what enforces them.
 */

/** The chip and the one sentence under it. A rejected credential shows HR's reason, or says there is none. */
export function MyCredentialStatus({ item }: { item: MyCertificationItem }) {
  const standing = standingOf(item)
  const locked = lockReason(item)

  return (
    <div data-testid="credential-standing" data-standing={standing.key} className="space-y-1">
      <StatusBadge variant={standing.tone} label={standing.label} />
      <p className="text-xs text-muted-foreground">{standing.sentence}</p>
      {locked && standing.key === 'waiting' ? <p className="text-xs text-muted-foreground">{locked}</p> : null}
    </div>
  )
}

/**
 * Edit, attach a file and withdraw - offered ONLY while the credential is the person's own and HR has not decided on it (`can_edit`). Anything else renders nothing: the server would
 * refuse it, and a button that always answers "no" is worse than no button. An older server sends no `can_edit`, so nothing is offered there either.
 */
export function MyCredentialActions({
  item,
  onEdit,
  onAttach,
  onWithdraw,
}: {
  item: MyCertificationItem
  onEdit: (item: MyCertificationItem) => void
  onAttach: (item: MyCertificationItem) => void
  onWithdraw: (item: MyCertificationItem) => void
}) {
  if (!canChange(item)) return null
  const name = item.name ?? 'credential'

  return (
    <div className="mt-3 flex flex-wrap gap-2" data-testid="my-credential-actions">
      <Button variant="outline" size="sm" onClick={() => onEdit(item)} aria-label={`Edit ${name}`}>
        <Pencil className="w-4 h-4 mr-1.5" />
        Edit
      </Button>
      <Button variant="outline" size="sm" onClick={() => onAttach(item)} aria-label={`Attach a file to ${name}`}>
        <Paperclip className="w-4 h-4 mr-1.5" />
        Attach a file
      </Button>
      {/* Withdraw removes the credential, so it is set apart from the two that change it. */}
      <Button variant="outline" size="sm" className="sm:ml-auto" onClick={() => onWithdraw(item)} aria-label={`Withdraw ${name}`}>
        <Trash2 className="w-4 h-4 mr-1.5" />
        Withdraw
      </Button>
    </div>
  )
}

/**
 * "Download certificate" (PL4c, 7 Dec 2026) - the one control both screens use: HR's register detail and the person's own My Certifications.
 *
 * Shown ONLY for a credential HR has verified (and not revoked): the server would refuse anything else, and a button that always answers "no" is worse than none. It disappears for the rest of
 * the visit when the server has no such endpoint (`unavailable`, an older back end), says it is working, and shows a refusal under the button of the credential it is about.
 */
export function CredentialCertificateAction({
  item,
  busy,
  unavailable,
  failure,
  onDownload,
  className = 'mt-3',
}: {
  item: CertificateSubject
  busy: boolean
  unavailable: boolean
  failure: CertificateFailure | null
  onDownload: (item: CertificateSubject) => void
  className?: string
}) {
  if (!canIssueCertificate(item)) return null
  const name = item.name ?? 'credential'
  const refusal = failure && failure.id === item.id ? failure.message : null

  // The server has no such endpoint: no button for the rest of the visit, but the row that was clicked says why once.
  if (unavailable) {
    return refusal ? (
      <p role="alert" data-testid="credential-certificate" className={`${className} text-xs text-muted-foreground`}>
        {refusal}
      </p>
    ) : null
  }

  return (
    <div className={`${className} space-y-1.5`} data-testid="credential-certificate">
      <Button variant="outline" size="sm" onClick={() => onDownload(item)} disabled={busy} aria-label={`${CERTIFICATE_BUTTON} for ${name}`}>
        <FileCheck2 className="w-4 h-4 mr-1.5" />
        {busy ? 'Preparing certificate…' : CERTIFICATE_BUTTON}
      </Button>
      {refusal ? (
        <p role="alert" className="text-xs text-destructive">
          {refusal}
        </p>
      ) : null}
    </div>
  )
}

export interface CredentialCompetency {
  id: number
  name: string
  code: string | null
}

export interface MyCredentialDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The credential being changed, or null to add a new one. */
  initial: MyCertificationItem | null
  /** The competencies the person may say the credential supports. Empty = the field says there is nothing to pick. */
  competencies: CredentialCompetency[]
  saving: boolean
  /** Sends the form. `payload` holds only what is to be sent (everything with a value when adding; only what changed when editing). */
  onSubmit: (payload: Partial<MyCredentialPayload>, attachment: MyCredentialAttachment | null) => Promise<MyCredentialResult>
}

export function MyCredentialDialog({ open, onOpenChange, initial, competencies, saving, onSubmit }: MyCredentialDialogProps) {
  const [form, setForm] = useState<CredentialForm>(() => formFrom(initial))
  const [file, setFile] = useState<File | null>(null)
  const [link, setLink] = useState('')
  const [error, setError] = useState<string | null>(null)

  // Reset whenever the dialog opens for a different credential. Derived during render (not in an effect) to satisfy the set-state-in-effect rule.
  const formKey = `${open ? 'open' : 'closed'}:${initial?.id ?? 'new'}`
  const [lastKey, setLastKey] = useState(formKey)
  if (formKey !== lastKey) {
    setLastKey(formKey)
    setForm(formFrom(initial))
    setFile(null)
    setLink('')
    setError(null)
  }

  const set = (key: keyof CredentialForm) => (value: string) => setForm((current) => ({ ...current, [key]: value }))
  const editing = initial !== null

  const submit = async () => {
    const problem = formProblem(form)
    if (problem) {
      setError(problem)
      return
    }
    const payload = payloadFrom(form, editing ? formFrom(initial) : null)
    const wantsAttachment = Boolean(file) || link.trim() !== ''
    if (editing && Object.keys(payload).length === 0 && !wantsAttachment) {
      onOpenChange(false)
      return
    }
    const attachment = wantsAttachment ? { title: form.name.trim().slice(0, 191), file, link: link.trim() || undefined } : null
    const result = await onSubmit(payload, attachment)
    if (result.ok) {
      onOpenChange(false)
    } else {
      setError(result.message)
    }
  }

  const competencyOptions = [
    { value: '', label: 'Not linked to a competency' },
    ...competencies.map((c) => ({ value: String(c.id), label: c.name, hint: c.code })),
  ]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto" data-testid="credential-dialog">
        <DialogHeader>
          <DialogTitle>{editing ? 'Edit credential' : 'Add a credential'}</DialogTitle>
          <DialogDescription>
            {editing
              ? 'Change a credential HR has not checked yet. Once HR verifies or rejects it, it can no longer be changed.'
              : 'Tell HR about a professional credential you hold: who issued it, its number and, where it applies, how long it is valid. HR will verify it. Certificates you earn by completing a course appear on this page by themselves.'}
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="credential-name" className="text-xs font-semibold text-muted-foreground">Credential name *</label>
            <Input
              id="credential-name"
              value={form.name}
              onChange={(e) => set('name')(e.target.value)}
              placeholder="e.g. PMP - Project Management Professional"
              className="mt-1"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground">Credential type</label>
            <Select
              value={form.certificationType}
              onChange={set('certificationType')}
              options={CREDENTIAL_TYPE_OPTIONS}
              placeholder="Select type"
              aria-label="Credential type"
              className="mt-1 w-full"
            />
          </div>
          <div>
            <label htmlFor="credential-issuer" className="text-xs font-semibold text-muted-foreground">Issuing authority</label>
            <Input id="credential-issuer" value={form.issuingBody} onChange={(e) => set('issuingBody')(e.target.value)} placeholder="e.g. PMI" className="mt-1" />
          </div>
          <div>
            <label htmlFor="credential-number" className="text-xs font-semibold text-muted-foreground">Credential ID</label>
            <Input id="credential-number" value={form.credentialId} onChange={(e) => set('credentialId')(e.target.value)} placeholder="e.g. PMP-7845123" className="mt-1" />
          </div>
          <div>
            <label htmlFor="credential-from" className="text-xs font-semibold text-muted-foreground">Valid from</label>
            <Input id="credential-from" type="date" value={form.issuedDate} onChange={(e) => set('issuedDate')(e.target.value)} className="mt-1" />
          </div>
          <div>
            <label htmlFor="credential-until" className="text-xs font-semibold text-muted-foreground">Valid until</label>
            <Input id="credential-until" type="date" value={form.expiryDate} onChange={(e) => set('expiryDate')(e.target.value)} className="mt-1" />
            <p className="mt-1 text-xs text-muted-foreground">{NEVER_EXPIRES_HELP}</p>
          </div>
          <div className="sm:col-span-2">
            <label className="text-xs font-semibold text-muted-foreground">Competency it supports (optional)</label>
            {competencies.length > 0 || form.competencyId ? (
              <SearchableSelect
                options={competencyOptions}
                value={form.competencyId}
                onChange={set('competencyId')}
                placeholder="Not linked to a competency"
                searchPlaceholder="Search competencies"
                className="mt-1 w-full"
                aria-label="Competency it supports"
              />
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">There are no competencies to choose from yet. You can link one later.</p>
            )}
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="credential-notes" className="text-xs font-semibold text-muted-foreground">Notes for HR</label>
            <Textarea id="credential-notes" value={form.notes} onChange={(e) => set('notes')(e.target.value)} rows={2} className="mt-1" />
          </div>
          <div>
            <label htmlFor="credential-file" className="text-xs font-semibold text-muted-foreground">Certificate file</label>
            <Input
              id="credential-file"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="mt-1"
            />
            <p className="mt-1 text-xs text-muted-foreground">{ATTACHMENT_HELP}</p>
          </div>
          <div>
            <label htmlFor="credential-link" className="text-xs font-semibold text-muted-foreground">or a link to it</label>
            <Input id="credential-link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://..." className="mt-1" />
          </div>
        </div>

        {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}

        <DialogFooter className="mt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Submit for verification'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export interface MyCredentialAttachDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The credential the file is for (its name is the document's title). */
  name: string
  saving: boolean
  onSubmit: (attachment: MyCredentialAttachment) => Promise<MyCredentialResult>
}

/** Attach a file or a link to a credential that still waits for HR. */
export function MyCredentialAttachDialog({ open, onOpenChange, name, saving, onSubmit }: MyCredentialAttachDialogProps) {
  const [file, setFile] = useState<File | null>(null)
  const [link, setLink] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (!file && !link.trim()) {
      setError('Attach a file or provide a link.')
      return
    }
    const result = await onSubmit({ title: name.slice(0, 191), file, link: link.trim() || undefined })
    if (result.ok) {
      setFile(null)
      setLink('')
      setError(null)
      onOpenChange(false)
    } else {
      setError(result.message)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Attach a file</DialogTitle>
          <DialogDescription>Add the certificate for {name}, or a link to where it is hosted. HR sees it when verifying.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div>
            <label htmlFor="attach-file" className="text-xs font-semibold text-muted-foreground">Certificate file</label>
            <Input id="attach-file" type="file" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="mt-1" />
            <p className="mt-1 text-xs text-muted-foreground">{ATTACHMENT_HELP}</p>
          </div>
          <div>
            <label htmlFor="attach-link" className="text-xs font-semibold text-muted-foreground">or a link to it</label>
            <Input id="attach-link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://..." className="mt-1" />
          </div>
        </div>
        {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? 'Attaching…' : 'Attach'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
