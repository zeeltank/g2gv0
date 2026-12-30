'use client'

import * as React from 'react'
import { Download, FileText, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { saveBlob } from '@/components/domain/hrms/hrit/payroll-management/shared/payroll-shell'
import type { LaravelContext } from '@/lib/laravel-context'
import {
  FILED_INTRO,
  FILED_TITLE,
  LOADING_FILED,
  NOTHING_FILED,
  PREPARING,
  downloadFailure,
  filedFailure,
  rowsOf,
  type FiledFailure,
  type FiledRow,
} from '@/lib/hrms/filed-documents'
import { accountService } from '@/services/account'

/**
 * My HR -> "Documents filed for you": the letters and certificates filed on the record of a person who has left (a relieving letter, an experience letter).
 *
 * Once a person's work access is closed the server keeps two things about documents open for them, and this card is exactly those two: the list of what is filed on their own record
 * (GET account/documents) and the download of one document (GET account/documents/{id}/download). Nothing else about documents is open to them, so nothing else is here: no upload, no remove,
 * no share, no rename, no folders. `service` is typed as those two calls and no more, so a third cannot be added without the type saying so.
 *
 * The document is FETCHED with the person's credential in a header and then handed to the browser as a file (the way Settings > Profile and the payslip do it), never linked to: a link would put
 * the credential in the address.
 *
 * Its states: loading, nothing filed (one sentence), the list, and a failure that says the server's own sentence with "Try again" (a refusal of permission is one plain sentence with nothing to press).
 * A download that fails is said in the server's own sentence above the list, and the list stays.
 *
 * It does not decide whether it should be shown: My HR mounts it only for a person who has left (AfterLeaving.tsx), for everybody else their documents are in Settings > Profile.
 */

/** The two calls of the card and no more: the list, and the bytes of one document. Another service, for a test. */
export type FiledDocumentsService = Pick<typeof accountService, 'documents' | 'fetchDocument'>

type Loaded = { phase: 'ready'; rows: FiledRow[] } | { phase: 'failed'; failure: FiledFailure }

export interface FiledDocumentsProps {
  context: LaravelContext
  service?: FiledDocumentsService
  /** Hands the bytes to the browser as a file. Another function, for a test. */
  save?: (fileName: string, bytes: Blob) => void
}

export function FiledDocuments({ context, service = accountService, save = saveBlob }: FiledDocumentsProps) {
  const [loaded, setLoaded] = React.useState<Loaded | null>(null)
  const [attempt, setAttempt] = React.useState(0)
  /** The id of the document whose bytes are on the way. */
  const [busy, setBusy] = React.useState<number | null>(null)
  const [problem, setProblem] = React.useState<string | null>(null)

  React.useEffect(() => {
    let alive = true

    service.documents(context).then(
      (response) => {
        if (alive) setLoaded({ phase: 'ready', rows: rowsOf(response) })
      },
      (error: unknown) => {
        if (alive) setLoaded({ phase: 'failed', failure: filedFailure(error) })
      },
    )

    return () => {
      alive = false
    }
  }, [service, context, attempt])

  const retry = () => {
    setLoaded(null)
    setAttempt((count) => count + 1)
  }

  const download = async (row: FiledRow) => {
    setBusy(row.id)
    setProblem(null)

    try {
      save(row.fileName, await service.fetchDocument(row.id))
    } catch (error) {
      setProblem(downloadFailure(error))
    } finally {
      setBusy(null)
    }
  }

  let content: React.ReactNode

  if (loaded === null) {
    content = (
      <div role="status" aria-busy="true" aria-label={LOADING_FILED} className="flex flex-col gap-3">
        <Skeleton className="h-16 w-full motion-reduce:animate-none" />
        <Skeleton className="h-16 w-full motion-reduce:animate-none" />
      </div>
    )
  } else if (loaded.phase === 'failed') {
    const { failure } = loaded

    if (failure.kind === 'permission') {
      content = (
        <p role="status" className="flex items-start gap-2 text-sm text-muted-foreground">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{failure.sentence}</span>
        </p>
      )
    } else if (failure.kind === 'refused') {
      // The server refused with a reason of its own: said in its own words, calmly. Trying again cannot change it.
      content = (
        <p role="status" className="break-words text-sm text-foreground">
          {failure.sentence}
        </p>
      )
    } else {
      content = (
        <div role="alert" className="flex flex-col gap-3 rounded-lg border border-destructive/30 bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="break-words text-sm text-foreground">{failure.sentence}</p>
          <Button type="button" variant="outline" className="h-11 w-full px-4 sm:w-auto" onClick={retry}>
            Try again
          </Button>
        </div>
      )
    }
  } else if (loaded.rows.length === 0) {
    content = (
      <p role="status" className="flex items-start gap-2 text-sm text-muted-foreground">
        <FileText className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>{NOTHING_FILED}</span>
      </p>
    )
  } else {
    content = (
      <div className="flex min-w-0 flex-col gap-3">
        {problem !== null && (
          <p role="alert" className="break-words text-sm text-destructive">
            {problem}
          </p>
        )}
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
          {loaded.rows.map((row) => {
            const meta = [row.kind, row.when].filter((part): part is string => part !== null)

            return (
              <li key={row.id} className="flex min-w-0 flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                    <FileText className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="break-words text-sm font-semibold text-foreground">{row.title}</p>
                    {meta.length > 0 && <p className="mt-0.5 break-words text-sm text-muted-foreground">{meta.join(' · ')}</p>}
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 w-full px-4 sm:w-auto"
                  disabled={busy !== null}
                  aria-label={busy === row.id ? undefined : `Download ${row.title}`}
                  onClick={() => void download(row)}
                >
                  <Download className="size-4" aria-hidden="true" />
                  {busy === row.id ? PREPARING : 'Download'}
                </Button>
              </li>
            )
          })}
        </ul>
      </div>
    )
  }

  return (
    <Card className="rounded-2xl">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg font-bold">{FILED_TITLE}</CardTitle>
        <p className="mt-0.5 text-sm text-muted-foreground">{FILED_INTRO}</p>
      </CardHeader>
      <CardContent>{content}</CardContent>
    </Card>
  )
}
