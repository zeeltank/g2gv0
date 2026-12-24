'use client'

import { useId, useMemo } from 'react'

import { Input } from '@/components/ui/input'
import { HELP_LIST_ALL, useHelpGuides } from '@/hooks/use-help-guides'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { PLATFORM_SERVICES } from '@shared/platform-services-core'
import type { HelpContentType } from '@/services/help-guides/types'

import {
  EMPTY_PLACEMENT,
  SUMMARY_MAX,
  moduleOptions,
  screenOptions,
  type HelpPlacementValue,
  type SelectOption,
} from './help-placement'

/**
 * The Help guide fields: where a guide goes, and what kind of help it is. The same fields serve the upload dialog (a new PDF) and the document's
 * own detail dialog (one already in the library), so a guide is placed the same way wherever the author is.
 *
 * Plain labelled controls, in the order a person decides: which module, which screen in it (or all of it), what kind of help, one line on
 * what the reader will be able to do, and whether to publish now. The selects are the browser's own, so a long list of screens scrolls and
 * types-ahead the way every other form does, and works inside a dialog.
 */

/** The three kinds, with the words the guides list shows (`config/help_guides.php` `content_types`). */
const CONTENT_TYPES: ReadonlyArray<{ value: HelpContentType; label: string; hint: string }> = [
  { value: 'start_here', label: 'Start here', hint: 'The first guide a new person should read for the module' },
  { value: 'task', label: 'How to', hint: 'Steps to get one thing done' },
  { value: 'reference', label: 'Reference', hint: 'Something to look up, such as a list of fields' },
]

const SELECT_CLASS =
  'h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:opacity-50'

/** The screens of Platform Services itself: it has no menu rows of its own to list, but it has pages, and the registry knows them. */
const PLATFORM_SCREENS: SelectOption[] = PLATFORM_SERVICES.filter((service) => service.destination.kind === 'own-route').map((service) => ({
  value: (service.destination as { href: string }).href,
  label: service.name,
}))

export interface HelpPlacementFieldsProps {
  value: HelpPlacementValue
  onChange: (next: HelpPlacementValue) => void
  disabled?: boolean
}

export function HelpPlacementFields({ value, onChange, disabled }: HelpPlacementFieldsProps) {
  const id = useId()
  const listed = useHelpGuides(HELP_LIST_ALL)
  const { modules: navModules } = useSidebarNavigation()

  const modules = useMemo(() => moduleOptions(listed.data?.modules ?? [], navModules), [listed.data, navModules])
  const screens = useMemo(
    () => screenOptions(value.moduleLink, navModules, value.moduleLink === '/platform-services' ? PLATFORM_SCREENS : []),
    [value.moduleLink, navModules],
  )

  const set = (patch: Partial<HelpPlacementValue>) => onChange({ ...value, ...patch })
  const kind = CONTENT_TYPES.find((candidate) => candidate.value === value.contentType)

  /*
   * Two columns from `sm` up, one on a phone, so the section is three short rows instead of five tall ones: where the guide goes (module, screen), what
   * kind it is and whether it is live, and the one line a reader sees. Every field is still here; nothing is folded away.
   */
  return (
    <div className="grid gap-x-3 gap-y-3 sm:grid-cols-2">
      <div className="min-w-0">
        <label htmlFor={`${id}-module`} className="mb-1.5 block text-sm font-medium text-foreground">
          Module
        </label>
        <select
          id={`${id}-module`}
          name="help_module_link"
          value={value.moduleLink}
          // Choosing another module clears the screen: the old one belongs to the old module.
          onChange={(event) => set({ moduleLink: event.target.value, placeLink: '' })}
          disabled={disabled}
          className={SELECT_CLASS}
        >
          <option value="">Choose a module</option>
          {modules.map((module) => (
            <option key={module.value} value={module.value}>
              {module.label}
            </option>
          ))}
        </select>
      </div>

      <div className="min-w-0">
        <label htmlFor={`${id}-screen`} className="mb-1.5 block text-sm font-medium text-foreground">
          Screen <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <select
          id={`${id}-screen`}
          name="help_place_link"
          value={value.placeLink}
          onChange={(event) => set({ placeLink: event.target.value })}
          disabled={disabled || value.moduleLink === ''}
          className={SELECT_CLASS}
        >
          <option value="">The whole module</option>
          {screens.map((screen) => (
            <option key={screen.value} value={screen.value}>
              {screen.label}
            </option>
          ))}
        </select>
      </div>

      <div className="min-w-0">
        <label htmlFor={`${id}-kind`} className="mb-1.5 block text-sm font-medium text-foreground">
          Kind of help
        </label>
        <select
          id={`${id}-kind`}
          name="help_content_type"
          value={value.contentType}
          onChange={(event) => set({ contentType: event.target.value as HelpContentType })}
          disabled={disabled}
          className={SELECT_CLASS}
          title={kind?.hint}
          aria-describedby={`${id}-kind-hint`}
        >
          {CONTENT_TYPES.map((candidate) => (
            <option key={candidate.value} value={candidate.value}>
              {candidate.label}
            </option>
          ))}
        </select>
        {/* The sentence that says what each kind is, for a screen reader and as the select's tooltip; the three names say it to everyone else. */}
        <p id={`${id}-kind-hint`} className="sr-only">
          {kind?.hint}
        </p>
      </div>

      {/* Beside "Kind of help", on the line the select sits on, so the row is as tall as one control. */}
      <label className="flex h-10 cursor-pointer items-center gap-3 self-end rounded-lg border border-input px-3">
        <input
          type="checkbox"
          name="help_publish_now"
          checked={value.publishNow}
          onChange={(event) => set({ publishNow: event.target.checked })}
          disabled={disabled}
          className="size-4 shrink-0 accent-primary"
        />
        <span className="min-w-0 text-sm font-medium text-foreground">
          Publish now <span className="font-normal text-muted-foreground">· draft if unticked</span>
        </span>
      </label>

      <div className="min-w-0 sm:col-span-2">
        <div className="mb-1.5 flex items-baseline justify-between gap-2">
          <label htmlFor={`${id}-summary`} className="text-sm font-medium text-foreground">
            What can the reader do?
          </label>
          <span className="text-xs tabular-nums text-muted-foreground">
            {value.summary.length}/{SUMMARY_MAX}
          </span>
        </div>
        <Input
          id={`${id}-summary`}
          name="help_summary"
          value={value.summary}
          onChange={(event) => set({ summary: event.target.value })}
          maxLength={SUMMARY_MAX}
          disabled={disabled}
          autoComplete="off"
          placeholder="For example: Apply for leave and see who approves it…"
          className="h-10"
        />
      </div>
    </div>
  )
}

/**
 * The upload dialog's version: a single tick, "Also publish as a Help guide", that opens the fields. Off by default, so an ordinary upload shows
 * nothing more than a line it can ignore.
 */
export function HelpPlacementSection({
  value,
  onChange,
  disabled,
}: {
  /** Null while the tick is off. */
  value: HelpPlacementValue | null
  onChange: (next: HelpPlacementValue | null) => void
  disabled?: boolean
}) {
  const id = useId()

  return (
    <section aria-labelledby={`${id}-title`} className="space-y-3 border-t border-border pt-3">
      <label className="flex min-h-10 cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          name="help_as_guide"
          checked={value !== null}
          onChange={(event) => onChange(event.target.checked ? { ...EMPTY_PLACEMENT } : null)}
          disabled={disabled}
          className="mt-0.5 size-4 shrink-0 accent-primary"
        />
        <span>
          <span id={`${id}-title`} className="block text-sm font-medium text-foreground">
            Also publish as a Help guide
          </span>
          <span className="block text-xs text-muted-foreground">Shown under the module you choose. The file name is its title.</span>
        </span>
      </label>

      {value !== null && <HelpPlacementFields value={value} onChange={onChange} disabled={disabled} />}
    </section>
  )
}
