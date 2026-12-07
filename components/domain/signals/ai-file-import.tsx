'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronDown, FileUp, Loader2, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { apiErrorText } from '@/lib/api-messages'
import {
  aiFileImportService,
  type AiDeliverySummary,
  type AiFileImportApi,
  type AiProviderKey,
  type DeliveryOutcome,
  type FileImportResult,
  type FilePreview,
  type PreviewRow,
  type PreviewRowStatus,
} from '@/services/signals/ai-signals'

export const AI_FILE_ACCEPT = '.json,.csv,.xlsx,.xls'
export const AI_FILE_MAX_MB = 5
const EXTENSIONS = ['json', 'csv', 'xlsx', 'xls']

/** What the person sees for a delivery's status. */
export const DELIVERY_STATUS_LABEL: Record<AiDeliverySummary['status'], string> = {
  received: 'Queued', importing: 'Processing', preview: 'Preview ready', imported: 'Imported', partial: 'Partially imported', failed: 'Failed', cancelled: 'Cancelled',
}

/** The file is checked here only to save a trip: the server checks the content again and decides. */
export function validateAiFile(file: Pick<File, 'name' | 'size'>): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (!EXTENSIONS.includes(ext)) return 'Unsupported file type. Use JSON, CSV or Excel (.xlsx, .xls).'
  if (file.size === 0) return 'The file is empty.'
  if (file.size > AI_FILE_MAX_MB * 1024 * 1024) return `That file is larger than ${AI_FILE_MAX_MB} MB. Split it into smaller files.`
  return null
}

export function fileSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const ROW_TONE: Record<PreviewRowStatus, string> = {
  valid: 'text-emerald-700 dark:text-emerald-300', review: 'text-amber-700 dark:text-amber-300', duplicate: 'text-muted-foreground', rejected: 'text-destructive',
}
const ROW_LABEL: Record<PreviewRowStatus, string> = { valid: 'Valid', review: 'Needs review', duplicate: 'Duplicate', rejected: 'Rejected' }

function Count({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="rounded-lg border border-border/60 bg-background px-2.5 py-1.5">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`text-base font-semibold ${tone ?? 'text-foreground'}`}>{value}</p>
    </div>
  )
}

function PreviewRowView({ r }: { r: PreviewRow }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <tr className="border-t border-border/60 align-top" data-testid={`preview-row-${r.row}`}>
        <td className="px-2 py-1.5 text-muted-foreground">{r.row}</td>
        <td className="px-2 py-1.5 font-medium text-foreground">{r.company ?? '—'}</td>
        <td className="max-w-[16rem] px-2 py-1.5">{r.title ?? '—'}</td>
        <td className="hidden px-2 py-1.5 md:table-cell">{r.location ?? '—'}</td>
        <td className="hidden px-2 py-1.5 sm:table-cell">{r.published ?? '—'}</td>
        <td className="px-2 py-1.5">
          <span className={`font-semibold ${ROW_TONE[r.status]}`} data-testid={`preview-status-${r.row}`}>{ROW_LABEL[r.status]}</span>
          {r.reason && r.status !== 'valid' && <p className="max-w-[14rem] text-[11px] text-muted-foreground">{r.reason}</p>}
        </td>
        <td className="px-2 py-1.5">
          <button type="button" className="inline-flex items-center gap-0.5 text-primary" aria-expanded={open} onClick={() => setOpen(!open)} aria-label={`Details of row ${r.row}`}>
            <ChevronDown className={`size-3.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
        </td>
      </tr>
      {open && (
        <tr className="bg-muted/30" data-testid={`preview-detail-${r.row}`}>
          <td colSpan={7} className="space-y-1 px-3 py-2 text-[11px]">
            {r.summary && <p><span className="text-muted-foreground">Summary: </span>{r.summary}</p>}
            <p><span className="text-muted-foreground">Provider: </span>{r.provider}{r.context_status ? ` · Market context: ${r.context_status === 'assigned' ? 'assigned' : 'Unassigned (needs classification)'}` : ''}</p>
            {r.source_url && /^https?:\/\//i.test(r.source_url) && <p><span className="text-muted-foreground">Source: </span><a href={r.source_url} target="_blank" rel="noreferrer" className="break-all text-primary underline underline-offset-2">{r.source_url}</a></p>}
            {r.reason && <p className={ROW_TONE[r.status]}>{r.reason}</p>}
            {r.hint && <p className="text-muted-foreground">How to fix: {r.hint}</p>}
            {r.notes.map((n, i) => <p key={i} className="text-amber-700 dark:text-amber-300">{n}</p>)}
          </td>
        </tr>
      )}
    </>
  )
}

/** The review table: summary counts, every row with its status and reason, an explicit Import. Nothing here saves anything until Import is pressed. */
export function PreviewDialog({ preview, busy, error, onImport, onCancel }: {
  preview: FilePreview
  busy: boolean
  error: string | null
  onImport: () => void
  onCancel: () => void
}) {
  const s = preview.summary
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onCancel() }}>
      <DialogContent className="flex max-h-[90vh] max-w-4xl flex-col gap-4 overflow-hidden" data-testid="preview-dialog">
        <DialogHeader>
          <DialogTitle>Preview: {preview.filename}</DialogTitle>
          <DialogDescription>Nothing has been imported yet. Review the rows, then choose Import. Closing this window imports nothing.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto" data-testid="preview-body">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5" data-testid="preview-summary">
          <Count label="Total rows" value={s.total} />
          <Count label="Valid signals" value={s.valid} tone="text-emerald-700 dark:text-emerald-300" />
          <Count label="Duplicates" value={s.duplicate} />
          <Count label="Rejected" value={s.rejected} tone={s.rejected ? 'text-destructive' : undefined} />
          <Count label="Needs review" value={s.review} tone={s.review ? 'text-amber-700 dark:text-amber-300' : undefined} />
        </div>
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/50 text-[10px] uppercase tracking-wide text-muted-foreground">
              <tr><th className="px-2 py-1.5">Row</th><th className="px-2 py-1.5">Company</th><th className="px-2 py-1.5">Signal</th><th className="hidden px-2 py-1.5 md:table-cell">Location</th><th className="hidden px-2 py-1.5 sm:table-cell">Published</th><th className="px-2 py-1.5">Status</th><th className="px-2 py-1.5"><span className="sr-only">Details</span></th></tr>
            </thead>
            <tbody>{preview.rows.map((r) => <PreviewRowView key={r.index} r={r} />)}</tbody>
          </table>
        </div>
        {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive" data-testid="preview-error">{error}</p>}
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" onClick={onCancel} disabled={busy} data-testid="preview-cancel">Cancel</Button>
          <Button type="button" onClick={onImport} disabled={busy || s.importable < 1} data-testid="preview-import" className="gap-1.5">
            {busy && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
            {busy ? 'Importing…' : `Import ${s.importable} signal${s.importable === 1 ? '' : 's'}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** Where one imported delivery's signals ended up: saved, updated, duplicate or rejected with the reason. Loaded when opened. */
export function DeliveryOutcomes({ provider, deliveryId, files }: { provider: AiProviderKey; deliveryId: number; files: AiFileImportApi }) {
  const [rows, setRows] = useState<DeliveryOutcome[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    files.delivery(provider, deliveryId).then((r) => { if (live) setRows(r.data.results) }).catch((e) => { if (live) setError(apiErrorText(e, 'Could not load this delivery.')) })
    return () => { live = false }
  }, [files, provider, deliveryId])
  if (error) return <p role="alert" className="text-[11px] text-destructive">{error}</p>
  if (!rows) return <p className="text-[11px] text-muted-foreground">Loading…</p>
  if (rows.length === 0) return <p className="text-[11px] text-muted-foreground" data-testid={`outcomes-empty-${deliveryId}`}>No per-signal outcomes were recorded for this delivery.</p>
  return (
    <ul className="space-y-1" data-testid={`outcomes-${deliveryId}`}>
      {rows.map((o) => (
        <li key={`${o.index}-${o.outcome}`} className="rounded-md bg-muted/40 px-2 py-1 text-[11px]">
          <span className="font-medium text-foreground">{o.label || o.summary || `Signal ${o.index + 1}`}</span>
          <span className={`ml-2 capitalize ${o.outcome === 'rejected' ? 'text-destructive' : 'text-muted-foreground'}`}>{o.outcome === 'accepted' ? 'imported' : o.outcome}</span>
          {o.reason && <p className="text-muted-foreground">{o.reason}</p>}
          {o.hint && <p className="text-muted-foreground">How to fix: {o.hint}</p>}
        </li>
      ))}
    </ul>
  )
}

type Phase = 'idle' | 'checking' | 'preview' | 'importing' | 'done'

/**
 * The upload area of ONE provider card: choose or drop a file, see its name and size, a visible "checking" state, the preview, and only then Import.
 * The provider is the card's own: the person never types it. This is separate from Sync (which imports what a scheduled task has delivered).
 */
export function AiFileImport({ provider, label, files = aiFileImportService, onImported, openPreviewId }: {
  provider: AiProviderKey
  label: string
  files?: AiFileImportApi
  /** Called after an import (or a cancel) so the card's counts and history reload. */
  onImported?: () => void
  /** A delivery whose preview should be opened (from the history). */
  openPreviewId?: number | null
}) {
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [preview, setPreview] = useState<FilePreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dialogError, setDialogError] = useState<string | null>(null)
  const [result, setResult] = useState<FileImportResult | null>(null)
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    if (!openPreviewId) return
    let live = true
    files.getPreview(provider, openPreviewId).then((r) => { if (live) { setPreview(r.data); setPhase('preview') } }).catch((e) => { if (live) setError(apiErrorText(e, 'This preview is no longer available. Upload the file again.')) })
    return () => { live = false }
  }, [openPreviewId, files, provider])

  const choose = async (f: File | null) => {
    setError(null)
    setResult(null)
    if (!f) return
    const problem = validateAiFile(f)
    setFile(f)
    if (problem) { setError(problem); return }
    setPhase('checking')
    try {
      const res = await files.preview(provider, f)
      setPreview(res.data)
      setPhase('preview')
    } catch (e) {
      setPhase('idle')
      setError(apiErrorText(e, 'The file could not be checked.'))
      onImported?.()
    }
  }

  const close = async () => {
    const p = preview
    setPreview(null)
    setDialogError(null)
    setPhase('idle')
    setFile(null)
    if (input.current) input.current.value = ''
    if (p) {
      try { await files.cancel(provider, p.delivery_id) } catch { /* it expires on its own; nothing was imported */ }
      onImported?.()
    }
  }

  const confirm = async () => {
    if (!preview) return
    setPhase('importing')
    setDialogError(null)
    try {
      const res = await files.confirm(provider, preview.delivery_id)
      setResult(res)
      setPreview(null)
      setPhase('done')
      setFile(null)
      if (input.current) input.current.value = ''
      onImported?.()
    } catch (e) {
      setPhase('preview')
      setDialogError(apiErrorText(e, 'The import failed. Nothing was reported as saved; check the delivery details.'))
      onImported?.()
    }
  }

  const checking = phase === 'checking'
  return (
    <div className="space-y-2" data-testid={`file-import-${provider}`}>
      <div
        role="group"
        aria-label={`Upload a signal file for ${label}`}
        onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); void choose(e.dataTransfer.files?.[0] ?? null) }}
        className={`flex flex-col items-center gap-1.5 rounded-lg border border-dashed px-3 py-3 text-center transition-colors ${dragging ? 'border-primary bg-primary/5' : 'border-border bg-muted/20'}`}
        data-testid={`dropzone-${provider}`}
      >
        <FileUp className="size-4 text-muted-foreground" aria-hidden="true" />
        <p className="text-[11px] text-muted-foreground">Drop a signal file here, or</p>
        <input ref={input} type="file" accept={AI_FILE_ACCEPT} className="sr-only" id={`file-${provider}`} data-testid={`file-input-${provider}`} disabled={checking || phase === 'importing'} onChange={(e) => void choose(e.target.files?.[0] ?? null)} />
        <Button type="button" size="sm" variant="outline" disabled={checking || phase === 'importing'} onClick={() => input.current?.click()} data-testid={`browse-${provider}`}>Browse file</Button>
        <p className="text-[10px] text-muted-foreground">JSON, CSV or Excel (.xlsx, .xls) · up to {AI_FILE_MAX_MB} MB</p>
      </div>

      {file && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-background px-2 py-1 text-[11px]" data-testid={`file-chosen-${provider}`}>
          <span className="min-w-0 truncate font-medium text-foreground">{file.name}</span>
          <span className="shrink-0 text-muted-foreground">{fileSize(file.size)}</span>
        </div>
      )}
      {checking && (
        <div role="progressbar" aria-label="Uploading and checking the file" aria-busy="true" className="space-y-1" data-testid={`file-progress-${provider}`}>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full w-1/3 animate-pulse rounded-full bg-primary" /></div>
          <p className="text-[11px] text-muted-foreground">Uploading and checking the file…</p>
        </div>
      )}
      {error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-2 py-1 text-[11px] text-destructive" data-testid={`file-error-${provider}`}>{error}</p>}
      {result && (
        <p role="status" className={`rounded-md border px-2 py-1 text-[11px] ${result.data.status === 'imported' ? 'border-emerald-500/30 bg-emerald-500/10' : 'border-amber-500/30 bg-amber-500/10'}`} data-testid={`file-result-${provider}`}>
          {result.message}
          <button type="button" className="ml-2 inline-flex" aria-label="Dismiss" onClick={() => setResult(null)}><X className="size-3" aria-hidden="true" /></button>
        </p>
      )}

      {preview && <PreviewDialog preview={preview} busy={phase === 'importing'} error={dialogError} onImport={confirm} onCancel={close} />}
    </div>
  )
}

export function DeliveryStatusBadge({ status }: { status: AiDeliverySummary['status'] }) {
  return <Badge variant="outline" className="px-1.5 py-0 text-[10px]">{DELIVERY_STATUS_LABEL[status]}</Badge>
}
