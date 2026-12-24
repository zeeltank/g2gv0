'use client'

import { useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatusBadge } from '@/components/ui/status-badge'
import { DocumentViewer } from '@/components/shared/business/document-viewer'
import { Field } from '@/components/shared/scaffolds/form-field'
import { FormLayout } from '@/components/shared/scaffolds/form-layout'
import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { apiClient } from '@/services/core'
import { accountService } from '@/services/account'
import { employeeRecordService, type EmployeeCertificate, type EmployeeCertificateList } from '@/services/organization/employee-record'
import { chipOf, countsLine, datesLine, EXPIRING_DAYS, fileNameFor, sourceLine } from './profile/certificate-model'
import type { DrawerEmployee } from './profile/employee-model'
import { Loading, PlainState, Purpose } from './profile/parts'
import { dataOf, readProblem, saveBlob, sentenceOf, statusOf } from './profile/shared'
import { useLoaded } from './profile/use-loaded'

export const CERTIFICATES_REFUSED = "You do not have access to this person's certificates."

/** What a certificate added here is filed as in the Document Library (a type that exists in the Library's own list). */
const CERTIFICATE_TYPE = 'certificate'

/**
 * The certificates a person holds: ones earned in a course, ones from the competency framework, and ones somebody filed. What each one is and whether it still holds comes
 * from the server; this tab says it plainly and hands over the file. Files are fetched with the sign-in in a header, never with a token in an address.
 */
export function CertificatesTab({ employee, canEdit, libraryHref = null, onNotice, onChanged }: {
  employee: DrawerEmployee
  canEdit: boolean
  /** Where the Document Library is, for the people whose menu grants it (null otherwise: then no row offers the link). */
  libraryHref?: string | null
  onNotice: (message: string) => void
  onChanged?: () => void
}) {
  const { user } = useAuth()
  const context = useMemo(() => getLaravelContext(user), [user])
  const employeeId = Number(employee.id)

  const { state, reload, refreshing } = useLoaded<EmployeeCertificateList>(
    `certificates-${employeeId}`,
    async () => dataOf(await employeeRecordService.certificates(context, employeeId)),
  )

  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [fileKey, setFileKey] = useState(0)
  const [problems, setProblems] = useState<{ title?: string; file?: string }>({})
  const [sending, setSending] = useState(false)
  const [sendProblem, setSendProblem] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [viewing, setViewing] = useState<EmployeeCertificate | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)

  const closeForm = () => {
    setAdding(false)
    setTitle('')
    setFile(null)
    setFileKey((key) => key + 1)
    setProblems({})
    setSendProblem('')
    addButton.current?.focus()
  }

  const upload = async () => {
    if (sending) return
    const found: { title?: string; file?: string } = {}
    const name = title.trim()
    if (name === '') found.title = 'Give the certificate a title.'
    else if (name.length < 3) found.title = 'A title needs at least 3 characters.'
    else if (name.length > 191) found.title = 'A title can be up to 191 characters.'
    if (file === null) found.file = 'Choose a file.'
    if (Object.keys(found).length > 0 || file === null) {
      setProblems(found)
      return
    }

    setSending(true)
    setSendProblem('')
    try {
      const body = new FormData()
      body.append('document', file)
      body.append('title', name)
      body.append('document_type', CERTIFICATE_TYPE)
      body.append('category', 'personnel')
      await accountService.uploadEmployeeDocument(employeeId, body)
      closeForm()
      onNotice('Certificate added')
      onChanged?.()
      reload()
    } catch (cause) {
      setSendProblem(sentenceOf(cause, 'That certificate could not be added'))
    } finally {
      setSending(false)
    }
  }

  const download = async (certificate: EmployeeCertificate) => {
    if (!certificate.download) return
    setBusyId(certificate.id)
    try {
      const blob = await apiClient.getBlob(certificate.download.path)
      saveBlob(blob, fileNameFor(certificate.title, blob.type))
    } catch (cause) {
      onNotice(sentenceOf(cause, 'That certificate could not be downloaded'))
    } finally {
      setBusyId(null)
    }
  }

  const purpose = <Purpose>Certificates this person holds, and when they run out.</Purpose>

  if (state.status === 'loading') return <div className="space-y-5">{purpose}<Loading>Loading certificates…</Loading></div>

  if (state.status === 'failed') {
    return (
      <div className="space-y-5">
        {purpose}
        <PlainState tone="error" action={<Button type="button" variant="outline" size="sm" onClick={reload}>Try again</Button>}>
          {statusOf(state.cause) === 403 ? CERTIFICATES_REFUSED : readProblem(state.cause, 'Certificates could not be loaded')}
        </PlainState>
      </div>
    )
  }

  const { items, counts } = state.value
  const anyExpiring = items.some((item) => item.state === 'expiring')

  return (
    <div className="space-y-5" aria-busy={refreshing}>
      {purpose}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {items.length > 0 && <p className="text-sm text-muted-foreground tabular-nums">{countsLine(counts)}</p>}
        {canEdit && (
          <Button ref={addButton} type="button" size="sm" aria-expanded={adding} onClick={() => { if (adding) closeForm(); else setAdding(true) }}>
            Add certificate
          </Button>
        )}
      </div>

      {adding && (
        <FormLayout onSubmit={() => { void upload() }}>
          <fieldset disabled={sending} className="m-0 grid min-w-0 gap-4 border-0 p-0 sm:grid-cols-2">
            <Field label="Title" required error={problems.title}>
              {(control) => <Input {...control} value={title} maxLength={191} autoComplete="off" onChange={(event) => { setTitle(event.target.value); setProblems((previous) => ({ ...previous, title: undefined })) }} />}
            </Field>
            <Field label="File" required error={problems.file}>
              {(control) => <Input {...control} key={fileKey} type="file" onChange={(event) => { setFile(event.target.files?.[0] ?? null); setProblems((previous) => ({ ...previous, file: undefined })) }} />}
            </Field>
          </fieldset>
          {sendProblem && <p role="alert" className="text-sm text-destructive">{sendProblem}</p>}
          <div className="flex items-center gap-2">
            <Button type="submit" disabled={sending}>{sending ? 'Adding…' : 'Add'}</Button>
            <Button type="button" variant="outline" disabled={sending} onClick={closeForm}>Cancel</Button>
          </div>
        </FormLayout>
      )}

      {items.length === 0 ? (
        <PlainState>No certificates yet. Ones earned in a course appear here on their own.</PlainState>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {items.map((certificate) => {
            const chip = chipOf(certificate.state, certificate.days_to_expiry)
            const dates = datesLine(certificate)
            const source = sourceLine(certificate)
            return (
              <li key={certificate.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3">
                <div className="min-w-0 space-y-1">
                  <p className="break-words text-sm font-medium text-foreground">{certificate.title}</p>
                  {source && <p className="break-words text-sm text-muted-foreground">{source}</p>}
                  {dates && <p className="text-sm tabular-nums text-muted-foreground">{dates}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <StatusBadge variant={chip.variant} size="sm">{chip.label}</StatusBadge>
                  {certificate.library_document_id !== null && (
                    <Button type="button" variant="ghost" size="sm" aria-label={`View ${certificate.title}`} onClick={() => setViewing(certificate)}>View</Button>
                  )}
                  {certificate.download && (
                    <Button type="button" variant="ghost" size="sm" disabled={busyId !== null} aria-label={`Download ${certificate.title}`} onClick={() => { void download(certificate) }}>Download</Button>
                  )}
                  {certificate.library_document_id !== null && libraryHref && (
                    <Button asChild variant="ghost" size="sm">
                      <Link href={`${libraryHref}?open=${certificate.library_document_id}`} aria-label={`Open ${certificate.title} in Library`}>Open in Library</Link>
                    </Button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {anyExpiring && <p className="text-xs text-muted-foreground">Expires soon means within {EXPIRING_DAYS} days.</p>}

      <DocumentViewer
        open={viewing !== null}
        onOpenChange={(next) => { if (!next) setViewing(null) }}
        documentId={viewing?.library_document_id ?? null}
        title={viewing?.title ?? ''}
      />
    </div>
  )
}
