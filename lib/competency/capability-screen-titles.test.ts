import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'

/**
 * THE PAGE TITLE OF EACH CAPABILITY INTELLIGENCE SCREEN IS ITS MENU NAME (15 Dec 2026).
 *
 * The sidebar names come from `capability:group-sidebar` (hp_erp): Dashboard | Capability Model: Roles, Tasks & Skills, Competencies, Frameworks & Requirements, Role Explorer |
 * Assess & Review: Competency Assessments, Employee Profiles, Capability Progress | Gaps & Development: Gap Inbox, Development & Career Paths, Certifications | Approvals & Audit Trail |
 * My Growth: My Capability, My Competency Assessment, My Certifications. A person who clicks a name must land on a page that says the same thing: before this, the pages still carried their
 * old names ("Capability", "Competency library", "Framework & Role Mapping", "Command Center", "Audit & Activity Center", "Assessment & Calibration Workspace" ...).
 *
 * This reads the source of each screen, so it needs no server and no menu: if somebody renames a heading, or a screen is moved to another file, it names the screen that drifted.
 */
const read = (p: string) => readFileSync(join(__dirname, '..', '..', p), 'utf8').replace(/\r\n/g, '\n')

const SCREENS: Array<[menuName: string, file: string]> = [
  ['Dashboard', 'components/domain/competency/cm-command-center-view.tsx'],
  ['Roles, Tasks & Skills', 'components/domain/competency/cm-libraries-taxonomy.tsx'],
  ['Competencies', 'components/domain/competency/cm-competency-library.tsx'],
  ['Frameworks & Requirements', 'components/domain/competency/cm-framework-mapping.tsx'],
  ['Role Explorer', 'components/domain/competency/cm-taxonomy-ontology.tsx'],
  ['Competency Assessments', 'components/domain/competency/cm-assessment-workspace.tsx'],
  ['Employee Profiles', 'components/domain/competency/cm-employee-profiles.tsx'],
  ['Capability Progress', 'components/domain/talent/development/capability-progress-record.tsx'],
  ['Gap Inbox', 'components/domain/lms/gap-inbox/capability-gap-inbox.tsx'],
  ['Development & Career Paths', 'components/domain/competency/cm-development-career.tsx'],
  ['Certifications', 'components/domain/competency/cm-certifications.tsx'],
  ['Approvals & Audit Trail', 'components/domain/competency/cm-audit.tsx'],
  ['My Capability', 'components/domain/competency/cm-my-capability-view.tsx'],
  ['My Competency Assessment', 'components/domain/competency/cm-my-assessment.tsx'],
  ['My Certifications', 'components/domain/competency/my-certifications.tsx'],
]

/** The visible text of every <h1> in a source file, plus every `title="..."` (the shared page frame takes the page title as a prop), with JSX entities and tags flattened. */
function headings(src: string): string[] {
  const flat = (s: string) =>
    s
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\{\s*['"`]([^'"`]*)['"`]\s*\}/g, '$1')
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim()
  const h1 = Array.from(src.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)).map((m) => flat(m[1]))
  const titles = Array.from(src.matchAll(/\btitle=["']([^"']+)["']/g)).map((m) => flat(m[1]))
  return [...h1, ...titles]
}

describe('each capability screen is titled like its menu entry', () => {
  for (const [menuName, file] of SCREENS) {
    it(`${menuName}`, () => {
      const found = headings(read(file))
      assert.ok(found.includes(menuName), `${file} has no heading "${menuName}" (found: ${JSON.stringify(found.slice(0, 6))})`)
    })
  }

  it('lists fifteen screens, one per menu entry that opens a page', () => {
    assert.equal(new Set(SCREENS.map(([name]) => name)).size, 15)
  })

  it('shows none of the old page names as a heading', () => {
    const OLD = ['Capability', 'Competency library', 'Competency Library', 'Framework & Role Mapping', 'Command Center', 'Audit & Activity Center', 'Assessment & Calibration Workspace',
      'Certification and compliance center', 'Development and career path workspace', 'Capability Gap Inbox', 'My capability', 'My certifications', 'Capability Explorer']
    for (const [menuName, file] of SCREENS) {
      const found = headings(read(file))
      for (const old of OLD) assert.ok(!found.includes(old), `${menuName}: ${file} still carries the old heading "${old}"`)
    }
  })
})
