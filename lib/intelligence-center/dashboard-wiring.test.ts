import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'

/**
 * WHERE INTELLIGENCE IS DRAWN ON THE DASHBOARDS (30 Dec 2026), read from the source.
 *
 * A source test, on purpose: nothing can mount these dashboards in a test, because each pulls in its whole data layer (a dozen requests, the router, the sidebar, the charts). What has to
 * hold is small and is written in the files themselves, so it is checked there:
 *
 *   - the "Needs your attention" widget is a widget INSIDE the dashboards, not a banner above the page: on the HR dashboard it stands in the place where Upcoming Events used to be (and
 *     Upcoming Events and the HR workflows panel are gone from that dashboard); on the other dashboard it is the last widget of the first row, for every role except the plain employee
 *     (`showsAttentionCard`);
 *   - the home dashboard (the role switch) draws neither the widget nor the personal widget;
 *   - the personal Intelligence widget on the Me dashboard is drawn only where the widget is not (the plain employee), so no dashboard asks the Intelligence service twice and no finding is on
 *     a page twice.
 *
 * Comments are taken out first, so a sentence that names a component is not counted as the component.
 */

const ROOT = join(__dirname, '..', '..', 'components', 'domain', 'main-dashboard')

/** The file's code with its block comments (JSX ones included) and whole-line comments removed. */
function code(relative: string): string {
  const source = readFileSync(join(ROOT, relative), 'utf8').replace(/\r\n/g, '\n')
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
}

const count = (text: string, needle: string) => text.split(needle).length - 1

describe('the home dashboard (main-dashboard.tsx)', () => {
  const main = code('main-dashboard.tsx')

  it('is the role switch and the guidance above it, and draws no Intelligence of its own: the widget moved into the two dashboards', () => {
    assert.equal(count(main, 'NeedsYourAttention'), 0)
    assert.equal(count(main, 'showsAttentionCard'), 0)
    assert.equal(count(main, 'ContextualInsights'), 0)
    assert.match(main, /isHrAdmin\(role\) \? <HrDashboard \/> : <MeDashboard \/>/)
    assert.match(main, /<NextStepsPanel \/>/, 'the guidance above the switch is untouched')
  })
})

describe('the HR dashboard (hr-dashboard.tsx)', () => {
  const hr = code(join('hr', 'hr-dashboard.tsx'))

  it('draws the widget once, in the third widget row where Upcoming Events used to stand, after Learning Progress and before Module Summary', () => {
    assert.equal(count(hr, '<NeedsYourAttention'), 1)
    assert.match(hr, /<NeedsYourAttention \/>/, 'it is as tall as its row by itself: no wrapper to size it')
    assert.ok(hr.indexOf('Learning Progress Overview') < hr.indexOf('<NeedsYourAttention'), 'after Learning Progress')
    assert.ok(hr.indexOf('<NeedsYourAttention') < hr.indexOf('title="Module Summary"'), 'before Module Summary, in the same row as the Talent Acquisition Funnel')
    assert.ok(hr.indexOf('title="Talent Acquisition Funnel"') < hr.indexOf('<NeedsYourAttention'))
  })

  it('draws no personal widget, no Upcoming Events and no HR workflows panel; the panel\'s file and the events request are gone', () => {
    assert.equal(count(hr, 'ContextualInsights'), 0)
    assert.equal(count(hr, 'Upcoming Events'), 0)
    assert.equal(count(hr, 'HrWorkflowsPanel'), 0)
    assert.equal(count(hr, 'hr-workflows-panel'), 0)
    assert.equal(count(hr, 'HR workflows'), 0)
    assert.equal(count(hr, 'eventsLoading'), 0)
    assert.equal(existsSync(join(ROOT, 'hr', 'hr-workflows-panel.tsx')), false, 'the panel file is gone')

    const hook = readFileSync(join(__dirname, '..', '..', 'hooks', 'use-hr-dashboard.ts'), 'utf8')
    assert.doesNotMatch(hook, /signals|events/, 'nothing asks the server for events that no widget draws')
  })
})

describe('the Me dashboard (me-dashboard.tsx)', () => {
  const me = code(join('me', 'me-dashboard.tsx'))

  it('draws the widget once, as the last widget of the first row, only under showsAttentionCard, and gives that row a fourth column for it', () => {
    assert.equal(count(me, '<NeedsYourAttention'), 1)
    assert.match(me, /showsAttentionCard\([^)]*\)\s*&&\s*<NeedsYourAttention\b[^>]*className="lg:col-span-3 xl:col-span-1"/, 'it sits right under the role check; under a wide screen it takes the whole row below the other three')
    assert.match(me, /showsAttentionCard\(user\?\.role\) && 'xl:grid-cols-4'/, 'the fourth column exists only for the roles that have the widget')
    assert.ok(me.indexOf('title="What is due next"') < me.indexOf('<NeedsYourAttention'), 'after the last of the three widgets of the row')
    assert.ok(me.indexOf('<NeedsYourAttention') < me.indexOf('My capability against my role'), 'and inside the first row, before the second one')
  })

  it('draws the personal widget once, and only where the card is not (under a negated showsAttentionCard)', () => {
    assert.equal(count(me, '<ContextualInsights'), 1)
    assert.match(me, /!\s*showsAttentionCard\([^)]*\)\s*&&\s*<ContextualInsights\b/, 'the plain employee only')
  })

  it('asks the widget for no filtering of its own: the server\'s answer for this person is what is listed', () => {
    assert.equal(count(me, 'hideAudiences'), 0)
    assert.equal(count(me, 'MANAGEMENT_AUDIENCES'), 0)
  })
})

describe('both dashboards on a phone (30 Dec 2026)', () => {
  const files = [join('hr', 'hr-dashboard.tsx'), join('me', 'me-dashboard.tsx')]

  it('every grid that gains columns at a breakpoint starts from ONE column, so the longest unbroken line cannot make the page wider than the screen', () => {
    for (const file of files) {
      const source = code(file)
      const lists = [...source.matchAll(/(?:className=|cn\()\s*["'`]([^"'`]*\bgrid\b[^"'`]*)["'`]/g)].map((match) => match[1])
      const responsive = lists.filter((classes) => /(?:^|\s)(?:sm|md|lg|xl):grid-cols-/.test(classes))

      assert.ok(responsive.length >= 4, `${file}: its responsive grids were found`)
      for (const classes of responsive) assert.match(classes, /(?:^|\s)grid-cols-\d+(?:\s|$)/, `${file}: "${classes}" needs a base grid-cols-N`)
    }
  })

  it('the subtitle under the greeting on the Me dashboard is a div: its loading Skeleton is a div, and a div inside a p is invalid HTML (a hydration error)', () => {
    const me = code(join('me', 'me-dashboard.tsx'))

    assert.match(me, /<div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">/)
    assert.doesNotMatch(me, /<p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">/)
  })
})
