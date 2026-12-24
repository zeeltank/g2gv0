'use client'

/**
 * "WHAT FINISHING THIS TASK SHOWS" on the task form (Track EV-C, 7 Dec 2026): the hook that loads and saves the links, handed to the view that draws them
 * (task-evidence-links-view.tsx has the rules and the words). Mounted in edit mode, where the task exists.
 */

import { useProficiencyNames } from '@/hooks/use-proficiency-names'
import { useTaskCompetencyLinks } from '@/hooks/use-task-competency-links'
import { TaskEvidenceLinksView } from './task-evidence-links-view'

export function TaskEvidenceLinksPanel({ taskId }: { taskId: number | null }) {
  const state = useTaskCompetencyLinks(taskId)
  // the level words are the organisation's own (the default set until it rewords a level on the Levels screen)
  const levelNames = useProficiencyNames()

  if (!taskId) {
    return <p className="text-xs text-muted-foreground">Save the task first, then open it to choose what finishing it shows.</p>
  }

  return (
    <TaskEvidenceLinksView
      loading={state.loading}
      view={state.view}
      draft={state.draft}
      dirty={state.dirty}
      saving={state.saving}
      error={state.error}
      choices={state.choices}
      suggestions={state.suggestions}
      onAdd={state.add}
      onRemove={state.remove}
      onLevel={state.setLevel}
      onSave={() => void state.save()}
      onUndo={state.undo}
      onReload={state.reload}
      levelNames={levelNames}
    />
  )
}
