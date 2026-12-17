'use client'

/**
 * Platform Services > Field settings: where an organisation adds its own questions to the forms it already has (a phone number for an emergency contact on Add employee, a
 * membership number on a lead) and decides who gets them.
 *
 * The "Custom fields" tab IS the editor (`components/domain/fields/editor`): the same component, on the same API (`/api/platform/field-settings`), serves this central page and every
 * module's own page (`?module=hrms` pins it to that module's records). Opening it from a form lands on the right record and screen with `?entity=tbluser&surface=create`.
 *
 * Sales & Marketing also carries the five master-data consoles that the retired Master Fields screen held (see lib/platform/fields-tabs.ts): those panels, the tab bar and the
 * tab rules are unchanged, and only the first tab, "Custom fields", is the editor.
 *
 * What used to be here was a developer's form: a flat list of table names, a "Field name" slug, a "Stored value" box, a regular-expression box and a drag handle that, when used,
 * erased a field's help text and limits (finding FS-027). It also allowed only an administrator's `view` right to create and delete fields (FS-004). Neither exists any more:
 * the new API asks for one right per verb, and again per kind of record.
 */

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'

import { CrmLeadCaptureAdmin } from '@/domain/crm/crm-lead-capture-admin'
import { CrmLeadRoutingAdmin } from '@/domain/crm/crm-lead-routing-admin'
import { CrmPicklistAdmin } from '@/domain/crm/crm-picklist-admin'
import { CrmSlaPolicyAdmin } from '@/domain/crm/crm-sla-policy-admin'
import { CrmTaxRateAdmin } from '@/domain/crm/crm-tax-rate-admin'
import { FieldsEditor } from '@/components/domain/fields/editor/fields-editor'
import { isDecentralizedModule, MODULE_LABEL } from '@/lib/platform/access-links'
import { fieldsTabRules } from '@/lib/platform/fields-tabs'
import type { SurfaceKey } from '@/lib/fields/types'

import { ServiceShell } from '../_components/ServiceShell'
import { FieldsTabs } from './_components/FieldsTabs'

const SURFACES: readonly SurfaceKey[] = ['create', 'edit', 'detail', 'list']

export default function FieldsConfigurationPage() {
  return (
    <Suspense fallback={null}>
      <FieldsConfigurationConsole />
    </Suspense>
  )
}

function FieldsConfigurationConsole() {
  const params = useSearchParams()

  /** `?module=hrms` etc. — the decentralized tab, pinned to one module. */
  const rawModuleKey = params.get('module')
  const moduleKey = isDecentralizedModule(rawModuleKey) ? rawModuleKey : null

  /** `?entity=tbluser&surface=create` — a form's own link lands on the record and screen it came from. */
  const entity = params.get('entity')
  const rawSurface = params.get('surface')
  const surface = SURFACES.find((candidate) => candidate === rawSurface) ?? null

  /*
   * Sales & Marketing also carries the five master-data consoles: this body is then the "Custom fields" tab, and the tab bar supplies the space above it. Every other module shows
   * this body alone.
   */
  const tabbed = fieldsTabRules(moduleKey).showTabBar

  const customFieldsPanel = (
    <div className={tabbed ? 'space-y-4' : 'mt-6 space-y-4'}>
      <FieldsEditor moduleKey={moduleKey} moduleLabel={moduleKey ? MODULE_LABEL[moduleKey] : undefined} initialEntity={entity ?? undefined} initialSurface={surface ?? undefined} />
    </div>
  )

  return (
    <ServiceShell slug="fields-configuration" quietHeader>
      <FieldsTabs
        moduleKey={moduleKey}
        panels={{
          custom: customFieldsPanel,
          picklists: <CrmPicklistAdmin />,
          'tax-rates': <CrmTaxRateAdmin />,
          'lead-scoring': <CrmLeadRoutingAdmin />,
          'web-to-lead': <CrmLeadCaptureAdmin />,
          'sla-policies': <CrmSlaPolicyAdmin />,
        }}
      />
    </ServiceShell>
  )
}
