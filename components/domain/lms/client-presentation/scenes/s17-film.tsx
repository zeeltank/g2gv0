'use client'

import { useRef, useState } from 'react'

import { textOf } from '@/lib/client-presentation/deck'
import { themeVars } from '@/lib/client-presentation/palette'

import './s17.css'
import type { SceneProps } from './types'

/**
 * The 59-second film, played across the whole stage. It starts by itself (muted, as browsers require) when the scene opens, and a Replay
 * button appears when it ends. The film is a rendered video (public/client-presentation/film), motion graphics with made-up school data.
 */
export const BEATS = 0

const FILM_SRC = '/client-presentation/film/scholarclone-59s.mp4'
const POSTER = '/client-presentation/film/scholarclone-59s-poster.jpg'

/** The film player both decks use: a rendered video across the whole stage. */
export function FilmScene({ slide, reduced, src, poster }: SceneProps & { src: string; poster: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [ended, setEnded] = useState(false)
  const replay = () => {
    const v = ref.current
    if (!v) return
    v.currentTime = 0
    void v.play()
    setEnded(false)
  }
  return (
    <div className="cp-scene s17" data-theme="ink" style={themeVars('ink')}>
      <video
        ref={ref}
        className="s17-video"
        src={src}
        poster={poster}
        autoPlay={!reduced}
        muted
        playsInline
        preload="auto"
        controls={reduced}
        aria-label={textOf(slide, 'headline')}
        onEnded={() => setEnded(true)}
        onPlay={() => setEnded(false)}
      />
      <p className="cp-sr">{textOf(slide, 'headline')}. {textOf(slide, 'note')}</p>
      {ended && <button type="button" className="s17-replay" onClick={replay}>Replay</button>}
    </div>
  )
}

export default function Scene(props: SceneProps) {
  return <FilmScene {...props} src={FILM_SRC} poster={POSTER} />
}
