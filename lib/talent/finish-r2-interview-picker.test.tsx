/**
 * THE INTERVIEW PANEL PICKER LISTS THE HIRING TEAM FIRST (25 Dec 2026, Talent round 2).
 *
 * `GET /interview-panel/users` marks the people an active member of the hiring team whose role can sit on interview panels (`hiring_team: { role }`). The "Panel members" list in the
 * drawer draws them first, under their own heading, and everybody else after them under another; with nobody marked (a server older than this screen, or an organisation with no
 * such member) there are no headings and the order is the server's own. The real drawer in a fake browser, with the service calls replaced.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the components come in through `require`, like lib/talent/closure-fe1-interview-tools.test.tsx */
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf } from '../fields/dom-helpers'
import { myTalentScreen } from './my-talent-kit'

let screen: Awaited<ReturnType<typeof myTalentScreen>> | null = null

afterEach(async () => {
  mock.restoreAll()
  screen?.restore()
  screen = null
  await disposeAll()
})

async function openPicker(people: unknown[]) {
  screen = await myTalentScreen({ role: 'hr_manager' })
  const { k } = screen
  const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')
  const { InterviewToolsDrawer } = require('../../components/domain/talent/recruitment/interview-tools-drawer') as typeof import('../../components/domain/talent/recruitment/interview-tools-drawer')
  mock.method(recruitmentService, 'getPanels', (async () => []) as never)
  mock.method(recruitmentService, 'getInterviewers', (async () => people) as never)
  mock.method(recruitmentService, 'getFeedback', (async () => []) as never)

  await screen.mount(
    k.h(InterviewToolsDrawer, { open: true, mode: 'panels', interviewId: null, jobs: [], candidates: [], onClose: () => undefined, onSaved: () => undefined } as never),
    80,
    'hr_manager',
  )
  await settle(k, 6, 20)

  const dialog = k.one('[role="dialog"]')
  assert.ok(dialog, 'the drawer is open')
  const heading = Array.from(dialog.querySelectorAll('p')).find((node) => textOf(node) === 'Panel members')
  assert.ok(heading, 'the Panel members list is drawn')
  const list = heading.nextElementSibling as HTMLElement
  /** What a person reads in the list, one line for each heading or person. */
  return Array.from(list.children).map((child) => textOf(child))
}

describe('the Panel members list', () => {
  it('puts the people the hiring team lets onto a panel first, with the role they hold, and everybody else after them', async () => {
    const lines = await openPicker([
      { id: 1, name: 'Zed Else', job_role: 'Teacher', skills: [], hiring_team: null },
      { id: 2, name: 'Asha Rao', job_role: 'Recruiter', skills: [], hiring_team: { role: 'Recruiter' } },
      { id: 3, name: 'Bo Mehta', job_role: null, skills: [], hiring_team: { role: 'Interviewer' } },
      { id: 4, name: 'Cy Nair', job_role: 'Accountant', skills: [], hiring_team: null },
    ])

    assert.deepEqual(lines, ['Hiring team', 'Asha Rao Recruiter', 'Bo Mehta Interviewer', 'Everyone else', 'Zed Else Teacher', 'Cy Nair Accountant'])
  })

  it('shows a team member\'s own job as well as their hiring role when they differ', async () => {
    const lines = await openPicker([{ id: 2, name: 'Asha Rao', job_role: 'Senior engineer', skills: [], hiring_team: { role: 'Interviewer' } }])

    assert.deepEqual(lines, ['Hiring team', 'Asha Rao Interviewer · Senior engineer'])
  })

  it('draws no heading when nobody is marked, and keeps the order the server sent', async () => {
    const lines = await openPicker([
      { id: 1, name: 'Zed Else', job_role: 'Teacher', skills: [] },
      { id: 4, name: 'Cy Nair', job_role: 'Accountant', skills: [] },
    ])

    assert.deepEqual(lines, ['Zed Else Teacher', 'Cy Nair Accountant'])
  })
})
