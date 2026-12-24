'use client'

import { StatusBadge } from '@/components/ui/status-badge'
import { engineStateSentence } from '@/lib/competency/engine-state'
import { STATUS_LABEL, STATUS_VARIANT, type RowStatus } from './competency-model'

/** The one chip a competency wears: the same wording and colour in the legend and on every row. A state the server could not confirm says why in its tooltip. */
export function StatusChip({ status }: { status: RowStatus }) {
  const why = engineStateSentence(status) ?? undefined
  return <StatusBadge variant={STATUS_VARIANT[status]} size="sm" label={STATUS_LABEL[status]} title={why} />
}
