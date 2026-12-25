'use client'

import { Megaphone } from 'lucide-react'
import { useMe, useUpdates } from '@/lib/portal/queries'
import { UpdateList } from '../products'
import { PageHeader } from '../ui/page'
import { EmptyBlock, ErrorBlock, LoadingBlock } from '../ui/states'

export function UpdatesView() {
  const updates = useUpdates()
  const me = useMe()

  return (
    <>
      <PageHeader title="News" back={{ href: '/portal', label: 'Home' }}>
        <p className="text-muted-foreground">What has happened with your products, newest first.</p>
      </PageHeader>
      {!updates.data ? (
        updates.isError ? (
          <ErrorBlock error={updates.error} onRetry={() => updates.refetch()} />
        ) : (
          <LoadingBlock label="Loading news…" />
        )
      ) : updates.data.length ? (
        <UpdateList updates={updates.data} heading="h2" showProduct />
      ) : (
        <EmptyBlock icon={<Megaphone className="size-6" />} title="No news yet">
          News from {me.data?.supplier.name ?? 'your supplier'} appears here.
        </EmptyBlock>
      )}
    </>
  )
}
