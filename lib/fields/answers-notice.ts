/**
 * What a record's own reply says about the custom fields that went with it.
 *
 * When a form sends its custom fields in the SAME request that makes the record (`custom_fields` in the body, Field settings' guard), the server checks them first, so a refused
 * answer means no record and a 422 the form already shows beside the question. What can still go wrong is after the record exists: it was made, and writing its answers failed.
 * The server then says so in the reply (`custom_fields: { error: "..." }`, with what to do), and a form that read only `message` would tell the person "Lead created." while the
 * answers they typed were gone. Add this to that sentence.
 *
 *   onSaved(response.message + answersNotice(response))
 *
 * Takes any reply, so a service whose type does not know the key can pass it as it is. Returns '' when there is nothing to add.
 */
export function answersNotice(reply: unknown): string {
  const answers = (reply as { custom_fields?: { error?: unknown } } | null | undefined)?.custom_fields
  const error = typeof answers?.error === 'string' ? answers.error.trim() : ''

  return error === '' ? '' : ` Its custom fields were NOT saved: ${error}`
}
