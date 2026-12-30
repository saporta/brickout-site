import { useState } from 'react';

// The film block between LOG 01 and LOG 02: a still with a play mark.
// When the film is ready, save it as public/video/film.mp4 and set FILM_VIDEO
// to `${import.meta.env.BASE_URL}video/film.mp4`: the mark becomes a button
// that plays it in place. Until then the block is a still image.
const FILM_VIDEO = null;

const PlayMark = () => (
  <svg className="film-play" viewBox="0 0 279.75 323.03" aria-hidden="true">
    <path d="M279.75 161.51L0 323.03V0Z" />
  </svg>
);

export default function FilmPlayer() {
  const [playing, setPlaying] = useState(false);
  const still = (
    <img
      src={`${import.meta.env.BASE_URL}images/sprint.jpg`}
      alt="Side profile of a man in motion wearing SPRINT glasses, lit cyan in the dark"
    />
  );

  if (playing) {
    return (
      <div className="film">
        <video src={FILM_VIDEO} controls autoPlay playsInline onEnded={() => setPlaying(false)} />
      </div>
    );
  }
  if (!FILM_VIDEO) return <div className="film">{still}<PlayMark /></div>;
  return (
    <button type="button" className="film" aria-label="Play the film" onClick={() => setPlaying(true)}>
      {still}
      <PlayMark />
    </button>
  );
}
