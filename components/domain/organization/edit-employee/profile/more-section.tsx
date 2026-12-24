'use client'

import { ManageFieldsLink } from '@/components/domain/fields/manage-fields-link'
import { FormLayout } from '@/components/shared/scaffolds/form-layout'
import { Loading, PlainState, Questions, SaveRow, SectionHead } from './parts'
import { isEmergencyQuestion, sectionOfPlace } from './profile-model'
import type { ProfileDraft } from './use-profile-draft'

/** The organisation's own questions that were placed nowhere in particular (Platform Services, Field settings). Answers are saved with the rest of the Profile. */
export function MoreSection({ draft }: { draft: ProfileDraft }) {
  const { custom } = draft
  const placedHere = custom.fields.some((field) => sectionOfPlace(field.section) === 'more' && !isEmergencyQuestion(field))

  return (
    <FormLayout onSubmit={() => { void draft.save() }}>
      <fieldset disabled={!draft.canEdit || draft.saving} className="m-0 min-w-0 space-y-5 border-0 p-0">
        <SectionHead title="More details" purpose="Questions your organisation asks about every person." />

        {custom.loading && <Loading rows={2}>Loading questions…</Loading>}
        {!custom.loading && custom.error && <PlainState tone="error">{custom.error}</PlainState>}
        {!custom.loading && !custom.error && !placedHere && <PlainState>No other questions have been added yet.</PlainState>}

        <Questions draft={draft} section="more" />

        {custom.canManage && <ManageFieldsLink entity="tbluser" surface="edit" />}

        {placedHere && <SaveRow draft={draft} />}
      </fieldset>
    </FormLayout>
  )
}
