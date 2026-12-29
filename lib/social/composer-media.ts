/**
 * The file of a post (one photo or one video): which files are accepted, what is said when one is not, and how a picked file is described. Pure; the part that asks the browser for a
 * video's length is `components/domain/crm/social/social-media-probe.ts`.
 */
import type { SocialCapabilities, SocialLimits, SocialMedia, SocialMediaKind, SocialPlatform } from '@/services/social'
import type { PickedMedia } from './composer-state'
import { PLATFORM_NAME, durationText } from './content-rules'

/** The `accept` text of the file box: what the server takes (`jpg,jpeg,png` and `mp4,mov`). */
export const ACCEPT_FILES = 'image/jpeg,image/png,video/mp4,video/quicktime,.jpg,.jpeg,.png,.mp4,.mov'

const BY_EXTENSION: Record<string, { kind: SocialMediaKind; mime: string }> = {
  jpg: { kind: 'image', mime: 'image/jpeg' },
  jpeg: { kind: 'image', mime: 'image/jpeg' },
  png: { kind: 'image', mime: 'image/png' },
  mp4: { kind: 'video', mime: 'video/mp4' },
  mov: { kind: 'video', mime: 'video/quicktime' },
}

const BY_MIME: Record<string, SocialMediaKind> = { 'image/jpeg': 'image', 'image/png': 'image', 'video/mp4': 'video', 'video/quicktime': 'video' }

export type FileVerdict = { ok: true; kind: SocialMediaKind; mime: string } | { ok: false; message: string }

export const UNSUPPORTED_FILE = 'Choose a JPEG or PNG photo, or an MP4 or MOV video.'

const MB = 1024 * 1024

/** "12.4 MB", or "640 KB" under a megabyte. */
export function formatSize(bytes: number): string {
  return bytes >= MB ? `${(bytes / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** The type of a file: what the browser says, else what its name ends with (some systems report no type for a .mov). */
function identify(file: Pick<File, 'name' | 'type'>): { kind: SocialMediaKind; mime: string } | null {
  const mime = file.type.toLowerCase()
  if (BY_MIME[mime]) return { kind: BY_MIME[mime], mime }
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  return mime === '' || mime === 'application/octet-stream' ? BY_EXTENSION[extension] ?? null : null
}

/** Is this file one the post can carry, and small enough. The networks' own rules (Instagram wants a JPEG, a video's length) are judged separately, by the checks. */
export function classifyFile(file: Pick<File, 'name' | 'type' | 'size'>, limits: Pick<SocialLimits, 'max_image_mb' | 'max_video_mb'>): FileVerdict {
  const found = identify(file)
  if (!found) return { ok: false, message: UNSUPPORTED_FILE }
  if (file.size <= 0) return { ok: false, message: 'This file is empty. Choose another one.' }
  const limit = found.kind === 'image' ? limits.max_image_mb : limits.max_video_mb
  if (limit > 0 && file.size > limit * MB) {
    return { ok: false, message: `This ${found.kind === 'image' ? 'photo' : 'video'} is ${formatSize(file.size)}. The largest allowed is ${limit} MB.` }
  }
  return { ok: true, ...found }
}

/** A picked file in the shape the shared `mediaSummary()` describes ("Video · 0:42 · 1920×1080 · 18.4 MB"). */
export function pickedAsMedia(picked: PickedMedia): SocialMedia {
  return { kind: picked.kind, url: picked.previewUrl, mime: picked.mime, size: picked.file.size, width: picked.width, height: picked.height, duration_ms: picked.durationMs }
}

/** What a person can tell from the file at a glance: "Photo" or "Video" and its name. */
export function kindWord(kind: SocialMediaKind): string {
  return kind === 'image' ? 'Photo' : 'Video'
}

/**
 * What one network takes, as a sentence the person reads before choosing a file: "Instagram: a JPEG photo, or an MP4 or MOV video from 3 seconds to 15 minutes. A post needs one of
 * them." A size is added only when the network's own limit is tighter than the organisation's (`orgMaxVideoMb`), because then it is the one that will refuse the file.
 */
export function mediaRule(platform: SocialPlatform, caps: SocialCapabilities, orgMaxVideoMb?: number): string {
  const photo = caps.image_types.includes('image/png') ? 'a JPEG or PNG photo' : 'a JPEG photo'
  const mp4Only = caps.video_types.length === 1 && caps.video_types[0] === 'video/mp4'
  const min = caps.min_video_seconds
  const max = caps.max_video_seconds
  const length = min !== null && max !== null ? ` from ${durationText(min)} to ${durationText(max)}` : max !== null ? ` up to ${durationText(max)}` : ''
  const own = caps.max_video_mb ?? null
  const size = own !== null && (orgMaxVideoMb === undefined || own < orgMaxVideoMb) ? `, up to ${own} MB` : ''
  // a network that takes a video and no picture (YouTube): "YouTube needs a video (MP4)."
  if (caps.video && !caps.image) return `${PLATFORM_NAME[platform]} needs a video (${mp4Only ? 'MP4' : 'MP4 or MOV'})${length}${size}.`
  const video = caps.video ? `${mp4Only ? 'an MP4 video' : 'an MP4 or MOV video'}${length}${size}` : ''
  return `${PLATFORM_NAME[platform]}: ${photo}${video ? `, or ${video}` : ''}.${caps.text ? '' : ' A post needs one of them.'}`
}
