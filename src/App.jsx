import { useEffect, useRef, useState } from 'react';
import ChromeLogo from './ChromeLogo.jsx';
import GlassesModel from './GlassesModel.jsx';
import useWallOfText from './useWallOfText.js';
import useFlowText from './useFlowText.js';

// Drop the hero video at public/video/hero.mp4 (and optionally hero.webm).
const HERO_VIDEO = `${import.meta.env.BASE_URL}video/hero.mp4`;

// Fast but smooth scroll (the browser's own smooth scroll is slow and
// varies by browser). Eases in and out over SCROLL_MS.
const SCROLL_MS = 450;
function fastScrollTo(element) {
  const start = window.scrollY;
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  const end = Math.min(element.getBoundingClientRect().top + start, maxScroll);
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    window.scrollTo(0, end);
    return;
  }
  const t0 = performance.now();
  const step = (now) => {
    const t = Math.min((now - t0) / SCROLL_MS, 1);
    const eased = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2; // ease-in-out cubic
    window.scrollTo(0, start + (end - start) * eased);
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export default function App() {
  const [videoReady, setVideoReady] = useState(false);
  const splitRef = useRef(null);
  const silhouetteRef = useRef(null); // glasses outline, for the text wrap
  useWallOfText(splitRef);
  useFlowText(splitRef, silhouetteRef);

  // The shop button is drawn dark over the off-white logs, light elsewhere.
  useEffect(() => {
    const root = document.documentElement;
    const check = () => {
      const r = splitRef.current?.getBoundingClientRect();
      const y = 34; // the button's vertical middle
      root.toggleAttribute('data-shop-on-light', !!r && r.top <= y && r.bottom > y);
    };
    check();
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    return () => {
      window.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
      root.removeAttribute('data-shop-on-light');
    };
  }, []);

  return (
    <>
      {/* The chrome logo shrinks to the top on scroll (see ChromeLogo); this is the click target over it */}
      <header className="site-header">
        <a
          className="site-header-home"
          href="#top"
          aria-label="BRICKOUT, back to top"
          onClick={(e) => {
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
        <a className="shop-button" href={`${import.meta.env.BASE_URL}shop/`}>
          SHOP BRICKOUT
        </a>
      </header>
      <ChromeLogo />

      <main id="top">
        <section className="hero" aria-label="Brickout">
          <video
            className={`hero-video${videoReady ? ' is-ready' : ''}`}
            src={HERO_VIDEO}
            autoPlay
            muted
            loop
            playsInline
            onCanPlay={() => setVideoReady(true)}
            onError={() => setVideoReady(false)}
          />
          <div className="hero-shade" />
          <h1 className="visually-hidden">Brickout</h1>
          <button
            type="button"
            className="hero-scroll"
            aria-label="Scroll to the logs"
            onClick={() => fastScrollTo(splitRef.current)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 9l7 7 7-7" />
            </svg>
          </button>
        </section>

        {/* Layout from landing-scheme.indd: 60 / 40 grid */}
        <section className="split" ref={splitRef}>
          <GlassesModel className="split-model" silhouetteRef={silhouetteRef} align="right" />
          <article className="split-col split-col--main log log--01">
            <h2 className="log-title log-title--large">LOG 01 // NEW FUTURE</h2>
            <div className="log-01-body">
              <p>
                Every generation builds equipment for the body it has. This one is built for the
                body that&rsquo;s coming next. The frame is shaped to hold its position under
                motion. It&rsquo;s calibrated, not decorated, and it&rsquo;s designed to disappear
                on the face until it becomes part of the silhouette.
              </p>
              <p>
                The lenses act as a filter between the wearer and the glare of an overexposed
                world: they sharpen what matters and mute what doesn&rsquo;t. They don&rsquo;t come
                off between one state and the next, because the people wearing them don&rsquo;t
                recognize a gap between states. What looks like an accessory is closer to an
                interface, a thin layer of chrome between a person and the speed they live at,{' '}
                <strong className="accent">never stopping.</strong>
              </p>
            </div>
          </article>

          <div className="split-col split-col--side">
            <article className="log log--02">
              <h3 className="log-title">LOG 02 // BRICKOUT</h3>
              <p>
                A new kind of human is showing up. They don&rsquo;t rest between chapters or ask
                permission to move from one world to another. They carry momentum the way others
                carry keys. They&rsquo;re impossible to classify and hard to forget, and wherever
                they pass, they leave something behind: a trace, an imprint, a shift in the air.
                They don&rsquo;t follow trends, they set the frequency, and the rest of the world
                slowly tunes in. They treat limits as outdated firmware, fine for the previous
                model and irrelevant to this one. <strong className="accent">BRICKOUT</strong> exists to equip them. It doesn&rsquo;t
                tell them who to be. It recognizes them. Function to fashion was never really a
                design direction. It describes them, a species that evolved past the line between
                performance and presence and never looked back. No uniform, no rulebook, no off
                switch, just a shared signal running quietly beneath the surface.
              </p>
            </article>

            <article className="log log--03">
              <img className="log-03-photo" src={`${import.meta.env.BASE_URL}images/sprint.jpg`} alt="Side profile of a man in motion wearing SPRINT glasses, lit cyan in the dark" />
              <h3 className="log-title">LOG 03 // SPRINT</h3>
              <p>
                <strong className="accent">SPRINT</strong> is the first artifact made for them: <span className="nobreak">low-drag</span> wraparound geometry tuned for
                velocity, a finish that moves between liquid chrome and seafoam, high UV
                protection, genderless by design. Known side effect: forward motion becomes
                permanent.
              </p>
              <img className="log-03-icon" src={`${import.meta.env.BASE_URL}images/glasses_icon.svg`} alt="" />
            </article>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <img className="footer-wordmark" src={`${import.meta.env.BASE_URL}images/brickout_wordmark.svg`} alt="BRICKOUT" />
        <p className="footer-line">
          &copy; 2026 BRICKOUT Co. &middot; Find us on{' '}
          {/* Replace with the real Instagram URL */}
          <a href="https://www.instagram.com/_brickout/" target="_blank" rel="noreferrer">Instagram</a>
        </p>
      </footer>
    </>
  );
}
