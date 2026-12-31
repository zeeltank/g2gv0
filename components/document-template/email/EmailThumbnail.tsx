'use client'

import { useEffect, useRef, useState } from 'react'
import { Mail } from 'lucide-react'

/**
 * An e-mail template as the e-mail itself (31 Dec 2026): the server builds the real HTML, with the organisation's own logo and name, and this shows it shrunk to the width of its
 * card. The frame is sandboxed (no scripts, no links followed) and cannot be clicked, so a card stays one button. `scroll` makes the frame a window onto the whole mail, for the
 * large preview; without it only the top of the mail is shown, cropped to the same page shape as the other templates' thumbnails.
 */

const MAIL_WIDTH = 640
const MAIL_HEIGHT = 1900

interface Props {
  /** The mail's HTML; undefined while it is being built (or when it could not be). */
  html?: string
  /** Height of the window in px; given, the mail scrolls inside it. Omitted, the card is page-shaped and shows the top of the mail. */
  scrollHeight?: number
  /** What the frame is called to a screen reader; cards leave it out, because the card's own text names the template. */
  label?: string
}

export function EmailThumbnail({ html, scrollHeight, label }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.4)

  useEffect(() => {
    const node = box.current
    if (!node) return
    const measure = () => setScale(Math.max(0.1, node.clientWidth / MAIL_WIDTH))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const frame = html ? (
    <iframe
      title={label ?? ''}
      aria-hidden={label ? undefined : true}
      tabIndex={-1}
      sandbox=""
      srcDoc={html}
      className="pointer-events-none absolute top-0 left-0 border-0"
      style={{ width: MAIL_WIDTH, height: MAIL_HEIGHT, transform: `scale(${scale})`, transformOrigin: 'top left' }}
    />
  ) : (
    <span className="absolute inset-0 flex items-center justify-center text-muted-foreground">
      <Mail className="size-6 opacity-40" aria-hidden="true" />
    </span>
  )

  if (scrollHeight) {
    return (
      <div ref={box} className="w-full overflow-y-auto rounded-xl border border-border bg-muted" style={{ height: scrollHeight }}>
        <div className="relative w-full" style={{ height: MAIL_HEIGHT * scale }}>
          {frame}
        </div>
      </div>
    )
  }

  return (
    <div ref={box} aria-hidden={label ? undefined : true} className="relative w-full overflow-hidden bg-muted" style={{ aspectRatio: '794 / 1123' }}>
      {frame}
    </div>
  )
}
