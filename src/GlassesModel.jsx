import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';

// SPRINT glasses from glasses/brickout.blend (front + arms + lenses,
// modifiers applied, Draco-compressed) as a slowly turning off-white
// hologram: see-through body with a glowing rim (fresnel), horizontal
// scanlines, a light sweep travelling down, faint flicker, and the crisp
// chamfer edges drawn as lines.
// The shop shows the real materials from the .blend instead (chrome front,
// matte black arms, dark glass lenses) in a dark chrome studio.

const MODEL_URL = `${import.meta.env.BASE_URL}models/glasses.glb`;
const SPIN_SPEED = 0.05; // rad/s: one full turn about every 2 minutes
const TILT = 0.12; // slight look-down so the top of the frame reads
// The whole turning volume (bounding sphere) stays inside the canvas, so no
// angle is ever cropped, and its sweep spans the canvas width.
const FILL = 1;

const HOLO = {
  color: '#d3d1cf', // --brand-lightgrey
  rimColor: '#fefef3', // --brand-offwhite
  bodyAlpha: 0.14, // how solid the faces are head-on
  rimAlpha: 0.9, // how solid the silhouette edges are
  scanlines: 140, // lines across the model's height
  edgeAlpha: 0.45, // chamfer edge lines
  edgeAngle: 35, // degrees: folds sharper than this get an edge line
};

// Shop: a hologram layer over the chrome. Strong while the page starts up,
// then settling to a faint tint that stays.
const TINT = {
  color: '#7dc0d4',
  rimColor: '#b4e8f4',
  start: 1,
  end: 0.55,
  settle: 1.3, // 1/s: how fast it calms down
  chromeAtStart: 0.35, // how solid the chrome is under the full hologram
};

const EXPOSURE = 1.1; // of the real materials

// Dark studio for the chrome: a few bright panels on black (what chrome
// reflects is what makes it look like chrome; a white room washes it out).
// Bright enough to stand out on the dark pages.
function buildStudioEnv(renderer) {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color().setScalar(0.035);
  const panel = (w, h, power, pos) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(power, power, power), side: THREE.DoubleSide }),
    );
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    studio.add(m);
  };
  panel(6, 1.2, 6, [0, 5, 2]); // top strip
  panel(1.2, 5, 4, [-5, 0.5, 2.5]); // left strip
  panel(1.2, 5, 3, [5, 0.5, 2.5]); // right strip
  panel(5, 2.5, 2.5, [0, 1, 6]); // soft front fill
  panel(8, 0.25, 8, [0, -0.3, -6]); // bright horizon line behind
  panel(8, 3, 0.4, [0, -5, 0]); // faint floor bounce
  // strips with dark gaps between them: that contrast is what reads as chrome
  [-1, 1].forEach((side) => {
    panel(0.7, 6, 5, [side * 6, 0.5, 0.6]);
    panel(1.6, 6, 0.9, [side * 6, 0.5, -1.6]);
    panel(0.5, 6, 4, [side * 5, 0.5, -4]);
    panel(5, 0.5, 5, [side * 5, 3.2, 0]);
  });
  panel(7, 0.6, 4, [0, 3, 5]); // upper front
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(studio, 0.02).texture;
  pmrem.dispose();
  studio.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  return env;
}

// The model's own materials, rebuilt for a fade (transparent, studio env).
function realMaterial(src, env) {
  if (src.name === 'Lens' || src.transmission > 0) {
    return new THREE.MeshPhysicalMaterial({
      color: 0x0c0e10, metalness: 0, roughness: 0.03, envMap: env, envMapIntensity: 0.45,
      clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0, side: THREE.DoubleSide,
    });
  }
  return new THREE.MeshPhysicalMaterial({
    color: src.color.clone(),
    metalness: src.metalness,
    roughness: src.metalness > 0.5 ? Math.min(src.roughness, 0.12) : src.roughness,
    envMap: env,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
  });
}

const holoVertex = /* glsl */ `
  uniform float uScale;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vHeight;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vec4 view = viewMatrix * world;
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-view.xyz);
    vHeight = world.y * uScale; // -1..1 over the model, fixed to the screen while it turns
    gl_Position = projectionMatrix * view;
  }`;

const holoFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uRim;
  uniform float uTime;
  uniform float uBody;
  uniform float uRimAlpha;
  uniform float uLines;
  uniform float uFade; // 1 = full hologram, 0 = gone
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying float vHeight;
  void main() {
    float fresnel = pow(1.0 - abs(dot(normalize(vNormal), vViewDir)), 2.2);
    float scan = 0.65 + 0.35 * sin(vHeight * uLines - uTime * 4.0);
    float sweepPos = 1.2 - mod(uTime * 0.35, 2.8); // band travelling top -> bottom
    float sweep = exp(-pow((vHeight - sweepPos) * 6.0, 2.0));
    float flicker = 0.93 + 0.07 * sin(uTime * 37.0) * sin(uTime * 11.0);
    float alpha = (uBody + fresnel * uRimAlpha + sweep * 0.35) * scan * flicker;
    vec3 color = mix(uColor, uRim, clamp(fresnel + sweep * 0.6, 0.0, 1.0));
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 1.0) * uFade);
    #include <colorspace_fragment>
  }`;

// Silhouette for text wrapping: ~SAMPLE_POINTS points of the mesh are
// projected through the camera into rows of BAND_PX, giving per row the
// left/right edge the glasses cover (in the parent section's coordinates).
const SAMPLE_POINTS = 6000;
const BAND_PX = 4;

// align: 'center', or 'right' to pin the glasses to the canvas's right edge
// (the canvas can then be wider than the glasses, with room for text beside).
// angleRef: hands the turning to the page (shop): always the real glasses, no
// spin of their own, easing to angleRef.current, framed as large as a full
// left/right turn allows.
const TURN_FILL = 0.92; // share of the canvas a full turn uses with angleRef
const TURN_EASE = 7; // 1/s
export default function GlassesModel({ className = '', silhouetteRef = null, align = 'center', angleRef = null }) {
  const mountRef = useRef(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return undefined;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.AgXToneMapping; // only affects the real (chrome) materials
    renderer.toneMappingExposure = EXPOSURE;
    const env = angleRef ? buildStudioEnv(renderer) : null; // only the real materials need it
    renderer.setClearColor(0x000000, 0);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 100);
    const spinner = new THREE.Group();
    spinner.rotation.x = TILT;
    scene.add(spinner);
    let radius = 1;

    const holoMaterial = new THREE.ShaderMaterial({
      vertexShader: holoVertex,
      fragmentShader: holoFragment,
      uniforms: {
        uColor: { value: new THREE.Color(angleRef ? TINT.color : HOLO.color) },
        uRim: { value: new THREE.Color(angleRef ? TINT.rimColor : HOLO.rimColor) },
        uTime: { value: 0 },
        uScale: { value: 1 },
        uBody: { value: HOLO.bodyAlpha },
        uRimAlpha: { value: HOLO.rimAlpha },
        uLines: { value: HOLO.scanlines },
        uFade: { value: 1 },
      },
      transparent: true,
      depthWrite: false, // see the inside of the frame through the front: x-ray look
      side: THREE.DoubleSide,
    });
    const edgeMaterial = new THREE.LineBasicMaterial({
      color: angleRef ? TINT.rimColor : HOLO.rimColor,
      transparent: true,
      opacity: HOLO.edgeAlpha,
      depthWrite: false,
    });

    // Closest camera that keeps every point in frame at every angle.
    const turnDistance = (halfV) => {
      const tanV = Math.tan(halfV) * TURN_FILL;
      const halfH = Math.atan(tanV * camera.aspect);
      const [sin, cos] = [Math.sin(TILT), Math.cos(TILT)];
      let d = 0;
      for (let i = 0; i < samplePoints.length; i += 3) {
        const r = Math.hypot(samplePoints[i], samplePoints[i + 2]);
        const y = samplePoints[i + 1];
        d = Math.max(d, r / Math.sin(halfH) + Math.abs(y) * sin);
        for (const z of [-r, r]) d = Math.max(d, Math.abs(y * cos - z * sin) / tanV + y * sin + z * cos);
      }
      return d;
    };

    const fit = () => {
      const { clientWidth: w, clientHeight: h } = mount;
      if (!w || !h) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // Frame the bounding sphere so the turn never clips.
      const halfV = THREE.MathUtils.degToRad(camera.fov / 2);
      const halfMin = Math.min(halfV, Math.atan(Math.tan(halfV) * camera.aspect));
      camera.position.set(0, 0, radius / FILL / Math.sin(halfMin));
      if (angleRef && samplePoints) camera.position.z = turnDistance(halfV);
      camera.lookAt(0, 0, 0);
      camera.near = camera.position.z / 100;
      camera.far = camera.position.z * 10;
      // Pin to the right: slide the image so the sphere touches the right edge.
      const sphereR = (Math.min(w, h) / 2) * FILL;
      const shift = align === 'right' ? Math.max(0, w / 2 - sphereR) : 0;
      if (shift) camera.setViewOffset(w, h, -shift, 0, w, h);
      else camera.clearViewOffset();
      camera.updateProjectionMatrix();
    };

    const draco = new DRACOLoader().setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
    const loader = new GLTFLoader().setDRACOLoader(draco);
    let disposed = false;
    loader.load(MODEL_URL, (gltf) => {
      if (disposed) return;
      const model = gltf.scene;
      // Shop: the real glasses, a copy with the model's own materials.
      if (angleRef) {
        realModel = model.clone(true);
        realModel.traverse((o) => {
          if (!o.isMesh) return;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          const real = mats.map((m) => realMaterial(m, env));
          realMaterials.push(...real);
          o.material = Array.isArray(o.material) ? real : real[0];
        });
      }
      const edges = [];
      model.traverse((o) => {
        if (!o.isMesh) return;
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
        o.material = holoMaterial;
        o.renderOrder = 1;
        const lines = new THREE.LineSegments(
          new THREE.EdgesGeometry(o.geometry, HOLO.edgeAngle),
          edgeMaterial,
        );
        lines.renderOrder = 2;
        edges.push([o, lines]);
      });
      edges.forEach(([mesh, lines]) => mesh.add(lines));

      const box = new THREE.Box3().setFromObject(model);
      model.position.sub(box.getCenter(new THREE.Vector3()));
      if (realModel) {
        realModel.position.copy(model.position);
        spinner.add(realModel);
      }
      radius = box.getBoundingSphere(new THREE.Sphere()).radius;
      holoMaterial.uniforms.uScale.value = 1 / (box.getSize(new THREE.Vector3()).y / 2);
      spinner.add(model);
      fit();

      // Sample points in the spinner's own space (before its rotation).
      spinner.updateMatrixWorld(true);
      const toSpinner = new THREE.Matrix4().copy(spinner.matrixWorld).invert();
      const meshes = [];
      let total = 0;
      model.traverse((o) => {
        if (o.isMesh) { meshes.push(o); total += o.geometry.attributes.position.count; }
      });
      const stride = Math.max(1, Math.floor(total / SAMPLE_POINTS));
      const pts = [];
      const v = new THREE.Vector3();
      const m = new THREE.Matrix4();
      meshes.forEach((mesh) => {
        m.multiplyMatrices(toSpinner, mesh.matrixWorld);
        const pos = mesh.geometry.attributes.position;
        for (let i = 0; i < pos.count; i += stride) {
          v.fromBufferAttribute(pos, i).applyMatrix4(m);
          pts.push(v.x, v.y, v.z);
        }
      });
      samplePoints = new Float32Array(pts);
      // Tight turning radius (the box's sphere is larger than the glasses),
      // so their widest angle spans the canvas width.
      let r2 = 0;
      for (let i = 0; i < pts.length; i += 3) r2 = Math.max(r2, pts[i] ** 2 + pts[i + 1] ** 2 + pts[i + 2] ** 2);
      radius = Math.sqrt(r2);
      fit();
      if (silhouetteRef) silhouetteRef.current = api;
      if (angleRef) { // the shop mounts hidden: have the chrome ready before it shows
        applyTint();
        renderer.compile(scene, camera);
      }
    });

    let samplePoints = null;
    let realModel = null;
    const realMaterials = [];
    const euler = new THREE.Euler();
    const rot = new THREE.Matrix4();
    const pv = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const api = {
      angle: () => spinner.rotation.y,
      // Covered span per BAND_PX row for the glasses turned to `angle`.
      bands(angle = spinner.rotation.y) {
        const w = mount.clientWidth;
        const h = mount.clientHeight;
        const rows = Math.ceil(h / BAND_PX);
        const min = new Float32Array(rows).fill(Infinity);
        const max = new Float32Array(rows).fill(-Infinity);
        if (samplePoints && w && h) {
          camera.updateMatrixWorld();
          rot.makeRotationFromEuler(euler.set(TILT, angle, 0));
          pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(rot);
          for (let i = 0; i < samplePoints.length; i += 3) {
            p.set(samplePoints[i], samplePoints[i + 1], samplePoints[i + 2]).applyMatrix4(pv);
            const x = (p.x + 1) * 0.5 * w;
            const row = Math.floor(((1 - p.y) * 0.5 * h) / BAND_PX);
            if (row >= 0 && row < rows) {
              if (x < min[row]) min[row] = x;
              if (x > max[row]) max[row] = x;
            }
          }
        }
        return { left: mount.offsetLeft, top: mount.offsetTop, rowH: BAND_PX, min, max };
      },
    };

    const resizeObserver = new ResizeObserver(() => {
      fit();
      renderer.render(scene, camera); // resizing clears the canvas: redraw in the same frame
    });
    resizeObserver.observe(mount);
    fit();

    // Only render while visible.
    let visible = true;
    const io = new IntersectionObserver((entries) => { visible = entries.at(-1).isIntersecting; }); // the latest state: several can arrive at once
    io.observe(mount);

    if (angleRef) spinner.rotation.y = angleRef.current;
    // Shop: lays `tint` of the hologram over the chrome.
    let tint = TINT.end;
    const applyTint = () => {
      const chrome = THREE.MathUtils.mapLinear(tint, TINT.end, TINT.start, 1, TINT.chromeAtStart);
      holoMaterial.uniforms.uFade.value = tint;
      edgeMaterial.opacity = HOLO.edgeAlpha * tint;
      realMaterials.forEach((m) => {
        m.opacity = chrome;
        m.depthWrite = chrome > 0.98;
      });
    };
    const startTint = () => { tint = TINT.start; applyTint(); };
    if (angleRef) window.addEventListener('shop-glasses-on', startTint);

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const clock = new THREE.Clock();
    let frameId;
    const animate = () => {
      frameId = requestAnimationFrame(animate);
      const dt = clock.getDelta();
      if (!visible) return;
      if (!reduceMotion) {
        if (!angleRef) spinner.rotation.y += dt * SPIN_SPEED;
        holoMaterial.uniforms.uTime.value += dt;
      }
      if (angleRef) {
        const left = angleRef.current - spinner.rotation.y;
        spinner.rotation.y += reduceMotion ? left : left * (1 - Math.exp(-dt * TURN_EASE));
      }
      if (angleRef && tint !== TINT.end) {
        tint = TINT.end + (tint - TINT.end) * Math.exp(-dt * TINT.settle);
        if (tint - TINT.end < 0.004) tint = TINT.end;
        applyTint();
      }
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      if (silhouetteRef && silhouetteRef.current === api) silhouetteRef.current = null;
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      io.disconnect();
      window.removeEventListener('shop-glasses-on', startTint);
      realMaterials.forEach((m) => m.dispose());
      if (env) env.dispose();
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      holoMaterial.dispose();
      edgeMaterial.dispose();
      draco.dispose();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, []);

  return <div className={`glasses-model ${className}`} ref={mountRef} aria-hidden="true" />;
}
