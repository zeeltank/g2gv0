import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  PACK_COMPONENTS,
  collisionSentence,
  createIndustryOptions,
  defaultTicks,
  doneText,
  errorFieldFor,
  failedStep,
  failureMessage,
  failureSentence,
  heldComponents,
  industriesFromList,
  industryLabel,
  initialSteps,
  isBlocked,
  isTickable,
  keepSatisfiable,
  matchIndustry,
  nextWaitingIndex,
  offeredComponents,
  orderComponents,
  packCounts,
  packIndustryOptions,
  packSummaryText,
  previewText,
  requestList,
  resultFor,
  stepFromResult,
  summarise,
  toggleComponent,
} from './industry-pack'
import type { IndustryPackSummary, PackApplyResult, PackComponentKey } from '@/services/platform/organizations'

/**
 * The rules both industry-pack screens share (26 Dec 2026): which components exist, what unticking does, what is sent to the server and the plain sentence for each outcome.
 */

function result(partial: Partial<PackApplyResult> & Pick<PackApplyResult, 'component'>): PackApplyResult {
  return { status: 'dry_run', created: 0, existing: 0, collisions: [], collisions_total: 0, notes: [], ...partial }
}

describe('the nine components', () => {
  it('come in the contract order with the contract labels and needs', () => {
    assert.deepEqual(
      PACK_COMPONENTS.map((component) => [component.key, component.label, component.needs]),
      [
        ['departments', 'Departments', null],
        ['roles', 'Job roles', 'departments'],
        ['tasks', 'Tasks of each job role', 'roles'],
        ['skills', 'Skills (and which role needs which skill)', null],
        ['kasba', 'KASBA items (knowledge, ability, attitude, behaviour, skill)', null],
        ['competencies', 'Competencies (and which role needs which)', 'kasba'],
        ['taxonomy', 'Competency groups and categories (and where each competency is filed)', 'competencies'],
        ['frameworks', 'Frameworks (named sets of competencies)', 'competencies'],
        ['levels', 'Proficiency levels (the five-level scale and its descriptions)', null],
      ],
    )
  })

  it('are put back in order, once each, with an unknown key dropped', () => {
    assert.deepEqual(orderComponents(['competencies', 'roles', 'roles', 'nonsense', 'departments']), ['departments', 'roles', 'competencies'])
    assert.deepEqual(orderComponents(['levels', 'frameworks', 'taxonomy', 'competencies']), ['competencies', 'taxonomy', 'frameworks', 'levels'])
  })
})

describe('what a pack offers', () => {
  it('lists only the components with content, in order', () => {
    assert.deepEqual(offeredComponents({ competencies: 28, departments: 12, kasba: 83, roles: 152 }), ['departments', 'roles', 'kasba', 'competencies'])
  })

  it('offers nothing for an empty map, whether the server sent {} or the [] PHP gives an empty array', () => {
    assert.deepEqual(offeredComponents({}), [])
    assert.deepEqual(offeredComponents([]), [])
    assert.deepEqual(offeredComponents(null), [])
    assert.deepEqual(offeredComponents(undefined), [])
  })

  it('ignores a zero, a negative or a non-number count, and any key that is not a component', () => {
    assert.deepEqual(packCounts({ departments: 0, roles: -3, tasks: 'many', skills: '7', extra: 5 }), { skills: 7 })
  })

  it('does not offer a component whose need is not offered, since the server would refuse it', () => {
    assert.deepEqual(offeredComponents({ tasks: 3643, skills: 177 }), ['skills'])
    assert.deepEqual(offeredComponents({ departments: 12, tasks: 3643 }), ['departments'])
    assert.deepEqual(offeredComponents({ competencies: 28 }), [])
  })

  it('keeps a component whose need is already held by the organisation', () => {
    assert.deepEqual(keepSatisfiable(['tasks', 'skills'], ['roles']), ['tasks', 'skills'])
    assert.deepEqual(keepSatisfiable(['tasks', 'skills']), ['skills'])
  })
})

describe('ticking and unticking', () => {
  const all = ['departments', 'roles', 'tasks', 'skills', 'kasba', 'competencies'] as const

  it('unticking departments unticks the job roles and their tasks as well', () => {
    assert.deepEqual(toggleComponent(all, 'departments', false), ['skills', 'kasba', 'competencies'])
  })

  it('unticking job roles unticks their tasks and leaves the departments', () => {
    assert.deepEqual(toggleComponent(all, 'roles', false), ['departments', 'skills', 'kasba', 'competencies'])
  })

  it('unticking KASBA items unticks the competencies, and skills stand alone', () => {
    assert.deepEqual(toggleComponent(all, 'kasba', false), ['departments', 'roles', 'tasks', 'skills'])
    assert.deepEqual(toggleComponent(all, 'skills', false), ['departments', 'roles', 'tasks', 'kasba', 'competencies'])
  })

  it('puts the groups, the frameworks and the proficiency levels where they belong', () => {
    const nine: PackComponentKey[] = ['departments', 'roles', 'tasks', 'skills', 'kasba', 'competencies', 'taxonomy', 'frameworks', 'levels']
    // The groups and the frameworks hang on the competencies, and the competencies on the KASBA items.
    assert.deepEqual(toggleComponent(nine, 'competencies', false), ['departments', 'roles', 'tasks', 'skills', 'kasba', 'levels'])
    assert.deepEqual(toggleComponent(nine, 'kasba', false), ['departments', 'roles', 'tasks', 'skills', 'levels'])
    // The proficiency levels need nothing and nothing needs them.
    assert.deepEqual(toggleComponent(nine, 'levels', false), ['departments', 'roles', 'tasks', 'skills', 'kasba', 'competencies', 'taxonomy', 'frameworks'])
    assert.deepEqual(toggleComponent([], 'levels', true), ['levels'])
    assert.equal(isBlocked('taxonomy', ['kasba'], []), true)
    assert.equal(isBlocked('frameworks', [], ['competencies']), false)
    assert.deepEqual(requestList(['levels', 'taxonomy', 'competencies', 'kasba'], ['kasba', 'competencies', 'taxonomy', 'levels']), ['kasba', 'competencies', 'taxonomy', 'levels'])
  })

  it('does not bring the dependants back when the component is ticked again', () => {
    const without = toggleComponent(all, 'roles', false)
    assert.deepEqual(toggleComponent(without, 'roles', true), ['departments', 'roles', 'skills', 'kasba', 'competencies'])
  })

  it('refuses to tick a component while the one it needs is unticked', () => {
    assert.equal(isBlocked('tasks', ['departments'], []), true)
    assert.deepEqual(toggleComponent(['departments'], 'tasks', true), ['departments'])
    assert.deepEqual(toggleComponent([], 'competencies', true), [])
  })

  it('lets a held component stand in for the one that needs it', () => {
    assert.equal(isBlocked('tasks', [], ['roles']), false)
    assert.deepEqual(toggleComponent([], 'tasks', true, ['roles']), ['tasks'])
    // Unticking tasks (or anything else) does not touch a held need.
    assert.deepEqual(toggleComponent(['tasks'], 'skills', false, ['roles']), ['tasks'])
  })

  it('keeps the fixed order whatever order the ticks were made in', () => {
    assert.deepEqual(toggleComponent(['skills'], 'departments', true), ['departments', 'skills'])
  })
})

describe('the list that is sent', () => {
  const offered = offeredComponents({ departments: 12, roles: 152, tasks: 3643, skills: 177 })

  it('is the ticked components in the fixed order', () => {
    assert.deepEqual(requestList(['skills', 'roles', 'departments'], offered), ['departments', 'roles', 'skills'])
  })

  it('leaves out anything the pack does not offer', () => {
    assert.deepEqual(requestList(['departments', 'competencies', 'kasba'], offered), ['departments'])
  })

  it('leaves out a component whose need is not in the list, unless the organisation already holds it', () => {
    assert.deepEqual(requestList(['tasks', 'skills'], offered), ['skills'])
    assert.deepEqual(requestList(['tasks', 'skills'], offered, ['roles']), ['tasks', 'skills'])
  })

  it('is empty when nothing is ticked', () => {
    assert.deepEqual(requestList([], offered), [])
  })
})

describe('the review row', () => {
  it('names each ticked component with its count', () => {
    assert.equal(packSummaryText(['roles', 'departments'], { departments: 12, roles: 152, tasks: 3643 }), 'Departments (12), Job roles (152)')
    assert.equal(packSummaryText(['tasks'], { tasks: 3643 }), 'Tasks (3,643)')
  })
})

describe('the industries', () => {
  const packs: IndustryPackSummary[] = [
    { industry: 'Carbon Services and Trading', pack_id: 9, version: 1, components: {} },
    { industry: 'Information Technology', pack_id: 24, version: 1, components: { departments: 12, roles: 152 } },
    { industry: 'Education', pack_id: 3, version: 1, components: [] as unknown as IndustryPackSummary['components'] },
  ]

  it('fill the create dropdown with every industry, those without a pack too, and "Other / not listed" last', () => {
    const options = createIndustryOptions(packs)
    assert.deepEqual(options.map((option) => option.value), ['Carbon Services and Trading', 'Information Technology', 'Education', 'Other'])
    assert.equal(options[options.length - 1].label, 'Other / not listed')
  })

  it('leave only "Other / not listed" when the list could not be read', () => {
    assert.deepEqual(createIndustryOptions([]), [{ label: 'Other / not listed', value: 'Other' }])
  })

  it('come from the plain industry list when the pack list cannot be read, so the person still picks one instead of typing', () => {
    const rows = [
      { industries: 'Retail', department: 'Sales' },
      { industries: ' Information Technology ' },
      { industries: 'retail' },
      { industries: '' },
      { industries: null },
      { department: 'no industry here' },
      null,
      { industries: 'Banking' },
    ]
    const fallback = industriesFromList(rows)
    assert.deepEqual(fallback.map((pack) => pack.industry), ['Banking', 'Information Technology', 'Retail'])
    assert.ok(fallback.every((pack) => offeredComponents(pack.components).length === 0), 'no starter content is offered for a name alone')
    assert.deepEqual(
      createIndustryOptions(fallback).map((option) => option.value),
      ['Banking', 'Information Technology', 'Retail', 'Other'],
    )
  })

  it('make an empty list of anything that is not a list', () => {
    assert.deepEqual(industriesFromList(undefined), [])
    assert.deepEqual(industriesFromList({ industries: 'Retail' }), [])
    assert.deepEqual(industriesFromList('Retail'), [])
  })

  it('fill the roster dropdown with only the industries that have something to add', () => {
    assert.deepEqual(packIndustryOptions(packs), [{ label: 'Information Technology', value: 'Information Technology' }])
  })

  it('match an organisation\'s own industry text without regard to case or spaces, and to nothing else', () => {
    const names = ['Information Technology', 'Banking']
    assert.equal(matchIndustry('  information technology ', names), 'Information Technology')
    assert.equal(matchIndustry('IT', names), '')
    assert.equal(matchIndustry('', names), '')
    assert.equal(matchIndustry(null, names), '')
  })

  it('show "Other" as "Other / not listed" and everything else as it is', () => {
    assert.equal(industryLabel('Other'), 'Other / not listed')
    assert.equal(industryLabel('Banking'), 'Banking')
  })
})

describe('applying one component at a time', () => {
  it('starts every step waiting, in the order the server gave, once each', () => {
    const steps = initialSteps(['departments', 'roles', 'departments', 'tasks'])
    assert.deepEqual(steps.map((step) => [step.key, step.status]), [
      ['departments', 'waiting'],
      ['roles', 'waiting'],
      ['tasks', 'waiting'],
    ])
    assert.equal(nextWaitingIndex(steps), 0)
  })

  it('records what the server wrote and what it left alone', () => {
    const [step] = initialSteps(['roles'])
    const done = stepFromResult(
      step,
      result({
        component: 'roles',
        status: 'done',
        created: 150,
        existing: 2,
        collisions: [{ name: 'Manager', reason: 'A role with this name is already in the organisation.' }],
        collisions_total: 3,
        notes: ['12 role requirements were left out because the role is not in this organisation', ' '],
      }),
    )
    assert.equal(done.status, 'done')
    assert.equal(done.created, 150)
    assert.equal(done.existing, 2)
    assert.equal(done.collisionsTotal, 3)
    assert.deepEqual(done.notes, ['12 role requirements were left out because the role is not in this organisation'])
    assert.equal(done.error, null)
  })

  it('never reports fewer collisions than it lists', () => {
    const [step] = initialSteps(['roles'])
    const done = stepFromResult(step, result({ component: 'roles', status: 'done', collisions: [{ name: 'A', reason: '' }, { name: 'B', reason: '' }], collisions_total: 0 }))
    assert.equal(done.collisionsTotal, 2)
  })

  it('turns a failed result, and a missing one, into a failed step with a reason', () => {
    const [step] = initialSteps(['departments'])
    const failed = stepFromResult(step, result({ component: 'departments', status: 'failed', error: 'The table is locked.' }))
    assert.equal(failed.status, 'failed')
    assert.equal(failed.error, 'The table is locked.')

    const unanswered = stepFromResult(step, undefined)
    assert.equal(unanswered.status, 'failed')
    assert.ok(unanswered.error && unanswered.error.length > 0)

    assert.equal(failedStep(step, '   ').error, 'The server did not say why.')
  })

  it('finds the answer for a component, or the only answer there is', () => {
    const roles = result({ component: 'roles' })
    const skills = result({ component: 'skills' })
    assert.equal(resultFor([skills, roles], 'roles'), roles)
    assert.equal(resultFor([skills], 'roles'), skills)
    assert.equal(resultFor([skills, roles], 'tasks'), undefined)
    assert.equal(resultFor(undefined, 'roles'), undefined)
  })

  it('moves on to the next waiting step, and reports a failed one without losing the rest', () => {
    const steps = initialSteps(['departments', 'roles', 'tasks'])
    const afterFirst = [stepFromResult(steps[0], result({ component: 'departments', status: 'done', created: 12 })), failedStep(steps[1], 'No.'), steps[2]]
    assert.equal(nextWaitingIndex(afterFirst), 2)

    const summary = summarise(afterFirst)
    assert.deepEqual(summary, { total: 3, done: 1, failed: 1, waiting: 1, created: 12, collisions: 0 })
  })
})

describe('the sentences', () => {
  it('says how many rows were added, and how many were already there', () => {
    assert.equal(doneText({ created: 12, existing: 0 }), '12 added')
    assert.equal(doneText({ created: 3643, existing: 10 }), '3,643 added, 10 already there')
    assert.equal(doneText({ created: 0, existing: 12 }), 'Already added (12)')
    assert.equal(doneText({ created: 0, existing: 0 }), 'Nothing to add')
  })

  it('counts the names that already existed, in the singular and the plural', () => {
    assert.equal(collisionSentence(3), '3 already existed with the same name and were left as they are.')
    assert.equal(collisionSentence(1), '1 already existed with the same name and was left as it is.')
  })

  it('names the part that failed, gives the server\'s reason and says what was kept', () => {
    assert.equal(
      failureSentence({ key: 'departments', error: 'The database is busy' }),
      'Departments could not be added: The database is busy. Everything before it is kept.',
    )
    assert.equal(
      failureSentence({ key: 'roles', error: 'Too many requests.' }),
      'Job roles could not be added: Too many requests. Everything before it is kept.',
    )
  })

  it('does not say "missing" anywhere in what it builds for a component', () => {
    const text = [
      doneText({ created: 0, existing: 0 }),
      previewText(result({ component: 'tasks' })),
      failureSentence({ key: 'competencies', error: null }),
      collisionSentence(2),
    ].join(' ')
    assert.ok(!/missing|not available|no pack/i.test(text), text)
  })
})

describe('what the server complains about', () => {
  it('prefers the complaint about the components, then the industry, then any field', () => {
    assert.equal(failureMessage({ errors: { industry: ['Pick a listed industry.'], components: ['Tick Job roles first.'] }, message: 'Invalid' }), 'Tick Job roles first.')
    assert.equal(failureMessage({ errors: { industry: ['Pick a listed industry.'] }, message: 'Invalid' }), 'Pick a listed industry.')
    assert.equal(failureMessage({ errors: { other: ['Odd.'] }, message: 'Invalid' }), 'Odd.')
  })

  it('falls back to the message, with its detail, and then to a plain sentence', () => {
    assert.equal(failureMessage({ message: 'Organisation not found.' }), 'Organisation not found.')
    assert.equal(failureMessage({ message: 'The pack could not be read.', detail: 'Try again later.' }), 'The pack could not be read. Try again later.')
    assert.equal(failureMessage(new Error('Network down')), 'Network down')
    assert.equal(failureMessage(undefined), 'The request did not go through.')
  })

  it('files both `components` and `pack_components` under the starter-content card', () => {
    assert.equal(errorFieldFor('components'), 'pack_components')
    assert.equal(errorFieldFor('pack_components'), 'pack_components')
    assert.equal(errorFieldFor('pack_components.2'), 'pack_components')
    assert.equal(errorFieldFor('industry'), 'industry')
    assert.equal(errorFieldFor('name'), 'name')
  })
})

describe('the preview of an organisation', () => {
  const preview = [
    result({ component: 'departments', created: 0, existing: 12 }),
    result({ component: 'roles', created: 0, existing: 152 }),
    result({ component: 'tasks', created: 3643 }),
    result({ component: 'skills', created: 177, collisions_total: 4 }),
    result({ component: 'kasba', status: 'failed', error: 'x' }),
  ]

  it('can tick only what would add rows', () => {
    assert.deepEqual(preview.map(isTickable), [false, false, true, true, false])
  })

  it('treats what would add nothing as held, so the tasks of roles already there can go ahead', () => {
    assert.deepEqual(heldComponents(preview), ['departments', 'roles'])
    assert.deepEqual(defaultTicks(preview), ['tasks', 'skills'])
    assert.equal(isBlocked('tasks', [], heldComponents(preview)), false)
  })

  it('ticks nothing by default when everything is already added', () => {
    assert.deepEqual(defaultTicks([result({ component: 'departments', existing: 12 })]), [])
  })

  it('says what each row would do in plain words', () => {
    assert.equal(previewText(preview[2]), 'would add 3,643')
    assert.equal(previewText(preview[0]), 'Already added')
    assert.equal(previewText(result({ component: 'skills' })), 'Nothing to add')
    assert.equal(previewText(preview[4]), 'Could not be checked')
  })
})
