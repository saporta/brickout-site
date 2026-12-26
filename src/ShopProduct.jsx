import { useEffect, useRef } from 'react';
import GlassesModel from './GlassesModel.jsx';

// The shop itself (Figma frame "shop"), revealed by shop.js once the COMING
// SOON liquid is gone. Figures come from the glasses' build notes.
const IMAGES = `${import.meta.env.BASE_URL}images/`;
// Reel order, top to bottom (all 2:3)
const PHOTOS = [
  ['sprint_shop.jpg', 'A man lying in green undergrowth, wearing silver SPRINT sunglasses'],
  ['sprint_reel_1.jpg', 'A man seen from behind in a black puffer jacket, smoking, wearing SPRINT sunglasses'],
  ['sprint_reel_2.jpg', 'Portrait against dark ivy, wearing silver SPRINT sunglasses'],
  ['sprint_reel_3.jpg', 'Close profile against ivy, the BRICKOUT logo on the temple of the sunglasses'],
  ['sprint_reel_4.jpg', 'Blurred profile in green light, the sunglasses leaving a trail'],
];
const STEP = Math.PI / 6; // one tap on an arrow
const HOLD_SPEED = 1.8; // rad/s while an arrow is held
const HOLD_DELAY = 250; // ms before a press counts as holding

const SPECS = [
  ['FRAME_WIDTH', '153 MM'],
  ['TEMPLE_SPAN', '140.6 MM'],
  ['LENS_WRAP', '20° AT EDGE'],
  ['CORNER_FACET', '50° / 12 MM'],
  ['RIM_MIN', '3.5 MM'],
  ['WALL', '5 MM >> 4 MM'],
  ['LENS', '1 MM / LASER-CUT'],
  ['FILTER', 'UV400'],
  ['NOSE_PAD', 'BUILT-IN / 15°'],
  ['SHELL', '3D-PRINTED'],
];

function RotateButton({ dir, turn }) {
  const stop = useRef(null);
  const release = () => { if (stop.current) stop.current(); stop.current = null; };
  useEffect(() => release, []);
  const press = (e) => {
    if (e.button !== 0) return;
    release();
    e.currentTarget.setPointerCapture(e.pointerId);
    turn(dir * STEP);
    const t0 = performance.now();
    let last = t0;
    let id;
    const tick = (now) => {
      if (now - t0 > HOLD_DELAY) turn((dir * HOLD_SPEED * Math.min(now - last, 50)) / 1000);
      last = now;
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    stop.current = () => cancelAnimationFrame(id);
  };
  return (
    <button
      type="button"
      className={`product-arrow product-arrow--${dir < 0 ? 'left' : 'right'}`}
      aria-label={`Rotate the glasses ${dir < 0 ? 'left' : 'right'}`}
      onPointerDown={press}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onClick={(e) => { if (e.detail === 0) turn(dir * STEP); /* keyboard */ }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={dir < 0 ? 'M15 4 7 12l8 8' : 'm9 4 8 8-8 8'} fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    </button>
  );
}

export default function ShopProduct() {
  const angle = useRef(-0.55); // where the glasses should face; the model eases to it
  const turn = (d) => { angle.current += d; };

  useEffect(() => {
    const onKey = (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowLeft') turn(-STEP);
      if (e.key === 'ArrowRight') turn(STEP);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      <div className="product-shade" aria-hidden="true" />
      <a className="product-home" href={import.meta.env.BASE_URL} aria-label="BRICKOUT, back to the main page" />
      <div className="product">
        <header className="product-head">
          <p className="product-kicker">ARTIFACT 01</p>
          <h1 className="product-name">SPRINT</h1>
        </header>
        <div className="product-viewer">
          <GlassesModel className="product-model" angleRef={angle} />
          <RotateButton dir={-1} turn={turn} />
          <RotateButton dir={1} turn={turn} />
        </div>
        <div className="product-info">
          <p>
            // ARTIFACT_01 :: WRAPAROUND EYEWEAR UNIT. Built to hold position under motion.
            {' '}Faceted corners fold the frame around the head, pads are part of the shell,
            {' '}lenses cut glare and keep signal. Genderless by design. One operator per unit.
          </p>
          <dl>
            {SPECS.map(([key, value]) => (
              <div key={key}><dt>// {key}</dt><dd>{value}</dd></div>
            ))}
          </dl>
          <p>&gt;&gt; STATUS :: FORWARD MOTION ENGAGED //</p>
        </div>
      </div>
      <div className="product-reel">
        <div className="product-screen">
          <div className="product-reel-strip">
            {[...PHOTOS, ...PHOTOS].map(([file, alt], i) => (
              <img key={i} src={IMAGES + file} alt={i < PHOTOS.length ? alt : ''} width="1200" height="1800" />
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
