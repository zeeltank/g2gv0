'use client'

import { useId, useState } from 'react'
import { Check, ChevronDown, Plus, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { ListSearch } from '@/components/shared/scaffolds/list-search'
import { NativeSelect } from '@/components/shared/scaffolds/form-field'
import { MODULE_LABEL } from '@/lib/platform/access-links'
import {
  SCOPE_CHOICE_LABEL, SCOPE_VALUES, STATUS_CHIP_LABEL, STATUS_CHIPS, TRIGGER_CHOICE_LABEL, TRIGGER_VALUES, type ScopeChoice, type StatusChip, type TriggerChoice,
  type WorkflowFilters,
} from '@/lib/automation/filters'
import { cn } from '@/lib/utils'
import { BUTTON_TOUCH, FILTER_CHIP, FILTER_CHIP_OFF, FILTER_CHIP_ON, TOUCH } from './look'
import type { FilterControl } from './use-filters'

const AREA_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'All areas' },
  ...Object.entries(MODULE_LABEL).map(([value, label]) => ({ value, label })),
  { value: 'platform', label: 'Several areas' },
]

/**
 * The search box, the one primary button, and the filters of the Workflows list.
 *
 * The status chips are the filter a person reaches for first, so they are always in view. The three boxes and the switch (who it is for, when it starts, which area, only
 * mine) are narrower tools: on a phone they sit behind "More filters" (open by itself when one of them is already on, so a narrowed list is never hidden), and from the small
 * breakpoint up they are always shown. Every control has a visible label, and a pressed chip is told apart by its border and a tick as well as by colour.
 */
export function WorkflowsToolbar({ control, moduleFixed, filtered, bare = false, refreshing, onNew, onRefresh }: {
  control: FilterControl<WorkflowFilters>
  /** The screen belongs to one module, so there is no area to choose. */
  moduleFixed: boolean
  filtered: boolean
  /**
   * Nothing to search or filter yet (no workflow, no filter on): only Refresh and New workflow are drawn, and New workflow steps back to an outline button so the ready-made
   * "Switch on" below it is the one primary action. Nine controls that cannot do anything would stand between a first-time administrator and that choice.
   */
  bare?: boolean
  refreshing: boolean
  onNew: () => void
  onRefresh: () => void
}) {
  const { filters, change, clear } = control
  const id = useId()
  const advancedOn = filters.scope !== 'all' || filters.trigger !== 'all' || filters.mine || (!moduleFixed && filters.area !== 'all')
  const [openOnPhone, setOpenOnPhone] = useState(advancedOn)
  const advancedId = `${id}-more`

  const refresh = (
    <Button type="button" variant="ghost" size="sm" className={cn(BUTTON_TOUCH, 'text-muted-foreground')} onClick={onRefresh} disabled={refreshing} aria-label="Refresh the list">
      <RefreshCw className={cn('size-4', refreshing && 'animate-spin motion-reduce:animate-none')} strokeWidth={1.5} aria-hidden="true" />
      Refresh
    </Button>
  )
  const create = (
    <Button type="button" variant={bare ? 'outline' : undefined} className={cn(BUTTON_TOUCH, 'w-full sm:w-auto')} onClick={onNew}>
      <Plus className="size-4" strokeWidth={1.5} aria-hidden="true" />
      New workflow
    </Button>
  )

  if (bare) return <div className="flex flex-wrap items-center justify-end gap-3">{refresh}{create}</div>

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-full sm:max-w-sm sm:basis-72 [&_input]:h-10 sm:[&_input]:h-8">
          <ListSearch value={filters.q} onSearch={(q) => change({ q })} placeholder="Search by name…" label="Search workflows" />
        </div>
        <span className="hidden grow sm:block" />
        {refresh}
        {create}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
          {STATUS_CHIPS.map((chip: StatusChip) => {
            const on = filters.status === chip

            return (
              <button key={chip} type="button" aria-pressed={on} onClick={() => change({ status: chip })} className={cn(FILTER_CHIP, on ? FILTER_CHIP_ON : FILTER_CHIP_OFF)}>
                {on && <Check className="size-4" strokeWidth={1.5} aria-hidden="true" />}
                {STATUS_CHIP_LABEL[chip]}
              </button>
            )
          })}
        </div>
        {filtered && <Button type="button" variant="ghost" size="sm" className={BUTTON_TOUCH} onClick={clear}>Clear filters</Button>}
      </div>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={cn(BUTTON_TOUCH, 'w-full justify-between sm:hidden')}
        aria-expanded={openOnPhone}
        aria-controls={advancedId}
        onClick={() => setOpenOnPhone((value) => !value)}
      >
        {openOnPhone ? 'Fewer filters' : 'More filters'}
        <ChevronDown className={cn('size-4 transition-transform motion-reduce:transition-none', openOnPhone && 'rotate-180')} strokeWidth={1.5} aria-hidden="true" />
      </Button>

      <div id={advancedId} className={cn('flex-wrap items-end gap-3', openOnPhone ? 'flex' : 'hidden sm:flex')}>
        <div className="flex min-w-0 flex-1 basis-full flex-col gap-1 sm:flex-none sm:basis-auto">
          <label htmlFor={`${id}-scope`} className="text-sm text-muted-foreground">Who it is for</label>
          <NativeSelect id={`${id}-scope`} name="scope" value={filters.scope} className="h-10 sm:h-8 sm:w-52" onChange={(event) => change({ scope: event.target.value as ScopeChoice })}>
            {SCOPE_VALUES.map((value) => <option key={value} value={value}>{SCOPE_CHOICE_LABEL[value]}</option>)}
          </NativeSelect>
        </div>
        <div className="flex min-w-0 flex-1 basis-full flex-col gap-1 sm:flex-none sm:basis-auto">
          <label htmlFor={`${id}-trigger`} className="text-sm text-muted-foreground">When it starts</label>
          <NativeSelect id={`${id}-trigger`} name="trigger" value={filters.trigger} className="h-10 sm:h-8 sm:w-56" onChange={(event) => change({ trigger: event.target.value as TriggerChoice })}>
            {TRIGGER_VALUES.map((value) => <option key={value} value={value}>{TRIGGER_CHOICE_LABEL[value]}</option>)}
          </NativeSelect>
        </div>
        {!moduleFixed && (
          <div className="flex min-w-0 flex-1 basis-full flex-col gap-1 sm:flex-none sm:basis-auto">
            <label htmlFor={`${id}-area`} className="text-sm text-muted-foreground">Area</label>
            <NativeSelect id={`${id}-area`} name="area" value={filters.area} className="h-10 sm:h-8 sm:w-44" onChange={(event) => change({ area: event.target.value })}>
              {AREA_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </NativeSelect>
          </div>
        )}
        <label className={cn('inline-flex items-center gap-2 text-sm text-foreground', TOUCH)}>
          <Switch name="mine" checked={filters.mine} onChange={(event) => change({ mine: event.target.checked })} />
          Only mine
        </label>
      </div>
    </div>
  )
}
