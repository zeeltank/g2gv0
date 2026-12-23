import { createElement, Fragment, useMemo, type ReactNode } from 'react'

import { cn } from '@/lib/utils'
import { parseMarkdown, type Align, type Block, type Inline, type ListBlock } from '@/lib/releases/markdown'

/**
 * A doc's markdown, drawn as React elements and nothing else.
 *
 * `lib/releases/markdown.ts` reads the text into a tree that has no node for raw HTML, an image or an unsafe link, and every node is drawn here as a fixed element with fixed
 * attributes. No text is ever handed to the page as markup: what the author typed reaches the screen as React text, which escapes it. There is no place in this file where a string
 * becomes HTML, which is what `no-raw-html.test.ts` reads the source to prove.
 *
 * Headings get an id (`idPrefix` + the heading's own slug), and an `#anchor` link is pointed at the same prefix, so "On this page" and the author's own anchors meet. The prefix also
 * keeps an author's heading from ever sharing an id with something else on the page.
 *
 * A doc's `#` is read as an h2, which suits a doc that has only the page's own heading above it. Where the doc sits under a heading of its own (the reader puts the doc's title in an
 * h3, the editor's preview sits under the h3 "Docs") `headingOffset` moves every heading of the doc down by that many levels, so the page's outline nests and never goes back up. The
 * tag stops at h6, and the look follows the level the author wrote, not the tag.
 */

const ALIGN: Record<'left' | 'center' | 'right', string> = { left: 'text-left', center: 'text-center', right: 'text-right' }
const alignClass = (align: Align): string => (align ? ALIGN[align] : 'text-left')

const HEADING_CLASS: Record<2 | 3 | 4 | 5, string> = {
  2: 'mt-10 mb-3 scroll-mt-6 text-xl font-medium text-foreground first:mt-0',
  3: 'mt-8 mb-2 scroll-mt-6 text-lg font-medium text-foreground first:mt-0',
  4: 'mt-6 mb-2 scroll-mt-6 text-base font-medium text-foreground first:mt-0',
  5: 'mt-6 mb-2 scroll-mt-6 text-sm font-medium text-muted-foreground first:mt-0',
}

function inlines(nodes: readonly Inline[], idPrefix: string): ReactNode {
  return nodes.map((node, index) => {
    switch (node.type) {
      case 'text':
        return <Fragment key={index}>{node.text}</Fragment>
      case 'code':
        return (
          <code key={index} className="rounded border border-border bg-muted px-1 py-0.5 font-mono text-[0.875em] text-foreground">
            {node.text}
          </code>
        )
      case 'strong':
        return <strong key={index} className="font-medium text-foreground">{inlines(node.children, idPrefix)}</strong>
      case 'em':
        return <em key={index}>{inlines(node.children, idPrefix)}</em>
      case 'link': {
        const outside = node.kind === 'external'

        return (
          <a
            key={index}
            href={node.kind === 'anchor' ? `#${idPrefix}${node.href.slice(1)}` : node.href}
            {...(outside ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            // The primary blue on the dark page is 4.30:1; mixed 80% with white it is 6.2:1, which small link text needs.
            className="rounded-sm text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-[color-mix(in_oklab,var(--primary)_80%,white)]"
          >
            {inlines(node.children, idPrefix)}
          </a>
        )
      }
    }
  })
}

function list(block: ListBlock, idPrefix: string, key?: number): ReactNode {
  return createElement(
    block.ordered ? 'ol' : 'ul',
    { key, ...(block.ordered && block.start !== 1 ? { start: block.start } : {}), className: cn('my-4 flex flex-col gap-2 ps-6 marker:text-muted-foreground', block.ordered ? 'list-decimal' : 'list-disc') },
    block.items.map((item, index) => (
      <li key={index} className="ps-1 text-base leading-7 text-foreground">
        {inlines(item.children, idPrefix)}
        {item.sub && list(item.sub, idPrefix)}
      </li>
    )),
  )
}

function blocksOf(blocks: readonly Block[], idPrefix: string, offset: number): ReactNode {
  return blocks.map((block, index) => {
    switch (block.type) {
      case 'heading':
        return createElement(`h${Math.min(6, block.level + offset)}`, { key: index, id: `${idPrefix}${block.id}`, className: HEADING_CLASS[block.level] }, inlines(block.children, idPrefix))
      case 'paragraph':
        return <p key={index} className="my-4 text-base leading-7 text-foreground">{inlines(block.children, idPrefix)}</p>
      case 'list':
        return list(block, idPrefix, index)
      case 'quote':
        return <blockquote key={index} className="my-4 border-s-2 border-border ps-4 text-muted-foreground">{blocksOf(block.children, idPrefix, offset)}</blockquote>
      case 'code':
        return (
          <pre key={index} className="my-4 overflow-x-auto rounded-lg border border-border bg-muted p-4 text-sm leading-6 text-foreground">
            <code className="font-mono">{block.text}</code>
          </pre>
        )
      case 'rule':
        return <hr key={index} className="my-8 border-border" />
      case 'table':
        return (
          <div key={index} className="my-6 overflow-x-auto rounded-lg border border-border">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr>
                  {block.head.map((cell, column) => (
                    <th key={column} scope="col" className={cn('bg-muted px-3 py-2 font-medium text-foreground', alignClass(block.align[column]))}>
                      {inlines(cell, idPrefix)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, at) => (
                  <tr key={at}>
                    {row.map((cell, column) => (
                      <td key={column} className={cn('border-t border-border px-3 py-2 align-top text-foreground', alignClass(block.align[column]))}>
                        {inlines(cell, idPrefix)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
    }
  })
}

/** Already-read blocks, drawn. The docs reader reads the text once and uses the same blocks for the page and for "On this page". */
export function MarkdownBlocks({ blocks, idPrefix = 'doc-', headingOffset = 0, className }: { blocks: readonly Block[]; idPrefix?: string; headingOffset?: number; className?: string }) {
  return (
    <div data-markdown className={cn('min-w-0 break-words', className)}>
      {blocksOf(blocks, idPrefix, headingOffset)}
    </div>
  )
}

/** Markdown text, read and drawn. Used where only the text is at hand: the editor's preview. */
export function SafeMarkdown({ source, idPrefix = 'doc-', headingOffset = 0, className }: { source: string; idPrefix?: string; headingOffset?: number; className?: string }) {
  const blocks = useMemo(() => parseMarkdown(source), [source])

  return <MarkdownBlocks blocks={blocks} idPrefix={idPrefix} headingOffset={headingOffset} className={className} />
}
