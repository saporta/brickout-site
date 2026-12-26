import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

// Liquid chrome logo, exported from glasses/liquid_chrome_logo.blend
// (decimated copy, Cycles ambient occlusion baked into the vertex colours).
//
// Rendering, in order:
//  1. A small "studio" scene (the .blend's strip lights / rims / softboxes,
//     as soft-edged emissive panels, plus a MAIN softbox that follows the
//     mouse) is rendered into an HDR cube map: that is what the chrome reflects.
//  2. The logo is rendered in linear HDR with 4x MSAA on a transparent
//     background (the hero video shows through).
//  3. AgX tone mapping (like the .blend's AgX), then a little film grain.

const LOGO_URL = `${import.meta.env.BASE_URL}models/brickout_logo.glb`;

// Blender (x, y, z) -> three (x, z, -y)
const b2t = (x, y, z) => new THREE.Vector3(x, z, -y);

// Fixed lights from the .blend: position (Blender coords), size, brightness
const STUDIO_LIGHTS = [
  { name: 'Key strip', pos: [-3, -4.5, 3.2], size: [7, 0.35], power: 4 },
  { name: 'Low strip', pos: [2, -4, -2.2], size: [6, 0.3], power: 2 },
  { name: 'Rim left', pos: [-5.5, 2.5, 1.5], size: [0.4, 4], power: 4 },
  { name: 'Rim right', pos: [5.5, 2.5, 1], size: [0.4, 4], power: 4 },
  { name: 'Side softbox', pos: [6, -2, 1], size: [2, 3], power: 2 },
  { name: 'Top strip', pos: [0.5, -1.5, 5], size: [8, 0.25], power: 3 },
  { name: 'Softbox lower', pos: [0, -26, -7.5], size: [44, 10], power: 0.6 },
];

// Main light: follows the mouse. Distance in front of the logo and how far
// it can travel sideways / up-down (three units).
const MAIN = { distance: 8, rangeX: 14, rangeY: 9, size: [7, 4], power: 24 };

// Look
const CHROME = {
  color: 0.82, // chromium reflects ~60-70% of light, not 100%
  roughness: 0.045,
};
const EXPOSURE = 1.15;
const GRAIN = 0.03;
const REFLECTION_RES = 512;

// How much of the viewport width the logo fills.
const LOGO_WIDTH_DESKTOP = 0.62;
const LOGO_WIDTH_MOBILE = 0.88;

// Scroll-to-header: over the first DOCK.distance × viewport height of scroll the
// logo shrinks from hero size to DOCK.width px and rises to the top.
// Keep header / headerMobile in sync with --header-h in style.css.
const DOCK = {
  distance: 0.75,
  width: 150,
  widthMobile: 112,
  header: 64,
  headerMobile: 56,
  // where the docked logo's middle sits, px from the top: level with the
  // middle of the SHOP BRICKOUT button
  center: 37,
  centerMobile: 28,
};

// Soft-edged softbox: bright, flat middle with a smooth falloff to the edges,
// like a diffusion panel, instead of a hard white rectangle.
function makeSoftboxTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const edge = (t) => {
    const d = Math.min(t, 1 - t) / 0.22; // falloff width = 22% each side
    const s = Math.min(Math.max(d, 0), 1);
    return s * s * (3 - 2 * s);
  };
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      const hotspot = 1 + 0.15 * Math.exp(-((u - 0.5) ** 2 + (v - 0.5) ** 2) * 8);
      const value = Math.min(255, edge(u) * edge(v) * hotspot * 220);
      const i = (y * size + x) * 4;
      img.data[i] = value;
      img.data[i + 1] = value;
      img.data[i + 2] = value;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
}

function makePanel([w, h], power, map) {
  return new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1, 1, 1).multiplyScalar(power),
      map,
      side: THREE.DoubleSide,
    }),
  );
}

function buildStudio(softbox) {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color(0x000000);

  STUDIO_LIGHTS.forEach(({ pos, size, power }) => {
    const panel = makePanel(size, power, softbox);
    panel.position.copy(b2t(...pos));
    panel.lookAt(0, 0, 0);
    studio.add(panel);
  });

  // World "Chrome Studio": a soft bright line just above the horizon.
  const horizon = new THREE.Mesh(
    new THREE.CylinderGeometry(40, 40, 2, 64, 1, true),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.5, 0.5, 0.5),
      map: softbox,
      side: THREE.BackSide,
    }),
  );
  horizon.position.y = 6;
  studio.add(horizon);

  const main = makePanel(MAIN.size, MAIN.power, softbox);
  studio.add(main);

  return { studio, main };
}

const GrainShader = {
  uniforms: {
    tDiffuse: { value: null },
    amount: { value: GRAIN },
    seed: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float amount;
    uniform float seed;
    varying vec2 vUv;
    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233)) + seed) * 43758.5453);
    }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float n = hash(gl_FragCoord.xy) - 0.5;
      c.rgb += n * amount * c.a; // grain only on the logo, not over the video
      gl_FragColor = c;
    }`,
};

// Liquid-chrome mouse trail: screen-space metaballs. Points dropped along
// the mouse path merge into one liquid blob; it reflects the same studio
// (cube map) as the logo, so it is the same chrome under the same light.
// Each droplet shrinks as it ages, so the trail thins, beads up and vanishes.
const TRAIL = {
  max: 128, // droplets alive at once
  spacing: 6, // px between droplets along the path
  radius: 6, // px, a fresh droplet
  merge: 8, // px over which droplets melt together
  life: 0.5, // seconds until a droplet is gone
  drift: 0.12, // share of the mouse speed a droplet keeps, then slows
  bulge: 1.4, // how rounded / domed the liquid looks
  logoPull: 1.6, // how strongly the liquid is drawn into the logo's strokes
  logoReach: 2.5, // mip level of the blurred logo mask: higher = bridges from farther away
};

const trailVertex = /* glsl */ `
  void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const trailFragment = /* glsl */ `
  #define MAX ${TRAIL.max}
  uniform vec4 uPoints[MAX]; // x, y (device px, bottom-left), radius px, unused
  uniform int uCount;
  uniform samplerCube uEnv;
  uniform float uTint;
  uniform float uBulge;
  uniform float uMerge; // px over which droplets melt into each other
  uniform vec3 uLightDir;
  uniform sampler2D uLogo; // logo silhouette (mipmapped: higher levels = blurred)
  uniform vec2 uRes; // drawing buffer size, device px
  uniform float uPull;
  uniform float uReach;
  void main() {
    vec2 p = gl_FragCoord.xy;
    // Smooth union of the droplet circles (exponential smooth-min of their
    // distance fields): keeps each droplet's true size but melts neighbours
    // into one liquid stroke.
    float sum = 0.0;
    float rSum = 0.0;
    for (int i = 0; i < MAX; i++) {
      if (i >= uCount) break;
      float r = uPoints[i].z;
      if (r < 0.5) continue;
      float sd = length(p - uPoints[i].xy) - r;
      float w = exp(-sd / uMerge);
      sum += w;
      rSum += w * r;
    }
    // Melt into the logo: near a stroke the liquid's field gets a boost from
    // the blurred logo silhouette, so trail and letters bridge together.
    // Only near the trail (no liquid halo around the logo on its own).
    vec2 uv = gl_FragCoord.xy / uRes;
    float logoNear = textureLod(uLogo, uv, uReach).r;
    float logoHere = textureLod(uLogo, uv, 0.0).r;
    sum += uPull * logoNear * smoothstep(0.05, 0.5, sum);
    if (sum < 1e-6) discard;
    float sd = -log(sum) * uMerge; // < 0 inside the liquid
    float aa = fwidth(sd);
    float alpha = 1.0 - smoothstep(-aa, aa, sd);
    alpha *= 1.0 - logoHere; // inside a stroke the logo's own chrome shows: it flows in
    if (alpha <= 0.0) discard;

    // A rounded (domed) cross-section: flat on top, steep at the rim.
    float r = rSum / sum;
    float t = clamp(1.0 + sd / r, 0.0, 0.995); // 0 = middle, 1 = rim
    vec2 outward = normalize(vec2(dFdx(sd), dFdy(sd)) + 1e-6);
    float slope = t / sqrt(1.0 - t * t) * uBulge;
    vec3 n = normalize(vec3(outward * slope, 1.0));

    vec3 R = reflect(vec3(0.0, 0.0, -1.0), n);
    // The logo sees the studio through blurred (rough) reflections; the
    // trail samples it sharp, so it is scaled down to match the logo's tone.
    vec3 col = textureCube(uEnv, R).rgb * 0.3;
    // Banded studio fill, so the rims sweep through bright and dark like
    // the logo's chrome: a wide top softbox, a side strip, a low bounce.
    float top = smoothstep(0.15, 0.45, R.y) * (1.0 - smoothstep(0.75, 0.95, R.y));
    float side = exp(-pow((R.x - 0.55) * 4.0, 2.0)) * smoothstep(-0.2, 0.2, R.y + 0.3);
    float low = smoothstep(-0.2, -0.6, R.y) * 0.25;
    float horizon = exp(-pow((R.y - 0.08) * 14.0, 2.0)); // the .blend's bright line
    col += vec3(0.05 + 1.0 * top + 0.5 * side + low + 0.9 * horizon);
    col *= uTint;
    col += pow(max(dot(R, uLightDir), 0.0), 60.0) * 5.0; // crisp hit from the mouse light
    gl_FragColor = vec4(col, alpha);
  }`;

// anchor (shop page): selector of the element the logo sits in, small and
// still, once the 'shop-product-on' event says it is there. Until then only
// the mouse trail is drawn.
export default function ChromeLogo({ anchor = null }) {
  const mountRef = useRef(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return undefined;

    const currentPixelRatio = () => Math.min(window.devicePixelRatio, 2);
    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true });
    renderer.setPixelRatio(currentPixelRatio());
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = EXPOSURE;
    renderer.setClearColor(0x000000, 0);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 200);

    // 1. Studio -> HDR cube map (the chrome's reflections).
    const softbox = makeSoftboxTexture();
    const { studio, main } = buildStudio(softbox);
    const cubeTarget = new THREE.WebGLCubeRenderTarget(REFLECTION_RES, {
      type: THREE.HalfFloatType,
      generateMipmaps: false,
    });
    const cubeCamera = new THREE.CubeCamera(0.1, 100, cubeTarget);
    studio.add(cubeCamera);

    const chrome = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(CHROME.color, CHROME.color, CHROME.color * 1.01),
      metalness: 1,
      roughness: CHROME.roughness,
      envMap: cubeTarget.texture,
      vertexColors: true, // baked Cycles AO darkens the crevices
    });

    // A real light at the same spot adds a crisp specular hit on top.
    const mainLight = new THREE.PointLight(0xffffff, 120, 0, 1.6);
    scene.add(mainLight);

    const logoGroup = new THREE.Group();
    scene.add(logoGroup);
    let logoWidth = 4;
    let dirty = true; // shop: something other than the trail changed, draw a frame
    logoGroup.visible = !anchor;

    // 2-3. Post-processing chain, linear HDR with MSAA.
    const composerTarget = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    const composer = new EffectComposer(renderer, composerTarget);
    const renderPass = new RenderPass(scene, camera);
    renderPass.clearAlpha = 0;
    composer.addPass(renderPass);

    // Liquid trail, drawn in screen space over the logo (not affected by the
    // logo's scroll zoom).
    const trailScene = new THREE.Scene();
    const trailCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const trailPoints = Array.from({ length: TRAIL.max }, () => new THREE.Vector4());
    const trailMaterial = new THREE.ShaderMaterial({
      vertexShader: trailVertex,
      fragmentShader: trailFragment,
      uniforms: {
        uPoints: { value: trailPoints },
        uCount: { value: 0 },
        uEnv: { value: cubeTarget.texture },
        uTint: { value: CHROME.color },
        uBulge: { value: TRAIL.bulge },
        uMerge: { value: TRAIL.merge },
        uLogo: { value: null },
        uRes: { value: new THREE.Vector2(1, 1) },
        uPull: { value: TRAIL.logoPull },
        uReach: { value: TRAIL.logoReach },
        uLightDir: { value: new THREE.Vector3(0, 0, 1) },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    // Logo silhouette for the merge, half resolution, mipmapped for blur.
    const logoMask = new THREE.WebGLRenderTarget(1, 1, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
    });
    const maskMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
    trailMaterial.uniforms.uLogo.value = logoMask.texture;
    const renderLogoMask = () => {
      const prevTarget = renderer.getRenderTarget();
      const prevTone = renderer.toneMapping;
      scene.overrideMaterial = maskMaterial;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setRenderTarget(logoMask);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(prevTarget);
      renderer.toneMapping = prevTone;
      scene.overrideMaterial = null;
    };
    const trailQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), trailMaterial);
    trailQuad.frustumCulled = false;
    trailQuad.visible = false;
    trailScene.add(trailQuad);
    const trailPass = new RenderPass(trailScene, trailCamera);
    trailPass.clear = false;
    composer.addPass(trailPass);

    composer.addPass(new OutputPass());
    const grain = new ShaderPass(GrainShader);
    composer.addPass(grain);
    const fit = () => {
      const { clientWidth: w, clientHeight: h } = mount;
      if (!w || !h) return;
      // Re-read the pixel ratio every time (moving the window to another
      // screen or zooming changes it) so renderer and composer stay in sync.
      renderer.setPixelRatio(currentPixelRatio());
      renderer.setSize(w, h, false);
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(w, h);
      const pr = renderer.getPixelRatio();
      logoMask.setSize(Math.max(1, Math.round((w * pr) / 2)), Math.max(1, Math.round((h * pr) / 2)));
      trailMaterial.uniforms.uRes.value.set(w * pr, h * pr);
      camera.aspect = w / h;
      const share = w < 720 ? LOGO_WIDTH_MOBILE : LOGO_WIDTH_DESKTOP;
      const viewWidth = logoWidth / share;
      const halfFovV = THREE.MathUtils.degToRad(camera.fov / 2);
      const halfFovH = Math.atan(Math.tan(halfFovV) * camera.aspect);
      camera.position.set(0, 0, viewWidth / 2 / Math.tan(halfFovH));
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      if (anchor) placeAtAnchor();
      dirty = true;
    };
    // Size and move the logo by zooming / shifting the camera image.
    const place = (width, centerX, centerY) => {
      const { clientWidth: w, clientHeight: h } = mount;
      camera.zoom = width / ((w < 720 ? LOGO_WIDTH_MOBILE : LOGO_WIDTH_DESKTOP) * w);
      camera.setViewOffset(w, h, w / 2 - centerX, h / 2 - centerY, w, h);
      camera.updateProjectionMatrix();
    };
    const placeAtAnchor = () => {
      const box = document.querySelector(anchor)?.getBoundingClientRect();
      if (box?.width) place(box.width, box.left + box.width / 2, box.top + box.height / 2);
    };
    const onProductOn = () => { logoGroup.visible = true; placeAtAnchor(); dirty = true; };
    if (anchor) window.addEventListener('shop-product-on', onProductOn);

    let disposed = false;
    new GLTFLoader().load(LOGO_URL, (gltf) => {
      if (disposed) return;
      const model = gltf.scene;
      model.traverse((o) => {
        if (o.isMesh) o.material = chrome;
      });
      const box = new THREE.Box3().setFromObject(model);
      model.position.sub(box.getCenter(new THREE.Vector3()));
      logoWidth = box.getSize(new THREE.Vector3()).x;
      logoGroup.add(model);
      fit();
    });

    const resizeObserver = new ResizeObserver(fit);
    resizeObserver.observe(mount);
    fit();

    // Mouse in -1..1 over the window.
    const target = new THREE.Vector2(-0.35, 0.45);
    const current = target.clone();
    let reflectionsDirty = true;
    const onPointerMove = (event) => {
      target.set(
        (event.clientX / window.innerWidth) * 2 - 1,
        -((event.clientY / window.innerHeight) * 2 - 1),
      );
    };
    window.addEventListener('pointermove', onPointerMove);

    // Trail droplets, in CSS px (x right, y down).
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const drops = [];
    let lastDrop = null;
    let lastMove = null;
    const onTrailMove = (event) => {
      if (reduceMotion || event.pointerType === 'touch') return;
      const now = performance.now() / 1000;
      const x = event.clientX;
      const y = event.clientY;
      const vx = lastMove ? (x - lastMove.x) / Math.max(now - lastMove.t, 1 / 240) : 0;
      const vy = lastMove ? (y - lastMove.y) / Math.max(now - lastMove.t, 1 / 240) : 0;
      lastMove = { x, y, t: now };
      if (!lastDrop) { lastDrop = { x, y }; return; }
      const dx = x - lastDrop.x;
      const dy = y - lastDrop.y;
      const dist = Math.hypot(dx, dy);
      // A huge jump means the pointer left and came back somewhere else:
      // start a new stroke there instead of drawing a line across the page.
      if (dist > 400) { lastDrop = { x, y }; return; }
      const steps = Math.floor(dist / TRAIL.spacing);
      for (let i = 1; i <= steps; i += 1) {
        const k = (i * TRAIL.spacing) / dist;
        drops.push({
          x: lastDrop.x + dx * k,
          y: lastDrop.y + dy * k,
          vx: vx * TRAIL.drift,
          vy: vy * TRAIL.drift,
          born: now,
        });
      }
      if (steps) {
        const k = (steps * TRAIL.spacing) / dist;
        lastDrop = { x: lastDrop.x + dx * k, y: lastDrop.y + dy * k };
      }
      while (drops.length > TRAIL.max) drops.shift();
    };
    const onLeave = () => { lastDrop = null; lastMove = null; };
    window.addEventListener('pointermove', onTrailMove);
    document.documentElement.addEventListener('pointerleave', onLeave);
    window.addEventListener('blur', onLeave);

    let lastTrailT = performance.now() / 1000;
    const updateTrail = () => {
      const now = performance.now() / 1000;
      const dt = Math.min(now - lastTrailT, 0.05);
      lastTrailT = now;
      while (drops.length && now - drops[0].born > TRAIL.life) drops.shift();
      if (!drops.length) { trailQuad.visible = false; return; }

      const pr = renderer.getPixelRatio();
      const h = mount.clientHeight;
      const damp = Math.exp(-dt * 6);
      drops.forEach((d, i) => {
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.vx *= damp;
        d.vy *= damp;
        const age = (now - d.born) / TRAIL.life;
        const r = TRAIL.radius * Math.max(0, 1 - age) ** 0.8;
        trailPoints[i].set(d.x * pr, (h - d.y) * pr, r * pr, 0);
      });
      trailMaterial.uniforms.uMerge.value = TRAIL.merge * pr;
      trailMaterial.uniforms.uCount.value = drops.length;
      trailMaterial.uniforms.uLightDir.value.copy(lightPos).normalize();
      trailQuad.visible = true;
      renderLogoMask(); // logo may have moved (scroll dock), so refresh each frame
    };

    // Shrink + rise as a pure 2D zoom/shift of the camera image, so the
    // chrome looks identical at every size and nothing gets re-allocated.
    const root = document.documentElement;
    let lastDock = -1;
    const updateDock = () => {
      const { clientWidth: w, clientHeight: h } = mount;
      if (!w || !h) return;
      const mobile = w < 720;
      const dockY = mobile ? DOCK.centerMobile : DOCK.center;
      const dockWidth = mobile ? DOCK.widthMobile : DOCK.width;
      const startWidth = (mobile ? LOGO_WIDTH_MOBILE : LOGO_WIDTH_DESKTOP) * w;
      const raw = Math.min(Math.max(window.scrollY / (h * DOCK.distance), 0), 1);
      const t = raw * raw * (3 - 2 * raw); // smoothstep

      const width = startWidth + (dockWidth - startWidth) * t;
      place(width, w / 2, h / 2 + (dockY - h / 2) * t);

      if (Math.abs(t - lastDock) > 0.0005) {
        root.style.setProperty('--dock', t.toFixed(3));
        root.toggleAttribute('data-docked', t > 0.98);
        lastDock = t;
      }
    };

    const lightPos = new THREE.Vector3();
    let frameId;
    let trailShown = false;
    const animate = () => {
      frameId = requestAnimationFrame(animate);
      if (renderer.getPixelRatio() !== currentPixelRatio()) fit();
      if (!anchor) updateDock();

      if (current.distanceToSquared(target) > 1e-7 || reflectionsDirty) {
        current.lerp(target, 0.08);
        lightPos.set(current.x * MAIN.rangeX, current.y * MAIN.rangeY, MAIN.distance);
        main.position.copy(lightPos);
        main.lookAt(0, 0, 0);
        mainLight.position.copy(lightPos);
        cubeCamera.update(renderer, studio); // only re-render reflections when the light moves
        reflectionsDirty = false;
        if (logoGroup.visible) dirty = true;
      }

      updateTrail();
      // Shop: nothing to draw while mouse and light rest (one last frame clears the trail).
      if (anchor && !trailQuad.visible && !trailShown && !dirty) return;
      dirty = false;
      trailShown = trailQuad.visible;
      grain.uniforms.seed.value = (grain.uniforms.seed.value + 1.618) % 100;
      composer.render();
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('shop-product-on', onProductOn);
      window.removeEventListener('pointermove', onTrailMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('blur', onLeave);
      trailQuad.geometry.dispose();
      trailMaterial.dispose();
      logoMask.dispose();
      maskMaterial.dispose();
      resizeObserver.disconnect();
      [scene, studio].forEach((s) => s.traverse((o) => {
        if (o.isMesh) {
          o.geometry.dispose();
          if (o.material !== chrome) o.material.dispose();
        }
      }));
      chrome.dispose();
      softbox.dispose();
      cubeTarget.dispose();
      composer.dispose();
      composerTarget.dispose();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, []);

  return <div className="chrome-logo" ref={mountRef} aria-hidden="true" />;
}
