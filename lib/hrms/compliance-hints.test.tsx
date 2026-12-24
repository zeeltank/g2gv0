import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { ComplianceHints } from '../../components/domain/hrms/hrit/attendance-management/manage-employee-attendance/compliance-hints'

const warning = (rule_id: string, message: string) => ({ rule_id, weekday: 'monday', message, citation: '', source_url: '' })

const render = (warnings: ReadonlyArray<ReturnType<typeof warning>>) =>
  renderToStaticMarkup(React.createElement(ComplianceHints, { warnings, checking: false, checked: true }))

describe('the working-hours hints', () => {
  it('say that the Shops Act hours rules cover establishments with 20 or more workers, because the server cannot know the head count', () => {
    const html = render([warning('GJ-SEA-DAILY-10', 'Over 10 hours on Monday. Gujarat Shops and Establishments Act 2019 s.12 (as amended 2026).')])

    assert.match(html, /20 or more workers/)
    assert.match(html, /not legal advice/)
    assert.match(html, /saving is never blocked/)
  })

  it('leave that line out when no Shops Act rule is among the hints', () => {
    const html = render([warning('OSH-DAILY-8', 'Over 8 hours on Monday. OSH Code 2020 s.25(1)(a).')])

    assert.doesNotMatch(html, /20 or more workers/)
    assert.match(html, /Over 8 hours on Monday/)
  })

  it('never say which law prevails', () => {
    const html = render([
      warning('GJ-SEA-DAILY-10', 'Over 10 hours on Monday.'),
      warning('OSH-DAILY-8', 'Over 8 hours on Monday.'),
    ])

    assert.doesNotMatch(html, /prevail|overrid|supersed|governs|takes precedence/i)
  })

  it('say "No hints for this week" when the server answered and found nothing', () => {
    assert.match(render([]), /No hints for this week/)
  })
})
