'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { auditService } from '@/services/audit'
import type { AuditChange, AuditEntry, AuditEntryDetail, AuditSource, AuditTechnical } from '@/services/audit'
import {
  CURRENT_NAME_EXPLANATION,
  HIDDEN_VALUE_TEXT,
  actingForName,
  actorName,
  changeKindLabel,
  dataQualityExplanation,
  dataQualityNote,
  describeAuditError,
  describeChange,
  formatExact,
  isOldLog,
  tierLabel,
} from '@/lib/audit/format'
import { CurrentNameMark, OldLogMark, OutcomeMark } from './audit-list'

interface DetailState {
  id: number | null
  detail: AuditEntryDetail | null
  error: string | null
}

/**
 * The entry's changes and technical details, fetched when the drawer opens, from the endpoint that matches the list the row came from (central, My activity or a
 * record's history). The row already holds everything else, so the drawer shows that at once and fills the rest in; if the fetch is refused it keeps what it has and says so.
 */
function useEntryDetail(id: number | null, source: AuditSource) {
  const [state, setState] = useState<DetailState>({ id: null, detail: null, error: null })
  // A string, so a source object that is new on every render does not restart the fetch.
  const sourceKey = JSON.stringify(source)

  useEffect(() => {
    if (id === null) return

    let cancelled = false

    auditService
      .event(id, JSON.parse(sourceKey) as AuditSource)
      .then((detail) => {
        if (!cancelled) setState({ id, detail, error: null })
      })
      .catch((cause: unknown) => {
        if (!cancelled) setState({ id, detail: null, error: describeAuditError(cause, 'The details of this entry could not be read.') })
      })

    return () => {
      cancelled = true
    }
  }, [id, sourceKey])

  const answered = id !== null && state.id === id

  return { detail: answered ? state.detail : null, error: answered ? state.error : null, loading: id !== null && !answered }
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-foreground">{children}</dd>
    </>
  )
}

function Value({ value }: { value: string | null }) {
  return value === null ? <span className="text-muted-foreground">Empty</span> : <>{value}</>
}

function ChangeTable({ changes }: { changes: AuditChange[] }) {
  return (
    <table className="w-full table-fixed border-collapse text-left text-sm">
      <caption className="sr-only">Values before and after</caption>
      <thead>
        <tr className="border-b border-border text-xs text-muted-foreground">
          <th scope="col" className="w-1/3 py-2 pr-3 font-medium">
            Field
          </th>
          <th scope="col" className="w-1/3 py-2 pr-3 font-medium">
            Before
          </th>
          <th scope="col" className="w-1/3 py-2 font-medium">
            After
          </th>
        </tr>
      </thead>
      <tbody>
        {changes.map((change) => {
          const shown = describeChange(change)

          return (
            <tr key={change.field} className="border-b border-border last:border-b-0">
              <th scope="row" className="py-3 pr-3 text-left align-top font-normal">
                <span className="block break-words text-foreground">{change.label}</span>
                <span className="block text-xs text-muted-foreground">{changeKindLabel(change.kind)}</span>
              </th>
              {shown.hidden ? (
                <td colSpan={2} className="py-3 align-top text-muted-foreground">
                  {HIDDEN_VALUE_TEXT}
                </td>
              ) : (
                <>
                  <td className="break-words py-3 pr-3 align-top text-foreground">
                    <Value value={shown.before} />
                  </td>
                  <td className="break-words py-3 align-top text-foreground">
                    <Value value={shown.after} />
                  </td>
                </>
              )}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function text(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null

  return typeof value === 'string' ? value : JSON.stringify(value)
}

/** Everything the full tier is given beyond the sentence. Collapsed: it is for the person chasing a problem, not for reading. */
function TechnicalDetails({ technical, changes }: { technical: AuditTechnical; changes: AuditChange[] }) {
  const rows: [string, string | null][] = [
    ['Event reference', technical.event_uuid],
    ['Event type', technical.type],
    ['Record', technical.entity_type ? `${technical.entity_type}${technical.entity_id !== null ? ` ${technical.entity_id}` : ''}` : null],
    ['Correlation', technical.correlation_id],
    ['Request', technical.request_id],
    ['Copied from', technical.source_table ? `${technical.source_table}${technical.source_id !== null && technical.source_id !== undefined ? ` ${technical.source_id}` : ''}` : null],
    ['Import batch', technical.batch_id ?? null],
    ['Imported at', technical.imported_at ?? null],
    ['Route', technical.route ? `${technical.method ? `${technical.method} ` : ''}${technical.route}` : null],
    ['Address', technical.ip],
    ['Browser', technical.user_agent],
  ]
  const shownRows = rows.filter((row): row is [string, string] => row[1] !== null && row[1] !== '')
  const stored = changes.filter((change) => text(change.before_raw) !== null || text(change.after_raw) !== null)
  const storedFromTechnical = text(technical.before_raw) !== null || text(technical.after_raw) !== null

  return (
    <details className="group rounded-lg border border-border">
      <summary className="flex min-h-10 cursor-pointer items-center rounded-lg px-4 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
        Technical details
      </summary>
      <div className="space-y-4 border-t border-border px-4 py-4">
        <dl className="grid grid-cols-[7rem_1fr] gap-x-4 gap-y-2 text-xs">
          {shownRows.map(([label, value]) => (
            <Fact key={label} label={label}>
              <span className="font-mono" translate="no">
                {value}
              </span>
            </Fact>
          ))}
        </dl>

        {(stored.length > 0 || storedFromTechnical) && (
          <div>
            <p className="mb-2 text-xs text-muted-foreground">Stored values</p>
            <dl className="grid grid-cols-[7rem_1fr] gap-x-4 gap-y-2 text-xs">
              {stored.map((change) => (
                <Fact key={change.field} label={change.label}>
                  <span className="font-mono" translate="no">
                    {text(change.before_raw) ?? 'empty'} to {text(change.after_raw) ?? 'empty'}
                  </span>
                </Fact>
              ))}
              {storedFromTechnical && (
                <Fact label="Whole record">
                  <span className="font-mono" translate="no">
                    {text(technical.before_raw) ?? 'empty'} to {text(technical.after_raw) ?? 'empty'}
                  </span>
                </Fact>
              )}
            </dl>
          </div>
        )}
      </div>
    </details>
  )
}

/**
 * The drawer: one entry, in words.
 *
 * The sentence first, then who and for whom, the exact moment, the module and the outcome, then what changed as a before and after table, then (full tier only,
 * collapsed) the technical details. A hidden value says "changed, value hidden"; an entry with no details says "details not recorded" and shows no values at all.
 *
 * Closing it hands focus back through `onCloseAutoFocus`: the list put focus there, so the list knows where it belongs.
 */
export function AuditDetailSheet({
  entry,
  source,
  onClose,
  onCloseAutoFocus,
}: {
  entry: AuditEntry | null
  /** The list the entry came from; it decides which detail endpoint is read. */
  source: AuditSource
  onClose: () => void
  onCloseAutoFocus?: (event: Event) => void
}) {
  // The drawer keeps showing the last entry while it slides shut, instead of emptying a moving panel.
  const [last, setLast] = useState<AuditEntry | null>(entry)

  if (entry && entry !== last) setLast(entry)

  const current = entry ?? last
  const { detail, error, loading } = useEntryDetail(current?.id ?? null, source)

  const behind = current ? actingForName(current.actor) : null
  const note = current ? dataQualityNote(current.data_quality) : null
  const explanation = current ? dataQualityExplanation(current.data_quality) : null
  const changes = detail?.changes ?? []
  // No heading over an empty space while an entry with no changes is still being read.
  const showChanges = changes.length > 0 || (loading ? Boolean(current && current.change_count > 0) : !error)
  // One line, once, however many of the names were looked up today.
  const namesLookedUp = Boolean(current && (current.actor.name_is_current || (current.subject?.name && current.subject.name_is_current)))

  return (
    <Sheet open={entry !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" onCloseAutoFocus={onCloseAutoFocus} className="w-full gap-0 overflow-y-auto overscroll-contain p-0 sm:max-w-xl">
        {current && (
          <>
            <SheetHeader className="mb-0 gap-2 border-b border-border p-6 pr-12">
              <SheetTitle className="text-pretty text-base font-medium leading-snug tracking-normal">{current.summary}</SheetTitle>
              <SheetDescription>
                {current.action.label} in {current.module.name}
              </SheetDescription>
            </SheetHeader>

            <div className="space-y-6 p-6">
              <dl className="grid grid-cols-[6rem_1fr] gap-x-4 gap-y-3 text-sm">
                <Fact label="Done by">
                  {actorName(current.actor)}
                  {current.actor.name_is_current && <CurrentNameMark />}
                  {behind && <span className="block text-muted-foreground">Acting for {behind}</span>}
                </Fact>
                {current.subject?.name && (
                  <Fact label="About">
                    {current.subject.name}
                    {current.subject.name_is_current && <CurrentNameMark />}
                  </Fact>
                )}
                <Fact label="When">
                  <span className="tabular-nums">{formatExact(current.occurred_at)}</span>
                </Fact>
                <Fact label="Module">
                  {current.module.name}
                  {current.sub_module && <span className="text-muted-foreground">{` · ${current.sub_module}`}</span>}
                  {isOldLog(current) && <OldLogMark />}
                </Fact>
                <Fact label="Category">{tierLabel(current.tier)}</Fact>
                <Fact label="Outcome">
                  <OutcomeMark outcome={current.outcome} />
                </Fact>
              </dl>

              {namesLookedUp && <p className="text-xs text-muted-foreground">{CURRENT_NAME_EXPLANATION}</p>}

              {detail?.note && (
                <section aria-labelledby="audit-detail-note" className="space-y-1">
                  <h3 id="audit-detail-note" className="text-sm font-medium text-foreground">
                    {detail.note.label}
                  </h3>
                  <p className="text-sm text-muted-foreground">{detail.note.text}</p>
                </section>
              )}

              {note && (
                <div className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm">
                  <p className="font-medium text-foreground">{note}</p>
                  {explanation && <p className="mt-1 text-muted-foreground">{explanation}</p>}
                </div>
              )}

              {!note && showChanges && (
                <section aria-labelledby="audit-detail-changes" className="space-y-2">
                  <h3 id="audit-detail-changes" className="text-sm font-medium text-foreground">
                    What changed
                  </h3>
                  {loading && current.change_count > 0 && (
                    <div role="status" aria-label="Loading what changed" className="space-y-2">
                      <Skeleton className="h-8 w-full" />
                      <Skeleton className="h-8 w-full" />
                    </div>
                  )}
                  {changes.length > 0 && <ChangeTable changes={changes} />}
                  {!loading && !error && changes.length === 0 && (
                    <p className="text-sm text-muted-foreground">No field values were recorded for this entry.</p>
                  )}
                </section>
              )}

              {error && <p className="text-sm text-muted-foreground">{error}</p>}

              {detail?.technical && <TechnicalDetails technical={detail.technical} changes={changes} />}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
