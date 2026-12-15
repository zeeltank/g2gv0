/**
 * Has the form changed since it was last saved (or opened)? The builder asks "Leave without saving?" only when it has.
 *
 * The answer comes from a SNAPSHOT: the meaning of the form as text, with everything that is only plumbing left out (a row's name, a step's name, a schedule field that the
 * chosen frequency does not have, a schedule setting on a workflow that is not on a schedule). Two forms that mean the same thing have the same snapshot, so changing
 * something and changing it back is not a change, and ticking a weekday on a schedule that is now "every day" is not either.
 *
 * Pure, no React. Tested in dirty.test.ts.
 */
import type { ConditionDraft } from './conditions'
import type { BuilderDraft } from './draft'
import { ruleToDoc } from './schedule'
import { settingsToDoc } from './settings'

const row = (c: ConditionDraft) => ({ field: c.field, op: c.op, value: c.value.trim(), values: c.values })

export function snapshotOf(draft: BuilderDraft): string {
  const t = draft.trigger

  return JSON.stringify({
    name: draft.name.trim(),
    description: draft.description.trim(),
    scope: draft.scopeType,
    ref: draft.scopeRef,
    trigger: {
      kind: t.kind,
      event: t.kind === 'event' ? t.event : '',
      subject: t.kind === 'event' ? t.subject : '',
      rule: t.kind === 'schedule' ? ruleToDoc(t.rule) : null,
    },
    conditions: draft.conditions.map(row),
    steps: draft.steps.map((s) => ({
      type: s.type,
      params: Object.fromEntries(Object.entries(s.params).filter(([, v]) => v.trim() !== '').map(([k, v]) => [k, v.trim()]).sort(([a], [b]) => a.localeCompare(b))),
      when: s.when.map(row),
    })),
    settings: settingsToDoc(draft.settings, t.kind),
  })
}

/** Has the draft changed from the snapshot taken when it was opened or last saved? */
export function isDirty(saved: string, draft: BuilderDraft): boolean {
  return snapshotOf(draft) !== saved
}
