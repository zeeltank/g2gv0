'use client'

import { ChevronDown, CircleHelp, Search } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { flag, plural } from '@/lib/portal/format'
import { useFaqs, useMe } from '@/lib/portal/queries'
import type { Faq } from '@/lib/portal/types'
import { cn } from '@/lib/utils'
import { FOCUS, PortalButton, PortalInput } from '../ui/controls'
import { PageHeader, Section, SURFACE, TextLink } from '../ui/page'
import { EmptyBlock, ErrorBlock, LoadingBlock } from '../ui/states'

export function HelpView({ product }: { product: string }) {
  const me = useMe()
  const [term, setTerm] = useState('')
  const [search, setSearch] = useState('')
  const faqs = useFaqs(search)
  const canAsk = !me.data || flag(me.data.permissions.tickets)

  // Search as the person types, once they pause.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(term.trim()), 300)
    return () => clearTimeout(timer)
  }, [term])

  const shown = (faqs.data ?? []).filter((faq) => !product || !faq.productName || faq.productName === product)
  const groups = new Map<string, Faq[]>()
  for (const faq of shown) {
    const group = faq.category?.trim() || 'General'
    groups.set(group, [...(groups.get(group) ?? []), faq])
  }

  const askButton = canAsk ? (
    <PortalButton asChild>
      <Link href="/portal/support/new">Send us a request</Link>
    </PortalButton>
  ) : undefined

  return (
    <>
      <PageHeader title="Help">
        <p className="text-muted-foreground">Answers to common questions.</p>
      </PageHeader>

      <form role="search" method="get" onSubmit={(event) => event.preventDefault()} className="relative">
        <label htmlFor="help-search" className="sr-only">
          Search help
        </label>
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3 size-5 text-muted-foreground" />
        <PortalInput
          id="help-search"
          type="search"
          maxLength={100}
          name="q"
          autoComplete="off"
          placeholder="Search help…"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          className="pl-11"
        />
      </form>

      {product && (
        <p className="text-muted-foreground">
          Showing answers about {product} and general ones. <TextLink href="/portal/help">Show all answers</TextLink>
        </p>
      )}

      <p role="status" className="sr-only">
        {faqs.data && search ? `${plural(shown.length, 'answer')} found` : ''}
      </p>

      {!faqs.data ? (
        faqs.isError ? (
          <ErrorBlock error={faqs.error} onRetry={() => faqs.refetch()} />
        ) : (
          <LoadingBlock label="Loading help…" />
        )
      ) : shown.length === 0 ? (
        <EmptyBlock
          icon={<CircleHelp className="size-6" />}
          title={search ? `No answers for “${search}”` : 'No answers here yet'}
          action={askButton}
        >
          {canAsk ? 'Ask us, and we will reply.' : `Please contact ${me.data?.supplier.name ?? 'your supplier'}.`}
        </EmptyBlock>
      ) : (
        <>
          {[...groups.entries()].map(([group, items]) => (
            <Section key={group} title={group}>
              <ul className={cn(SURFACE, 'divide-y divide-border')}>
                {items.map((faq) => (
                  <li key={faq.id}>
                    <details className="group">
                      <summary
                        className={cn(
                          'flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 p-4 font-semibold hover:bg-muted [&::-webkit-details-marker]:hidden',
                          FOCUS,
                          'focus-visible:ring-inset focus-visible:ring-offset-0',
                        )}
                      >
                        <span className="min-w-0 [overflow-wrap:anywhere]">{faq.question}</span>
                        <ChevronDown aria-hidden="true" className="size-5 shrink-0 text-muted-foreground group-open:rotate-180" />
                      </summary>
                      <p className="whitespace-pre-line px-4 pb-4 [overflow-wrap:anywhere]">{faq.answer}</p>
                    </details>
                  </li>
                ))}
              </ul>
            </Section>
          ))}
          {askButton && (
            <div className="space-y-2">
              <p className="text-muted-foreground">Did not find your answer?</p>
              {askButton}
            </div>
          )}
        </>
      )}
    </>
  )
}
