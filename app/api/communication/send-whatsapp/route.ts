import { NextRequest, NextResponse } from 'next/server'
import { refuseWhenSwitchedOff } from '@/lib/crm/send-switch'

export const runtime = 'nodejs'

interface WhatsappRequestBody {
  numbers?: string[] | string
  mobile?: string[] | string
  message?: string
  module?: string
  subject?: string
  sub_institute_id?: string | number
  syear?: string | number
  user_id?: string | number
}

/**
 * Normalizes raw numbers into a clean list of 10-digit Indian phone strings.
 * Reused from LMS K-12 communication service.
 */
function extractClean10DigitNumbers(raw: unknown): string[] {
  const list: string[] = []
  if (Array.isArray(raw)) {
    raw.forEach((item) => list.push(String(item)))
  } else if (typeof raw === 'string') {
    list.push(...raw.split(/[,;\n]+/))
  }

  const cleaned: string[] = []
  list.forEach((item) => {
    const trimmed = item.trim()
    if (!trimmed) return
    const digits = trimmed.replace(/\D/g, '')
    let final10 = ''
    if (digits.length === 10) {
      final10 = digits
    } else if (digits.length === 12 && digits.startsWith('91')) {
      final10 = digits.slice(2)
    } else if (digits.length === 11 && digits.startsWith('0')) {
      final10 = digits.slice(1)
    } else if (digits.length > 10) {
      final10 = digits.slice(-10)
    }
    if (final10.length === 10 && /^[6-9]\d{9}$/.test(final10)) {
      if (!cleaned.includes(final10)) {
        cleaned.push(final10)
      }
    }
  })

  return cleaned
}

/**
 * POST /api/communication/send-whatsapp
 *
 * Dispatches WhatsApp messages to students and parents using LMS K-12's
 * Meta WhatsApp Cloud API backend (/whatsapp-send-reply-messages/store).
 */
export async function POST(request: NextRequest) {
  // COM-002: while the server's sending switch is off (lib/crm/send-switch.ts) this reads nothing and calls nothing; it would only forward to /api/crm/bulk-message, which refuses the same way.
  const refused = refuseWhenSwitchedOff()
  if (refused) return refused

  try {
    const body = (await request.json()) as WhatsappRequestBody
    let message = (body.message || '').trim()
    if (!message) {
      return NextResponse.json(
        { success: false, message: 'WhatsApp message text is required.' },
        { status: 400 },
      )
    }

    // Normalize Unicode curly quotes and unverified placeholder URLs to prevent Meta Cloud API delivery blockage
    message = message
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/https?:\/\/scholar\.app\/download/gi, 'Google Play Store / Apple App Store')

    const rawNumbers = body.numbers || body.mobile || []
    const cleanNumbers = extractClean10DigitNumbers(rawNumbers)

    if (cleanNumbers.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: 'At least one valid 10-digit mobile number is required for WhatsApp.',
        },
        { status: 400 },
      )
    }

    const authHeader = request.headers.get('authorization') || ''
    const cookieHeader = request.headers.get('cookie') || ''

    // Delegate directly to G2G's existing CRM bulk-message WhatsApp (Meta Cloud API) integration
    const recipients = cleanNumbers.map((num, index) => ({
      id: index + 1,
      phone: num,
      name: `Recipient ${index + 1}`,
    }))

    const crmBulkUrl = new URL('/api/crm/bulk-message', request.nextUrl.origin)
    const resp = await fetch(crmBulkUrl.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authHeader ? { Authorization: authHeader } : {}),
        ...(cookieHeader ? { Cookie: cookieHeader } : {}),
      },
      body: JSON.stringify({
        channel: 'whatsapp',
        relatedType: 'communication',
        ids: recipients.map((r) => r.id),
        recipients,
        message,
      }),
      cache: 'no-store',
    })

    const bulkData = await resp.json().catch(() => null)
    if (resp.ok && bulkData?.success) {
      return NextResponse.json({
        success: true,
        message: bulkData.message || `${cleanNumbers.length} WhatsApp message(s) sent successfully via Meta Cloud API.`,
        sentCount: bulkData?.data?.sent ?? cleanNumbers.length,
        numbers: cleanNumbers,
        data: bulkData.data,
      })
    }

    const failureReason =
      bulkData?.message ||
      bulkData?.data?.results?.[0]?.error ||
      'WhatsApp Cloud API dispatch failed. Please verify WhatsApp credentials.'

    return NextResponse.json(
      {
        success: false,
        message: failureReason,
        sentCount: 0,
        numbers: cleanNumbers,
        data: bulkData?.data,
      },
      { status: 422 },
    )
  } catch (err: any) {
    return NextResponse.json(
      {
        success: false,
        message: err?.message || 'Server error while sending WhatsApp message.',
      },
      { status: 500 },
    )
  }
}
