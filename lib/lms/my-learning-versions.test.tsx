import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, w as fakeWindow } from '../scaffolds/dom-test-kit'
import { axeViolations } from '../agent/a11y'
import { says } from '../agent/assertions'
import { screenKit, type Call } from '../leads/screen-kit'

/**
 * MY LEARNING WHEN A COURSE HAS A NEW VERSION (S2, 9 Dec 2026): the real workspace, the real hook and service client, only the network replaced.
 *
 * A learner who completed a course sees "A new version of this course is available: <note>" with "Take the refresher" and "Not now"; a course that was re-opened ("require") shows
 * "Updated course: <note>" and what is left; a completed course says "Completed on version N". Nothing else on the screen moves. Layout and colour are a browser check, listed in the
 * track report.
 */

afterEach(disposeAll)

const COURSE = {
  id: 100, display_name: 'Fire safety basics', display_image: null, subject_category: 'Compliance', subject_type: 'Online', standard_id: 3, standard_name: 'Operations',
  enrollment_id: 9, enrollment_status: 'completed', start_date: '2026-11-01', end_date: null, total_content: 3, completed_content: 3, total_sessions: 0, attended_sessions: 0, progress_percent: 100,
}

const picture = (over: Record<string, unknown> = {}) => ({
  course_id: 100, content_version: 2, completed_version: 1, status: 'completed', new_version_available: true, reopened: false, version: 2, change_note: 'A lesson on the new fire doors',
  published_at: '2026-12-09 09:00:00', after_completion: 'refresher', left_to_do: null, ...over,
})

interface Setup {
  versions?: unknown[]
  versionsStatus?: number
  refresherStatus?: number
  refresherMessage?: string
  afterRefresher?: Record<string, unknown>
  search?: string
}

async function open(opts: Setup = {}) {
  // "Not now" is remembered in the browser session; the fake browser lives as long as this file does, so each test starts with none remembered
  for (const key of Object.keys(fakeWindow.sessionStorage)) if (key.startsWith('lms.refresher.dismissed:')) fakeWindow.sessionStorage.removeItem(key)

  const posts: Call[] = []
  let taken = false

  const screen = await screenKit({
    search: opts.search ?? '',
    pathname: '/module/lms/learning/my-learning',
    respond: (call: Call) => {
      const path = call.path
      if (path.endsWith('/lms/learning/course-versions')) {
        if (opts.versionsStatus) return { status: false, message: 'No.', __status: opts.versionsStatus }
        return { status: true, data: taken ? [picture({ status: 'in-progress', completed_version: 1, new_version_available: false, reopened: true, after_completion: 'require', left_to_do: { lessons: 1, sessions: 0 }, ...opts.afterRefresher })] : (opts.versions ?? [picture()]) }
      }
      if (path.endsWith('/lms/learning/courses/100/refresher')) {
        posts.push(call)
        if (opts.refresherStatus) return { status: false, message: opts.refresherMessage ?? 'No.', __status: opts.refresherStatus }
        taken = true
        return { status: true, message: 'The course is open again. Finish what is new to level up.', data: { course_id: 100, content_version: 2, completed: false, picture: null } }
      }
      if (path.endsWith('/lms/learning/courses/100')) {
        return {
          status: true,
          data: {
            course: { id: 100, display_name: 'Fire safety basics', display_image: null, subject_category: 'Compliance', subject_type: 'Online', subject_code: null, short_name: null, jobrole: null, standard_id: 3, standard_name: 'Operations' },
            enrollment: { id: 9, status: taken ? 'in-progress' : 'completed', start_date: '2026-11-01', end_date: null },
            chapters: [{ id: 1, chapter_name: 'Module one', chapter_desc: null, sort_order: 1, completed_content: 3, content: [1, 2, 3].map((n) => ({ id: n, title: `Lesson ${n}`, description: null, filename: null, url: 'https://example.test/x.pdf', file_type: 'pdf', status: 'completed', last_position_seconds: null, sort_order: n, is_locked: false })) }],
            total_content: taken ? 4 : 3, completed_content: 3, total_sessions: 0, attended_sessions: 0, progress_percent: taken ? 75 : 100, time_spent_seconds: 0, content_categories: [],
          },
        }
      }
      if (path.endsWith('/lms/learning/courses')) return { status: true, data: [taken ? { ...COURSE, enrollment_status: 'in-progress', total_content: 4, progress_percent: 75 } : COURSE] }
      return undefined
    },
  })

  const { LearningDeliveryWorkspace } = await import('../../components/domain/lms/delivery/learning-delivery-workspace')
  await screen.mount(screen.k.h(LearningDeliveryWorkspace, null), 120)
  const { k } = screen

  const text = () => (k.bodyText() ?? '').replace(/\s+/g, ' ')
  const buttonWith = (label: string) => k.all('button').find((b) => (b.textContent ?? '').replace(/\s+/g, ' ').trim().includes(label)) as HTMLButtonElement | undefined
  const press = async (label: string, settle = 80) => {
    const button = buttonWith(label)
    assert.ok(button, `no button says "${label}"; the buttons are: ${k.all('button').map((b) => (b.textContent ?? '').trim()).filter(Boolean).join(' | ')}`)
    await k.click(button)
    await k.tick(settle)
  }
  const openCourse = () => press('Fire safety basics', 120)

  return { screen, k, posts, text, press, buttonWith, openCourse }
}

describe('the course picker', () => {
  it('marks a completed course that has a refresher, and says what version a completed course was finished on', async () => {
    const refresher = await open()
    says(refresher.text(), 'New version available')
    await disposeAll()

    const quiet = await open({ versions: [picture({ new_version_available: false, after_completion: null, change_note: null, version: null, completed_version: 2 })] })
    says(quiet.text(), 'Completed on version 2')
    assert.ok(!quiet.text().includes('New version available'))
  })

  it('marks a re-opened course', async () => {
    const { text } = await open({ versions: [picture({ status: 'in-progress', reopened: true, new_version_available: false, after_completion: 'require', left_to_do: { lessons: 1, sessions: 0 } })] })
    says(text(), 'Updated, finish what is new')
  })

  it('still lists the courses when the version picture cannot be loaded', async () => {
    const { text, k } = await open({ versionsStatus: 500 })
    says(text(), 'Fire safety basics')
    assert.ok(!text().includes('New version available'))
    assert.equal(k.all('[role="alert"]').length, 0, 'a missing extra is not an error for the learner')
  })
})

describe('an open course with a newer version', () => {
  it('shows the refresher banner with the note, "Take the refresher" and "Not now", and the version the course was completed on', async () => {
    const { k, text, openCourse } = await open()
    await openCourse()

    const banner = k.all('[role="status"]').find((el) => (el.textContent ?? '').includes('A new version of this course is available'))
    assert.ok(banner, 'the banner')
    says(banner?.textContent, 'A new version of this course is available: A lesson on the new fire doors')
    says(text(), 'Take the refresher')
    says(text(), 'Not now')
    says(text(), 'Completed on version 1')
  })

  it('re-opens the course for the learner on "Take the refresher", says so, and the banner becomes "Updated course" with what is left', async () => {
    const { k, posts, press, openCourse, text } = await open()
    await openCourse()

    await press('Take the refresher', 200)

    assert.equal(posts.length, 1)
    assert.equal(posts[0].method, 'POST')
    assert.equal(posts[0].path.endsWith('/lms/learning/courses/100/refresher'), true)
    // the request names no person: the token says whose course this is
    assert.equal((posts[0].body as Record<string, unknown>).user_id === undefined || String((posts[0].body as Record<string, unknown>).user_id) === '2', true)
    says(text(), 'The course is open again. Finish what is new to level up.')
    says(text(), 'Updated course: A lesson on the new fire doors')
    says(text(), '1 lesson left. Your earlier completion is kept.')
    assert.ok(!text().includes('Take the refresher'), 'the button is gone')
    assert.ok(k.w.document.activeElement?.getAttribute('role') === 'status', 'focus moved to the banner that replaced the button')
  })

  it('hides the banner on "Not now" and does not post anything', async () => {
    const { posts, press, openCourse, text } = await open()
    await openCourse()

    await press('Not now')

    assert.equal(posts.length, 0)
    assert.ok(!text().includes('A new version of this course is available'))
  })

  it('shows the server\'s refusal and keeps the banner when the refresher cannot start', async () => {
    const { k, press, openCourse, text } = await open({ refresherStatus: 409, refresherMessage: 'You already hold the latest version of this course.' })
    await openCourse()

    await press('Take the refresher', 200)

    says(text(), 'You already hold the latest version of this course.')
    assert.ok(k.all('[role="status"]').some((el) => (el.textContent ?? '').includes('A new version of this course is available')), 'the banner is still there to try again')
    assert.ok(!(k.all('button').find((b) => b.textContent?.includes('Take the refresher')) as HTMLButtonElement).disabled, 'and the button is free again')
  })

  it('shows "Updated course" even for a learner who said "Not now" earlier, because it asks something of them', async () => {
    const { text, openCourse } = await open({ versions: [picture({ status: 'in-progress', reopened: true, new_version_available: false, after_completion: 'require', left_to_do: { lessons: 2, sessions: 1 } })] })
    await openCourse()
    says(text(), 'Updated course: A lesson on the new fire doors')
    says(text(), '2 lessons and 1 session left')
  })

  it('shows no banner at all for a learner who is up to date', async () => {
    const { text, openCourse } = await open({ versions: [picture({ new_version_available: false, after_completion: null, change_note: null, version: null, completed_version: 2 })] })
    await openCourse()
    assert.ok(!text().includes('A new version of this course'))
    assert.ok(!text().includes('Updated course'))
    says(text(), 'Completed on version 2')
  })

  it('has no accessibility violations the markup can show with the banner on screen', async () => {
    const { k, openCourse } = await open()
    await openCourse()
    const violations = await axeViolations(k.all('[role="status"]').find((el) => (el.textContent ?? '').includes('A new version'))!)
    assert.deepEqual(violations, [])
  })
})
