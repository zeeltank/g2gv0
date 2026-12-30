import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { CourselessCompetency, CourselessTop } from '../../services/competency/command-center'
import { NO_CENTERS, payload } from './dashboard-fixtures'

/**
 * "COMPETENCIES WITHOUT A COURSE" ON THE DASHBOARD, REAL, AND "ADD A COURSE" CLICKED.
 *
 * The section is rendered with the data the server sends (CourselessTopController) and every state in plain words: loading, the ranked list, empty, error with a retry, and no permission. The
 * picker is rendered with a fake catalogue. The connected section runs against fakes of the three service calls it makes and proves the one thing that must never go wrong: "Add a course"
 * writes ONE link through the server's append, and the sync that deletes a course's other links is never called.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

type Kit = Awaited<ReturnType<typeof kit>>

const row = (id: number, name: string, over: Partial<CourselessCompetency> = {}): CourselessCompetency => ({
  competency_id: id, name, required: 3, mandatory: false, people_below: 2, people_unmeasured: 0, worst_gap: 1, roles_needing: 1, ...over,
})

const TOP: CourselessTop = {
  rows: [
    row(1, 'Secure Software Engineering', { mandatory: true, people_below: 12, roles_needing: 3 }),
    row(2, 'Negotiation', { people_below: 1, roles_needing: 1 }),
  ],
  total_without_course: 10,
  without_course_with_gap: 2,
}

const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()

async function mountSection(over: Record<string, unknown> = {}) {
  const k = await kit()
  const { CourselessTopSection } = await import('../../components/domain/competency/cm-courseless-top')
  const added: Array<{ id: number; opener: string }> = []
  const flags = { retried: 0 }
  await k.render(k.h(CourselessTopSection, {
    status: 'ready', data: TOP, errorText: null, onRetry: () => { flags.retried++ }, canAdd: true, confirmation: null,
    onAdd: (r: CourselessCompetency, opener: HTMLElement) => { added.push({ id: r.competency_id, opener: opener.tagName }) },
    ...over,
  } as never))
  return { k, added, flags }
}

const section = (k: Kit) => text(k.one('[data-testid="dash-courseless"]'))

/** The dialog's confirm button. The rows behind the dialog have buttons with the same words ("Add a course"), so it is looked for inside the dialog. */
const confirm = (k: Kit) => k.withText('Add a course', '[role="dialog"] button') as HTMLButtonElement

describe('the ranked list', () => {
  it('shows each competency with the formula in plain words, a "Required" mark only where a role requires it, and one button each', async () => {
    const { k } = await mountSection()

    assert.match(section(k), /^Competencies without a course2 competencies with a gap have no course yet\./)
    const first = text(k.one('[data-testid="courseless-row-1"]'))
    assert.match(first, /Secure Software Engineering/)
    assert.match(first, /Required/)
    assert.match(first, /12 people are below the level their role needs; 3 roles need it/)
    const second = text(k.one('[data-testid="courseless-row-2"]'))
    assert.doesNotMatch(second, /Required/, 'an optional requirement carries no mark')
    assert.match(second, /1 person is below the level their role needs; 1 role needs it/)

    const buttons = k.all('[data-testid="dash-courseless"] button').map((b) => b.getAttribute('aria-label'))
    assert.deepEqual(buttons, ['Add a course for Secure Software Engineering', 'Add a course for Negotiation'], 'each button says which competency it is for')
    assert.equal(k.all('[data-testid="dash-courseless"] button').every((b) => text(b) === 'Add a course'), true, 'and every one says what it does')
  })

  it('hands the row to the caller when its button is pressed', async () => {
    const { k, added } = await mountSection()

    await k.click(k.one('[aria-label="Add a course for Negotiation"]')!)

    assert.deepEqual(added, [{ id: 2, opener: 'BUTTON' }])
  })

  it('has no button for somebody who may not add a course, and says who can', async () => {
    const { k } = await mountSection({ canAdd: false })

    assert.equal(k.all('[data-testid="dash-courseless"] button').length, 0)
    assert.match(section(k), /HR and administrators can add a course\. Ask them about the ones above\./)
    assert.match(section(k), /12 people are below the level their role needs/, 'the list itself is still theirs to read')
  })

  it('says it shows the top of a longer list', async () => {
    const { k } = await mountSection({ data: { ...TOP, without_course_with_gap: 37 } })

    assert.match(section(k), /37 competencies with a gap have no course yet\. These 2 have the most people below the level\./)
  })

  it('says under the summary that it covers the whole organisation, and that the choices at the top of the page do not change it', async () => {
    const { k } = await mountSection()

    assert.equal(text(k.one('[data-testid="courseless-scope"]')), 'This list covers the whole organisation; the choices at the top of the page do not change it.')
    const all = section(k)
    const summary = all.indexOf('2 competencies with a gap have no course yet.')
    const scope = all.indexOf('This list covers the whole organisation')
    const firstRow = all.indexOf('Secure Software Engineering')
    assert.ok(summary >= 0 && summary < scope && scope < firstRow, 'summary, then the note, then the rows')
  })

  it('says it for an empty list as well (a manager on "My direct reports" would otherwise read it as their own people), and in the states that are not a list not at all', async () => {
    const empty = await mountSection({ data: { rows: [], total_without_course: 10, without_course_with_gap: 0 } })
    assert.match(text(empty.k.one('[data-testid="courseless-scope"]')), /^This list covers the whole organisation/)
    await disposeAll()

    for (const over of [
      { status: 'loading', data: null },
      { status: 'error', data: null, errorText: 'The list could not be loaded. Check your connection and try again.' },
      { status: 'forbidden', data: null, errorText: 'You do not have access to this list.' },
      { status: 'unavailable', data: null, errorText: 'This list is not available on this server yet.' },
    ]) {
      const { k } = await mountSection(over)
      assert.equal(k.one('[data-testid="courseless-scope"]'), null, String(over.status))
      await disposeAll()
    }
  })
})

describe('the four states, in plain words', () => {
  it('loading: a skeleton under the title, no rows and no button', async () => {
    const { k } = await mountSection({ status: 'loading', data: null })

    assert.match(section(k), /Competencies without a course/)
    assert.ok(k.one('[data-testid="dash-courseless"] [role="status"]'), 'announced as loading')
    assert.equal(k.all('[data-testid^="courseless-row-"]').length, 0)
    assert.equal(k.all('[data-testid="dash-courseless"] button').length, 0)
  })

  it('empty: says so in the owner\'s words, and what is behind it', async () => {
    const { k } = await mountSection({ data: { rows: [], total_without_course: 10, without_course_with_gap: 0 } })

    assert.match(text(k.one('[data-testid="courseless-empty"]')), /^Every competency that people have a gap on already has a course\./)
    assert.match(text(k.one('[data-testid="courseless-empty"]')), /10 other competencies have no course yet, but nobody who has been measured is below the level they need\./)
    assert.equal(k.all('[data-testid="dash-courseless"] button').length, 0)
  })

  it('error: a sentence with the next step and a retry that asks again', async () => {
    const { k, flags } = await mountSection({ status: 'error', data: null, errorText: 'The list could not be loaded. Check your connection and try again.' })

    assert.match(section(k), /The list could not be loaded\. Check your connection and try again\./)
    await k.click(k.withText('Try again')!)
    assert.equal(flags.retried, 1)
  })

  it('no permission: says who to ask, and offers no retry that could not help', async () => {
    const { k } = await mountSection({ status: 'forbidden', data: null, errorText: 'You do not have access to this list. Ask an administrator to give you access under Role & Permissions.' })

    assert.match(section(k), /You do not have access to this list\. Ask an administrator/)
    assert.equal(k.withText('Try again'), null)
  })

  it('a server that does not have the list yet says so instead of failing', async () => {
    const { k } = await mountSection({ status: 'unavailable', data: null, errorText: 'This list is not available on this server yet.' })

    assert.match(section(k), /This list is not available on this server yet\./)
  })

  it('shows the confirmation of a course just added above the list, announced to a screen reader', async () => {
    const { k } = await mountSection({ confirmation: 'Course added. Negotiation now has “Negotiation basics”.' })

    const status = k.one('[data-testid="courseless-confirmation"]')!
    assert.equal(status.getAttribute('role'), 'status')
    assert.equal(text(status), 'Course added. Negotiation now has “Negotiation basics”.')
  })

  it('a list that is on screen when the refresh failed: the list, the confirmation, and one line that says so with a way to try again', async () => {
    const sentence = 'The list could not be refreshed, so it may be out of date. Check your connection and try again.'
    const { k, flags } = await mountSection({ errorText: sentence, confirmation: 'Course added. Negotiation now has “Negotiation basics”.' })

    assert.equal(k.all('[data-testid^="courseless-row-"]').length, 2, 'the list is still drawn')
    assert.match(text(k.one('[data-testid="courseless-confirmation"]')), /^Course added\. Negotiation now has/, 'and so is the confirmation')
    const line = k.one('[data-testid="courseless-refresh-error"]')!
    assert.equal(line.getAttribute('role'), 'status')
    assert.match(text(line), /^The list could not be refreshed, so it may be out of date\. Check your connection and try again\.\s*Try again$/)
    assert.equal(k.one('[data-testid="dash-courseless"] [role="alert"]'), null, 'no error panel took the place of the list')
    const all = section(k)
    assert.ok(all.indexOf('Course added.') < all.indexOf('could not be refreshed') && all.indexOf('could not be refreshed') < all.indexOf('Secure Software Engineering'), 'confirmation, then the line, then the rows')

    await k.click(k.withText('Try again')!)
    assert.equal(flags.retried, 1)
  })

  it('draws no such line when nothing went wrong', async () => {
    const { k } = await mountSection({ confirmation: 'Course added. Negotiation now has “Negotiation basics”.' })

    assert.equal(k.one('[data-testid="courseless-refresh-error"]'), null)
    assert.equal(k.withText('Try again'), null)
  })

  it('keeps the confirmation when the last row has just left the list', async () => {
    const { k } = await mountSection({ data: { rows: [], total_without_course: 3, without_course_with_gap: 0 }, confirmation: 'Course added. Negotiation now has “Basics”.' })

    assert.match(text(k.one('[data-testid="courseless-confirmation"]')), /^Course added\./)
    assert.match(text(k.one('[data-testid="courseless-empty"]')), /^Every competency that people have a gap on already has a course\./)
  })
})

describe('the picker', () => {
  const COURSES = [
    { id: 77, name: 'Negotiation basics', hint: 'NEG-101' },
    { id: 78, name: 'Advanced negotiation', hint: null },
  ]

  async function mountDialog(over: Record<string, unknown> = {}) {
    const k = await kit()
    const { AddCourseDialog } = await import('../../components/domain/competency/cm-add-course-dialog')
    const calls = { searched: [] as string[], added: [] as Array<[number, number]>, done: [] as Array<{ course: number; alreadyLinked: boolean }>, closed: 0 }
    await k.render(k.h(AddCourseDialog, {
      open: true,
      competency: { id: 2, name: 'Negotiation' },
      onClose: () => { calls.closed++ },
      searchCourses: async (q: string) => { calls.searched.push(q); return COURSES.filter((c) => c.name.toLowerCase().includes(q.toLowerCase())) },
      addCourse: async (competency: { id: number }, course: { id: number }) => { calls.added.push([course.id, competency.id]); return { alreadyLinked: false } },
      describeError: (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Try again.'),
      onAdded: (r: { course: { id: number }; alreadyLinked: boolean }) => { calls.done.push({ course: r.course.id, alreadyLinked: r.alreadyLinked }) },
      ...over,
    } as never))
    await k.tick(30)
    return { k, calls }
  }

  const dialog = (k: Kit) => k.one('[role="dialog"]')
  const type = async (k: Kit, el: HTMLElement, value: string) => {
    await k.act(async () => {
      Object.getOwnPropertyDescriptor(k.w.HTMLInputElement.prototype, 'value')!.set!.call(el, value)
      el.dispatchEvent(new k.w.Event('input', { bubbles: true }))
    })
  }

  it('opens with the competency in the title, lists published courses, and cannot add before one is picked', async () => {
    const { k, calls } = await mountDialog()

    assert.match(text(dialog(k)), /Add a course for Negotiation/)
    assert.deepEqual(calls.searched, [''], 'the first list is asked for at once, with nothing typed')
    assert.deepEqual(k.all('[aria-label="Published courses"] button').map((b) => text(b)), ['Negotiation basicsNEG-101', 'Advanced negotiation'])
    assert.equal(confirm(k).disabled, true)
  })

  it('names the one action the same everywhere: "Add a course" in the title and on the confirm button, never "Add course"', async () => {
    const { k } = await mountDialog()

    assert.match(text(k.one('[role="dialog"] h2')), /^Add a course for Negotiation$/)
    assert.equal(text(confirm(k)), 'Add a course')
    assert.doesNotMatch(text(dialog(k)), /\bAdd course\b/)
  })

  it('says above the confirm button what a click does besides the link: the people who asked HR for a course are given it', async () => {
    const { k } = await mountDialog()

    const sentence = k.one('[data-testid="add-course-consequence"]')!
    assert.equal(text(sentence), 'People who asked HR for a course for this competency are given this course as soon as you add it.')
    assert.ok(sentence.className.includes('text-muted-foreground'), 'a quiet sentence')
    assert.equal(text(dialog(k)).split('as soon as you add it').length - 1, 1, 'said once, not twice (the description above does not repeat it)')
    assert.ok(sentence.compareDocumentPosition(confirm(k)) & 4, 'it comes before the confirm button in the dialog')
  })

  it('narrows the list by what is typed, and drops a pick that the new list no longer shows', async () => {
    const { k, calls } = await mountDialog()
    await k.click(k.all('[aria-label="Published courses"] button')[0])
    assert.equal(confirm(k).disabled, false)

    await type(k, k.one('input') as HTMLElement, 'advanced')
    await k.tick(400)

    assert.deepEqual(calls.searched, ['', 'advanced'])
    assert.deepEqual(k.all('[aria-label="Published courses"] button').map((b) => text(b)), ['Advanced negotiation'])
    assert.equal(confirm(k).disabled, true, 'nothing is picked any more')
  })

  it('adds the picked course to THIS competency, once, and reports it', async () => {
    const { k, calls } = await mountDialog()
    await k.click(k.all('[aria-label="Published courses"] button')[1])
    await k.click(confirm(k))
    await k.tick(20)

    assert.deepEqual(calls.added, [[78, 2]], 'course 78 for competency 2, and nothing else')
    assert.deepEqual(calls.done, [{ course: 78, alreadyLinked: false }])
  })

  it('says "already added" through the same door when the server answers that the pair existed', async () => {
    const { k, calls } = await mountDialog({ addCourse: async () => ({ alreadyLinked: true }) })
    await k.click(k.all('[aria-label="Published courses"] button')[0])
    await k.click(confirm(k))
    await k.tick(20)

    assert.deepEqual(calls.done, [{ course: 77, alreadyLinked: true }])
  })

  it('a refusal stays in the dialog as a sentence, nothing is reported as added, and the person can pick again', async () => {
    const { k, calls } = await mountDialog({
      addCourse: async () => { throw new Error('That course no longer exists. Pick another one.') },
    })
    await k.click(k.all('[aria-label="Published courses"] button')[0])
    await k.click(confirm(k))
    await k.tick(20)

    assert.equal(text(k.one('[role="dialog"] [role="alert"]')), 'That course no longer exists. Pick another one.')
    assert.deepEqual(calls.done, [])
    assert.equal(confirm(k).disabled, false, 'the button is back')
  })

  it('a catalogue that cannot be read says so and offers a retry; an empty catalogue says what to do', async () => {
    let fail = true
    const { k, calls } = await mountDialog({
      searchCourses: async (q: string) => { calls.searched.push(q); if (fail) throw new Error('down'); return [] },
    })
    assert.match(text(k.one('[role="dialog"] [role="alert"]')), /The courses could not be loaded\. Check your connection and try again\./)

    fail = false
    await k.click(k.withText('Try again')!)
    await k.tick(400)

    assert.match(text(dialog(k)), /There is no published course yet\. Publish a course first, then come back\./)
  })

  it('Cancel closes without adding anything', async () => {
    const { k, calls } = await mountDialog()

    await k.click(k.withText('Cancel')!)

    assert.equal(calls.closed, 1)
    assert.deepEqual(calls.added, [])
  })
})

describe('the connected section: one link through the append, never the sync', () => {
  const COURSES = [{ id: 77, display_name: 'Negotiation basics', subject_code: 'NEG-101', subject_type: null }]

  async function mountConnected(role = 'hr_manager', props: Record<string, unknown> = {}) {
    const k = await kit()
    // `require`, not `import()`: the hooks load the CommonJS build of the auth context, and a second copy would be a second context.
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
    /* eslint-enable @typescript-eslint/no-require-imports */
    k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
    const { competencyCommandCenterService } = await import('../../services/competency/command-center')
    const { courseCompetenciesService } = await import('../../services/competency/course-competencies')
    const { lmsCatalogService } = await import('../../services/lms')
    const { ApiError } = await import('../../services/core')
    const { ConnectedCourselessTop } = await import('../../components/domain/competency/cm-courseless-top')

    const world = {
      rows: [row(1, 'Secure Software Engineering', { mandatory: true, people_below: 12, roles_needing: 3 }), row(2, 'Negotiation')],
      appended: [] as Array<Record<string, unknown>>,
      lists: 0,
      saved: 0,
      appendError: null as Error | null,
      /** When set, the next asks for the list fail with it (the first ask has already been answered by then). */
      listError: null as Error | null,
    }
    mock.method(competencyCommandCenterService, 'getCourselessTop', (async () => {
      world.lists++
      if (world.listError) throw world.listError
      return { status: 1, message: '', data: { rows: [...world.rows], total_without_course: world.rows.length + 3, without_course_with_gap: world.rows.length } }
    }) as never)
    mock.method(lmsCatalogService, 'getCourses', (async () => ({ data: COURSES })) as never)
    mock.method(courseCompetenciesService, 'append', (async (_context: unknown, input: { course_id: number; competency_id: number }) => {
      if (world.appendError) throw world.appendError
      world.appended.push(input)
      world.rows = world.rows.filter((r) => r.competency_id !== input.competency_id)
      return { status: 1, message: 'Competency added to the course.', already_linked: false, data: { id: 9, ...input, competency_name: 'x', competency_code: null, proficiency_level: null, is_primary: false } }
    }) as never)
    mock.method(courseCompetenciesService, 'save', (async () => { world.saved++; throw new Error('the sync must never be called from "Add a course"') }) as never)
    mock.method(courseCompetenciesService, 'list', (async () => { world.saved++; throw new Error('the course\'s list must never be read from "Add a course"') }) as never)

    await k.render(k.h(AuthContext.Provider, { value: { user: { id: '28', email: 'a@b.c', name: 'Person', role } } as never }, k.h(ConnectedCourselessTop, props)))
    await k.tick(30)

    return { k, world, ApiError }
  }

  it('loads the list once, and an HR manager adds a course to the competency whose button was pressed', async () => {
    const { k, world } = await mountConnected()
    assert.equal(world.lists, 1)
    assert.equal(k.all('[data-testid^="courseless-row-"]').length, 2)

    await k.click(k.one('[aria-label="Add a course for Negotiation"]')!)
    await k.tick(30)
    assert.match(text(k.one('[role="dialog"]')), /Add a course for Negotiation/)

    await k.click(k.all('[aria-label="Published courses"] button')[0])
    await k.click(confirm(k))
    await k.tick(50)

    assert.deepEqual(world.appended, [{ course_id: 77, competency_id: 2 }], 'exactly one link, for exactly this competency and course')
    assert.equal(world.saved, 0, 'the sync (which deletes the course\'s other links) and the read it would need were never called')
    assert.equal(world.lists, 2, 'the section asked again')
    assert.deepEqual(k.all('[data-testid^="courseless-row-"]').map((r) => r.getAttribute('data-testid')), ['courseless-row-1'], 'the row has left the list')
    assert.equal(text(k.one('[data-testid="courseless-confirmation"]')), 'Course added. Negotiation now has “Negotiation basics”.')
  })

  it('a refusal from the server is shown in the dialog in its own words and the list is not asked again', async () => {
    const { k, world, ApiError } = await mountConnected()
    world.appendError = new ApiError('Competency not found.', 404)

    await k.click(k.one('[aria-label="Add a course for Negotiation"]')!)
    await k.tick(30)
    await k.click(k.all('[aria-label="Published courses"] button')[0])
    await k.click(confirm(k))
    await k.tick(30)

    assert.equal(text(k.one('[role="dialog"] [role="alert"]')), 'This competency no longer exists. Reload the page to see the current list.')
    assert.equal(world.lists, 1)
    assert.equal(k.one('[data-testid="courseless-confirmation"]'), null)
    assert.equal(world.saved, 0)
  })

  it('somebody who may not add a course reads the list and has no button', async () => {
    const { k } = await mountConnected('reporting_manager')

    assert.equal(k.all('[data-testid^="courseless-row-"]').length, 2)
    assert.equal(k.all('[aria-label^="Add a course for"]').length, 0)
  })

  it('works out the right to add from who is signed in, by the server\'s own rule: an HR executive and an administrator get the button too, not only an HR manager', async () => {
    for (const role of ['hr_executive', 'administrator']) {
      const { k } = await mountConnected(role)

      assert.deepEqual(k.all('[aria-label^="Add a course for"]').map((b) => b.getAttribute('aria-label')), ['Add a course for Secure Software Engineering', 'Add a course for Negotiation'], role)
      await disposeAll()
      mock.restoreAll()
    }
  })

  it('tells the page once a course was added (so it can ask for its own figures again), and not when the server refused', async () => {
    const told = { n: 0 }
    const done = await mountConnected('hr_manager', { onAdded: () => { told.n++ } })

    await done.k.click(done.k.one('[aria-label="Add a course for Negotiation"]')!)
    await done.k.tick(30)
    assert.equal(told.n, 0, 'nothing yet: the dialog is only open')
    await done.k.click(done.k.all('[aria-label="Published courses"] button')[0])
    await done.k.click(confirm(done.k))
    await done.k.tick(50)

    assert.equal(told.n, 1)
    await disposeAll()
    mock.restoreAll()

    const refused = await mountConnected('hr_manager', { onAdded: () => { told.n++ } })
    const { ApiError } = refused
    refused.world.appendError = new ApiError('Course not found.', 404)
    await refused.k.click(refused.k.one('[aria-label="Add a course for Negotiation"]')!)
    await refused.k.tick(30)
    await refused.k.click(refused.k.all('[aria-label="Published courses"] button')[0])
    await refused.k.click(confirm(refused.k))
    await refused.k.tick(30)

    assert.equal(told.n, 1, 'a refusal is not an add')
  })

  it('a refresh that fails after a course was added does NOT throw the list away: the list and "Course added" stay, one line says it may be out of date, and "Try again" brings it up to date', async () => {
    const { k, world, ApiError } = await mountConnected()

    await k.click(k.one('[aria-label="Add a course for Negotiation"]')!)
    await k.tick(30)
    await k.click(k.all('[aria-label="Published courses"] button')[0])
    world.listError = new ApiError('Server error', 500)
    await k.click(confirm(k))
    await k.tick(50)

    assert.deepEqual(world.appended, [{ course_id: 77, competency_id: 2 }], 'the link was saved')
    assert.equal(world.lists, 2, 'the refresh was asked for, and failed')
    assert.deepEqual(k.all('[data-testid^="courseless-row-"]').map((r) => r.getAttribute('data-testid')), ['courseless-row-1', 'courseless-row-2'], 'the list that was on screen is still there')
    assert.equal(text(k.one('[data-testid="courseless-confirmation"]')), 'Course added. Negotiation now has “Negotiation basics”.', 'and so is the confirmation')
    assert.match(text(k.one('[data-testid="courseless-refresh-error"]')), /^The list could not be refreshed, so it may be out of date\. Check your connection and try again\./)
    assert.equal(k.one('[data-testid="dash-courseless"] [role="alert"]'), null, 'no error panel')

    world.listError = null
    await k.click(k.withText('Try again')!)
    await k.tick(30)

    assert.equal(world.lists, 3)
    assert.deepEqual(k.all('[data-testid^="courseless-row-"]').map((r) => r.getAttribute('data-testid')), ['courseless-row-1'], 'the answer arrived: the row has left')
    assert.equal(k.one('[data-testid="courseless-refresh-error"]'), null, 'the line is gone with the next answer')
    assert.match(text(k.one('[data-testid="courseless-confirmation"]')), /^Course added\./, 'the confirmation stays')
  })

  it('a refresh that is REFUSED (403) or finds no route (404) still replaces the list: those say the list is not for this person or not on this server', async () => {
    for (const [status, words] of [[403, /You do not have access to this list/], [404, /This list is not available on this server yet/]] as const) {
      const { k, world, ApiError } = await mountConnected()
      await k.click(k.one('[aria-label="Add a course for Negotiation"]')!)
      await k.tick(30)
      await k.click(k.all('[aria-label="Published courses"] button')[0])
      world.listError = new ApiError('No.', status)
      await k.click(confirm(k))
      await k.tick(50)

      assert.match(section(k), words, String(status))
      assert.equal(k.all('[data-testid^="courseless-row-"]').length, 0, String(status))
      assert.equal(k.one('[data-testid="courseless-refresh-error"]'), null, String(status))
      await disposeAll()
      mock.restoreAll()
    }
  })

  it('a list that never loaded is still an error panel with "Try again", not a list with a line', async () => {
    const k = await kit()
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
    /* eslint-enable @typescript-eslint/no-require-imports */
    k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
    const { competencyCommandCenterService } = await import('../../services/competency/command-center')
    const { ApiError } = await import('../../services/core')
    const { ConnectedCourselessTop } = await import('../../components/domain/competency/cm-courseless-top')
    let asks = 0
    mock.method(competencyCommandCenterService, 'getCourselessTop', (async () => {
      asks++
      if (asks === 1) throw new ApiError('Server error', 500)
      return { status: 1, message: '', data: TOP }
    }) as never)

    await k.render(k.h(AuthContext.Provider, { value: { user: { id: '28', email: 'a@b.c', name: 'Person', role: 'hr_manager' } } as never }, k.h(ConnectedCourselessTop, {})))
    await k.tick(30)

    assert.match(section(k), /The list could not be loaded\. Check your connection and try again\./)
    assert.equal(k.all('[data-testid^="courseless-row-"]').length, 0)
    assert.equal(k.one('[data-testid="courseless-refresh-error"]'), null)

    await k.click(k.withText('Try again')!)
    await k.tick(30)

    assert.equal(k.all('[data-testid^="courseless-row-"]').length, 2)
  })
})

describe('where it sits on the Dashboard', () => {
  it('is drawn right under the gaps when the caller hands it in, and not at all when it does not', async () => {
    const k = await kit()
    const { CommandCenterView } = await import('../../components/domain/competency/cm-command-center-view')
    const props = {
      filters: {}, onFilterChange: () => undefined, onReset: () => undefined, loading: false, error: null, onRetry: () => undefined, data: payload(),
      filterOptions: NO_CENTERS, notice: null, onDismissNotice: () => undefined, onOpen: () => undefined,
    }

    await k.render(k.h(CommandCenterView, props as never))
    assert.equal(k.one('[data-testid="dash-courseless"]'), null)

    await k.render(k.h(CommandCenterView, { ...props, courseless: k.h('section', { 'data-testid': 'dash-courseless' }, 'slot') } as never))
    const gaps = k.one('[data-testid="dash-gaps"]')!
    const slot = k.one('[data-testid="dash-courseless"]')!
    assert.ok(gaps.compareDocumentPosition(slot) & 4, 'it comes after the gaps panel in the page')
    assert.equal(gaps.nextElementSibling, slot, 'and directly after it')
  })

  it('stays on screen while the page asks for its own figures again after a course is added: asking again with the figures there is not a loading frame', async () => {
    // The page passes its own `retry` to the section as `onAdded`. `retry` sets `loading` and keeps `data`, so what the view does with both is what makes that safe.
    const k = await kit()
    const { CommandCenterView } = await import('../../components/domain/competency/cm-command-center-view')
    const props = {
      filters: {}, onFilterChange: () => undefined, onReset: () => undefined, error: null, onRetry: () => undefined,
      filterOptions: NO_CENTERS, notice: null, onDismissNotice: () => undefined, onOpen: () => undefined,
      courseless: k.h('section', { 'data-testid': 'dash-courseless' }, 'slot'),
    }

    await k.render(k.h(CommandCenterView, { ...props, loading: true, data: payload() } as never))
    assert.ok(k.one('[data-testid="dash-courseless"]'), 'loading again with the figures on screen: the page and the section stay')
    assert.ok(k.one('[data-testid="dash-gaps"]'))
    assert.equal(k.one('[aria-label="Loading the dashboard"]'), null, 'no loading frame')

    await k.render(k.h(CommandCenterView, { ...props, loading: true, data: null } as never))
    assert.ok(k.one('[aria-label="Loading the dashboard"]'), 'the first load, with no figures yet, is the loading frame')
    assert.equal(k.one('[data-testid="dash-courseless"]'), null)
  })
})
