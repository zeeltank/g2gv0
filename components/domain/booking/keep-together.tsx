import * as React from 'react'

/**
 * "e-mail" is one word to the reader, and a line must not break after its hyphen ("our e-" / "mail"). Wraps each "e-mail" of a sentence so it stays whole; the words themselves are unchanged.
 */
export function keepEmailTogether(text: string): React.ReactNode {
  const parts = text.split(/(e-mail)/)

  return parts.map((part, index) =>
    part === 'e-mail' ? (
      <span key={index} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  )
}
