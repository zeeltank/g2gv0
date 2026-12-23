'use client'

/**
 * Master setup: every change of a rule, newest first, in the same sentences the rest of the screen uses.
 *
 * A line says who changed what and on which day ("12 Dec, Anita" and then "Days a year: 21 days a year → 24 days a year"); the first change shows the server's whole sentences.
 * A change that ended an exception says so. Nothing is ever edited, so "Use this again" does not rewrite the past: it puts those rules back in the form, and saving them is a
 * new change like any other. "See the year" draws the typical person's year before and after the change, asked of the server the same way the preview is.
 */

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { RecordDrawer } from '@/components/shared/scaffolds/record-drawer'
import { Skeleton } from '@/components/ui/skeleton'
import { useHistory, usePolicyPreview, type MasterSetupClient } from '@/hooks/use-master-setup'
import { formatDay } from '@/lib/master-setup/dates'
import { leaveTypeOf, stripModel } from '@/lib/master-setup/preview-model'
import { changedSentences, firstSentences } from '@/lib/master-setup/sentences'
import type { HistoryEntry, PolicyPayload, ScopeRef } from '@/types/master-setup'
import { COPY } from './copy'
import { YearStrip } from './year-strip'

/** The typical person's year under one saved rule. */
function SavedYear({ client, areaKey, payload, focusId, today, title }: {
  client: MasterSetupClient
  areaKey: string
  payload: PolicyPayload
  focusId: string | null
  today: string
  title: string
}) {
  const preview = usePolicyPreview(client, areaKey, { payload }, 0)
  const type = leaveTypeOf(preview.value, focusId)

  return (
    <div className="min-w-0 space-y-1">
      <p className="text-xs font-medium text-foreground">{title}</p>
      {preview.phase === 'loading' && preview.value === null && <Skeleton role="status" aria-label={COPY.previewChecking} className="h-24 motion-reduce:animate-none" />}
      {preview.phase === 'error' && <p className="text-sm text-muted-foreground">{COPY.previewFailed}</p>}
      {type && preview.value && <YearStrip model={stripModel(type, preview.value.person.as_of)} today={today} size="small" label={title} />}
    </div>
  )
}

function Entry({ client, areaKey, entry, older, today, focusId, showYear, canEdit, onUseAgain }: {
  client: MasterSetupClient
  areaKey: string
  entry: HistoryEntry
  /** The change before this one, or null for the first. */
  older: HistoryEntry | null
  today: string
  focusId: string | null
  showYear: boolean
  canEdit: boolean
  onUseAgain: (entry: HistoryEntry) => void
}) {
  const [year, setYear] = useState(false)
  const savedOn = entry.created_at.slice(0, 10)
  const changes = older ? changedSentences(older.sentences, entry.sentences) : []
  const first = firstSentences(entry.sentences, 3).shown
  const restorable = canEdit && entry.state === 'set' && entry.payload !== null

  return (
    <li data-change={entry.version} className="space-y-2 py-3">
      <div>
        <p className="text-sm font-medium text-foreground">{COPY.historyWhen(formatDay(savedOn, today), entry.by)}</p>
        {entry.effective_from !== savedOn && <p className="text-xs text-muted-foreground">{COPY.historyFrom(formatDay(entry.effective_from, today))}</p>}
      </div>

      {entry.state === 'inherit' ? (
        <p className="text-sm text-foreground">{COPY.historyEnded}</p>
      ) : older ? (
        <ul className="space-y-0.5 text-sm text-foreground">
          {changes.map((change) => (
            <li key={change.key}>{COPY.historyChange(change.label, change.before, change.after)}</li>
          ))}
        </ul>
      ) : (
        <div className="space-y-0.5 text-sm text-foreground">
          <p className="text-xs text-muted-foreground">{COPY.historyFirst}</p>
          <ul className="space-y-0.5">
            {first.map((sentence) => (
              <li key={sentence.key}>{sentence.sentence}</li>
            ))}
          </ul>
        </div>
      )}

      {entry.note && <p className="text-sm text-muted-foreground">{COPY.historyNote(entry.note)}</p>}

      {entry.state === 'set' && entry.payload && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {showYear && (
              <Button type="button" variant="outline" size="sm" className="h-10 sm:h-8" aria-expanded={year} onClick={() => setYear((value) => !value)}>
                {year ? COPY.hideYear : COPY.seeYear}
              </Button>
            )}
            {restorable && (
              <Button type="button" variant="ghost" size="sm" className="h-10 sm:h-8" aria-label={COPY.restoreFrom(formatDay(savedOn, today))} onClick={() => onUseAgain(entry)}>
                {COPY.useAgain}
              </Button>
            )}
          </div>
          {showYear && year && (
            <div className="grid gap-4 sm:grid-cols-2">
              {older && older.state === 'set' && older.payload && (
                <SavedYear client={client} areaKey={areaKey} payload={older.payload} focusId={focusId} today={today} title={COPY.yearBefore} />
              )}
              <SavedYear client={client} areaKey={areaKey} payload={entry.payload} focusId={focusId} today={today} title={COPY.yearAfter} />
            </div>
          )}
        </div>
      )}
    </li>
  )
}

export function HistoryDrawer({ open, onClose, client, areaKey, scope, today, focusId, showYear = true, canEdit, onUseAgain }: {
  open: boolean
  onClose: () => void
  client: MasterSetupClient
  areaKey: string
  /** The group whose history this is. */
  scope: ScopeRef
  today: string
  /** The leave type the strips draw. */
  focusId: string | null
  /** "See the year" for each change. Only an area about leave has a year to draw. */
  showYear?: boolean
  canEdit: boolean
  onUseAgain: (entry: HistoryEntry) => void
}) {
  const history = useHistory(client, areaKey, scope, open)
  const entries = history.value ?? []

  return (
    <RecordDrawer open={open} onClose={onClose} title={COPY.historyTitle} description={COPY.historyIntro} width="lg" footer={(requestClose) => <Button type="button" variant="outline" className="h-10 sm:h-8" onClick={requestClose}>{COPY.close}</Button>}>
      {history.phase === 'loading' && (
        <div role="status" aria-label={COPY.previewChecking} className="space-y-3">
          {[0, 1, 2].map((index) => <Skeleton key={index} className="h-16 motion-reduce:animate-none" />)}
        </div>
      )}

      {history.phase === 'error' && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-foreground">
          <span>{COPY.historyLoadFailed}</span>
          <Button type="button" variant="outline" size="sm" className="h-10 sm:h-8" onClick={history.reload}>{COPY.retry}</Button>
        </div>
      )}

      {history.phase === 'ready' && entries.length === 0 && <p className="text-sm text-muted-foreground">{COPY.historyEmpty}</p>}

      {history.phase === 'ready' && entries.length > 0 && (
        <ol aria-label={COPY.historyTitle} className="divide-y divide-border border-y border-border">
          {entries.map((entry, index) => (
            <Entry key={entry.version} client={client} areaKey={areaKey} entry={entry} older={entries[index + 1] ?? null} today={today} focusId={focusId} showYear={showYear} canEdit={canEdit} onUseAgain={onUseAgain} />
          ))}
        </ol>
      )}
    </RecordDrawer>
  )
}
