'use client'

import { Package } from 'lucide-react'
import { useMe, useProducts } from '@/lib/portal/queries'
import { ProductCard } from '../products'
import { PageHeader } from '../ui/page'
import { EmptyBlock, ErrorBlock, LoadingBlock } from '../ui/states'

export function ProductsView() {
  const products = useProducts()
  const me = useMe()

  return (
    <>
      <PageHeader title="Your products">
        <p className="text-muted-foreground">What you bought, and how far its setup is.</p>
      </PageHeader>
      {!products.data ? (
        products.isError ? (
          <ErrorBlock error={products.error} onRetry={() => products.refetch()} />
        ) : (
          <LoadingBlock label="Loading your products…" />
        )
      ) : products.data.length ? (
        <ul className="space-y-3">
          {products.data.map((product) => (
            <ProductCard key={product.id} product={product} heading="h2" />
          ))}
        </ul>
      ) : (
        <EmptyBlock icon={<Package className="size-6" />} title="Nothing to show yet">
          When {me.data?.supplier.name ?? 'your supplier'} starts setting up what you bought, you can follow it here.
        </EmptyBlock>
      )}
    </>
  )
}
