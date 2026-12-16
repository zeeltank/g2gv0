'use client'

import { useState, type DragEvent } from 'react'

import { cutTitle, addStep, listSteps, moveStep, moveStepBy, stepNumber } from '@/lib/process/steps'
import type { ScopeType, StepType } from '@/lib/process/types'
import type { DocumentsSource, PeopleSource } from '../people'
import { AddStepMenu } from './add-step-menu'
import { ProblemsPanel } from './problems-panel'
import { StepDrawer } from './step-drawer'
import { StepRow } from './step-row'
import type { Editor } from './use-editor'

/**
 * The Steps tab: the one place a process is written.
 *
 * A numbered list between a fixed Start and a fixed End. Add a step from the menu (at the end, or after any step), move it with the arrows or by dragging, open it to say who
 * does it and when. Every change is to the working copy, and the problems list above is recomputed after each one; Save and Publish are on the page, and a step's drawer saves
 * with the same save.
 */
export function StepsTab({
  editor,
  scope,
  departmentId,
  canEdit,
  roles,
  people,
  documents,
}: {
  editor: Editor
  scope: ScopeType
  departmentId: number
  canEdit: boolean
  roles: ReadonlyArray<{ value: string; label: string }> | null
  people: PeopleSource
  documents: DocumentsSource
}) {
  const { model, setModel, problems } = editor
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [dragKey, setDragKey] = useState<string | null>(null)
  const [overKey, setOverKey] = useState<string | null>(null)
  const [said, setSaid] = useState('')
  const steps = listSteps(model)
  // What a process says about where it starts and where it ends, when it says anything: the Start and End steps carry it as their title (a template's "An offer is accepted"),
  // and a title that is only the word itself says nothing more than the box does.
  const bookendSentence = (type: 'start' | 'end') => {
    const title = model.steps.find((step) => step.step_type === type)?.title.trim() ?? ''

    return title !== '' && title.toLowerCase() !== type ? title : null
  }
  const starts = bookendSentence('start')
  const ends = bookendSentence('end')

  const add = (type: StepType, afterKey?: string | null) => {
    const made = addStep(model, type, { afterKey })
    setModel(made.model)
    setOpenKey(made.key)
    setSaid(`Added step ${stepNumber(made.model, made.key)}`)
  }

  const move = (key: string, delta: number) => {
    const next = moveStepBy(model, key, delta)
    if (next === model) return
    setModel(next)
    setSaid(`Moved “${cutTitle(steps.find((step) => step.node_key === key)?.title ?? '')}” to step ${stepNumber(next, key)} of ${steps.length}`)
  }

  const go = (key: string) => {
    setOpenKey(key)
    document.getElementById(`step-${key}`)?.scrollIntoView({ block: 'center' })
  }

  // A drawer opened from state hands the keyboard back to nobody, so a person using it would land on the page and start again from the top: it goes back to the step that was open.
  const closeDrawer = () => {
    const key = openKey
    setOpenKey(null)
    if (key) window.setTimeout(() => document.getElementById(`step-${key}`)?.querySelector<HTMLElement>('[aria-label^="Edit step"], [aria-label^="Open step"]')?.focus(), 0)
  }

  const finishDrag = () => {
    setDragKey(null)
    setOverKey(null)
  }

  const dragFor = (key: string) => ({
    dragging: dragKey === key,
    over: overKey === key && dragKey !== null && dragKey !== key,
    onStart: (event: DragEvent) => {
      event.dataTransfer?.setData('text/plain', key)
      if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
      setDragKey(key)
    },
    onOver: (event: DragEvent) => {
      if (dragKey === null) return
      event.preventDefault()
      setOverKey(key)
    },
    onDrop: (event: DragEvent) => {
      event.preventDefault()
      if (dragKey !== null && dragKey !== key) {
        const next = moveStep(model, dragKey, steps.findIndex((step) => step.node_key === key))
        if (next !== model) {
          setModel(next)
          setSaid(`Moved “${cutTitle(steps.find((step) => step.node_key === dragKey)?.title ?? '')}” to step ${stepNumber(next, dragKey)} of ${steps.length}`)
        }
      }
      finishDrag()
    },
    onEnd: finishDrag,
  })

  return (
    <div className="space-y-4">
      <ProblemsPanel problems={problems} model={model} onGo={go} />

      <div className="rounded-lg border border-border bg-muted/30 px-4 py-2 text-sm text-muted-foreground">
        Starts here{starts ? <span className="break-words text-foreground">{`: ${starts}`}</span> : null}
      </div>

      {steps.length === 0 ? (
        <p className="rounded-lg border border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">No steps yet. Add the first one.</p>
      ) : (
        <ol className="space-y-2" aria-label="Steps of this process">
          {steps.map((step) => (
            <StepRow
              key={step.node_key}
              model={model}
              stepKey={step.node_key}
              count={steps.length}
              canEdit={canEdit}
              roles={roles}
              drag={dragFor(step.node_key)}
              onOpen={() => setOpenKey(step.node_key)}
              onMove={(delta) => move(step.node_key, delta)}
              onAdd={(type) => add(type, step.node_key)}
            />
          ))}
        </ol>
      )}

      {canEdit ? (
        <div>
          <AddStepMenu onAdd={(type) => add(type)} />
        </div>
      ) : null}

      <div className="rounded-lg border border-border bg-muted/30 px-4 py-2 text-sm text-muted-foreground">
        Ends here{ends ? <span className="break-words text-foreground">{`: ${ends}`}</span> : null}
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {said}
      </p>

      <StepDrawer
        open={openKey !== null}
        onClose={closeDrawer}
        model={model}
        stepKey={openKey}
        onChange={setModel}
        scope={scope}
        departmentId={departmentId}
        roles={roles}
        people={people}
        documents={documents}
        canEdit={canEdit}
        dirty={editor.dirty}
        saving={editor.saving}
        saveError={editor.stale ? `${editor.stale} Your changes here have not been saved.` : editor.saveError}
        onSave={editor.save}
      />
    </div>
  )
}

