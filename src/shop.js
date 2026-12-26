// FAST FORWARD: COMING SOON turns to liquid chrome and is sucked off to the
// left. The animation is a Blender (Cycles) render made with the logo's
// chrome and lights. Browsers disagree on transparent video, so the file is a
// plain MP4 with the picture on top and its alpha mask below; a small WebGL
// shader joins the two onto a transparent canvas.

import bootShop from './shopBoot.js';

const VIDEO_URL = `${import.meta.env.BASE_URL}video/coming_soon_liquid.mp4`;
const BUTTON_DELAY = 1000; // ms before FAST FORWARD appears
const HOLD = 1000; // ms on the still chrome title (the crossfade) before it moves

const VERTEX = `
  attribute vec2 p;
  varying vec2 uv;
  void main() { uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;
const FRAGMENT = `
  precision mediump float;
  uniform sampler2D frame;
  varying vec2 uv;
  void main() {
    vec3 color = texture2D(frame, vec2(uv.x, 0.5 + uv.y * 0.5)).rgb; // already multiplied by alpha
    float alpha = texture2D(frame, vec2(uv.x, min(uv.y * 0.5, 0.499))).r;
    alpha = clamp((alpha - 0.02) / 0.96, 0.0, 1.0); // clean up compression noise
    alpha *= smoothstep(0.0, 0.06, uv.x); // soft end for very wide screens
    gl_FragColor = vec4(min(color, vec3(alpha)), alpha);
  }`;

const button = document.querySelector('.shop-forward');
const title = document.querySelector('.shop-title');
const root = document.documentElement;

const video = document.createElement('video');
video.muted = true;
video.playsInline = true;
video.preload = 'auto';
video.src = VIDEO_URL;

function createPlayer() {
  const canvas = document.createElement('canvas');
  canvas.className = 'shop-liquid';
  // Drawn at its size on screen, with mipmaps, so it shrinks smoothly on phones.
  const em = parseFloat(getComputedStyle(title).fontSize);
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.min(Math.round(9.6 * em * ratio), video.videoWidth);
  canvas.height = Math.round((canvas.width * 2.8) / 9.6);
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true });
  if (!gl) return null;
  const program = gl.createProgram();
  [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]].forEach(([type, source]) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  });
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(p);
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  const draw = () => {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  return { canvas, draw };
}

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const videoReady = () => new Promise((resolve, reject) => {
  if (video.readyState >= 3) { resolve(); return; }
  video.addEventListener('canplay', resolve, { once: true });
  video.addEventListener('error', reject, { once: true });
  video.load();
});

// The shop is built while the visitor is still on COMING SOON, so the glasses
// are loaded by the time it fades in.
// The landing page's chrome layer: the liquid mouse trail over the whole shop,
// and the BRICKOUT logo at the top once the product page is there.
Promise.all([import('react'), import('react-dom/client'), import('./ChromeLogo.jsx')])
  .then(([React, { createRoot }, { default: ChromeLogo }]) => {
    createRoot(document.querySelector('.shop-trail'))
      .render(React.createElement(ChromeLogo, { anchor: '.product-home' }));
  });

const product = document.querySelector('.shop-product');
let mounted = null;
function mountProduct() {
  mounted ??= Promise.all([import('react'), import('react-dom/client'), import('./ShopProduct.jsx')])
    .then(([React, { createRoot }, { default: ShopProduct }]) => {
      createRoot(product).render(React.createElement(ShopProduct));
    });
  return mounted;
}
async function showProduct() {
  await mountProduct();
  bootShop(product); // sets the first stage before anything is visible
  document.querySelector('.shop').hidden = true;
  product.hidden = false;
  window.dispatchEvent(new Event('shop-product-on')); // the chrome logo takes its place (ChromeLogo)
}

async function fastForward() {
  root.classList.add('is-forwarding'); // everything but the title, gone at once
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let player = null;
  if (!reduceMotion) {
    try { await videoReady(); player = createPlayer(); } catch { /* fall through */ }
  }
  if (!player) { // no animation: the title fades out, the shop fades in
    root.classList.add('is-chrome');
    await wait(HOLD);
    showProduct();
    return;
  }

  title.append(player.canvas);
  player.draw();
  player.canvas.getBoundingClientRect(); // start the crossfade from 0
  root.classList.add('is-chrome');
  await wait(HOLD);

  const tick = () => {
    player.draw();
    if (video.ended) { player.canvas.remove(); showProduct(); }
    else requestAnimationFrame(tick);
  };
  try { await video.play(); tick(); } catch { showProduct(); }
}

setTimeout(() => { button.hidden = false; mountProduct(); }, BUTTON_DELAY);
button.addEventListener('click', fastForward, { once: true });
