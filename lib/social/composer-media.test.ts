import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import { mediaSummary } from '@/components/domain/crm/social/social-platform'
import { ACCEPT_FILES, UNSUPPORTED_FILE, classifyFile, formatSize, kindWord, mediaRule, pickedAsMedia } from './composer-media'
import type { PickedMedia } from './composer-state'
import { DEFAULT_CAPABILITIES } from './content-rules'

const limits = { max_image_mb: 8, max_video_mb: 200 }
const MB = 1024 * 1024
const file = (name: string, type: string, size = 1000) => ({ name, type, size })

describe('which files a post takes', () => {
  it('accepts JPEG and PNG photos and MP4 and MOV videos', () => {
    assert.deepEqual(classifyFile(file('a.jpg', 'image/jpeg'), limits), { ok: true, kind: 'image', mime: 'image/jpeg' })
    assert.deepEqual(classifyFile(file('a.png', 'image/png'), limits), { ok: true, kind: 'image', mime: 'image/png' })
    assert.deepEqual(classifyFile(file('a.mp4', 'video/mp4'), limits), { ok: true, kind: 'video', mime: 'video/mp4' })
    assert.deepEqual(classifyFile(file('a.mov', 'video/quicktime'), limits), { ok: true, kind: 'video', mime: 'video/quicktime' })
  })

  it('reads the ending of the name when the system reports no type (common for .mov)', () => {
    assert.deepEqual(classifyFile(file('Holiday.MOV', ''), limits), { ok: true, kind: 'video', mime: 'video/quicktime' })
    assert.deepEqual(classifyFile(file('x.jpeg', 'application/octet-stream'), limits), { ok: true, kind: 'image', mime: 'image/jpeg' })
  })

  it('refuses everything else in one plain sentence', () => {
    for (const bad of [file('a.gif', 'image/gif'), file('a.webp', 'image/webp'), file('a.pdf', 'application/pdf'), file('a.webm', 'video/webm'), file('noextension', ''), file('a.exe', 'application/x-msdownload')]) {
      assert.deepEqual(classifyFile(bad, limits), { ok: false, message: UNSUPPORTED_FILE }, bad.name)
    }
    assert.equal(UNSUPPORTED_FILE, 'Choose a JPEG or PNG photo, or an MP4 or MOV video.')
  })

  it('refuses a file over the limit, saying how big it is and what is allowed', () => {
    assert.deepEqual(classifyFile(file('a.jpg', 'image/jpeg', 8 * MB), limits).ok, true)
    assert.deepEqual(classifyFile(file('a.jpg', 'image/jpeg', 8 * MB + 1), limits), { ok: false, message: 'This photo is 8.0 MB. The largest allowed is 8 MB.' })
    assert.deepEqual(classifyFile(file('a.mp4', 'video/mp4', 312 * MB), limits), { ok: false, message: 'This video is 312.0 MB. The largest allowed is 200 MB.' })
    assert.deepEqual(classifyFile(file('a.mp4', 'video/mp4', 150 * MB), limits).ok, true, 'a video may be bigger than a photo may')
    assert.equal(classifyFile(file('a.jpg', 'image/jpeg', 0), limits).ok, false)
  })

  it('names what it accepts for the file box', () => {
    assert.match(ACCEPT_FILES, /image\/jpeg/)
    assert.match(ACCEPT_FILES, /video\/quicktime/)
    assert.match(ACCEPT_FILES, /\.mov/)
  })
})

describe('what each network takes, in one sentence', () => {
  it('says it the way a person reads it', () => {
    assert.equal(mediaRule('instagram_business', DEFAULT_CAPABILITIES.instagram_business), 'Instagram: a JPEG photo, or an MP4 or MOV video from 3 seconds to 15 minutes, up to 300 MB. A post needs one of them.')
    assert.equal(mediaRule('linkedin', DEFAULT_CAPABILITIES.linkedin), 'LinkedIn: a JPEG or PNG photo, or an MP4 video from 3 seconds to 30 minutes, up to 500 MB.')
    assert.equal(mediaRule('facebook_page', DEFAULT_CAPABILITIES.facebook_page), 'Facebook: a JPEG or PNG photo, or an MP4 or MOV video up to 40 minutes.')
    assert.equal(mediaRule('facebook_page', { ...DEFAULT_CAPABILITIES.facebook_page, video: false }), 'Facebook: a JPEG or PNG photo.')
  })

  it('a network that takes a video and no photo says it needs a video, and names its type', () => {
    assert.equal(mediaRule('youtube', DEFAULT_CAPABILITIES.youtube), 'YouTube needs a video (MP4).')
    assert.equal(mediaRule('youtube', { ...DEFAULT_CAPABILITIES.youtube, video_types: ['video/mp4', 'video/quicktime'] }), 'YouTube needs a video (MP4 or MOV).')
    assert.equal(mediaRule('youtube', { ...DEFAULT_CAPABILITIES.youtube, max_video_seconds: 900, max_video_mb: 300 }, 600), 'YouTube needs a video (MP4) up to 15 minutes, up to 300 MB.')
  })

  it('names a network\'s own size only when it is tighter than the organisation\'s, because then it is the one that refuses', () => {
    assert.equal(mediaRule('instagram_business', DEFAULT_CAPABILITIES.instagram_business, 200), 'Instagram: a JPEG photo, or an MP4 or MOV video from 3 seconds to 15 minutes. A post needs one of them.')
    assert.equal(mediaRule('instagram_business', DEFAULT_CAPABILITIES.instagram_business, 300), 'Instagram: a JPEG photo, or an MP4 or MOV video from 3 seconds to 15 minutes. A post needs one of them.')
    assert.equal(mediaRule('instagram_business', DEFAULT_CAPABILITIES.instagram_business, 600), 'Instagram: a JPEG photo, or an MP4 or MOV video from 3 seconds to 15 minutes, up to 300 MB. A post needs one of them.')
    assert.equal(mediaRule('linkedin', DEFAULT_CAPABILITIES.linkedin, 200), 'LinkedIn: a JPEG or PNG photo, or an MP4 video from 3 seconds to 30 minutes.')
  })
})

describe('describing a file', () => {
  it('sizes in plain units', () => {
    assert.equal(formatSize(512), '1 KB')
    assert.equal(formatSize(640 * 1024), '640 KB')
    assert.equal(formatSize(18.4 * MB), '18.4 MB')
    assert.equal(kindWord('image'), 'Photo')
    assert.equal(kindWord('video'), 'Video')
  })

  it('a picked video reads like a saved one ("Video · 0:42 · 1920×1080 · 18.4 MB")', () => {
    const picked: PickedMedia = {
      file: new File([new Uint8Array(Math.round(18.4 * MB))], 'clip.mp4', { type: 'video/mp4' }), kind: 'video', mime: 'video/mp4', previewUrl: 'blob:z', width: 1920, height: 1080, durationMs: 42_000, reading: 'ready',
    }
    assert.equal(mediaSummary(pickedAsMedia(picked)), 'Video · 0:42 · 1920×1080 · 18.4 MB')
  })
})
