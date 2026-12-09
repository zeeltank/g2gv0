import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { axeViolations } from '../agent/a11y'
import { says } from '../agent/assertions'
import { screenKit, type Call } from '../leads/screen-kit'

/**
 * THE COURSE BUILDER AS AN AUTHOR MEETS IT (S2, 9 Dec 2026): the real page, the real hook and service client, only the network replaced.
 *
 * Covers what S2 changed on this screen: LMS-198 (Continue and Save never change the status of a published course; only Publish and Unpublish do), the publish gate (a course with no
 * lesson is sent back to the lessons step with the server's sentence; a product card is never warned), the dialog that asks for a note and an effect when lessons or the assessment changed,
 * the version badge and history, and the "Count live sessions toward completion" switch. Layout and colour are a browser check, listed in the track report.
 */

afterEach(disposeAll)

interface Setup {
  status?: number
  category?: string
  sessionsCount?: boolean | null
  lessons?: number
  history?: unknown
  historyStatus?: number
  facts?: Record<string, unknown>
  previewStatus?: number
  previewMessage?: string
  publishStatus?: number
  publishMessage?: string
  publishData?: Record<string, unknown>
}

const FACTS = {
  changed: false, first_publish: false, completed_learners: 0, lesson_count: 3, lesson_required: true, product_card: false, version_current: 2, version_next: 2,
  needs_note: false, assessment_changed: false, status: 1, versioning: true,
}

const HISTORY = {
  course_id: 100, status: 1, content_version: 2,
  versions: [
    { version: 2, change_note: 'Added a lesson on fire doors', after_completion: 'refresher', lesson_count: 4, published_by: 5, published_by_name: 'Ada Admin', published_at: '2025-04-02 09:00:00' },
    { version: 1, change_note: 'Version history starts here.', after_completion: 'none', lesson_count: 3, published_by: null, published_by_name: null, published_at: '2025-03-01 09:00:00' },
  ],
}

async function open(opts: Setup = {}) {
  const puts: Array<Record<string, unknown>> = []
  const publishes: Array<Record<string, unknown>> = []
  const previews: Array<Record<string, unknown>> = []
  const lessons = opts.lessons ?? 3

  const screen = await screenKit({
    search: 'course_id=100',
    pathname: '/module/lms/administration/course-builder',
    respond: (call: Call) => {
      const path = call.path
      const get = call.method === 'GET'

      if (path.endsWith('/lms/courses/filters')) {
        return { status: true, data: { categories: [], subject_types: [], departments: [{ id: 3, department: 'Operations' }], job_roles: [], languages: [], certificate_templates: [] } }
      }
      if (path.endsWith('/lms/courses') && get) return { status: true, data: [] }
      if (path.endsWith('/lms/courses/100/versions')) {
        return opts.historyStatus ? { status: false, message: 'The version history could not be read.', __status: opts.historyStatus } : { status: true, data: opts.history ?? HISTORY }
      }
      if (path.endsWith('/lms/courses/100/publish')) {
        const body = call.body as Record<string, unknown>
        if (body.preview === '1') {
          previews.push(body)
          if (opts.previewStatus) return { status: false, message: opts.previewMessage ?? 'A course needs at least one lesson before it is published', __status: opts.previewStatus }
          return { status: true, data: { ...FACTS, ...opts.facts } }
        }
        publishes.push(body)
        if (opts.publishStatus) return { status: false, message: opts.publishMessage ?? 'No.', __status: opts.publishStatus }
        return {
          status: true, message: 'Course published.',
          data: { course_id: 100, status: 1, content_version: 3, version_created: true, first_publish: false, change_note: 'x', after_completion: 'none', lesson_count: 3, completed_learners: 0, versioning: true, ...opts.publishData },
        }
      }
      if (path.endsWith('/lms/courses/100') && get) {
        return {
          status: true,
          data: { id: 100, display_name: 'Fire safety basics', standard_id: 3, status: opts.status ?? 1, subject_category: opts.category ?? 'Compliance', content_version: 2 },
          settings: opts.sessionsCount === null ? null : { description: null, duration_minutes: null, language: null, is_mandatory: false, discussion_enabled: false, visibility: 'all', passing_score: null, max_attempts: null, issue_certificate: true, certificate_template: null, recert_alerts: false, auto_apply_rating: false, sessions_count: opts.sessionsCount ?? true, enrollment_rule: 'open', restrict_departments: null, restrict_roles: null, available_from: null, available_until: null },
          prerequisites: [],
        }
      }
      if (path.endsWith('/lms/courses/100')) {
        puts.push(call.body as Record<string, unknown>)
        return { status: true, message: 'Course updated successfully', data: {}, settings: null, prerequisites: [] }
      }
      if (path.endsWith('/lms/learning/courses/100')) {
        return { status: true, data: { chapters: lessons > 0 ? [{ id: 1, chapter_name: 'Module one', chapter_desc: null, sort_order: 1, content: Array.from({ length: lessons }, (_, i) => ({ id: i + 1, title: `Lesson ${i + 1}`, description: null, file_type: 'mp4', url: null, filename: null, sort_order: i + 1 })) }] : [] } }
      }
      if (path.endsWith('/lms/assessments')) return { status: true, data: [] }
      return undefined
    },
  })

  const { CreateCoursePage } = await import('../../components/domain/lms/course-builder/create-course-page')
  await screen.mount(screen.k.h(CreateCoursePage, null), 120)
  const { k } = screen

  const buttonWith = (text: string) => k.all('button').find((b) => (b.textContent ?? '').replace(/\s+/g, ' ').trim().includes(text)) as HTMLButtonElement | undefined
  const press = async (text: string, settle = 60) => {
    const button = buttonWith(text)
    assert.ok(button, `no button says "${text}"; the buttons are: ${k.all('button').map((b) => (b.textContent ?? '').trim()).filter(Boolean).join(' | ')}`)
    await k.click(button)
    await k.tick(settle)
  }
  const toStep5 = async () => {
    for (let i = 0; i < 4; i++) await press('Continue to', 80)
  }

  return { screen, k, puts, publishes, previews, buttonWith, press, toStep5, text: () => (k.bodyText() ?? '').replace(/\s+/g, ' ') }
}

describe('saving never changes the status (LMS-198)', () => {
  it('keeps a published course published when the author presses Continue, at every step', async () => {
    const { puts, press } = await open({ status: 1 })

    await press('Continue to', 100)
    await press('Continue to', 100)

    assert.equal(puts.length, 2)
    assert.deepEqual(puts.map((body) => body.status), [1, 1], 'the old code wrote 0 here and took the course off the catalogue')
  })

  it('calls the button "Save changes" for a published course, keeps the status on it, and says the course stays published', async () => {
    const { puts, press, text, buttonWith } = await open({ status: 1 })
    assert.ok(buttonWith('Save changes'))
    assert.ok(!buttonWith('Save as draft'))

    await press('Save changes', 100)

    assert.equal(puts.length, 1)
    assert.equal(puts[0].status, 1)
    says(text(), 'Changes saved. The course stays published.')
  })

  it('keeps a draft a draft, and says "Save as draft"', async () => {
    const { puts, press, buttonWith } = await open({ status: 0 })
    assert.ok(buttonWith('Save as draft'))

    await press('Continue to', 100)
    await press('Save as draft', 100)

    assert.deepEqual(puts.map((body) => body.status), [0, 0])
  })
})

describe('publishing', () => {
  it('goes through the gate: a first publish with nothing changed publishes at once with no note, and leaves for the catalogue', async () => {
    const { screen, k, previews, publishes, toStep5, press } = await open({ status: 0, facts: { first_publish: true, version_current: null, version_next: 1, status: 0 } })
    await toStep5()

    await press('Publish course', 120)

    assert.equal(previews.length, 1, 'the dry run came first')
    assert.equal(publishes.length, 1)
    assert.equal(publishes[0].change_note, undefined, 'a first publish needs no note')
    assert.equal(publishes[0].preview, undefined)
    assert.ok(!k.one('[role="dialog"]'), 'no dialog for a first publish')
    assert.ok(screen.router.written.length > 0, `it leaves for the catalogue, as it always did (it wrote: ${JSON.stringify(screen.router.written)})`)
  })

  it('asks for a note and an effect when the lessons or the assessment changed, and stays to show what it did', async () => {
    const { screen, k, puts, publishes, toStep5, press, text } = await open({
      status: 1,
      facts: { changed: true, completed_learners: 12, version_current: 2, version_next: 3 },
      publishData: { content_version: 3, after_completion: 'require', reopened: 12, recompleted: 9, assigned: 3, failed: 0 },
    })
    await toStep5()
    const before = puts.length

    await press('Publish changes', 120)

    assert.equal(publishes.length, 0, 'nothing is published until the author has said what changed')
    assert.equal(puts.length, before + 1, 'what is on screen was saved first, keeping the status')
    assert.equal(puts[puts.length - 1].status, 1)
    const dialog = k.one('[role="dialog"]')
    assert.ok(dialog, 'the dialog opened')
    says(dialog?.textContent, 'Publish version 3')
    says(dialog?.textContent, '12 people have completed this course.')

    // the note is required
    const submit = k.one('button[type="submit"]') as HTMLButtonElement
    await k.click(submit)
    await k.tick(30)
    assert.equal(publishes.length, 0)
    says(k.one('[role="dialog"]')?.textContent, 'Say what changed.')

    // note, "Require", ten days
    const w = k.w
    const type = async (el: HTMLElement, value: string) => {
      const proto = el.tagName === 'TEXTAREA' ? w.HTMLTextAreaElement.prototype : w.HTMLInputElement.prototype
      await k.act(async () => {
        Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
        el.dispatchEvent(new w.Event('input', { bubbles: true }))
      })
    }
    await type(k.one('#publish-note')!, 'Added a module on data handling')
    await k.click((k.all('[role="dialog"] input[type="radio"]') as HTMLInputElement[])[2])
    await type(k.one('#publish-days')!, '10')
    await k.click(k.one('button[type="submit"]')!)
    await k.tick(120)

    assert.equal(publishes.length, 1)
    assert.deepEqual(publishes[0].change_note, 'Added a module on data handling')
    assert.equal(publishes[0].after_completion, 'require')
    assert.equal(publishes[0].due_in_days, 10)
    assert.ok(!k.one('[role="dialog"]'), 'the dialog closed')
    says(text(), 'Version 3 published. 12 people re-opened: 9 up to date at once, 3 given an assignment.')
    assert.deepEqual(screen.router.written, [], 'it stays on the page so the author can read the outcome')
    assert.equal(k.w.document.activeElement?.textContent?.includes('Publish changes'), true, 'focus is back on the Publish button the dialog was opened from')
    assert.equal(k.one('[role="status"]')?.textContent?.includes('Version 3 published'), true, 'announced')
  })

  it('shows a refusal of the publish inside the dialog and keeps the dialog open', async () => {
    const { k, publishes, toStep5, press } = await open({
      status: 1,
      facts: { changed: true, completed_learners: 2, version_next: 3 },
      publishStatus: 409,
      publishMessage: 'Someone else published this course a moment ago. Reload the page and look at the version history before publishing again.',
    })
    await toStep5()
    await press('Publish changes', 120)

    const w = k.w
    await k.act(async () => {
      Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype, 'value')!.set!.call(k.one('#publish-note')!, 'Added a module on data handling')
      k.one('#publish-note')!.dispatchEvent(new w.Event('input', { bubbles: true }))
    })
    await k.click(k.one('button[type="submit"]')!)
    await k.tick(120)

    assert.equal(publishes.length, 1)
    assert.ok(k.one('[role="dialog"]'), 'still open')
    says(k.one('[role="dialog"] [role="alert"]')?.textContent, 'Someone else published this course a moment ago')
  })

  it('sends a course with no lesson back to the lessons with the server\'s own sentence', async () => {
    const { k, publishes, toStep5, press, text } = await open({ status: 0, lessons: 0, previewStatus: 422 })
    await toStep5()
    says(text(), 'Add at least one lesson in Content & Modules before you publish.')

    await press('Publish course', 120)

    assert.equal(publishes.length, 0)
    says(k.one('[role="alert"]')?.textContent, 'A course needs at least one lesson before it is published')
    says(text(), 'Step 2 of 5')
  })

  it('never warns a product card about having no lessons', async () => {
    const { toStep5, text } = await open({ status: 0, lessons: 0, category: 'Product Learning' })
    await toStep5()

    assert.ok(!text().includes('Add at least one lesson'), 'a product card has none by design')
  })

  it('does not hint at lessons on a course that has them', async () => {
    const { toStep5, text } = await open({ status: 1, lessons: 3 })
    await toStep5()
    assert.ok(!text().includes('Add at least one lesson'))
  })
})

describe('unpublishing', () => {
  it('is its own explicit action, asks first, writes status 0 and never touches the version', async () => {
    const { k, puts, publishes, toStep5, press, buttonWith } = await open({ status: 1 })
    await toStep5()
    const before = puts.length

    await press('Unpublish', 60)
    assert.equal(puts.length, before, 'asking is not doing')
    const confirm = k.one('[role="alertdialog"]')
    assert.ok(confirm, 'a confirmation')
    says(confirm?.textContent, 'version history are kept')

    const yes = k.all('[role="alertdialog"] button').find((b) => b.textContent?.trim() === 'Unpublish') as HTMLButtonElement
    await k.click(yes)
    await k.tick(120)

    assert.equal(puts.length, before + 1)
    assert.equal(puts[puts.length - 1].status, 0)
    assert.equal(publishes.length, 0)
    assert.ok(buttonWith('Publish course'), 'the page now offers to publish it again')
    assert.ok(!buttonWith('Unpublish'))
    await k.tick(60)
    assert.equal(k.w.document.activeElement?.textContent?.includes('Publish course'), true, 'focus is not left on a button that is gone')
  })

  it('is not offered for a course that is not published', async () => {
    const { toStep5, buttonWith } = await open({ status: 0 })
    await toStep5()
    assert.ok(!buttonWith('Unpublish'))
  })
})

describe('the version panel and the sessions switch', () => {
  it('shows the version badge and history of an opened course in the rail', async () => {
    const { text, k } = await open({ status: 1 })

    says(text(), 'Version 2, published 2 Apr 2025')
    says(text(), 'Added a lesson on fire doors')
    says(text(), 'Refresher offered')
    assert.ok(k.all('section[aria-label="Version history"] li').length === 2)
  })

  it('says so, with a retry, when the history cannot be read, and the rest of the page still works', async () => {
    const { text, k, buttonWith } = await open({ status: 1, historyStatus: 500 })

    says(k.one('[role="alert"]')?.textContent, 'The version history could not be read.')
    assert.ok(buttonWith('Try again'))
    says(text(), 'Fire safety basics')
  })

  it('offers "Count live sessions toward completion", on for a course that has no setting, and sends what the author chose', async () => {
    const { k, puts, toStep5, press, text } = await open({ status: 1, sessionsCount: null })
    await toStep5()

    const box = k.one('#sessions-count') as HTMLInputElement
    assert.ok(box, 'the switch is on the Publish Settings step')
    says(text(), 'Count live sessions toward completion')
    assert.equal(box.getAttribute('aria-checked') === 'true' || box.checked || box.getAttribute('data-state') === 'checked', true, 'on by default: every course has always counted sessions')

    await k.click(box)
    await press('Save changes', 100)

    const settings = puts[puts.length - 1].settings as Record<string, unknown>
    assert.equal(settings.sessions_count, false)
  })

  it('reads a switched-off course as off', async () => {
    const { k, toStep5 } = await open({ status: 1, sessionsCount: false })
    await toStep5()
    const box = k.one('#sessions-count') as HTMLElement
    assert.equal(box.getAttribute('aria-checked') === 'true' || box.getAttribute('data-state') === 'checked', false)
  })

  it('has no accessibility violations the markup can show on the publish step', async () => {
    const { k, toStep5 } = await open({ status: 1 })
    await toStep5()
    const violations = (await axeViolations(k.one('form') ?? k.w.document.body)).filter((v) => !v.startsWith('region'))
    assert.deepEqual(violations.filter((v) => /sessions-count|version|publish/i.test(v)), [])
  })
})
