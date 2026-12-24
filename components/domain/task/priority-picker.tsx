'use client'

/**
 * The choice of priority on the Create Task form. It draws whatever the server offers (Urgent, High, Medium, Low, and any priority the organisation added), in the server's order,
 * and never a list of its own (lib/task/priority-choices.ts). A priority with its own colour uses it for the dot.
 *
 * A button prints the organisation's word for the priority (`choice.label`) and reports the stored KEY (`choice.name`) when it is pressed: the key is what the form holds and sends.
 */

import { cn } from '@/lib/utils'
import { ownColour, priorityTone, type PriorityChoice } from '@/lib/task/priority-choices'

export function PriorityPicker({ choices, value, onChange }: { choices: readonly PriorityChoice[]; value: string; onChange: (name: string) => void }) {
  return (
    <div role="group" aria-label="Task priority" className="flex flex-wrap gap-x-5 gap-y-3">
      {choices.map((choice) => {
        const tone = priorityTone(choice.name)
        const colour = ownColour(choice.color)
        const selected = value === choice.name

        return (
          <button
            key={choice.name}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(choice.name)}
            className={cn('flex h-14 min-w-20 flex-col items-center justify-center rounded-lg border-2 px-2 text-xs font-semibold', tone.border, tone.text, selected && tone.selected)}
          >
            <span className={cn('mb-1 size-3 rounded-full', tone.dot)} style={colour ? { background: colour } : undefined} />
            {choice.label}
          </button>
        )
      })}
    </div>
  )
}
