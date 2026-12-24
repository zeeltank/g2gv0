import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type { NavModule } from '../../../lib/gtg-navigation'
import type { HelpEntry } from '../../../services/help-guides/types'
import { appendHelpUploadFields } from '../../../services/help-guides/upload-fields'
import {
  EMPTY_PLACEMENT,
  SUMMARY_MAX,
  entryToPlacement,
  isPdfFile,
  isPlacementReady,
  moduleOptions,
  placementFieldsVisible,
  placementToEntryBody,
  placementToUploadFields,
  screenOptions,
} from './help-placement'

/**
 * The Help section of the Document Library's dialogs: WHEN it is offered, and what the fields become on the wire. The server refuses a placement without the Help add
 * right (403) and for anything but a PDF (422); these tests pin that the form is not offered where it could only be refused, and that what is sent is what the
 * contract (5.1, and section 4 for an existing document) names.
 */

const pdf = { name: 'Apply for leave.pdf', type: 'application/pdf' }
const word = { name: 'Apply for leave.docx', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }

describe('when the upload dialog offers the Help guide section', () => {
  it('offers it to a person who holds Help add, for exactly one PDF', () => {
    assert.equal(placementFieldsVisible({ canAdd: true, files: [pdf] }), true)
    assert.equal(placementFieldsVisible({ canAdd: true, files: [{ name: 'Scan.PDF' }] }), true, 'a PDF with no type from the browser is known by its name')
  })

  it('never offers it to a person without Help add, whatever they picked', () => {
    assert.equal(placementFieldsVisible({ canAdd: false, files: [pdf] }), false)
  })

  it('does not offer it for nothing picked, a batch, a folder or a file that is not a PDF', () => {
    assert.equal(placementFieldsVisible({ canAdd: true, files: [] }), false)
    assert.equal(placementFieldsVisible({ canAdd: true, files: [pdf, pdf] }), false)
    assert.equal(placementFieldsVisible({ canAdd: true, files: [pdf], directoryPaths: ['Guides'] }), false)
    assert.equal(placementFieldsVisible({ canAdd: true, files: [word] }), false)
  })

  it('knows a PDF by its type or its name', () => {
    assert.equal(isPdfFile({ name: 'a.bin', type: 'application/pdf' }), true)
    assert.equal(isPdfFile({ name: 'a.PDF' }), true)
    assert.equal(isPdfFile({ name: 'a.pdfx' }), false)
    assert.equal(isPdfFile({ name: 'a.png', type: 'image/png' }), false)
  })
})

describe('what a placement becomes', () => {
  const filled = { ...EMPTY_PLACEMENT, moduleLink: '/module/task-management', placeLink: '/module/task-management/my-tasks', contentType: 'start_here' as const, summary: '  Create a task and assign it  ' }

  it('is not ready until a module is chosen', () => {
    assert.equal(isPlacementReady(EMPTY_PLACEMENT), false)
    assert.equal(isPlacementReady(filled), true)
  })

  it('starts as a published "How to", because that is what most guides are and an author who uploads one expects it to be there', () => {
    assert.equal(EMPTY_PLACEMENT.contentType, 'task')
    assert.equal(EMPTY_PLACEMENT.publishNow, true)
  })

  it('becomes the six help_* upload fields, with an empty screen and an empty summary left out', () => {
    assert.deepEqual(placementToUploadFields(filled), {
      help_module_link: '/module/task-management',
      help_place_link: '/module/task-management/my-tasks',
      help_content_type: 'start_here',
      help_summary: 'Create a task and assign it',
      help_status: 'published',
    })
    assert.deepEqual(placementToUploadFields({ ...EMPTY_PLACEMENT, moduleLink: '/documents', publishNow: false }), {
      help_module_link: '/documents',
      help_content_type: 'task',
      help_status: 'draft',
    })
  })

  it('is appended to the multipart form field by field, skipping an empty one', () => {
    const form = new FormData()
    appendHelpUploadFields(form, placementToUploadFields({ ...EMPTY_PLACEMENT, moduleLink: '/documents' }))

    assert.equal(form.get('help_module_link'), '/documents')
    assert.equal(form.get('help_content_type'), 'task')
    assert.equal(form.get('help_status'), 'published')
    assert.equal(form.has('help_place_link'), false)
    assert.equal(form.has('help_summary'), false)
  })

  it('caps the summary where the screens say it is capped', () => {
    const long = 'x'.repeat(SUMMARY_MAX + 40)

    assert.equal(placementToUploadFields({ ...filled, summary: long }).help_summary?.length, SUMMARY_MAX)
  })

  it('becomes an entry body in which an emptied screen or summary is null, so an edit can clear them', () => {
    assert.deepEqual(placementToEntryBody({ ...EMPTY_PLACEMENT, moduleLink: '/module/crm' }), {
      module_link: '/module/crm',
      place_link: null,
      content_type: 'task',
      summary: null,
      status: 'published',
    })
  })

  it('reads back from an entry, so editing starts from what is there', () => {
    const entry = {
      module_link: '/module/crm', place_link: null, content_type: 'reference', summary: null, status: 'draft',
    } as Pick<HelpEntry, 'module_link' | 'place_link' | 'content_type' | 'summary' | 'status'> as HelpEntry

    assert.deepEqual(entryToPlacement(entry), { moduleLink: '/module/crm', placeLink: '', contentType: 'reference', summary: '', publishNow: false })
  })
})

describe('the two selects', () => {
  const tree: NavModule[] = [
    {
      id: '3', label: 'Task management', short: 'TM', accessLink: '/module/task-management', children: [
        { id: '30', label: 'Work', accessLink: null, children: [
          { id: '31', label: 'My Tasks', accessLink: '/module/task-management/my-tasks', children: [] },
          { id: '32', label: 'Backlog', accessLink: '/module/task-management/backlog', children: [] },
        ] },
        { id: '33', label: 'Task Calendar', accessLink: '/module/task-management/calendar', children: [] },
      ],
    },
    { id: '4', label: 'Empty module', short: 'EM', accessLink: '/module/empty', children: [] },
  ]

  it('lists the modules the server named, then any menu module it did not (a module with no guide yet), once each', () => {
    const options = moduleOptions([{ link: '/documents', name: 'Document Library', count: 1 }, { link: '/module/task-management', name: 'Task management', count: 2 }], tree)

    assert.deepEqual(options, [
      { value: '/documents', label: 'Document Library' },
      { value: '/module/task-management', label: 'Task management' },
      { value: '/module/empty', label: 'Empty module' },
    ])
  })

  it('lists a module\'s screens as "Menu › Screen", skipping a heading with no address of its own', () => {
    assert.deepEqual(screenOptions('/module/task-management', tree), [
      { value: '/module/task-management/my-tasks', label: 'Work › My Tasks' },
      { value: '/module/task-management/backlog', label: 'Work › Backlog' },
      { value: '/module/task-management/calendar', label: 'Task Calendar' },
    ])
  })

  it('lists nothing for a module it does not know, and adds the screens it was told about without repeating one', () => {
    assert.deepEqual(screenOptions('/module/unknown', tree), [])
    assert.deepEqual(screenOptions('/platform-services', tree, [{ value: '/platform-services/audit-log', label: 'Audit log' }]), [{ value: '/platform-services/audit-log', label: 'Audit log' }])
    assert.equal(screenOptions('/module/task-management', tree, [{ value: '/module/task-management/backlog', label: 'Backlog' }]).length, 3)
  })
})
