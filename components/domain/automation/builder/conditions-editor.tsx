'use client'

/**
 * The rows of "Only if": a fact, how to compare it, and what to compare it with. Used twice, for the workflow's own conditions and for a single step's ("only run this step if"), so
 * the two behave and read the same; only the keys and ids differ, and the caller says what they are.
 *
 * The box for the value matches the fact: a number box for a number, a date box for a date, a choice for one of several fixed values (tick boxes for "is one of"), yes or no for a
 * yes/no fact, a comma list for a list of words. The facts are named in words ("Days left"), never by their key, and the ways to compare in words ("is more than").
 */
import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  changeConditionField, changeConditionOp, splitList, toggleChoice, valueControl, type ConditionDraft,
} from '@/lib/automation/builder/conditions'
import type { Fact } from '@/lib/automation/builder/facts'
import { humanize, operatorLabel, operatorsFor, type FactType } from '@/lib/automation/builder/labels'
import type { ConditionOperator } from '@/lib/platform/automations'
import { cn } from '@/lib/utils'
import { CONTROL, Field, FieldGroup, NATIVE_COLOURS, SelectBox, type ProblemView } from './fields'

type Part = 'field' | 'op' | 'value'

/** A list of words typed with commas. It keeps the text as typed (a trailing comma is allowed while typing) and tells the form the words. */
function ListInput({ control, initial, onWords, disabled }: { control: React.ComponentProps<typeof Input>; initial: string[]; onWords: (words: string[]) => void; disabled?: boolean }) {
  const [text, setText] = useState(initial.join(', '))

  return (
    <Input
      {...control}
      type="text"
      autoComplete="off"
      spellCheck={false}
      disabled={disabled}
      placeholder="Separate the values with commas…"
      value={text}
      onChange={(e) => { setText(e.target.value); onWords(splitList(e.target.value)) }}
      className={cn(CONTROL, NATIVE_COLOURS)}
    />
  )
}

function ValueBox({ row, fact, ids, problem, onRow, disabled }: {
  row: ConditionDraft
  fact: Fact | undefined
  ids: (part: Part) => string
  problem: ProblemView | null
  onRow: (row: ConditionDraft) => void
  disabled?: boolean
}) {
  const type: FactType = fact?.type ?? 'string'
  const control = valueControl(type, row.op)
  const id = ids('value')

  if (control === 'none') return <p className="self-end pb-2 text-sm text-muted-foreground">No value needed.</p>

  if (control === 'choices') {
    const options = fact?.options ?? []

    return (
      <FieldGroup id={id} legend="Choose every value that counts" problem={problem}>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {options.map((option) => (
            <label key={option} className="flex min-h-10 cursor-pointer items-center gap-2 text-sm text-foreground sm:min-h-8">
              <input
                type="checkbox"
                name={`${id}-choice`}
                value={option}
                checked={row.values.includes(option)}
                disabled={disabled}
                onChange={() => onRow({ ...row, values: toggleChoice(options, row.values, option) })}
                className="size-4 flex-none outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              {humanize(option)}
            </label>
          ))}
        </div>
      </FieldGroup>
    )
  }

  return (
    <Field id={id} label="Value" problem={problem}>
      {(c) => {
        if (control === 'yesno') {
          return (
            <SelectBox {...c} name="value" value={row.value} disabled={disabled} onChange={(e) => onRow({ ...row, value: e.target.value })}>
              <option value="">Choose yes or no…</option>
              <option value="true">Yes</option>
              <option value="false">No</option>
            </SelectBox>
          )
        }
        if (control === 'choice') {
          return (
            <SelectBox {...c} name="value" value={row.value} disabled={disabled} onChange={(e) => onRow({ ...row, value: e.target.value })}>
              <option value="">Choose one…</option>
              {(fact?.options ?? []).map((o) => <option key={o} value={o}>{humanize(o)}</option>)}
            </SelectBox>
          )
        }
        if (control === 'list') {
          return <ListInput key={`${row.id}-${row.field}-${row.op}`} control={{ ...c, name: 'values' }} initial={row.values} disabled={disabled} onWords={(words) => onRow({ ...row, values: words })} />
        }

        return (
          <Input
            {...c}
            name="value"
            type={control === 'number' ? 'number' : control === 'date' ? 'date' : 'text'}
            inputMode={control === 'number' ? 'decimal' : undefined}
            autoComplete="off"
            disabled={disabled}
            value={row.value}
            onChange={(e) => onRow({ ...row, value: e.target.value })}
            className={cn(CONTROL, NATIVE_COLOURS)}
          />
        )
      }}
    </Field>
  )
}

export function ConditionRows({ rows, facts, onChange, idOf, problemOf, noun, disabled }: {
  rows: readonly ConditionDraft[]
  facts: readonly Fact[]
  onChange: (rows: ConditionDraft[]) => void
  /** The id of a box of the row at an index: the one a problem sends focus to. */
  idOf: (index: number, part: Part) => string
  /** The sentence for a box of the row at an index. */
  problemOf: (index: number, part: Part) => ProblemView | null
  /** What a row is called in a button's name: "condition". */
  noun: string
  disabled?: boolean
}) {
  const change = (index: number, row: ConditionDraft) => onChange(rows.map((r, i) => (i === index ? row : r)))

  return (
    <ul className="space-y-4">
      {rows.map((row, i) => {
        const fact = facts.find((f) => f.key === row.field)
        const type: FactType = fact?.type ?? 'string'
        const ops: readonly ConditionOperator[] = operatorsFor(type)

        return (
          <li key={row.id} className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-start">
            <Field id={idOf(i, 'field')} label="What to look at" problem={problemOf(i, 'field')}>
              {(c) => (
                <SelectBox {...c} name="field" value={row.field} disabled={disabled} onChange={(e) => change(i, changeConditionField(row, facts.find((f) => f.key === e.target.value)))}>
                  {row.field === '' && <option value="">Choose one…</option>}
                  {row.field !== '' && !fact && <option value={row.field}>{humanize(row.field)} (not available here)</option>}
                  {facts.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                </SelectBox>
              )}
            </Field>
            <Field id={idOf(i, 'op')} label="How to compare" problem={problemOf(i, 'op')}>
              {(c) => (
                <SelectBox {...c} name="op" value={row.op} disabled={disabled} onChange={(e) => change(i, changeConditionOp(row, e.target.value as ConditionOperator))}>
                  {row.op === '' && <option value="">Choose one…</option>}
                  {row.op !== '' && !ops.includes(row.op) && <option value={row.op}>{operatorLabel(row.op, type)}</option>}
                  {ops.map((op) => <option key={op} value={op}>{operatorLabel(op, type)}</option>)}
                </SelectBox>
              )}
            </Field>
            <ValueBox row={row} fact={fact} ids={(part) => idOf(i, part)} problem={problemOf(i, 'value')} onRow={(next) => change(i, next)} disabled={disabled} />
            <Button
              type="button"
              variant="ghost"
              disabled={disabled}
              aria-label={`Remove ${noun} ${i + 1}`}
              onClick={() => onChange(rows.filter((_, index) => index !== i))}
              className="min-h-10 min-w-10 justify-self-start sm:mt-6 sm:min-h-8 sm:min-w-8"
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </Button>
          </li>
        )
      })}
    </ul>
  )
}
