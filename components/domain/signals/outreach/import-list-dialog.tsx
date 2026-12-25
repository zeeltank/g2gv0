'use client'

import { useRef, useState } from 'react'
import { Download, FileUp, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  IMPORT_FIELDS, MAX_IMPORT_ROWS, buildRows, chunkRows, failedRowsCsv, guessMapping, importScope, mergeAnswers, scopeLines, summaryLine, templateCsv,
  type ImportAnswer, type ImportField,
} from '@/lib/signals/outreach-import-model'
import { IMPORT_ACCEPT, readCustomerFile } from '@/lib/signals/outreach-import-file'
import { outreachService, type OutreachApi } from '@/services/signals/outreach'
import type { OutreachFacets, OutreachFilters } from '@/services/signals/outreach-types'
import { errorText } from './outreach-parts'

const NOT_DEPLOYED = 'The server you are connected to does not have the import feature yet. Ask your developer to deploy the latest backend (then run php artisan route:clear) and try again. Nothing was saved.'
const importError = (cause: unknown, fallback: string) => ((cause as { status?: unknown } | null)?.status === 404 ? NOT_DEPLOYED : errorText(cause, fallback))

/** How often a part the server refused as "too many" is sent again, and how long to wait each time: together longer than the server's one-minute window. */
const BUSY_RETRIES = 5

function download(filename: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

/**
 * Import a customer list: pick a CSV, check which column is which, see what WOULD happen (nothing is stored yet), then import. The file is filed under what the Outreach screen has
 * chosen: the place (Country / State / City) goes on every row that names none of its own, and the Product, Sub-product and ICP are kept for each company. A big file is sent in parts
 * and each part is saved on its own, so one bad part never undoes the others. Companies and people go in by the same rules as adding them by hand; people are saved as "unverified",
 * and nothing is sent. Rows the server refuses can be downloaded with the reason, fixed and uploaded again.
 */
export function ImportListDialog({ open, onOpenChange, service = outreachService, filters = {}, facets = null, onImported, retryDelayMs = 15000 }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  service?: OutreachApi
  /** What the Outreach screen has chosen right now: the file is filed under it. */
  filters?: OutreachFilters
  facets?: OutreachFacets | null
  onImported: (summary: ImportAnswer['summary']) => void
  retryDelayMs?: number
}) {
  const input = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState('')
  const [table, setTable] = useState<string[][]>([])
  const [mapping, setMapping] = useState<Array<ImportField | null>>([])
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [preview, setPreview] = useState<{ answer: ImportAnswer; parts: number } | null>(null)
  const [done, setDone] = useState<ImportAnswer | null>(null)
  const [showColumns, setShowColumns] = useState(false)

  const scope = importScope(filters)
  const filedUnder = scopeLines(scope, { product: facets?.products, sub_product: facets?.subProducts, icp: facets?.icps })

  const reset = () => {
    setFileName(''); setTable([]); setMapping([]); setProblem(''); setPreview(null); setDone(null); setBusy(false); setProgress(null); setShowColumns(false)
    if (input.current) input.current.value = ''
  }
  const close = () => { reset(); onOpenChange(false) }

  const readFile = async (file: File) => {
    setFileName(file.name); setPreview(null); setDone(null); setProblem('')
    let parsed: string[][]
    try {
      parsed = await readCustomerFile(file)
    } catch (cause) {
      setTable([]); setProblem(cause instanceof Error ? cause.message : 'The file could not be read.')
      return
    }
    if (parsed.length < 2) { setTable([]); setProblem('The file needs a header row and at least one row of data.'); return }
    if (parsed.length - 1 > MAX_IMPORT_ROWS) { setTable([]); setProblem(`A file can have up to ${MAX_IMPORT_ROWS.toLocaleString('en-US')} rows. This one has ${(parsed.length - 1).toLocaleString('en-US')}. Split it and import it in parts.`); return }
    setTable(parsed)
    setMapping(guessMapping(parsed[0]))
  }

  const mapped = new Set(mapping.filter(Boolean))
  const canRun = table.length > 1 && mapped.has('company')

  /** One part; "too many requests" is waited out, because nothing was saved for a refused part. */
  const postPart = async (part: Array<Record<string, string>>, dryRun: boolean) => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await service.importRows(part, dryRun, scope)
      } catch (cause) {
        if ((cause as { status?: unknown } | null)?.status !== 429 || attempt >= BUSY_RETRIES) throw cause
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs))
      }
    }
  }

  /** Sends the file in parts, one after the other, and gives back what was done. A real import that fails part-way keeps what the earlier parts saved and says where it stopped. */
  const run = async (dryRun: boolean) => {
    setBusy(true); setProblem(''); setProgress(null)
    const rows = buildRows(table, mapping) as Array<Record<string, string>>
    const parts = chunkRows(rows)
    const answers: Array<{ offset: number; answer: ImportAnswer }> = []
    try {
      for (const part of parts) {
        setProgress({ done: part.offset, total: rows.length })
        const response = await postPart(part.rows, dryRun)
        answers.push({ offset: part.offset, answer: response.data })
      }
      const merged = mergeAnswers(answers)
      if (dryRun) setPreview({ answer: merged, parts: parts.length })
      else { setDone(merged); onImported(merged.summary) }
    } catch (cause) {
      const saved = answers.reduce((n, a) => n + a.answer.summary.rows, 0)
      if (!dryRun && answers.length > 0) {
        const merged = mergeAnswers(answers)
        setDone(merged); onImported(merged.summary)
        setProblem(`${importError(cause, 'The import stopped.')} The first ${saved.toLocaleString('en-US')} of ${rows.length.toLocaleString('en-US')} rows were saved. Upload the same file again to continue: rows already saved are recognised and skipped.`)
      } else {
        setProblem(importError(cause, dryRun ? 'The file could not be checked.' : 'The file could not be imported.'))
      }
    } finally {
      setBusy(false); setProgress(null)
    }
  }

  const result = done ?? preview?.answer ?? null
  const failed = result?.rows.filter((row) => row.status === 'failed') ?? []
  const willAdd = (preview?.answer.summary.companies_created ?? 0) + (preview?.answer.summary.people_created ?? 0)

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) close() }}>
      <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-2xl">
        <DialogHeader className="shrink-0">
          <DialogTitle>Import a customer list</DialogTitle>
          <DialogDescription>Choose a CSV or Excel (.xlsx) file. Only the company name is needed; everything else is optional. Nothing is saved until you press Import, and nothing is sent to anyone.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 overflow-y-auto">
          <section aria-label="Where this file will be saved" className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
            {filedUnder.length > 0 ? (
              <>
                <p className="font-medium text-foreground">This file will be saved under what you chose on this screen:</p>
                <ul className="mt-1 list-disc pl-5 text-muted-foreground">{filedUnder.map((line) => <li key={line}>{line}</li>)}</ul>
                <p className="mt-1 text-xs text-muted-foreground">A row that has its own state or city keeps it. To save it somewhere else, close this window and change the filters first.</p>
              </>
            ) : (
              <p className="text-muted-foreground">Nothing is chosen in the Product, Sub-product, ICP, Country, State or City filters, so the file is saved as it is. To file it under a place or a product, close this window and choose them first.</p>
            )}
          </section>

          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={input}
              type="file"
              accept={IMPORT_ACCEPT}
              aria-label="Customer list file"
              className="block text-sm text-foreground file:mr-3 file:rounded-md file:border file:border-border file:bg-muted file:px-3 file:py-1.5 file:text-sm"
              onChange={(event) => { const file = event.target.files?.[0]; if (file) void readFile(file) }}
            />
            <Button type="button" variant="outline" size="sm" onClick={() => download('outreach-customer-list-template.csv', templateCsv())}>
              <Download className="mr-1.5 size-4" aria-hidden="true" />
              Download template
            </Button>
          </div>

          {problem && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{problem}</div>}

          {busy && progress && (
            <div role="status" className="space-y-1 text-sm text-muted-foreground">
              <p>Working: {progress.done.toLocaleString('en-US')} of {progress.total.toLocaleString('en-US')} rows.</p>
              <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${Math.round((progress.done / Math.max(progress.total, 1)) * 100)}%` }} /></div>
            </div>
          )}

          {table.length > 1 && !done && (
            <section aria-label="Match your columns" className="space-y-2">
              <p className="text-sm text-muted-foreground">{fileName}: {(table.length - 1).toLocaleString('en-US')} row{table.length === 2 ? '' : 's'}.</p>
              {mapped.has('company') && (
                <p className="text-sm text-foreground">
                  Found: {mapping.map((field, i) => (field ? `${IMPORT_FIELDS.find((f) => f.key === field)?.label ?? field} (${table[0][i].replace(/^\uFEFF/, '')})` : null)).filter(Boolean).join(', ')}.{' '}
                  <button type="button" className="text-primary underline" onClick={() => setShowColumns((v) => !v)}>{showColumns ? 'Hide columns' : 'Change columns'}</button>
                </p>
              )}
              {(showColumns || !mapped.has('company')) && <div className="max-h-64 overflow-y-auto rounded-lg border border-border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                    <tr><th className="px-3 py-2 font-medium">Your column</th><th className="px-3 py-2 font-medium">Example</th><th className="px-3 py-2 font-medium">Matches</th></tr>
                  </thead>
                  <tbody>
                    {table[0].map((header, index) => (
                      <tr key={index} className="border-t border-border">
                        <td className="px-3 py-1.5 font-medium">{header.replace(/^\uFEFF/, '') || `Column ${index + 1}`}</td>
                        <td className="max-w-[12rem] truncate px-3 py-1.5 text-muted-foreground">{table[1]?.[index] ?? ''}</td>
                        <td className="px-3 py-1.5">
                          <select
                            aria-label={`What "${header}" is`}
                            className="h-8 w-full rounded-md border border-border bg-background px-2 text-sm"
                            value={mapping[index] ?? ''}
                            disabled={busy}
                            onChange={(event) => {
                              const value = (event.target.value || null) as ImportField | null
                              setPreview(null)
                              // A detail belongs to one column: choosing it here frees it from the column that had it.
                              setMapping((current) => current.map((field, i) => (i === index ? value : value !== null && field === value ? null : field)))
                            }}
                          >
                            <option value="">Leave out</option>
                            {IMPORT_FIELDS.map((field) => <option key={field.key} value={field.key}>{field.label}</option>)}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>}
              {!mapped.has('company') && <p className="text-sm text-destructive">Choose which column holds the company name (for schools: School Name).</p>}
            </section>
          )}

          {result && (
            <section aria-label={done ? 'Import result' : 'Preview'} className="space-y-2 rounded-lg border border-border p-3">
              <p className="text-sm font-medium text-foreground">{summaryLine(result.summary, done !== null)}</p>
              {!done && <p className="text-xs text-muted-foreground">Nothing is saved yet.{preview && preview.parts > 1 ? ' The file is checked in parts, so a company repeated in different parts of the file is counted as new here; the import itself recognises it and adds it once.' : ''}</p>}
              {failed.length > 0 && (
                <>
                  <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-muted-foreground">
                    {failed.slice(0, 200).map((row) => <li key={row.row}>Row {row.row + 1}: {row.reason}</li>)}
                    {failed.length > 200 && <li>and {(failed.length - 200).toLocaleString('en-US')} more. Download the rows to fix to see them all.</li>}
                  </ul>
                  <Button type="button" variant="outline" size="sm" onClick={() => download('rows-to-fix.csv', failedRowsCsv(table, result.rows))}>
                    <Download className="mr-1.5 size-4" aria-hidden="true" />
                    Download the rows to fix
                  </Button>
                </>
              )}
            </section>
          )}
        </div>

        <DialogFooter className="shrink-0">
          <Button type="button" variant="outline" onClick={close} disabled={busy}>{done ? 'Close' : 'Cancel'}</Button>
          {!done && !preview && (
            <Button type="button" disabled={!canRun || busy} onClick={() => void run(true)}>
              {busy ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" /> : null}
              Check the file
            </Button>
          )}
          {!done && preview && (
            <Button type="button" disabled={busy || willAdd === 0} onClick={() => void run(false)}>
              {busy ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" /> : <FileUp className="mr-2 size-4" aria-hidden="true" />}
              Import now
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
