import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'
import { w } from './scaffolds/dom-test-kit'
import { clearBrowserStateOnSignOut, clearTenantBoundBrowserState } from './browser-storage'

/** The sign-out registry: the sidebar cache is the key the sidebar really writes, and a branch switch drops only what belongs to one institute. */

const names = (store: Storage) => Array.from({ length: store.length }, (_, i) => store.key(i)!).sort()

beforeEach(() => {
  w.localStorage.clear()
  w.sessionStorage.clear()
  w.sessionStorage.setItem('gtg-sidebar-cache-v3:10:1', '{}')
  w.sessionStorage.setItem('gtg-sidebar-cache:10:1', '{}')
  w.sessionStorage.setItem('gtg-account-me:1:tok', '{}')
  w.sessionStorage.setItem('gtg-next-steps:1', '[]')
  w.localStorage.setItem('userData', '{}')
  w.localStorage.setItem('gtg-theme', 'dark')
  w.localStorage.setItem('task-assign:last-used', '{}')
})

describe('clearBrowserStateOnSignOut', () => {
  it('sweeps the real sidebar cache key (gtg-sidebar-cache-v3:...) as well as the old one, which it used to miss', () => {
    clearBrowserStateOnSignOut()
    assert.deepEqual(names(w.sessionStorage), [])
    assert.deepEqual(names(w.localStorage), [])
  })
})

describe('clearTenantBoundBrowserState', () => {
  it('removes what belongs to one institute and keeps the session, the theme and everything else', () => {
    clearTenantBoundBrowserState()
    assert.deepEqual(names(w.sessionStorage), [])
    assert.deepEqual(names(w.localStorage), ['gtg-theme', 'userData'])
  })
})
