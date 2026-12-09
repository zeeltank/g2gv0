import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { says } from '../agent/assertions'
import { screenKit, type Call } from '../leads/screen-kit'

/**
 * THE LEARNING CATALOGUE'S COURSE SHEET SHOWS THE VERSION (S2, 9 Dec 2026): "v3, published 2 Apr 2025" and the last change note, for the people who may author (the version log is
 * theirs to read). Everyone else sees no version call and no new row content. Layout and colour are a browser check, listed in the track report.
 */

afterEach(disposeAll)

const COURSE = {
  id: 100, display_name: 'Fire safety basics', display_image: null, standard_name: 'Operations', status: 1, learners: 10, completed_learners: 4, completion_rate: 40,
  subject_category: 'Compliance', subject_type: 'Online', subject_code: null, short_name: null, jobrole: null, sort_order: null, created_at: '2025-01-01 09:00:00', updated_at: '2025-04-02 09:00:00',
}

async function open(opts: { canAuthor?: boolean; versionsStatus?: number; contentVersion?: number } = {}) {
  const screen = await screenKit({
    pathname: '/module/lms/learning/catalog',
    respond: (call: Call) => {
      if (call.path.endsWith('/lms/courses/100/versions')) {
        return opts.versionsStatus
          ? { status: false, message: 'No.', __status: opts.versionsStatus }
          : { status: true, data: { course_id: 100, status: 1, content_version: 3, versions: [
            { version: 3, change_note: 'Added a lesson on fire doors and a new quiz', after_completion: 'refresher', lesson_count: 5, published_by: 5, published_by_name: 'Ada Admin', published_at: '2025-04-02 09:00:00' },
            { version: 2, change_note: 'Older', after_completion: 'none', lesson_count: 4, published_by: 5, published_by_name: 'Ada Admin', published_at: '2025-03-02 09:00:00' },
          ] } }
      }
      if (call.path.endsWith('/lms/courses/100')) return { status: true, data: { ...COURSE, chapter_count: 4, content_version: opts.contentVersion ?? 3 } }
      return undefined
    },
  })

  const { CourseDetailsSheet } = await import('../../components/domain/lms/catalog/course-details-sheet')
  await screen.mount(
    screen.k.h(CourseDetailsSheet, { course: COURSE, open: true, onOpenChange: () => undefined, canAuthor: opts.canAuthor ?? true, onEdit: () => undefined, onDelete: () => undefined }),
    120,
  )

  return { screen, text: () => (screen.k.bodyText() ?? '').replace(/\s+/g, ' ') }
}

describe('the course sheet', () => {
  it('shows the version badge, the date and the last change note to an author', async () => {
    const { text, screen } = await open()

    says(text(), 'Version')
    says(text(), 'v3')
    says(text(), 'published 2 Apr 2025')
    says(text(), 'Last change')
    says(text(), 'Added a lesson on fire doors and a new quiz')
    assert.equal(screen.to('/lms/courses/100/versions').length, 1)
  })

  it('does not read the version log for a person who may not author, and still shows the version number the course record carries', async () => {
    const { text, screen } = await open({ canAuthor: false })

    assert.equal(screen.to('/lms/courses/100/versions').length, 0)
    says(text(), 'v3')
    assert.ok(!text().includes('Last change'))
  })

  it('falls back to the version number alone when the log cannot be read, without an error', async () => {
    const { text, screen } = await open({ versionsStatus: 500 })

    says(text(), 'v3')
    assert.ok(!text().includes('Last change'))
    assert.equal(screen.k.all('[role="alert"]').length, 0)
  })

  it('shows a dash for a course that has no version yet', async () => {
    const { text } = await open({ canAuthor: false, contentVersion: 0 })
    assert.match(text(), /Version\s*—/)
  })
})
