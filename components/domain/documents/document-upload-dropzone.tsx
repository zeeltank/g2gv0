'use client'

import { useRef, useState } from 'react'
import { FolderUp, Loader2, Upload } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SearchableSelect, type SearchableOption } from '@/components/ui/searchable-select'
import type { DocumentTypeChoices } from '@/services/account'
import { useHelpAuthoring } from '@/hooks/use-help-guides'
import { HelpPlacementSection } from '@/components/domain/help-guides/help-placement-fields'
import { isPlacementReady, placementFieldsVisible, type HelpPlacementValue } from '@/components/domain/help-guides/help-placement'
import { documentTypeOptions, FieldLabel } from './documents-ui'
import { distinctDirectoryPaths, expandZipFiles, filesFromDataTransfer, filesFromFileList, type DiscoveredFile } from './document-folder-upload'

const ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.rtf,.odt,.csv,.jpg,.jpeg,.png,.webp,.zip'
const FORMATS = ['PDF', 'Word', 'Excel', 'Image', 'Text', 'Zip']

export interface DocumentUploadDropzoneProps {
  types: DocumentTypeChoices
  uploading: boolean
  /** One call for the whole batch — a single file is just a batch of one; the caller decides whether that gets the full single-document progress view or the batch list. `directoryPaths` is empty for a flat multi-file pick, non-empty for a folder (what the caller resolves via `resolveFolderPaths` before uploading). `documentType` may be '' — AI fills it in per file afterward, same as an unset title falls back to the filename. */
  onUpload: (files: DiscoveredFile[], documentType: string, directoryPaths: string[], help?: HelpPlacementValue | null) => Promise<void>
}

/**
 * Hand-rolled drag-and-drop (matches `ingestion-engine-view.tsx`'s convention, not
 * `react-dropzone` — not a dependency here), multi-file AND
 * recursive-folder aware.
 *
 * A single `<input>` cannot offer both "pick several files" and "pick a
 * whole folder" at once — `webkitdirectory` fixes an input to folder-only
 * selection — so there are two pickers (two buttons, two hidden inputs)
 * alongside one drop zone that auto-detects which it was handed via
 * `filesFromDataTransfer()` (walks `FileSystemEntry` for a dropped folder,
 * falls back to flat files otherwise).
 *
 * ── "USER SHOULD ONLY CLICK UPLOAD" ──────────────────────────────────────────
 *
 * Title and type are BOTH optional now, matching `fileDocument()`'s relaxed
 * validation: an unset title falls back to the filename, an unset type is
 * filled in later by the classifier (AI, or the rule-based fallback) the
 * same way it already fills one in when a human leaves it blank. The Type
 * field here is a power-user override for the whole batch, not a
 * requirement — picking files and clicking Upload is enough on its own.
 *
 * `SearchableSelect` (not the plain `Select`) because the type list is long
 * enough to want typing-to-filter, same reason it's already used for the
 * Details tab's own type editor. Choosing the literal "Other" key reveals a
 * free-text label, which `submit()` sends AS the document_type itself (not
 * the word "other") — valid because that column is an open string per its
 * own docblock, not a locked vocabulary.
 */
export function DocumentUploadDropzone({ types, uploading, onUpload }: DocumentUploadDropzoneProps) {
  const [dragging, setDragging] = useState(false)
  const [files, setFiles] = useState<DiscoveredFile[]>([])
  const [directoryPaths, setDirectoryPaths] = useState<string[]>([])
  const [documentType, setDocumentType] = useState('')
  const [customTypeLabel, setCustomTypeLabel] = useState('')
  // True only while a dropped/picked .zip is being inflated client-side
  // (expandZipFiles) — distinct from `uploading`, which covers the actual
  // network phase afterward. Both disable the dropzone for the same reason:
  // the file list isn't stable yet.
  const [extracting, setExtracting] = useState(false)
  // The Help guide section: null while its tick is off. Offered only to people who hold Help add, for exactly one PDF (see `placementFieldsVisible`).
  const [help, setHelp] = useState<HelpPlacementValue | null>(null)
  const { canAdd } = useHelpAuthoring({ enabled: files.length > 0 })
  const helpVisible = placementFieldsVisible({ canAdd, files: files.map((entry) => entry.file), directoryPaths })
  const helpIncomplete = helpVisible && help !== null && !isPlacementReady(help)
  // With the Help section open the person is filling in a form, not looking for a file: the drop area gives up its reminders so the whole dialog fits a laptop screen.
  const compact = helpVisible && help !== null
  const filesInputRef = useRef<HTMLInputElement>(null)
  const folderInputRef = useRef<HTMLInputElement>(null)

  const typeOptions: SearchableOption[] = documentTypeOptions(types)
  const busy = uploading || extracting

  function setDiscovered(discovered: DiscoveredFile[]) {
    setExtracting(true)
    void expandZipFiles(discovered)
      .then((expanded) => {
        setFiles(expanded)
        setDirectoryPaths(distinctDirectoryPaths(expanded))
      })
      .finally(() => setExtracting(false))
  }

  async function submit() {
    if (files.length === 0 || uploading) return

    const resolvedType = documentType === 'other' ? customTypeLabel.trim() : documentType

    await onUpload(files, resolvedType, directoryPaths, helpVisible ? help : null)
    setHelp(null)
    setFiles([])
    setDirectoryPaths([])
    setDocumentType('')
    setCustomTypeLabel('')
  }

  const summary =
    files.length === 0
      ? 'Drag files or a folder here'
      : directoryPaths.length > 0
        ? `${files.length} file${files.length === 1 ? '' : 's'} across ${directoryPaths.length} folder${directoryPaths.length === 1 ? '' : 's'}`
        : `${files.length} file${files.length === 1 ? '' : 's'} selected`

  return (
    <div className="grid gap-4 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div
        onDragOver={(e) => {
          e.preventDefault()
          if (!uploading) setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          void filesFromDataTransfer(e.dataTransfer).then(setDiscovered)
        }}
        className={`flex min-w-0 flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 ${compact ? 'py-4' : 'py-8'} text-center transition-colors ${dragging ? 'border-primary bg-primary/5' : 'border-border bg-card'} ${uploading ? 'pointer-events-none opacity-70' : ''}`}
      >
        <span className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
          {uploading ? <Loader2 className="size-5 animate-spin" /> : <Upload className="size-5" />}
        </span>
        <span>
          <span className="block text-sm font-semibold text-foreground">{summary}</span>
          <span className="mt-1 block text-sm text-muted-foreground">PDF, Office, or an image</span>
        </span>
        {!compact && (
          <span className="flex flex-wrap justify-center gap-1.5">
            {FORMATS.map((f) => (
              <Badge key={f} variant="muted">
                {f}
              </Badge>
            ))}
          </span>
        )}
        {/* Two co-equal, explicitly labeled pickers - not one big implicit
            click target plus one small button. A single <input> can't offer
            both "pick several files" and "pick a whole folder" at once
            (webkitdirectory fixes an input to folder-only), so each gets its
            own button and its own hidden input; drag-and-drop above still
            auto-detects either via filesFromDataTransfer(). */}
        <span className="flex flex-wrap justify-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={uploading}
            onClick={() => filesInputRef.current?.click()}
          >
            <Upload className="mr-1.5 size-3.5" aria-hidden="true" />
            Upload files
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={uploading}
            onClick={() => folderInputRef.current?.click()}
          >
            <FolderUp className="mr-1.5 size-3.5" aria-hidden="true" />
            Upload folder
          </Button>
        </span>
        {/* The dialog either button opens shows the browser's own native chrome
            ("Open" / "Select Folder"), not an "Upload" button - no web page can
            relabel that native dialog. This line exists so that reads as
            expected, not as a bug. */}
        {!compact && (
          <span className="text-xs text-muted-foreground">
            Your browser&apos;s picker says &quot;Open&quot; or &quot;Select Folder&quot; — that&apos;s normal, just confirm your choice there.
          </span>
        )}
        <input
          ref={filesInputRef}
          type="file"
          multiple
          accept={ACCEPT}
          aria-label="Choose files to upload"
          className="sr-only"
          onChange={(e) => e.target.files && setDiscovered(filesFromFileList(e.target.files))}
          disabled={uploading}
        />
        <input
          ref={folderInputRef}
          type="file"
          // @ts-expect-error — webkitdirectory has no TS DOM typing, but every Chromium/Firefox browser honours it.
          webkitdirectory=""
          multiple
          aria-label="Choose a folder to upload"
          className="sr-only"
          onChange={(e) => e.target.files && setDiscovered(filesFromFileList(e.target.files))}
          disabled={uploading}
        />
        {!compact && <span className="text-xs text-muted-foreground">Up to 50 MB per file.</span>}
      </div>

      <div className="flex flex-col justify-center gap-4 rounded-xl border border-border bg-card p-4">
        <FieldLabel label="Type (optional — AI can work this out)">
          <SearchableSelect
            value={documentType}
            onChange={setDocumentType}
            placeholder={typeOptions.length === 0 ? 'No document types configured' : 'Leave blank to let AI decide'}
            options={typeOptions}
            disabled={uploading || typeOptions.length === 0}
            aria-label="Document type"
          />
        </FieldLabel>

        {documentType === 'other' && (
          <FieldLabel label="Describe the type">
            <Input
              value={customTypeLabel}
              onChange={(e) => setCustomTypeLabel(e.target.value)}
              placeholder="e.g. Vendor agreement"
              maxLength={64}
              disabled={uploading}
            />
          </FieldLabel>
        )}

        {!compact && (
          <p className="text-xs text-muted-foreground">
            Each file keeps its own name as its title, and gets read and classified automatically. Pick a type here only if you want to set it yourself for every file in this batch.
          </p>
        )}

        {helpVisible && <HelpPlacementSection value={help} onChange={setHelp} disabled={uploading} />}
        {helpIncomplete && <p className="text-xs text-destructive">Choose a module for the Help guide, or untick it.</p>}

        <Button type="button" onClick={() => void submit()} disabled={files.length === 0 || uploading || helpIncomplete}>
          {uploading ? (
            <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Upload className="mr-2 size-4" aria-hidden="true" />
          )}
          {uploading ? 'Uploading…' : files.length > 1 ? `Upload ${files.length} files` : 'Upload'}
        </Button>
      </div>
    </div>
  )
}
