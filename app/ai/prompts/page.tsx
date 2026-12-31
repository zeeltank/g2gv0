'use client'

/**
 * Template Management.
 *
 * The screen is the design-template gallery: search, categories, ready-made samples,
 * and "Customize" into the designer (with Edit with AI). The earlier AI-template
 * table that used to sit here is no longer shown; its records and the
 * `/ai/prompts/[id]` and `/ai/prompts/new` routes are untouched.
 *
 * WHY THE ROUTE IS `prompts` AND THE LABEL IS "Template Management"
 *
 * The capability's slug is its identifier, not its label — it is written into the
 * menu and carried by rights rows, so renaming it would be a dead bookmark for
 * everyone who has one. The label is free to change.
 */

import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'

import { DesignTemplateGallery } from '@/components/document-template/gallery/DesignTemplateGallery'
import { EmailTemplatesPanel } from '@/components/document-template/email/EmailTemplatesPanel'

export default function AiTemplatesPage() {
  return (
    <div className="mx-auto max-w-[1100px]">
      <Link
        href="/ai"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        AI and insights
      </Link>

      <header className="mt-3 mb-6">
        <h1 className="text-2xl font-semibold text-foreground">Template Management</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          Design the documents your organisation issues — certificates, ID cards, circulars and letters. Start from a
          ready-made design, edit it by hand or with AI, and save it.
        </p>
      </header>

      <EmailTemplatesPanel />

      <DesignTemplateGallery categoryKeys={['certificate', 'id_card', 'circular', 'general']} />
    </div>
  )
}
