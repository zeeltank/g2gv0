'use client'

/**
 * Master setup: whether a rule is in use, and turning it on.
 *
 * A saved rule that nobody is using is the quietest way for a setting to do nothing, so every area that has an on / off says where it stands, in a word with an icon and a border
 * (never colour alone): Not set up, Not turned on, Scheduled from 1 Jun, Customised, On from 1 Apr 2027. Turning on is a step of its own, with the table of what people start with
 * and the balances that would change, and it cannot be confirmed while the server lists a reason why not.
 *
 * HOW PEOPLE START. When the server offers more than one way (`modes`), a small choice sits above the table: "How should people start?". It is preselected from the server's own
 * `default_mode`, and what the person picks is what is sent on confirming. The table has a column for each way, and the one that will be used says so in a word ("Used"), not only by
 * weight. The words of the choices are the server's.
 *
 * The chip and its words are shared with the list row.
 */

import { useState, type ReactNode } from 'react'
import { CalendarClock, CircleDashed, CirclePause, CirclePlay, SlidersHorizontal } from 'lucide-react'
import type { ComponentType, SVGProps } from 'react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { RecordDrawer } from '@/components/shared/scaffolds/record-drawer'
import { useLivePreview, type MasterSetupClient } from '@/hooks/use-master-setup'
import { formatDay } from '@/lib/master-setup/dates'
import { allSentences, failureOf } from '@/lib/master-setup/failure'
import { CHIP_TONE_OF, type ChipId, type ChipKind } from '@/lib/master-setup/status'
import { CHIP_BASE, chipClass, NOTE_TONE } from '@/lib/workflows/tones'
import { cn } from '@/lib/utils'
import type { OpeningMode } from '@/types/master-setup'
import { COPY } from './copy'
import { Segmented } from './rule-controls'

const ICONS: Record<ChipId, ComponentType<SVGProps<SVGSVGElement>>> = {
  not_set_up: CircleDashed,
  scheduled: CalendarClock,
  customised: SlidersHorizontal,
  not_live: CirclePause,
  live: CirclePlay,
}

/** The chip's word. */
export function chipWord(kind: ChipKind, today: string | null): string {
  if (kind.id === 'scheduled') return COPY.chipScheduled(kind.from ? formatDay(kind.from, today) : '')
  if (kind.id === 'live') return COPY.chipLive(kind.from ? formatDay(kind.from, today) : '')

  return COPY.chip[kind.id]
}

/** The status of an area as a chip: the word, an icon beside it, a border. The icon repeats the word; it never replaces it. */
export function StatusChip({ kind, today, className }: { kind: ChipKind; today: string | null; className?: string }) {
  const Glyph = ICONS[kind.id]

  return (
    <span data-chip={kind.id} className={cn(CHIP_BASE, chipClass(CHIP_TONE_OF[kind.id]), className)}>
      <Glyph className="size-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      {chipWord(kind, today)}
    </span>
  )
}

/** The chip, one quiet sentence when a saved rule is not in use yet, and the buttons the person may press. */
export function LiveLine({ kind, today, children }: { kind: ChipKind; today: string | null; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <StatusChip kind={kind} today={today} />
      {kind.id === 'not_live' && <span className="text-sm text-muted-foreground">{COPY.notLiveHint}</span>}
      {children}
    </div>
  )
}

/** Rows of a long table shown before "Show all". */
const ROWS_SHOWN = 8

function Rows<T>({ rows, head, row, label }: { rows: readonly T[]; head: ReactNode; row: (item: T, index: number) => ReactNode; label: string }) {
  const [all, setAll] = useState(false)
  const shown = all ? rows : rows.slice(0, ROWS_SHOWN)

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <table aria-label={label} className="w-full min-w-[20rem] text-left text-sm">
          <thead className="text-xs text-muted-foreground">{head}</thead>
          <tbody className="divide-y divide-border">{shown.map(row)}</tbody>
        </table>
      </div>
      {rows.length > ROWS_SHOWN && (
        <button
          type="button"
          onClick={() => setAll((value) => !value)}
          className="inline-flex min-h-10 items-center text-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-8"
        >
          {all ? COPY.showFewerRows : COPY.showAllRows(rows.length)}
        </button>
      )}
    </div>
  )
}

/** One row of either table: a person and a leave type. */
const rowKey = (item: { person: string; leave_type: string }) => `${item.person}\u0000${item.leave_type}`

/** The quiet sentence under a person's name, when there is one. */
function RowNote({ text }: { text: string | undefined }) {
  return text ? <span className="block text-xs text-muted-foreground">{text}</span> : null
}

/** The word that marks the column that will be used, under its heading. */
function UsedWord() {
  return <span className="block text-xs font-medium text-foreground">{COPY.openingUsed}</span>
}

/**
 * The turn-on step: what turning it on would do (read from the server), the day it starts, how people start (when there is a choice), and one button that says how many people it is
 * for. Nothing is turned on until the person confirms; the button stays disabled while the server lists a reason why not, and the reasons are shown in words.
 */
export function TurnOnDrawer({ open, onClose, client, areaKey, areaTitle, today, onDone }: {
  open: boolean
  onClose: () => void
  client: MasterSetupClient
  areaKey: string
  areaTitle: string
  today: string
  onDone: (message: string) => void
}) {
  const preview = useLivePreview(client, areaKey, open)
  // Turning on always starts TODAY: people begin with the days they have left now, so a later day would lose the days in between.
  const from = today
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  // What the person picked; until they pick, the server's own default stands.
  const [picked, setPicked] = useState<OpeningMode | null>(null)

  const data = preview.value
  const people = data?.people ?? 0
  // A person who is in both tables gets one sentence under their name in the first, so the same people and numbers are not listed twice. A long first table is cut at "Show all", so then the
  // changes stay in their own table where none can hide.
  const opening = data?.opening ?? []
  const merge = opening.length > 0 && opening.length <= ROWS_SHOWN
  const rowKeys = new Set(opening.map(rowKey))
  const noteOf = new Map((merge ? data?.differences ?? [] : []).filter((item) => rowKeys.has(rowKey(item))).map((item) => [rowKey(item), COPY.differenceNote(item.old, item.new, item.reason)] as const))
  const alone = (data?.differences ?? []).filter((item) => !noteOf.has(rowKey(item)))
  const ready = data !== null && data.ready && !busy

  const modes = data?.modes ?? []
  const hasChoice = modes.length > 0
  const mode: OpeningMode | null = !hasChoice
    ? null
    : modes.find((candidate) => candidate.id === picked)?.id ?? modes.find((candidate) => candidate.id === data?.default_mode)?.id ?? modes[0].id

  const confirm = async () => {
    if (!ready) return

    setBusy(true)
    setProblem(null)
    try {
      await client.turnOn(areaKey, from, mode ?? undefined)
      onDone(COPY.turnedOn(areaTitle, people, formatDay(from, today)))
    } catch (cause) {
      const failure = failureOf(cause)
      const sentences = allSentences(failure)
      setProblem(sentences.length > 0 ? sentences.join(' ') : COPY.failure[failure.kind])
    } finally {
      setBusy(false)
    }
  }

  return (
    <RecordDrawer
      open={open}
      onClose={onClose}
      title={COPY.turnOnTitle(areaTitle)}
      description={COPY.turnOnIntro}
      busy={busy}
      width="xl"
      footer={(requestClose) => (
        <>
          <Button type="button" variant="outline" className="h-10 sm:h-8" disabled={busy} onClick={requestClose}>
            {COPY.notNow}
          </Button>
          <Button type="button" className="h-10 sm:h-8" disabled={!ready} aria-busy={busy || undefined} onClick={() => void confirm()}>
            {COPY.turnOnFor(people)}
          </Button>
        </>
      )}
    >
      <div className="space-y-6">
        {preview.phase === 'loading' && (
          <div role="status" aria-label={COPY.turnOnChecking} className="space-y-3">
            <Skeleton className="h-8 motion-reduce:animate-none" />
            <Skeleton className="h-24 motion-reduce:animate-none" />
          </div>
        )}

        {preview.phase === 'error' && preview.failure && (
          <div role="alert" className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2 text-sm', NOTE_TONE.error)}>
            <span>{COPY.failure[preview.failure.kind === 'invalid' ? 'other' : preview.failure.kind]}</span>
            <Button type="button" variant="outline" size="sm" className="h-10 sm:h-8" onClick={preview.reload}>
              {COPY.retry}
            </Button>
          </div>
        )}

        {problem && (
          <div role="alert" className={cn('rounded-lg border px-3 py-2 text-sm', NOTE_TONE.error)}>
            {problem}
          </div>
        )}

        {data && (
          <>
            {data.blockers.length > 0 && (
              <section aria-labelledby="turn-on-blockers" className={cn('space-y-2 rounded-lg border px-3 py-2 text-sm', NOTE_TONE.caution)}>
                <h3 id="turn-on-blockers" className="font-medium">{COPY.notReadyTitle}</h3>
                <ul className="list-disc space-y-0.5 pl-5">
                  {data.blockers.map((blocker) => (
                    <li key={blocker}>{blocker}</li>
                  ))}
                </ul>
              </section>
            )}

            <p className="text-sm text-foreground">{hasChoice ? COPY.turnOnStartsTodayChoose : COPY.turnOnStartsToday}</p>

            {hasChoice && data.ready && (
              <section aria-labelledby="turn-on-mode" className="space-y-2">
                <h3 id="turn-on-mode" className="text-sm font-medium text-foreground">{COPY.openingChoiceTitle}</h3>
                <Segmented
                  name="turn-on-mode"
                  labelledBy="turn-on-mode"
                  value={mode}
                  choices={modes.map((candidate) => ({ value: candidate.id, label: candidate.label }))}
                  onChange={setPicked}
                  disabled={busy}
                />
              </section>
            )}

            {data.opening.length > 0 && (
              <section aria-labelledby="turn-on-opening" className="space-y-2">
                <h3 id="turn-on-opening" className="text-sm font-medium text-foreground">{COPY.openingTitle}</h3>
                <Rows
                  rows={data.opening}
                  label={COPY.openingTitle}
                  head={
                    <tr>
                      <th scope="col" className="py-1.5 pr-3 font-normal">{COPY.openingPerson}</th>
                      <th scope="col" className="py-1.5 pr-3 font-normal">{COPY.openingLeave}</th>
                      <th scope="col" data-used={mode === 'legacy' ? 'true' : undefined} className={cn('py-1.5 text-right', mode === 'legacy' ? 'font-medium text-foreground' : 'font-normal')}>
                        {hasChoice ? COPY.openingLeftNow : COPY.openingLeft}
                        {mode === 'legacy' && (
                          <>
                            {' '}
                            <UsedWord />
                          </>
                        )}
                      </th>
                      {hasChoice && (
                        <th scope="col" data-used={mode === 'policy' ? 'true' : undefined} className={cn('py-1.5 pl-3 text-right', mode === 'policy' ? 'font-medium text-foreground' : 'font-normal')}>
                          {COPY.openingByRules}
                          {mode === 'policy' && (
                            <>
                              {' '}
                              <UsedWord />
                            </>
                          )}
                        </th>
                      )}
                    </tr>
                  }
                  row={(item, index) => (
                    <tr key={`${item.person}-${item.leave_type}-${index}`}>
                      <th scope="row" className="py-2 pr-3 font-normal text-foreground">
                        {item.person}
                        <RowNote text={noteOf.get(rowKey(item))} />
                      </th>
                      <td className="py-2 pr-3 text-muted-foreground">{item.leave_type}</td>
                      <td data-used={mode === 'legacy' ? 'true' : undefined} className={cn('py-2 text-right tabular-nums', mode === 'legacy' ? 'font-medium text-foreground' : hasChoice ? 'text-muted-foreground' : 'text-foreground')}>
                        {item.remaining}
                      </td>
                      {hasChoice && (
                        <td data-used={mode === 'policy' ? 'true' : undefined} className={cn('py-2 pl-3 text-right tabular-nums', mode === 'policy' ? 'font-medium text-foreground' : 'text-muted-foreground')}>
                          {item.by_policy}
                        </td>
                      )}
                    </tr>
                  )}
                />
              </section>
            )}

            {alone.length > 0 && (
              <section aria-labelledby="turn-on-differences" className="space-y-2">
                <div>
                  <h3 id="turn-on-differences" className="text-sm font-medium text-foreground">{COPY.differencesTitle}</h3>
                  <p className="text-sm text-muted-foreground">{COPY.differencesIntro}</p>
                </div>
                <Rows
                  rows={alone}
                  label={COPY.differencesTitle}
                  head={
                    <tr>
                      <th scope="col" className="py-1.5 pr-3 font-normal">{COPY.openingPerson}</th>
                      <th scope="col" className="py-1.5 pr-3 font-normal">{COPY.openingLeave}</th>
                      <th scope="col" className="py-1.5 font-normal">{COPY.openingLeft}</th>
                    </tr>
                  }
                  row={(item, index) => (
                    <tr key={`${item.person}-${item.leave_type}-${index}`}>
                      <th scope="row" className="py-2 pr-3 font-normal text-foreground">{item.person}</th>
                      <td className="py-2 pr-3 text-muted-foreground">{item.leave_type}</td>
                      <td className="py-2 tabular-nums text-foreground">
                        {COPY.differenceRow(item.old, item.new)}
                        <span className="block text-xs text-muted-foreground">{item.reason}</span>
                      </td>
                    </tr>
                  )}
                />
              </section>
            )}
          </>
        )}
      </div>
    </RecordDrawer>
  )
}
