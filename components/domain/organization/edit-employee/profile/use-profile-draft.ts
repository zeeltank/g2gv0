'use client'

/**
 * The Profile form's state: what was loaded, what the person has typed, what is wrong with it, and how it is saved.
 *
 * ── WHY IT LIVES IN THE SHELL, NOT IN THE TAB ──────────────────────────────
 *
 * The tab is mounted only while it is open, so state kept inside it was lost every time the person looked at Attendance or Documents and came back. Held here (the shell
 * calls this hook once) the typed values survive a change of tab, and the drawer can ask "Discard your changes?" when it is closed with something unsaved.
 *
 * ── THE FORM RESETS ONLY FOR ANOTHER PERSON OR AFTER A SAVE (OM-002) ───────
 *
 * The old form reset on every new `employee` OBJECT, and the directory hands over a new object (same person) each time its list reloads, which happens after every save
 * and every transfer: whatever was being typed was replaced. Now "new data" means the loaded VALUES changed (a content key, not an object identity), and even then only
 * the fields the person has not touched follow the new values; a field they have changed keeps what they typed. The drawer is remounted for another person (key = id), so
 * that case needs no code here.
 */

import { useCallback, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { emptyPlace, type GeoPlace } from '@/lib/geo/geo-model'
import { useCustomFields, type UseCustomFields } from '@/lib/fields/use-custom-fields'
import { validateAnswers } from '@/lib/fields/validate'
import { getLaravelContext } from '@/lib/laravel-context'
import { employeeDirectoryService } from '@/services/organization/employee-directory'
import type { DrawerEmployee } from './employee-model'
import {
  changedKeys, firstSectionWith, formOf, payloadOf, problemsOf, sectionOfPlace, SECTION_OF_FIELD,
  FIELD_KEYS, type FieldErrors, type FieldKey, type ProfileForm, type RoleLink, type SectionId,
} from './profile-model'
import { fieldMessagesOf, sentenceOf } from './shared'

export type DraftMessage = { tone: 'success' | 'neutral' | 'error'; text: string }

type PlaceIds = { stateId: number | null; cityId: number | null }
const NO_IDS: PlaceIds = { stateId: null, cityId: null }

type Core = { key: string; baseline: ProfileForm; form: ProfileForm; ids: PlaceIds }

/** The new loaded values arrive: a field the person has not touched follows them, a field they have changed keeps what they typed. */
function rebased(core: Core, source: ProfileForm, key: string): Core {
  const form = { ...core.form }
  for (const field of FIELD_KEYS) {
    if (core.form[field] === core.baseline[field]) form[field] = source[field]
  }
  const placeFollowed = core.form.state === core.baseline.state && core.form.city === core.baseline.city
  return { key, baseline: source, form, ids: placeFollowed ? NO_IDS : core.ids }
}

export type ProfileDraft = {
  form: ProfileForm
  /** What is stored, as the form was last loaded or saved: the starting point every change is measured from. */
  baseline: ProfileForm
  /** The place as the State and City lists hold it: the ids when the person chose from the lists, and always the words. */
  place: GeoPlace
  set: (key: FieldKey, value: string) => void
  setPlace: (place: GeoPlace) => void
  setCountry: (code: string) => void
  errors: FieldErrors
  changed: FieldKey[]
  /** Changed fields plus changed answers to the organisation's own questions. */
  count: number
  dirty: boolean
  saving: boolean
  message: DraftMessage | null
  section: SectionId
  setSection: (section: SectionId) => void
  /** How many saves were refused (by the form's own checks or by the server) since the drawer opened: a change in it is the cue to put the cursor on the first wrong box. */
  refusals: number
  custom: UseCustomFields
  canEdit: boolean
  save: () => Promise<void>
}

export function useProfileDraft({ employee, canEdit, roles = [], onSaved }: {
  employee: DrawerEmployee
  canEdit: boolean
  /** Every job role with its department, so a pair the server would refuse is caught before the request. */
  roles?: ReadonlyArray<RoleLink>
  /** Called once a save has gone through: the shell reloads the person and the list row. A failure here is not a failed save. */
  onSaved?: (message: string) => Promise<void> | void
}): ProfileDraft {
  const context = useMemo(() => getLaravelContext(), [])
  const employeeId = Number(employee.id ?? 0)

  const source = useMemo(() => formOf(employee), [employee])
  const sourceKey = useMemo(() => JSON.stringify(source), [source])

  const [core, setCore] = useState<Core>(() => ({ key: sourceKey, baseline: source, form: source, ids: NO_IDS }))
  // Adjusted while rendering, the way React asks for state that follows a value (lib/fields/use-custom-fields.ts does the same): no effect copies state into state.
  if (core.key !== sourceKey) setCore(rebased(core, source, sourceKey))

  const [errors, setErrors] = useState<FieldErrors>({})
  const [message, setMessage] = useState<DraftMessage | null>(null)
  const [saving, setSaving] = useState(false)
  const [section, setSection] = useState<SectionId>('personal')
  const [refusals, setRefusals] = useState(0)
  const busy = useRef(false)

  // The organisation's own questions. Switched off and on again after a save, which makes the hook read what was stored (and forget what was typed): it has no "mark as saved".
  const [cycle, setCycle] = useState(0)
  const custom = useCustomFields({ entity: 'tbluser', surface: 'edit', recordId: employeeId > 0 ? employeeId : null, enabled: employeeId > 0 && cycle % 2 === 0 })

  const changed = useMemo(() => changedKeys(core.baseline, core.form), [core.baseline, core.form])
  const count = changed.length + Object.keys(custom.payload).length
  const dirty = count > 0

  const edited = useCallback((keys: readonly FieldKey[]) => {
    setErrors((previous) => {
      if (!keys.some((key) => previous[key] !== undefined)) return previous
      const rest = { ...previous }
      for (const key of keys) delete rest[key]
      return rest
    })
    setMessage(null)
  }, [])

  const set = useCallback((key: FieldKey, value: string) => {
    setCore((previous) => ({ ...previous, form: { ...previous.form, [key]: value } }))
    edited([key])
  }, [edited])

  const setPlace = useCallback((next: GeoPlace) => {
    setCore((previous) => ({
      ...previous,
      ids: { stateId: next.stateId, cityId: next.cityId },
      // A state chosen from the lists while the country is not recorded says the country is India (the lists start there), as the Sales forms do.
      form: { ...previous.form, state: next.state, city: next.city, country_code: previous.form.country_code.trim() === '' && next.stateId !== null ? 'IN' : previous.form.country_code },
    }))
    edited(['state', 'city', 'country_code'])
  }, [edited])

  const setCountry = useCallback((code: string) => {
    setCore((previous) => {
      const was = previous.form.country_code.trim().toUpperCase()
      const now = code.trim().toUpperCase()
      // Choosing another country after one was recorded: the ids belonged to the old country's lists and go; the words stay as typed, so nothing is blanked.
      return { ...previous, form: { ...previous.form, country_code: now }, ids: was !== '' && was !== now ? NO_IDS : previous.ids }
    })
    edited(['country_code', 'pincode'])
  }, [edited])

  const place = useMemo<GeoPlace>(() => ({ ...emptyPlace(), stateId: core.ids.stateId, cityId: core.ids.cityId, state: core.form.state, city: core.form.city }), [core.ids, core.form.state, core.form.city])

  const save = useCallback(async () => {
    if (!canEdit || busy.current || employeeId <= 0) return

    const payload = payloadOf(core.baseline, core.form)
    const sent = Object.keys(payload) as FieldKey[]
    const answers = Object.keys(custom.payload).length > 0 ? { custom_fields: custom.payload } : {}

    if (sent.length === 0 && Object.keys(answers).length === 0) {
      setMessage({ tone: 'neutral', text: 'Nothing to save' })
      return
    }

    const problems = problemsOf(core.baseline, core.form, roles)
    const customOk = custom.validate()
    if (Object.keys(problems).length > 0 || !customOk) {
      setErrors(problems)
      const wrong = customOk ? [] : Object.keys(validateAnswers(custom.fields, custom.payload, 'edit').errors).map(Number)
      const firstQuestion = custom.fields.find((field) => wrong.includes(field.id))
      const target = firstSectionWith(problems) ?? (firstQuestion ? sectionOfPlace(firstQuestion.section) : null)
      if (target) setSection(target)
      setMessage({ tone: 'error', text: Object.keys(problems).length > 0 ? 'Check the fields marked in red' : 'Some answers need attention' })
      setRefusals((count) => count + 1)
      return
    }

    busy.current = true
    setSaving(true)
    setMessage(null)
    setErrors({})
    try {
      const response = await employeeDirectoryService.update(context, employeeId, { ...payload, ...answers })

      // What was sent is what is stored now: it becomes the new starting point, so the form is no longer "changed" and a second save sends nothing.
      setCore((previous) => ({
        ...previous,
        baseline: { ...previous.baseline, ...payload },
        form: { ...previous.form, ...payload },
      }))

      if (Object.keys(answers).length > 0) {
        flushSync(() => setCycle((value) => value + 1))
        setCycle((value) => value + 1)
      }

      const ignored = (response?.data as unknown as { ignored?: unknown } | undefined)?.ignored
      const countryIgnored = Array.isArray(ignored) && ignored.includes('country_code')
      const text = countryIgnored ? 'Saved. The country was left out because this server does not keep it yet' : 'Saved'
      setMessage({ tone: 'success', text })

      try {
        await onSaved?.(text)
      } catch {
        // The save went through; a reload that failed has its own message in the shell.
      }
    } catch (cause) {
      const server = fieldMessagesOf(cause)
      const mine: FieldErrors = {}
      for (const key of FIELD_KEYS) {
        if (server[key]) mine[key] = server[key]
      }
      const applied = custom.applyServerErrors(cause instanceof Error ? cause : null)
      const firstQuestion = applied.first !== null ? custom.fields.find((field) => field.id === applied.first) : undefined
      setErrors(mine)
      const firstField = (Object.keys(mine) as FieldKey[])[0]
      const target = firstField ? SECTION_OF_FIELD[firstField] : firstQuestion ? sectionOfPlace(firstQuestion.section) : null
      if (target) setSection(target)
      setMessage({ tone: 'error', text: sentenceOf(cause, 'Could not save the changes') })
      setRefusals((count) => count + 1)
    } finally {
      busy.current = false
      setSaving(false)
    }
  }, [canEdit, employeeId, core.baseline, core.form, custom, roles, context, onSaved])

  return {
    form: core.form, baseline: core.baseline, place, set, setPlace, setCountry, errors, changed, count, dirty, saving, message, section, setSection, refusals, custom, canEdit, save,
  }
}
