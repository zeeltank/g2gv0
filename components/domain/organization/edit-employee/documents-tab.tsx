'use client'

import { useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { DocumentViewer } from '@/components/shared/business/document-viewer'
import { Field } from '@/components/shared/scaffolds/form-field'
import { FormLayout } from '@/components/shared/scaffolds/form-layout'
import { useConfirm } from '@/components/shared/scaffolds/use-confirm'
import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { accountService, type AccountDocument, type DocumentTypeChoices } from '@/services/account'
import type { DrawerEmployee } from './profile/employee-model'
import { Loading, PlainState, Purpose } from './profile/parts'
import { dayText, saveBlob, sentenceOf, sizeText, statusOf } from './profile/shared'
import { useLoaded } from './profile/use-loaded'

type Filed = { rows: AccountDocument[]; types: DocumentTypeChoices }

const CERTIFICATE_TYPES = ['lms_certificate', 'competency_certificate']

export const DOCUMENTS_REFUSED = "You do not have access to this person's documents."

/** The problem with what was typed for a new document, or null. The title length is the server's own rule (3 to 191). */
export function documentProblems(input: { type: string; title: string; file: File | null }): { type?: string; title?: string; file?: string } {
  const problems: { type?: string; title?: string; file?: string } = {}
  if (input.type === '') problems.type = 'Choose what kind of document it is.'
  const title = input.title.trim()
  if (title === '') problems.title = 'Give the document a title.'
  else if (title.length < 3) problems.title = 'A title needs at least 3 characters.'
  else if (title.length > 191) problems.title = 'A title can be up to 191 characters.'
  if (input.file === null) problems.file = 'Choose a file.'
  return problems
}

/**
 * The files kept on one person's record (certificates have their own tab). Everyone who may open the list can view and download; HR can add and remove. The list is the
 * Document Library's own, so this and the person's own screen cannot disagree.
 */
export function DocumentsTab({ employee, canEdit, libraryHref, onNotice, onChanged }: {
  employee: DrawerEmployee
  canEdit: boolean
  /** Where the Document Library is for this person, or null when they may not open it (the link is then not drawn). */
  libraryHref: string | null
  onNotice: (message: string) => void
  onChanged?: () => void
}) {
  const { user } = useAuth()
  const context = useMemo(() => getLaravelContext(user), [user])
  const employeeId = Number(employee.id)

  const { state, reload, refreshing } = useLoaded<Filed>(`documents-${employeeId}`, async () => {
    const response = await accountService.employeeDocuments(context, employeeId, 'files')
    // The certificates the Learning and Competency areas index in the Library have their own tab. A server that does not know `kind` yet sends them here too, so they are left out here as well.
    const rows = (response.data ?? []).filter((row) => !CERTIFICATE_TYPES.includes(row.document_type ?? ''))
    return { rows, types: response.document_types ?? { personnel: {}, organization: {} } }
  })

  const [adding, setAdding] = useState(false)
  const [type, setType] = useState('')
  const [title, setTitle] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [fileKey, setFileKey] = useState(0)
  const [problems, setProblems] = useState<ReturnType<typeof documentProblems>>({})
  const [sending, setSending] = useState(false)
  const [sendProblem, setSendProblem] = useState('')

  const [viewing, setViewing] = useState<AccountDocument | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const { confirm, confirmDialog } = useConfirm()
  const addButton = useRef<HTMLButtonElement>(null)

  const closeForm = () => {
    setAdding(false)
    setType('')
    setTitle('')
    setFile(null)
    setFileKey((key) => key + 1)
    setProblems({})
    setSendProblem('')
    // The button that opened the form stays on screen; focus goes back to it from the Cancel button that is about to disappear.
    addButton.current?.focus()
  }

  const upload = async () => {
    if (sending) return
    const found = documentProblems({ type, title, file })
    if (Object.keys(found).length > 0 || file === null) {
      setProblems(found)
      return
    }

    setSending(true)
    setSendProblem('')
    try {
      const body = new FormData()
      // `document`, as the person's own screen sends it.
      body.append('document', file)
      body.append('title', title.trim())
      body.append('document_type', type)
      body.append('category', 'personnel')
      await accountService.uploadEmployeeDocument(employeeId, body)
      closeForm()
      onNotice('Document added')
      onChanged?.()
      reload()
    } catch (cause) {
      setSendProblem(sentenceOf(cause, 'That document could not be added'))
    } finally {
      setSending(false)
    }
  }

  const download = async (row: AccountDocument) => {
    setBusyId(row.id)
    try {
      saveBlob(await accountService.fetchDocument(row.id), row.original_file_name || row.title || 'document')
    } catch (cause) {
      onNotice(sentenceOf(cause, 'That document could not be downloaded'))
    } finally {
      setBusyId(null)
    }
  }

  const remove = async (row: AccountDocument) => {
    const yes = await confirm({
      title: 'Remove this document?',
      description: `"${row.title || 'This document'}" will no longer be on this person's record, or on their own.`,
      confirmLabel: 'Remove',
    })
    if (!yes) return
    setBusyId(row.id)
    try {
      await accountService.deleteEmployeeDocument(context, employeeId, row.id)
      onNotice('Document removed')
      onChanged?.()
      reload()
    } catch (cause) {
      onNotice(sentenceOf(cause, 'That document could not be removed'))
    } finally {
      setBusyId(null)
    }
  }

  const toolbar = (
    <div className="flex flex-wrap items-center gap-3">
      {canEdit && (
        <Button ref={addButton} type="button" size="sm" aria-expanded={adding} onClick={() => { if (adding) closeForm(); else setAdding(true) }}>Add document</Button>
      )}
      {libraryHref && <Link href={libraryHref} className="text-sm text-primary underline-offset-4 hover:underline">Open in Document Library</Link>}
    </div>
  )

  if (state.status === 'loading') return <div className="space-y-5"><Purpose>Files kept on this person’s record.</Purpose><Loading>Loading documents…</Loading></div>

  if (state.status === 'failed') {
    return (
      <div className="space-y-5">
        <Purpose>Files kept on this person’s record.</Purpose>
        <PlainState tone="error" action={<Button type="button" variant="outline" size="sm" onClick={reload}>Try again</Button>}>
          {statusOf(state.cause) === 403 ? DOCUMENTS_REFUSED : sentenceOf(state.cause, 'Documents could not be loaded')}
        </PlainState>
      </div>
    )
  }

  const { rows, types } = state.value
  const typeOptions = Object.entries(types.personnel).map(([value, label]) => ({ value, label }))
  const typeLabel = (key: string | null) => (key ? (types.personnel[key] ?? types.organization[key] ?? key) : '')

  return (
    <div className="space-y-5" aria-busy={refreshing}>
      <Purpose>Files kept on this person’s record.</Purpose>
      {toolbar}

      {adding && (
        <FormLayout onSubmit={() => { void upload() }}>
          <fieldset disabled={sending} className="m-0 grid min-w-0 gap-4 border-0 p-0 sm:grid-cols-3">
            <Field label="Type" required error={problems.type}>
              {(control) => (
                <Select
                  id={control.id}
                  aria-label="Document type"
                  value={type}
                  onChange={(value) => { setType(value); setProblems((previous) => ({ ...previous, type: undefined })) }}
                  options={typeOptions}
                  placeholder={typeOptions.length === 0 ? 'No document types yet' : 'Choose a type'}
                  disabled={typeOptions.length === 0}
                />
              )}
            </Field>
            <Field label="Title" required error={problems.title}>
              {(control) => <Input {...control} value={title} maxLength={191} autoComplete="off" onChange={(event) => { setTitle(event.target.value); setProblems((previous) => ({ ...previous, title: undefined })) }} />}
            </Field>
            <Field label="File" required error={problems.file}>
              {(control) => <Input {...control} key={fileKey} type="file" onChange={(event) => { setFile(event.target.files?.[0] ?? null); setProblems((previous) => ({ ...previous, file: undefined })) }} />}
            </Field>
          </fieldset>
          {typeOptions.length === 0 && <p className="text-sm text-muted-foreground">No document types have been set up, so nothing can be added yet.</p>}
          {sendProblem && <p role="alert" className="text-sm text-destructive">{sendProblem}</p>}
          <div className="flex items-center gap-2">
            <Button type="submit" disabled={sending}>{sending ? 'Adding…' : 'Add'}</Button>
            <Button type="button" variant="outline" disabled={sending} onClick={closeForm}>Cancel</Button>
          </div>
        </FormLayout>
      )}

      {rows.length === 0 ? (
        <PlainState>{canEdit ? 'No documents on file yet. Anything the person adds themselves will appear here too.' : 'No documents on file.'}</PlainState>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Type</TableHead>
              <TableHead>Title</TableHead>
              <TableHead>Added</TableHead>
              <TableHead className="text-right">Size</TableHead>
              <TableHead><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell>{typeLabel(row.document_type)}</TableCell>
                <TableCell className="font-medium">{row.title || row.original_file_name || 'Untitled'}</TableCell>
                <TableCell className="whitespace-nowrap tabular-nums text-muted-foreground">{dayText(row.created_at)}</TableCell>
                <TableCell className="whitespace-nowrap text-right tabular-nums text-muted-foreground">{sizeText(row.size)}</TableCell>
                <TableCell>
                  <div className="flex items-center justify-end gap-1">
                    <Button type="button" variant="ghost" size="sm" aria-label={`View ${row.title || 'document'}`} onClick={() => setViewing(row)}>View</Button>
                    <Button type="button" variant="ghost" size="sm" disabled={busyId !== null} aria-label={`Download ${row.title || 'document'}`} onClick={() => { void download(row) }}>Download</Button>
                    {canEdit && <Button type="button" variant="ghost" size="sm" disabled={busyId !== null} aria-label={`Remove ${row.title || 'document'}`} onClick={() => { void remove(row) }}>Remove</Button>}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <DocumentViewer
        open={viewing !== null}
        onOpenChange={(next) => { if (!next) setViewing(null) }}
        documentId={viewing?.id ?? null}
        title={viewing?.title ?? ''}
        mimeType={viewing?.mime_type}
        fileName={viewing?.original_file_name}
      />
      {confirmDialog}
    </div>
  )
}
