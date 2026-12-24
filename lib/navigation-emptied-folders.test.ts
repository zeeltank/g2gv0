import assert from 'node:assert/strict'
import test from 'node:test'
import type { NavNode } from '@/lib/gtg-navigation'
import { dropEmptiedFolders } from '@/lib/navigation-emptied-folders'

const leaf = (id: string, accessLink: string): NavNode => ({ id, label: id, accessLink, children: [] })

test('a folder row whose screens now sit one level up is dropped', () => {
  const group: NavNode = {
    id: 'm',
    label: 'Organization',
    accessLink: '/module/organizational-management',
    children: [
      leaf('profile', '/module/organizational-management/organization-setup/organization-profile'),
      leaf('centers', '/module/organizational-management/organization-setup/centers'),
      leaf('chart', '/module/organizational-management/org-chart'),
      leaf('setup', '/module/organizational-management/organization-setup'),
      leaf('users', '/module/organizational-management/user-management'),
      leaf('directory', '/module/organizational-management/user-management/employee-directory'),
    ],
  }
  const [out] = dropEmptiedFolders([group])
  assert.deepEqual(out.children.map((c) => c.id), ['profile', 'centers', 'chart', 'directory'])
})

test('a real page and a folder that still has children are kept', () => {
  const group: NavNode = {
    id: 'm',
    label: 'Sales',
    accessLink: '/module/crm',
    children: [
      { id: 'folder', label: 'folder', accessLink: '/module/crm/marketing', children: [leaf('a', '/module/crm/marketing/a')] },
      leaf('page', '/module/crm/page'),
      leaf('pager', '/module/crm/pager'),
    ],
  }
  const [out] = dropEmptiedFolders([group])
  assert.deepEqual(out.children.map((c) => c.id), ['folder', 'page', 'pager'])
})

test('a link that only shares letters with another link is not a folder', () => {
  const group: NavNode = {
    id: 'm',
    label: 'm',
    accessLink: '/module/x',
    children: [leaf('a', '/module/x/leave'), leaf('b', '/module/x/leave-balance')],
  }
  const [out] = dropEmptiedFolders([group])
  assert.equal(out.children.length, 2)
})
