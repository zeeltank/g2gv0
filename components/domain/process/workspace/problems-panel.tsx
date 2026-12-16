'use client'

import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { stepNumber, type GraphModel } from '@/lib/process/steps'
import { problemHeading, problemLines } from '@/lib/process/validate'
import type { Problem } from '@/lib/process/types'
import { Glyph } from '../glyph'

export const PROBLEMS_ID = 'process-problems'

const SHOWN = 5

/**
 * What stands in the way of publishing, as a short list with a way to each step.
 *
 * It is true after every edit (the screen checks its own copy as you type), and it is the reason the Publish button does nothing yet: a person never presses it to find out.
 * It is the one place a problem is said in full: each line names the step by its title and says what is wrong (`“Set up a laptop”: nobody to do it`), with a button that opens
 * that step. Steps with the same problem are said once with a count, and the button opens the first of them, so the list can be worked from the top.
 */
export function ProblemsPanel({ problems, model, onGo }: { problems: Problem[]; model: GraphModel; onGo: (key: string) => void }) {
  const [all, setAll] = useState(false)
  if (problems.length === 0) return null
  const lines = problemLines(problems)
  const visible = all ? lines : lines.slice(0, SHOWN)

  return (
    <section id={PROBLEMS_ID} tabIndex={-1} aria-labelledby={`${PROBLEMS_ID}-title`} className="rounded-lg border border-warning/40 bg-warning/5 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <h2 id={`${PROBLEMS_ID}-title`} className="flex items-center gap-2 text-sm font-medium text-foreground">
        <Glyph icon={AlertTriangle} className="text-warning" />
        {problemHeading(problems.length)}
      </h2>
      <ul className="mt-3 space-y-2">
        {visible.map((line) => {
          const number = line.node_key ? stepNumber(model, line.node_key) : null

          return (
            <li key={`${line.code}-${line.node_key ?? 'process'}-${line.text}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-foreground">
              <span className="min-w-0 flex-1 break-words">{line.text}</span>
              {line.node_key && number !== null ? (
                <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => onGo(line.node_key as string)}>
                  Go to step {number}
                </Button>
              ) : null}
            </li>
          )
        })}
      </ul>
      {lines.length > SHOWN ? (
        <Button type="button" variant="ghost" size="sm" className="-ml-2 mt-2 text-muted-foreground" onClick={() => setAll((previous) => !previous)}>
          {all ? 'Show fewer' : `Show all ${lines.length}`}
        </Button>
      ) : null}
    </section>
  )
}
