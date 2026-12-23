'use client'

/**
 * Master setup: the year strip, the one picture on these screens.
 *
 * The screen is a policy handbook next to a wall planner: a year across the top, one column for each month, a tick on the day something arrives. Every fill means something and
 * none of them means it by colour alone:
 *
 *   - a SOLID bar is the balance at the end of that month;
 *   - a HATCHED bar at the right edge is what carries over into next year;
 *   - a DASHED OUTLINE on top of today's bar is what has already been used;
 *   - a small triangle with "+21" above a month is the day the next days arrive; a ring and the word "Today" mark where we are.
 *
 * The colours are the product's own tokens (the accent, the foreground, the muted foreground). A text line under the strip says what the picture says, and a table for a screen
 * reader lists the balance of every month, so nobody needs the picture. Large in "What this does", before and after in History, tiny in a list row.
 */

import { useId } from 'react'
import { monthShort, formatDay } from '@/lib/master-setup/dates'
import type { StripModel } from '@/lib/master-setup/preview-model'
import { COPY } from './copy'

const W = 360
const H = 132
const LEFT = 30
const RIGHT = 356
const BASE = 100
const PLOT = 70

/** The sentence the picture says. */
export function stripSummary(model: StripModel, today: string | null): string {
  const parts: string[] = []
  if (model.bars.some((bar) => bar.today)) parts.push(COPY.stripBalanceNow(model.balanceNow))
  if (model.used > 0) parts.push(COPY.stripUsed(model.used))
  if (model.grantDays !== null && model.grantDate) parts.push(COPY.stripGrant(model.grantDays, formatDay(model.grantDate, today)))
  if (model.carry > 0) parts.push(COPY.stripCarry(model.carry))
  if (model.expire > 0) parts.push(COPY.stripExpire(model.expire))

  return parts.length === 0 ? '' : `${parts.join('. ')}.`
}

function Swatch({ kind, pattern }: { kind: 'balance' | 'carried' | 'used'; pattern: string }) {
  return (
    <svg viewBox="0 0 14 14" className="size-3.5 shrink-0" aria-hidden="true">
      {kind === 'balance' && <rect x="1" y="1" width="12" height="12" rx="2" className="fill-primary" />}
      {kind === 'carried' && <rect x="1" y="1" width="12" height="12" rx="2" fill={`url(#${pattern})`} className="stroke-primary" strokeWidth="1" />}
      {kind === 'used' && <rect x="1" y="1" width="12" height="12" rx="2" className="fill-none stroke-muted-foreground" strokeWidth="1" strokeDasharray="3 2" />}
    </svg>
  )
}

export function YearStrip({ model, today = null, size = 'large', label }: {
  model: StripModel | null
  /** The organisation's today (`Y-m-d`), so a day in this year is written without the year. */
  today?: string | null
  /** `large` has the legend, the sentence and the table; `small` is the picture alone (History); `tiny` is a list row's. */
  size?: 'large' | 'small' | 'tiny'
  /** What the picture is of, for a screen reader on the small one. */
  label?: string
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const pattern = `${uid}hatch`

  if (!model || model.bars.length === 0) {
    return size === 'tiny' ? null : <p className="text-sm text-muted-foreground">{COPY.stripNoData}</p>
  }

  const hasCarry = model.carry > 0
  // The column after the twelve months is the start of the next year: what carries over is drawn in it, and the day the next days arrive is marked above it.
  const hasNext = hasCarry || model.grantAfter
  const columns = model.bars.length + (hasNext ? 1 : 0)
  const span = RIGHT - LEFT
  const column = span / columns
  const barWidth = Math.min(22, column * 0.68)
  const x = (index: number) => LEFT + index * column + (column - barWidth) / 2
  const heightOf = (value: number) => Math.max(0, (value / model.max) * PLOT)

  const summary = stripSummary(model, today)

  const hatch = (
    <defs>
      <pattern id={pattern} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="4" className="stroke-primary" strokeWidth="1.5" />
      </pattern>
    </defs>
  )

  if (size === 'tiny') {
    const tinyW = 96
    const tinyH = 24
    const tinyColumn = tinyW / columns
    const tinyBar = Math.max(2, tinyColumn * 0.7)

    return (
      <svg viewBox={`0 0 ${tinyW} ${tinyH}`} role="img" aria-label={label ?? COPY.stripTitle} className="h-6 w-24 shrink-0">
        {hatch}
        {model.bars.map((bar, index) => {
          const h = Math.max(1, (bar.balance / model.max) * (tinyH - 2))

          return <rect key={bar.month} x={index * tinyColumn + (tinyColumn - tinyBar) / 2} y={tinyH - h} width={tinyBar} height={h} className="fill-primary" />
        })}
        {hasCarry && (
          <rect
            x={model.bars.length * tinyColumn + (tinyColumn - tinyBar) / 2}
            y={tinyH - Math.max(1, (model.carry / model.max) * (tinyH - 2))}
            width={tinyBar}
            height={Math.max(1, (model.carry / model.max) * (tinyH - 2))}
            fill={`url(#${pattern})`}
            className="stroke-primary"
            strokeWidth="0.75"
          />
        )}
      </svg>
    )
  }

  const titleId = `${uid}t`
  const descId = `${uid}d`
  const separatorX = LEFT + model.bars.length * column

  return (
    <figure className="space-y-2">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={`${titleId} ${descId}`} className="h-auto w-full max-w-md">
        <title id={titleId}>{label ?? COPY.stripTitle}</title>
        <desc id={descId}>{summary}</desc>
        {hatch}

        <line x1={LEFT} x2={RIGHT} y1={BASE} y2={BASE} className="stroke-border" strokeWidth="1" />
        <line x1={LEFT} x2={RIGHT} y1={BASE - PLOT} y2={BASE - PLOT} className="stroke-border" strokeDasharray="2 3" strokeWidth="1" />
        <text x={LEFT - 4} y={BASE + 3} textAnchor="end" className="fill-muted-foreground text-[10px] tabular-nums">0</text>
        <text x={LEFT - 4} y={BASE - PLOT + 3} textAnchor="end" className="fill-muted-foreground text-[10px] tabular-nums">{Math.round(model.max * 100) / 100}</text>

        {model.bars.map((bar, index) => {
          const h = heightOf(bar.balance)
          const left = x(index)
          const centre = left + barWidth / 2
          const top = BASE - h

          return (
            <g key={bar.month} data-month={bar.month}>
              <rect x={left} y={top} width={barWidth} height={h} rx="2" className="fill-primary" />
              {bar.today && (
                <>
                  <rect x={left - 1.5} y={top - 1.5} width={barWidth + 3} height={h + 1.5} rx="3" className="fill-none stroke-foreground" strokeWidth="1.5" />
                  {model.used > 0 && (
                    <rect x={left} y={top - heightOf(model.used)} width={barWidth} height={heightOf(model.used)} rx="2" className="fill-none stroke-muted-foreground" strokeWidth="1" strokeDasharray="3 2" />
                  )}
                </>
              )}
              {bar.grant && model.grantDays !== null && (
                <>
                  <polygon points={`${centre - 4},${top - 9} ${centre + 4},${top - 9} ${centre},${top - 3}`} className="fill-foreground" />
                  <text x={centre} y={top - 12} textAnchor="middle" className="fill-foreground text-[10px] font-medium tabular-nums">{`+${Math.round(model.grantDays * 100) / 100}`}</text>
                </>
              )}
              {index % 3 === 0 && (
                <text x={centre} y={BASE + 13} textAnchor="middle" className="fill-muted-foreground text-[10px]">{monthShort(bar.month)}</text>
              )}
              {bar.today && (
                <text x={centre} y={BASE + 26} textAnchor="middle" className="fill-foreground text-[10px] font-medium">{COPY.stripToday}</text>
              )}
            </g>
          )
        })}

        {hasNext && (
          <g data-next-year>
            <line x1={separatorX} x2={separatorX} y1={BASE - PLOT} y2={BASE} className="stroke-border" strokeDasharray="2 3" strokeWidth="1" />
            {hasCarry && (
              <rect x={x(model.bars.length)} y={BASE - heightOf(model.carry)} width={barWidth} height={heightOf(model.carry)} rx="2" fill={`url(#${pattern})`} className="stroke-primary" strokeWidth="1" data-carry={model.carry} />
            )}
            {model.grantAfter && model.grantDays !== null && (
              <>
                <polygon
                  points={`${x(model.bars.length) + barWidth / 2 - 4},${BASE - heightOf(model.carry) - 9} ${x(model.bars.length) + barWidth / 2 + 4},${BASE - heightOf(model.carry) - 9} ${x(model.bars.length) + barWidth / 2},${BASE - heightOf(model.carry) - 3}`}
                  className="fill-foreground"
                />
                <text x={x(model.bars.length) + barWidth / 2} y={BASE - heightOf(model.carry) - 12} textAnchor="middle" className="fill-foreground text-[10px] font-medium tabular-nums">{`+${Math.round(model.grantDays * 100) / 100}`}</text>
              </>
            )}
            {hasCarry && !model.grantAfter && (
              <text x={x(model.bars.length) + barWidth / 2} y={BASE - heightOf(model.carry) - 4} textAnchor="middle" className="fill-foreground text-[10px] font-medium tabular-nums">{Math.round(model.carry * 100) / 100}</text>
            )}
          </g>
        )}
      </svg>

      {size === 'large' && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <li className="inline-flex items-center gap-1.5"><Swatch kind="balance" pattern={pattern} />{COPY.legendBalance}</li>
          {hasCarry && <li className="inline-flex items-center gap-1.5"><Swatch kind="carried" pattern={pattern} />{COPY.legendCarried}</li>}
          {model.used > 0 && <li className="inline-flex items-center gap-1.5"><Swatch kind="used" pattern={pattern} />{COPY.legendUsed}</li>}
        </ul>
      )}

      {size === 'large' && summary !== '' && <figcaption className="text-sm text-foreground">{summary}</figcaption>}

      <table className="sr-only">
        <caption>{COPY.stripTableCaption}</caption>
        <thead>
          <tr>
            <th scope="col">{COPY.stripMonth}</th>
            <th scope="col">{COPY.stripBalance}</th>
          </tr>
        </thead>
        <tbody>
          {model.bars.map((bar) => (
            <tr key={bar.month}>
              <th scope="row">{monthShort(bar.month)}</th>
              <td>{bar.balance}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}
