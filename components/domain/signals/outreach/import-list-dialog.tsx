'use client'

import { useRef, useState } from 'react'
import { Download, FileUp, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  IMPORT_FIELDS, MAX_IMPORT_ROWS, buildRows, failedRowsCsv, guessMapping, parseCsv, summaryLine, templateCsv, type ImportField,
} from '@/lib/signals/outreach-import-model'
import { outreachService, type OutreachApi } from '@/services/signals/outreach'
import type { ImportRowsResponse } from '@/services/signals/outreach-types'
import { errorText } from './outreach-parts'

function download(filename: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

/**
 * Import a customer list: pick a CSV, check which column is which, see what WOULD happen (nothing is stored yet), then import. Companies and the people at them go in by the same
 * rules as adding them by hand; people are saved as "unverified", and nothing is sent. Rows the server refuses can be downloaded with the reason, fixed and uploaded again.
 */
export function ImportListDialog({ open, onOpenChange, service = outreachService, onImported }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  service?: OutreachApi
  onImported: (summary: ImportRowsResponse['data']['summary']) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState('')
  const [table, setTable] = useState<string[][]>([])
  const [mapping, setMapping] = useState<Array<ImportField | null>>([])
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<ImportRowsResponse | null>(null)
  const [done, setDone] = useState<ImportRowsResponse | null>(null)

  const reset = () => {
    setFileName(''); setTable([]); setMapping([]); setProblem(''); setPreview(null); setDone(null); setBusy(false)
    if (input.current) input.current.value = ''
  }
  const close = () => { reset(); onOpenChange(false) }

  const readFile = async (file: File) => {
    setFileName(file.name); setPreview(null); setDone(null); setProblem('')
    const parsed = parseCsv(await file.text())
    if (parsed.length < 2) { setTable([]); setProblem('The file needs a header row and at least one row of data.'); return }
    if (parsed.length - 1 > MAX_IMPORT_ROWS) { setTable([]); setProblem(`A file can have up to ${MAX_IMPORT_ROWS} rows. Split it and import it in parts.`); return }
    setTable(parsed)
    setMapping(guessMapping(parsed[0]))
  }

  const mapped = new Set(mapping.filter(Boolean))
  const canRun = table.length > 1 && mapped.has('company')
  const rows = () => buildRows(table, mapping) as Array<Record<string, string>>

  const run = async (dryRun: boolean) => {
    setBusy(true); setProblem('')
    try {
      const response = await service.importRows(rows(), dryRun)
      if (dryRun) setPreview(response)
      else { setDone(response); onImported(response.data.summary) }
    } catch (cause) {
      setProblem(errorText(cause, dryRun ? 'The file could not be checked.' : 'The file could not be imported.'))
    } finally {
      setBusy(false)
    }
  }

  const result = done ?? preview
  const failed = result?.data.rows.filter((row) => row.status === 'failed') ?? []
  const willAdd = (preview?.data.summary.companies_created ?? 0) + (preview?.data.summary.people_created ?? 0)

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) close() }}>
      <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-2xl">
        <DialogHeader className="shrink-0">
          <DialogTitle>Import a customer list</DialogTitle>
          <DialogDescription>Upload a CSV with company names and the people at them. You see what will be added before anything is saved. Nothing is sent to anyone.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 overflow-y-auto">
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={input}
              type="file"
              accept=".csv,text/csv"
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

          {table.length > 1 && !done && (
            <section aria-label="Match your columns" className="space-y-2">
              <p className="text-sm text-muted-foreground">{fileName}: {table.length - 1} row{table.length === 2 ? '' : 's'}. Check that each of your columns is matched to the right detail. The company column is required.</p>
              <div className="max-h-64 overflow-y-auto rounded-lg border border-border">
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
              </div>
              {!mapped.has('company') && <p className="text-sm text-destructive">Choose which column holds the company name.</p>}
            </section>
          )}

          {result && (
            <section aria-label={done ? 'Import result' : 'Preview'} className="space-y-2 rounded-lg border border-border p-3">
              <p className="text-sm font-medium text-foreground">{summaryLine(result.data.summary, done !== null)}</p>
              {!done && <p className="text-xs text-muted-foreground">Nothing is saved yet.</p>}
              {failed.length > 0 && (
                <>
                  <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-muted-foreground">
                    {failed.map((row) => <li key={row.row}>Row {row.row + 1}: {row.reason}</li>)}
                  </ul>
                  <Button type="button" variant="outline" size="sm" onClick={() => download('rows-to-fix.csv', failedRowsCsv(table, result.data.rows))}>
                    <Download className="mr-1.5 size-4" aria-hidden="true" />
                    Download the rows to fix
                  </Button>
                </>
              )}
            </section>
          )}
        </div>

        <DialogFooter className="shrink-0">
          <Button type="button" variant="outline" onClick={close}>{done ? 'Close' : 'Cancel'}</Button>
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
