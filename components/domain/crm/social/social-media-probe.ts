import type { SocialMediaKind } from '@/services/social'

export interface ProbeResult {
  ok: boolean
  width: number | null
  height: number | null
  /** A video's length in milliseconds. */
  durationMs: number | null
}

const UNREADABLE: ProbeResult = { ok: false, width: null, height: null, durationMs: null }

function readImage(url: string): Promise<ProbeResult> {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => resolve({ ok: true, width: image.naturalWidth || null, height: image.naturalHeight || null, durationMs: null })
    image.onerror = () => resolve(UNREADABLE)
    image.src = url
  })
}

/** A video's length and size come from its first bytes: the browser reads only the header (`preload="metadata"`), not the whole file. Gives up after `timeoutMs` (a codec the browser cannot play never answers). */
function readVideo(url: string, timeoutMs: number): Promise<ProbeResult> {
  return new Promise((resolve) => {
    const video = document.createElement('video')
    let finished = false
    const finish = (result: ProbeResult) => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      video.removeAttribute('src')
      video.load()
      resolve(result)
    }
    const timer = setTimeout(() => finish(UNREADABLE), timeoutMs)
    video.preload = 'metadata'
    video.muted = true
    video.onloadedmetadata = () => {
      const seconds = video.duration
      finish(Number.isFinite(seconds) && seconds > 0
        ? { ok: true, width: video.videoWidth || null, height: video.videoHeight || null, durationMs: Math.round(seconds * 1000) }
        : UNREADABLE)
    }
    video.onerror = () => finish(UNREADABLE)
    video.src = url
  })
}

/**
 * Asks the browser about a chosen file (its size, and for a video its length) so the networks' rules can be checked before anything is sent. Kept as an object so a test can replace
 * `read`: jsdom has no media and never answers.
 */
export const mediaProbe = {
  read(kind: SocialMediaKind, url: string, timeoutMs = 12_000): Promise<ProbeResult> {
    return kind === 'image' ? readImage(url) : readVideo(url, timeoutMs)
  },
}
