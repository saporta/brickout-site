import BrickoutScene from './BrickoutScene.jsx';

export default function App() {
  return (
    <main className="page-shell">
      <header className="site-header">
        <a className="wordmark" href="/" aria-label="Brickout home">
          BRICK<span>OUT</span>
        </a>
        <span className="header-note">A little arcade in the browser</span>
      </header>

      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <p className="eyebrow">A THREE.JS EXPERIMENT</p>
          <h1 id="hero-title">Break the ordinary.</h1>
          <p className="intro">
            A 3D playground inspired by the arcade classic. The scene is ready
            for your next big idea.
          </p>
          <a className="play-link" href="#scene">Explore the scene <span aria-hidden="true">↘</span></a>
        </div>
        <div className="scene-frame" id="scene" aria-label="Decorative 3D brickout scene">
          <BrickoutScene />
          <span className="scene-caption">01 — THE PLAYFIELD</span>
        </div>
      </section>

      <footer className="site-footer">
        <span>BUILT FOR PLAY</span>
        <span>REACT · VITE · THREE.JS</span>
      </footer>
    </main>
  );
}
