/**
 * What is different about a post that goes to YouTube, in one place. A YouTube video has a TITLE (the first words of its chip and of its row), a "made for kids" answer, and a
 * "View on YouTube" link instead of "View post". Pure. A post that does not go to YouTube has no title and none of this appears.
 */
import { excerpt } from '@/components/domain/crm/social/social-platform'
import type { SocialPlatform, SocialPost } from '@/services/social'

/** Said once, on the YouTube part of the drawer. */
export const YOUTUBE_PUBLIC_NOTE = 'The video is uploaded as public. Check it on YouTube afterwards: your channel’s own settings can keep it private.'

type Titled = Pick<SocialPost, 'title' | 'message'>

/** The title of a post that has one (YouTube), trimmed; null for every other post. Tolerates a server that does not send the field yet. */
export function postTitle(post: Pick<SocialPost, 'title'>): string | null {
  const title = typeof post.title === 'string' ? post.title.trim() : ''
  return title === '' ? null : title
}

/** The first words of a post in a chip, a row or a tray: its title when it has one, else its words. */
export function postHeadline(post: Titled, length = 160): string {
  const title = postTitle(post)
  return title ? excerpt(title, length) : excerpt(post.message, length)
}

/** What follows the title in a row: the first words of the description. Nothing when the post has no title (its words are already the headline). */
export function postUnderHeadline(post: Titled, length = 160): string {
  return postTitle(post) ? excerpt(post.message, length) : ''
}

/** True when one of the post's accounts is a YouTube channel (the title and the kids answer matter then). */
export function goesToYouTube(post: Pick<SocialPost, 'targets' | 'title'>): boolean {
  return post.targets.some((target) => target.platform === 'youtube')
}

/** "Made for kids: Yes" or "Made for kids: No", for a post that goes to YouTube; null for any other post. */
export function madeForKidsLine(post: Pick<SocialPost, 'targets' | 'made_for_kids'>): string | null {
  // The answer is a boolean, but an older answer may carry 0 / 1 or "0" / "1": Number() reads all of them the same way (and anything else as No).
  const kids = Boolean(Number(post.made_for_kids))
  return post.targets.some((target) => target.platform === 'youtube') ? `Made for kids: ${kids ? 'Yes' : 'No'}` : null
}

/** The words of the link to a live post: "View on YouTube" for a video, "View post" for the others. */
export function viewLinkLabel(platform: SocialPlatform): string {
  return platform === 'youtube' ? 'View on YouTube' : 'View post'
}
