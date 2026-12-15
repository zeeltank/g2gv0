'use client'

/**
 * "When does it start?": by hand, when something happens, or on a schedule.
 *
 * The three ways are one choice, so they are a group of radio buttons, each with a line that says what it means; what follows is only what the chosen way needs: nothing for "I
 * press Run", a list of events for "Something happens", the schedule for "On a schedule".
 *
 * The events are the registry's, grouped by module, each with what it is. An event that is not about one particular person is shown but cannot be chosen for a personal, team or
 * department workflow, with the reason under it: those workflows are about a person, the server would refuse the event, and a person who is only told "no" does not learn what to
 * change. (A list that hid it would leave her wondering where it went.)
 */
import type { AutomationTriggerKind } from '@/lib/platform/automations'
import { ids, keys } from '@/lib/automation/builder/errors'
import { humanize, moduleLabel } from '@/lib/automation/builder/labels'
import { eventRunsWords, groupByModule, NO_SUBJECT_REASON, triggerAllowedFor, triggerOf } from '@/lib/automation/builder/offers'
import { changeKind } from '@/lib/automation/builder/draft'
import { ChoicePicker, type ChoiceItem } from './choice-picker'
import { Field, FieldGroup, Section } from './fields'
import { useForm } from './form-context'
import { ScheduleFields } from './schedule-fields'

const KINDS: ReadonlyArray<{ kind: AutomationTriggerKind; label: string; help: string }> = [
  { kind: 'manual', label: 'I press Run', help: 'It starts only when you press Run on the list.' },
  { kind: 'event', label: 'Something happens', help: 'It starts by itself each time something happens.' },
  { kind: 'schedule', label: 'On a schedule', help: 'It starts by itself at the times you choose.' },
]

function EventFields() {
  const { draft, registry, update, problemOf, readOnly } = useForm()
  const scope = draft.scopeType
  const chosen = triggerOf(registry, draft.trigger.event)
  // Grouped and ordered like the steps: by the name of the module on screen, so the two lists are read the same way.
  const items: ChoiceItem[] = groupByModule(registry.triggers).flatMap((g) => g.items).map((t) => {
    const allowed = triggerAllowedFor(t, scope)

    return { id: t.type, label: t.label, hint: t.description, group: moduleLabel(t.module), disabled: !allowed, reason: allowed ? undefined : NO_SUBJECT_REASON }
  })

  return (
    <div className="space-y-2">
      <Field id={ids.event} label="What has to happen?" required problem={problemOf(keys.event) ?? problemOf(keys.subject)}>
        {(control) => (
          <ChoicePicker
            control={control}
            value={draft.trigger.event === '' ? null : draft.trigger.event}
            valueLabel={draft.trigger.event === '' || chosen ? undefined : humanize(draft.trigger.event)}
            disabled={readOnly}
            placeholder="Choose what happens…"
            searchLabel="Search events"
            items={items}
            emptyText="Nothing matches that."
            onChoose={(type) => update((d) => ({ ...d, trigger: { ...d.trigger, event: type } }))}
          />
        )}
      </Field>
      {chosen && (
        <p className="break-words text-sm text-muted-foreground">
          {chosen.description}{' '}
          {eventRunsWords(chosen, scope)}
        </p>
      )}
    </div>
  )
}

export function WhenSection() {
  const { draft, registry, update, problemOf, readOnly } = useForm()
  const kind = draft.trigger.kind
  const noEvents = registry.triggers.length === 0

  return (
    <Section id="wfb-when" title="When does it start?">
      <FieldGroup id={ids.kind} legend="How it starts" hideLegend problem={problemOf(keys.kind)}>
        {KINDS.map((k) => {
          const unavailable = k.kind === 'event' && noEvents

          return (
            <label key={k.kind} className="flex min-h-10 cursor-pointer items-start gap-3 rounded-lg px-1 py-1.5 text-foreground transition-colors hover:bg-muted sm:min-h-8">
              <input
                type="radio"
                name="trigger-kind"
                value={k.kind}
                checked={kind === k.kind}
                disabled={readOnly || unavailable}
                onChange={() => update((d) => changeKind(d, k.kind))}
                className="mt-0.5 size-4 flex-none outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{k.label}</span>
                <span className="block break-words text-xs text-muted-foreground">{unavailable ? 'No events are available to start a workflow yet.' : k.help}</span>
              </span>
            </label>
          )
        })}
      </FieldGroup>
      {kind === 'event' && <EventFields />}
      {kind === 'schedule' && <ScheduleFields />}
    </Section>
  )
}
