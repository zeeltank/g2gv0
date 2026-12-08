import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'

/**
 * The three screens that show everybody's records (QF24, 5 Dec 2026; gap GAP9) can only be reached through the gate.
 *
 * The gate itself is tested where it can be rendered (record-readers-only.test.tsx). What nothing else catches is somebody later exporting the real screen, rendering it outside the wrapper, or
 * dropping the wrapper in a tidy-up: the screens would then mount for an employee again and fire every request into a 403. So this reads the three files and pins the wiring.
 */
const read = (p: string) => readFileSync(join(__dirname, '..', '..', p), 'utf8').replace(/\r\n/g, '\n')

const SCREENS = [
  { file: 'components/domain/competency/cm-command-center.tsx', exported: 'CmCommandCenter', inner: 'CommandCenterScreen', link: 'MY_CAPABILITY_LINK', redirect: true, map: 'hooks/content-map-m2.ts' },
  { file: 'components/domain/competency/cm-assessment-workspace.tsx', exported: 'CmAssessmentWorkspace', inner: 'AssessmentWorkspaceScreen', link: 'MY_ASSESSMENT_LINK', redirect: false, map: 'hooks/content-map-m4.ts' },
  { file: 'components/domain/competency/cm-certifications.tsx', exported: 'CmCertifications', inner: 'CertificationsScreen', link: 'MY_CERTIFICATIONS_LINK', redirect: false, map: 'hooks/content-map-m3.ts' },
]

/**
 * Found by reading the front end after the first browser run: the Competency Library drawer asks for the approval trail (`/competency/approvals/for/...`, now reader-only) every time a competency is
 * opened, and an employee may view that library. The hook swallows the 403, so nothing broke, but a request that is known to be refused should not be made - the drawer passes no subject to the
 * trail unless the signed-in role reads everybody's records.
 */
describe('the Competency Library drawer does not ask a viewer for the approval trail', () => {
  const src = read('components/domain/competency/cm-competency-library.tsx')
  const line = src.split('\n').find((l) => l.includes("useApprovalTrail('competency'")) ?? ''

  it('passes the trail no subject unless the role reads everybody\'s records', () => {
    assert.ok(line.length > 0, 'the library no longer calls useApprovalTrail')
    assert.ok(line.includes('readsEveryone(user?.role)'), line.trim())
    assert.ok(line.trim().endsWith(': null)'), line.trim())
  })

  it('imports the rule from the one place that mirrors the server', () => {
    assert.ok(src.includes("import { readsEveryone } from '@/lib/competency/record-readers'"))
  })
})

for (const s of SCREENS) {
  describe(`${s.exported} is reached only through the gate`, () => {
    const src = read(s.file)
    const start = src.indexOf(`export function ${s.exported}(`)
    const body = start < 0 ? '' : src.slice(start, src.indexOf('\n}\n', start) + 3)

    it('is exported under the name the menu mounts, and the menu still mounts it', () => {
      assert.ok(start >= 0, `${s.file} does not export ${s.exported}`)
      assert.ok(read(s.map).includes(`m.${s.exported}`), `${s.map} no longer mounts ${s.exported}`)
    })

    it('keeps the real screen private and renders it exactly once, inside the wrapper', () => {
      assert.ok(src.includes(`\nfunction ${s.inner}(`), `${s.inner} is not a private function any more`)
      assert.ok(!src.includes(`export function ${s.inner}`) && !src.includes(`export default function ${s.inner}`), `${s.inner} is exported`)
      assert.equal(src.split(`<${s.inner} />`).length - 1, 1, `${s.inner} must be rendered exactly once`)
    })

    it('renders the real screen only between the gate\'s tags', () => {
      const open = body.indexOf('<RecordReadersOnly')
      const screen = body.indexOf(`<${s.inner} />`)
      const close = body.indexOf('</RecordReadersOnly>')
      assert.ok(open >= 0 && open < screen && screen < close, 'the real screen is not inside <RecordReadersOnly>')
    })

    it(`asks the gate for ${s.link}${s.redirect ? ' and redirects' : ' and does not redirect'}`, () => {
      assert.ok(body.includes(`useRecordReadersGate(${s.link}`), `the wrapper does not use ${s.link}`)
      assert.equal(body.includes('redirect: true'), s.redirect)
    })
  })
}
