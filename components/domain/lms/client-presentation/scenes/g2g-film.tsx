'use client'

import { FilmScene } from './s17-film'
import type { SceneProps } from './types'

/** Slide 10 of the G2G deck (played sixth): the 59-second film, silent with captions, made in film-studio (g2g.html). One press of Next leaves the slide. */
export const BEATS = 0

const FILM_SRC = '/client-presentation/film/g2g-59s.mp4'
const POSTER = '/client-presentation/film/g2g-59s-poster.jpg'

export default function G2GFilm(props: SceneProps) {
  return <FilmScene {...props} src={FILM_SRC} poster={POSTER} />
}
