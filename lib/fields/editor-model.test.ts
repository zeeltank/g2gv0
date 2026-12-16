import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  chipsOf,
  defaultEntity,
  draftOf,
  draftProblems,
  emptyDraft,
  fieldCount,
  firstScreen,
  hasProblems,
  inputOf,
  isDraftDirty,
  modulesFor,
  previewOf,
  rowsById,
  screensOf,
  typeTitle,
  updateOf,
} from '../../components/domain/fields/editor/editor-model'
import { joinWords } from '../../components/domain/fields/editor/copy'
import { catalogueFixture, employeeRowsFixture, EMPLOYEE, rowFixture } from './fake-client'
import type { FormView } from './types'

const catalogue = catalogueFixture()
const employee = catalogue.modules[0].entities[0]
const context = { record: 'Employee', taken: [{ id: 11, label: 'Emergency contact number' }, { id: 12, label: 'Blood group' }], selfId: null as number | null }

describe('the panel draft becomes a request', () => {
  it('a new field is made for this organisation, with what was typed, trimmed', () => {
    const draft = { ...emptyDraft('personal'), label: '  Shoe size  ', type: 'number', min: ' 1 ', max: '', help: ' In UK sizes ' }
    assert.deepEqual(inputOf(draft, EMPLOYEE), {
      entity: 'tbluser',
      label: 'Shoe size',
      type: 'number',
      required: false,
      help_text: 'In UK sizes',
      scope: 'org',
      sensitive: false,
      view_roles: [],
      edit_roles: [],
      section: 'personal',
      number_min: '1',
      number_max: null,
    })
  })

  it('"this organisation and its branches" is sent as the group scope, and offering to everyone is not a way to make a field', () => {
    assert.equal(inputOf({ ...emptyDraft(null), label: 'A', scope: 'group' }, EMPLOYEE).scope, 'group')
    assert.equal(inputOf({ ...emptyDraft(null), label: 'A', scope: 'platform' }, EMPLOYEE).scope, 'org')
  })

  it('leaves out the section when there is none, the choices for a type with none, and the bounds for a type that has none', () => {
    const text = inputOf({ ...emptyDraft(null), label: 'A', type: 'text' }, EMPLOYEE)
    assert.ok(!('section' in text))
    assert.ok(!('options' in text))
    assert.ok(!('number_min' in text))
    assert.equal(text.preset, null)
    const pick = inputOf({ ...emptyDraft(null), label: 'A', type: 'dropdown', choices: [{ id: 'n1', label: ' Small ' }, { id: 'n2', label: '' }, { id: 'k', value: 'large', label: 'Large' }] }, EMPLOYEE)
    assert.deepEqual(pick.options, [{ label: 'Small' }, { value: 'large', label: 'Large' }])
  })

  it('a change never carries the record, the type or who gets it', () => {
    const body = updateOf({ ...emptyDraft('personal'), label: 'Changed', type: 'dropdown', scope: 'group', choices: [{ id: 'n', label: 'One' }] })
    assert.ok(!('entity' in body))
    assert.ok(!('type' in body))
    assert.ok(!('scope' in body))
    assert.equal(body.label, 'Changed')
    assert.deepEqual(body.options, [{ label: 'One' }])
  })

  it('a draft made from a saved field keeps its choices that are still offered, with their saved values', () => {
    const draft = draftOf(rowFixture({ id: 1, label: 'Size', type: 'dropdown', options: [{ value: 's', label: 'Small', active: true }, { value: 'x', label: 'Gone', active: false }] }))
    assert.deepEqual(draft.choices.map((choice) => [choice.value, choice.label]), [['s', 'Small']])
  })

  it('knows when nothing has changed, ignoring the keys the screen uses for its list and stray spaces', () => {
    const row = employeeRowsFixture()[1]
    const draft = draftOf(row)
    assert.equal(isDraftDirty(draft, draftOf(row)), false)
    assert.equal(isDraftDirty({ ...draft, label: `${draft.label} ` }, draft), false)
    assert.equal(isDraftDirty({ ...draft, choices: draft.choices.map((choice, index) => ({ ...choice, id: `other-${index}` })) }, draft), false)
    assert.equal(isDraftDirty({ ...draft, required: !draft.required }, draft), true)
    assert.equal(isDraftDirty({ ...draft, choices: [...draft.choices, { id: 'x', label: 'More' }] }, draft), true)
  })
})

describe('what is wrong with a draft', () => {
  it('asks for a name', () => {
    const found = draftProblems({ ...emptyDraft(null), label: '   ' }, context)
    assert.equal(found.label, 'Give the field a name.')
    assert.equal(hasProblems(found), true)
  })

  it('catches a name that is already used on this record, whatever its case, and says which one to open', () => {
    const found = draftProblems({ ...emptyDraft(null), label: ' blood GROUP ' }, context)
    assert.equal(found.label, 'You already have a field called "Blood group" on Employee. Open it, or pick another name.')
    assert.equal(found.takenId, 12)
  })

  it('does not count the field being changed as a clash with itself', () => {
    assert.deepEqual(draftProblems({ ...emptyDraft(null), label: 'Blood group' }, { ...context, selfId: 12 }), {})
  })

  it('needs at least one choice for a list, and a different name for each', () => {
    assert.equal(draftProblems({ ...emptyDraft(null), label: 'A', type: 'dropdown' }, context).options, 'Add at least one choice.')
    assert.equal(draftProblems({ ...emptyDraft(null), label: 'A', type: 'pickmany', choices: [{ id: '1', label: '   ' }] }, context).options, 'Add at least one choice.')
    assert.equal(draftProblems({ ...emptyDraft(null), label: 'A', type: 'pickmany', choices: [{ id: '1', label: 'Red' }, { id: '2', label: ' red ' }] }, context).options, 'Each choice needs its own name.')
    assert.deepEqual(draftProblems({ ...emptyDraft(null), label: 'A', type: 'dropdown', choices: [{ id: '1', label: 'Red' }, { id: '2', label: 'Blue' }] }, context), {})
  })

  it('wants numbers for the bounds, and the smallest not above the largest', () => {
    const base = { ...emptyDraft(null), label: 'A', type: 'number' }
    assert.equal(draftProblems({ ...base, min: 'abc' }, context).number_min, 'Enter a number such as 5, -5 or 2.5.')
    assert.equal(draftProblems({ ...base, max: '1.2.3' }, context).number_max, 'Enter a number such as 5, -5 or 2.5.')
    assert.equal(draftProblems({ ...base, min: '10', max: '5' }, context).number_min, 'The smallest cannot be bigger than the largest.')
    assert.deepEqual(draftProblems({ ...base, min: '-5', max: '5.5' }, context), {})
    assert.deepEqual(draftProblems({ ...base, min: '', max: '' }, context), {})
  })

  it('refuses a bound the server would accept as a number and then ignore (.5, 5., 1e2): the same plain form an answer is read in', () => {
    const base = { ...emptyDraft(null), label: 'A', type: 'number' }

    for (const bad of ['.5', '5.', '1e2', '1E-3', '0x1A', '1,5', '--1', '+-1', '1 2']) {
      assert.equal(draftProblems({ ...base, max: bad }, context).number_max, 'Enter a number such as 5, -5 or 2.5.', bad)
      assert.equal(draftProblems({ ...base, min: bad }, context).number_min, 'Enter a number such as 5, -5 or 2.5.', bad)
    }

    for (const good of ['5', '-5', '+5', '0.5', '12.75', '1000000']) {
      assert.deepEqual(draftProblems({ ...base, min: good }, context), {}, good)
    }
  })
})

describe('the live preview', () => {
  it('is the field as typed so far, with a stand-in name before one is typed, and keys for new choices', () => {
    const none = previewOf(emptyDraft(null))
    assert.equal(none.label, 'Field name')
    const some = previewOf({ ...emptyDraft(null), label: 'Size', type: 'dropdown', required: true, help: 'UK', choices: [{ id: 'a', label: 'Small' }, { id: 'b', label: '' }, { id: 'c', label: 'Large' }] })
    assert.equal(some.label, 'Size')
    assert.equal(some.required, true)
    assert.equal(some.help_text, 'UK')
    assert.deepEqual(some.options.map((option) => option.label), ['Small', 'Large'])
    assert.equal(new Set(some.options.map((option) => option.value)).size, 2)
  })
})

describe('the words built from the catalogue', () => {
  it('joins names the way a person says them', () => {
    assert.equal(joinWords([]), '')
    assert.equal(joinWords(['A']), 'A')
    assert.equal(joinWords(['A', 'B']), 'A and B')
    assert.equal(joinWords(['A', 'B', 'C']), 'A, B and C')
  })

  it('names the screens a field shows on, and leaves the list out because that is a column', () => {
    assert.equal(screensOf(employee), 'Add employee and Edit employee')
    assert.equal(screensOf({ ...employee, surfaces: [...employee.surfaces, { key: 'list', label: 'Employee list' }] }), 'Add employee and Edit employee')
    assert.equal(screensOf({ ...employee, surfaces: [{ key: 'list', label: 'Employee list' }] }), 'Employee list')
    assert.equal(screensOf(null), '')
    assert.deepEqual(firstScreen(employee), { key: 'create', label: 'Add employee' })
    assert.equal(firstScreen(null), null)
  })

  it('names a type in plain words, and an old one as old', () => {
    assert.equal(typeTitle('pickmany'), 'Pick several')
    assert.equal(typeTitle('yesno'), 'Yes / No')
    assert.equal(typeTitle('checkbox'), 'Pick one (old)')
    assert.equal(typeTitle('file'), 'File (old)')
    assert.equal(typeTitle('hologram'), 'hologram')
  })

  it('puts a chip only on what is unusual', () => {
    assert.deepEqual(chipsOf(rowFixture({ id: 1, label: 'A', type: 'text' })), [])
    assert.deepEqual(chipsOf(rowFixture({ id: 1, label: 'A', type: 'text', required: true, sensitive: true, scope: 'group' })), ['Required', 'Sensitive', 'Branches'])
    assert.deepEqual(chipsOf(rowFixture({ id: 1, label: 'A', type: 'text', scope: 'platform', state: 'hidden' })), ['Platform', 'Hidden'])
  })
})

describe('what opens first', () => {
  const entities = catalogue.modules.flatMap((module) => module.entities)

  it('is the record asked for, else the employee, else the first', () => {
    assert.equal(defaultEntity(entities)?.label, 'Employee')
    assert.equal(defaultEntity(entities, 'crm_leads')?.label, 'Lead')
    assert.equal(defaultEntity(entities, 'nonsense')?.label, 'Employee')
    assert.equal(defaultEntity(entities.filter((entity) => entity.key !== EMPLOYEE))?.label, 'Leave request')
    assert.equal(defaultEntity([]), null)
  })

  it('finds the employee by its name when its key is not the usual one', () => {
    const renamed = [{ ...employee, key: 'staff' }, entities[1]]
    assert.equal(defaultEntity([entities[1], renamed[0]])?.key, 'staff')
  })

  it('shows every module, or only the one a page pins', () => {
    assert.equal(modulesFor(catalogue, null).length, 3)
    assert.deepEqual(modulesFor(catalogue, 'crm').map((module) => module.label), ['Sales & Marketing'])
    assert.deepEqual(modulesFor(catalogue, 'talent'), [])
    assert.deepEqual(modulesFor(null, null), [])
  })
})

describe('reading a form', () => {
  const form: FormView = {
    entity: { key: EMPLOYEE, label: 'Employee' },
    surface: 'create',
    organisation: { id: 7, name: 'ABC School' },
    sections: [
      { key: 'a', label: 'A', built_in: [], fields: [rowFixture({ id: 1, label: 'One', type: 'text' }), rowFixture({ id: 2, label: 'Two', type: 'text' })] },
      { key: 'b', label: 'B', built_in: [], fields: [rowFixture({ id: 3, label: 'Three', type: 'text' })] },
    ],
    offered: [rowFixture({ id: 4, label: 'Four', type: 'text', scope: 'platform' })],
    hidden: [rowFixture({ id: 5, label: 'Five', type: 'text', state: 'hidden' })],
  }

  it('finds a definition by id wherever it is: in a section, hidden, or offered', () => {
    const rows = rowsById(form)
    assert.deepEqual([...rows.keys()].sort(), [1, 2, 3, 4, 5])
    assert.equal(rows.get(5)?.label, 'Five')
    assert.equal(rowsById(null).size, 0)
  })

  it('counts only the fields that are on the form, not the hidden ones or the ones on offer', () => {
    assert.equal(fieldCount(form), 3)
    assert.equal(fieldCount(null), 0)
  })
})
