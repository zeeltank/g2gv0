'use client'

import { useMemo, useState } from 'react'
import { Tabs } from './components'
import { OrganizationInformation } from './organization-information'
import { InstitutesTab } from './institutes-tab'
import { CentersSummary } from './centers-summary'
import { OrganizationStructureTree } from './organization-structure-tree'
import { useGroupMe } from '@/hooks/use-group-me'
import type { Role } from '@/lib/gtg-roles'

export function OrganizationProfileTabs({ role }: { role?: Role }) {
  const { me } = useGroupMe()
  const isGroupAdmin = me?.is_group_admin === true
  const [activeTab, setActiveTab] = useState('profile')

  const tabs = useMemo(
    () => [
      { id: 'profile', label: 'Profile' },
      ...(isGroupAdmin ? [{ id: 'institutes', label: 'Institutes' }] : []),
      { id: 'centers', label: 'Centers' },
      { id: 'structure', label: 'Structure' },
    ],
    [isGroupAdmin],
  )

  const resolvedTab = tabs.some((tab) => tab.id === activeTab) ? activeTab : 'profile'

  return (
    <div className="space-y-6">
      <Tabs tabs={tabs} active={resolvedTab} onChange={setActiveTab} />

      {resolvedTab === 'profile' && <OrganizationInformation role={role} />}
      {resolvedTab === 'institutes' && isGroupAdmin && <InstitutesTab />}
      {resolvedTab === 'centers' && <CentersSummary />}
      {resolvedTab === 'structure' && <OrganizationStructureTree />}
    </div>
  )
}
