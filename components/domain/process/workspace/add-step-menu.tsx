'use client'

import { Plus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { IconButton } from '@/components/ui/icon-button'
import { ADDABLE_TYPES } from '@/lib/process/labels'
import type { StepType } from '@/lib/process/types'
import { Glyph } from '../glyph'

/**
 * "Add a step": the seven kinds a step can be, each with one line that says what it is for. Used at the end of the list as a labelled button and beside every step as a small
 * "add one after this" button, so a step can be put where it belongs instead of at the bottom and dragged up.
 */
export function AddStepMenu({ onAdd, ariaLabel, compact = false, disabled = false }: { onAdd: (type: StepType) => void; ariaLabel?: string; compact?: boolean; disabled?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {compact ? (
          <IconButton type="button" variant="ghost" aria-label={ariaLabel ?? 'Add a step'} disabled={disabled} className="text-muted-foreground">
            <Glyph icon={Plus} />
          </IconButton>
        ) : (
          <Button type="button" variant="outline" disabled={disabled}>
            <Glyph icon={Plus} />
            Add a step
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        {ADDABLE_TYPES.map((item) => (
          <DropdownMenuItem key={item.type} onSelect={() => onAdd(item.type)} className="flex-col items-start gap-0.5 px-3 py-2">
            <span className="text-sm font-medium text-foreground">{item.label}</span>
            <span className="text-xs text-muted-foreground">{item.hint}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
