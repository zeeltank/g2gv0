'use client'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { IMPORT_STORES, needsResultDialog, outcomeSentence, visibleDetails, type ImportOutcome } from '@/lib/competency/competency-import'

/**
 * WHAT HAPPENED TO EACH ROW OF AN IMPORTED FILE (QF26, owner-visible gap GAP15).
 *
 * Shown when anything was skipped, rejected or ignored; a clean import stays quiet (the page's own banner says "N imported"). It used to crash on the first skipped row - it
 * read `details.map` from an answer that had no `details` - and said "0 imported" for every file. It now takes the already-normalised outcome
 * (lib/competency/competency-import.ts), so it cannot be handed the server's raw shape.
 *
 * Names every row that was left out and why, and names every column of the file that was not used: a person re-importing their own export used to think it all went in.
 */
export function CompetencyImportResultDialog({ outcome, onClose }: { outcome: ImportOutcome | null; onClose: () => void }) {
  const open = Boolean(outcome && needsResultDialog(outcome))
  const { shown, hidden } = visibleDetails(outcome?.details ?? [])

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>Import finished</DialogTitle>
          <DialogDescription>
            {outcome ? outcomeSentence(outcome) : ''}
            {outcome && outcome.alreadyPresent > 0 ? ' Rows already in the library were left untouched - nothing existing was overwritten.' : ''}
          </DialogDescription>
        </DialogHeader>

        {outcome && outcome.ignoredColumns.length > 0 && (
          <p className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm text-foreground" data-testid="import-ignored-columns">
            <span className="font-semibold">Columns not imported: </span>
            {outcome.ignoredColumns.join(', ')}.{' '}
            <span className="text-muted-foreground">An import stores a competency&apos;s {IMPORT_STORES}. Imported competencies start as drafts.</span>
          </p>
        )}

        {shown.length > 0 && (
          <>
            <p className="text-xs text-muted-foreground">Row 1 is the first competency under the header row of your file.</p>
            <div className="max-h-[320px] overflow-y-auto g2g-scrollbar rounded-xl border border-border">
              <Table className="text-sm">
                <TableHeader className="bg-muted/30 sticky top-0">
                  <TableRow>
                    <TableHead className="px-4 py-2 w-16">Row</TableHead>
                    <TableHead className="px-4 py-2">Name</TableHead>
                    <TableHead className="px-4 py-2">What happened</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((detail) => (
                    <TableRow key={`${detail.kind}-${detail.row}-${detail.name}`} data-testid="import-detail-row">
                      <TableCell className="px-4 py-2 text-muted-foreground tabular-nums">{detail.row}</TableCell>
                      <TableCell className="px-4 py-2 text-foreground">{detail.name || '—'}</TableCell>
                      <TableCell className="px-4 py-2 text-muted-foreground">
                        <span className="font-medium text-foreground">{detail.kind === 'rejected' ? 'Rejected' : 'Skipped'}</span> · {detail.reason}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {hidden > 0 && (
              <p className="text-xs text-muted-foreground tabular-nums" data-testid="import-hidden">
                Showing the first {shown.length.toLocaleString('en-US')} of {(shown.length + hidden).toLocaleString('en-US')} rows.
              </p>
            )}
          </>
        )}

        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
