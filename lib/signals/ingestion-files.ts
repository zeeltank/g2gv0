/**
 * Supported document, spreadsheet, presentation, web, data and email extensions
 * accepted by the Ingestion Engine upload UI (kept in sync with backend DocumentExtractor).
 */
export const INGESTION_FILE_EXTENSIONS = [
  'pdf',
  'docx',
  'xlsx',
  'xls',
  'pptx',
  'csv',
  'tsv',
  'txt',
  'md',
  'markdown',
  'odt',
  'ods',
  'odp',
  'rtf',
  'html',
  'htm',
  'xml',
  'json',
  'yaml',
  'yml',
  'eml',
  'log',
] as const

export const INGESTION_FILE_ACCEPT = INGESTION_FILE_EXTENSIONS.map((ext) => `.${ext}`).join(',')

export const INGESTION_MAX_FILE_MB = 20
export const INGESTION_MAX_FILE_BYTES = INGESTION_MAX_FILE_MB * 1024 * 1024

export const INGESTION_SUPPORTED_SUMMARY =
  'PDF, DOCX, XLSX, XLS, PPTX, CSV, TSV, TXT, MD, ODT, ODS, ODP, RTF, HTML, XML, JSON, YAML, EML'

export function validateIngestionFile(file: Pick<File, 'name' | 'size'>): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (!(INGESTION_FILE_EXTENSIONS as readonly string[]).includes(ext)) {
    return `Unsupported file type. Supported formats: ${INGESTION_SUPPORTED_SUMMARY}.`
  }
  if (file.size > INGESTION_MAX_FILE_BYTES) {
    return `That file is larger than ${INGESTION_MAX_FILE_MB}MB.`
  }
  return null
}
