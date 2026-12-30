'use client'

import { Fragment } from 'react'
import { MoreHorizontal, Play, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { MODULE_LABEL, isDecentralizedModule } from '@/lib/platform/access-links'
import type { AutomationRow } from '@/lib/platform/automations'
import { attentionLine, lastRunLine, nextRunLine, ownerLine, rowActions, weekLine, type RowActionId } from '@/lib/automation/rows'
import { workflowStatusLook } from '@/lib/automation/status'
import type { ActionNotice } from './use-workflow-actions'
import { HistoryAnchor, TEXT_LINK, type HistoryLink } from './HistoryAnchor'
import { BUTTON_TOUCH } from './look'
import { Notice, SignInAgain } from './Notice'
import { StatusChip } from './StatusChip'
import { WeekBar } from './WeekBar'

/** The area a workflow belongs to, in the words of the product: "HRMS", or "Several areas" for a workflow that uses more than one. */
export function areaLabel(module: string): string {
  if (module === 'platform') return 'Several areas'

  return isDecentralizedModule(module) ? MODULE_LABEL[module] : module
}

/**
 * One workflow as one row a colleague could read out: its name, its status in a word, the sentence it stands for, then the small facts (who it is for, who owns it, when it
 * runs next, how the last run went, how the week went), why it needs attention if it does, and the buttons this person may use.
 *
 * The row decides nothing: which buttons exist comes from the server's `can` through lib/automation/rows.ts, and every word comes from there too. "Run now" is the one
 * button drawn on the row because it is the one a person comes here to press; the rest are in the menu, and all of them are in the detail drawer.
 */
export function WorkflowRow({ row, now, busy, notice, showArea, defer, history, onOpen, onAction }: {
  row: AutomationRow
  now: Date
  /** A change to this workflow is on its way to the server. */
  busy: boolean
  notice: ActionNotice | undefined
  showArea: boolean
  /** A long list lets the browser skip drawing the rows that are off screen. */
  defer: boolean
  history: HistoryLink
  onOpen: (row: AutomationRow) => void
  onAction: (action: RowActionId, row: AutomationRow) => void
}) {
  const actions = rowActions(row)
  const canRun = actions.some((action) => action.id === 'run')
  const menu = actions.filter((action) => action.id !== 'run')
  const attention = attentionLine(row)
  const next = nextRunLine(row, now)
  const last = lastRunLine(row, now)

  return (
    <li
      data-automation={row.id}
      className={`flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4${defer ? ' [content-visibility:auto] [contain-intrinsic-size:auto_132px]' : ''}`}
    >
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <button
            type="button"
            onClick={() => onOpen(row)}
            className="-mx-1 min-h-10 min-w-0 break-words rounded px-1 text-left text-sm font-medium text-foreground underline-offset-4 transition-colors hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-8"
          >
            {row.name}
          </button>
          <StatusChip look={workflowStatusLook(row.status)} />
        </div>

        {row.sentence.trim() !== '' && <p className="break-words text-sm text-foreground">{row.sentence}</p>}

        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-muted-foreground">
          <li className="break-words">For: {row.scope_label}</li>
          <li className="break-words">Owner: {ownerLine(row)}</li>
          {showArea && <li className="break-words">Area: {areaLabel(row.module)}</li>}
          {next && <li className="break-words">{next}</li>}
          <li className="break-words">{row.last_run ? `Last run: ${last}` : last}</li>
          <li className="flex flex-wrap items-center gap-2 break-words">
            {weekLine(row)}
            <WeekBar runs={row.runs_7d} />
          </li>
        </ul>

        {attention && (
          <p className="flex items-start gap-2 text-sm text-foreground">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
            <span className="min-w-0 break-words">{attention}</span>
          </p>
        )}

        {notice && (
          <Notice tone={notice.tone}>
            <span className="min-w-0 break-words">{notice.text}</span>
            {notice.signedOut && <SignInAgain />}
            {notice.started && <HistoryAnchor link={history} workflowId={row.id} className={TEXT_LINK}>See it in Run history</HistoryAnchor>}
          </Notice>
        )}
      </div>

      {(canRun || menu.length > 0) && (
        <div className="flex shrink-0 items-center gap-2">
          {canRun && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className={BUTTON_TOUCH}
              disabled={busy}
              aria-busy={busy || undefined}
              // The name starts with the words the button shows (a person who says "Run now" to a voice control must hit it), and says which workflow.
              aria-label={`${busy ? 'Working…' : 'Run now'}: ${row.name}`}
              onClick={() => onAction('run', row)}
            >
              <Play className="size-4" strokeWidth={1.5} aria-hidden="true" />
              {busy ? 'Working…' : 'Run now'}
            </Button>
          )}
          {menu.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="icon" className="size-10 sm:size-8" disabled={busy} aria-label={`More actions for ${row.name}`}>
                  <MoreHorizontal className="size-4" strokeWidth={1.5} aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {menu.map((action, index) => (
                  <Fragment key={action.id}>
                    {action.id === 'archive' && index > 0 && <DropdownMenuSeparator />}
                    <DropdownMenuItem className="min-h-10 sm:min-h-8" onSelect={() => onAction(action.id, row)}>{action.label}</DropdownMenuItem>
                  </Fragment>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      )}
    </li>
  )
}
