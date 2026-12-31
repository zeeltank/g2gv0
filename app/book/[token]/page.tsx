import { BookingPage } from '@/components/domain/booking/booking-page'

/**
 * `/book/<token>`: the page behind the "Book a 15-minute call" button of an Outreach e-mail. Public, no sign-in. The token is the whole of the visitor's identity; it is
 * handed to the client as it is (decoded once, if the address still carried percent-signs) and goes to the server only in the path of a call (lib/booking-api.ts).
 */
function decoded(token: string): string {
  try {
    return decodeURIComponent(token)
  } catch {
    return token
  }
}

export default async function BookPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params

  return <BookingPage key={token} token={decoded(token)} />
}
