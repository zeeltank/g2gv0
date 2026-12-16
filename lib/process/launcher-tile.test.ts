import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'

/**
 * PB-34: the Platform Services launcher shows the Process builder tile to a holder of the Process builder's OWN menu row, not only to a holder of one of the module rows.
 *
 * The rule is written inside a component that needs the whole shell to render, so this reads the three places it is written (the service's type, the hook, the launcher) and checks
 * that they agree; what the endpoint answers is `AccessFlagTest` in hp_erp. Without the flag, a role given the new row and nothing else is given a screen it can open by address and
 * never find.
 */
const ROOT = path.resolve(__dirname, '..', '..')
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8')

describe('the Process builder tile in the launcher', () => {
  it('is asked of the server as its own flag, with the key the server sends', () => {
    assert.match(read('services/platform/access.ts'), /process_builder:\s*boolean/)
  })

  it('reaches the launcher through the hook, false until the server says otherwise', () => {
    const hook = read('hooks/use-platform-services-access.ts')
    assert.match(hook, /processBuilder:\s*boolean/, 'the result type carries it')
    assert.match(hook, /processBuilder:\s*data\?\.process_builder\s*\?\?\s*false/, 'and it is false while nothing has loaded or an older server does not send it')
  })

  it('shows the tile to a holder of a module row OR of the Process builder row, and the shared module-row case no longer decides it alone', () => {
    const launcher = read('components/shell/gtg-platform-services-launcher.tsx').replace(/\r\n/g, '\n')
    assert.match(launcher, /case 'add-process':\n[^\n]*\n\s*return access\.anyModule \|\| access\.processBuilder/, 'the tile rule names both')

    // it must not still sit in the group of cases that return `access.anyModule` alone
    const alone = launcher.match(/((?:\s*case '[a-z-]+':\n|\s*\/\/[^\n]*\n)+)\s*return access\.anyModule\n/)
    assert.ok(alone, 'the module-row group is still there')
    assert.ok(!/case 'add-process'/.test(alone[1]), 'but the Process builder is not in it')
  })
})
