import { useEffect, useRef } from 'react';
import * as THREE from 'three';

const brickColors = ['#fa6d5e', '#f3bd62', '#9c8bff', '#62d8c0'];

export default function BrickoutScene() {
  const mountRef = useRef(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return undefined;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#171a28');

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(0, 5.5, 11);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight('#ffffff', 1.8));
    const keyLight = new THREE.DirectionalLight('#ffffff', 3.2);
    keyLight.position.set(-4, 8, 6);
    scene.add(keyLight);

    const brickGeometry = new THREE.BoxGeometry(1.25, 0.42, 0.48);
    const bricks = [];
    brickColors.forEach((color, row) => {
      for (let column = 0; column < 5; column += 1) {
        const material = new THREE.MeshStandardMaterial({ color, roughness: 0.34 });
        const brick = new THREE.Mesh(brickGeometry, material);
        brick.position.set((column - 2) * 1.42, 1.15 - row * 0.62, 0);
        brick.rotation.y = (column % 2 === 0 ? 1 : -1) * 0.08;
        scene.add(brick);
        bricks.push(brick);
      }
    });

    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 32, 24),
      new THREE.MeshStandardMaterial({ color: '#f7f5ec', emissive: '#5d6077', roughness: 0.2 }),
    );
    ball.position.set(0.35, -1.05, 0.2);
    scene.add(ball);

    const paddle = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.24, 0.58),
      new THREE.MeshStandardMaterial({ color: '#f7f5ec', roughness: 0.32 }),
    );
    paddle.position.set(0, -2.05, 0.2);
    scene.add(paddle);

    const resizeObserver = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    });
    resizeObserver.observe(mount);

    let frameId;
    const clock = new THREE.Clock();
    const animate = () => {
      frameId = window.requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();
      ball.position.x = 0.35 + Math.sin(elapsed * 0.8) * 1.5;
      ball.position.y = -1.05 + Math.sin(elapsed * 1.6) * 0.36;
      paddle.position.x = Math.sin(elapsed * 0.8) * 0.52;
      bricks.forEach((brick, index) => {
        brick.position.y += Math.sin(elapsed * 0.7 + index * 0.35) * 0.0008;
      });
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      brickGeometry.dispose();
      scene.traverse((object) => {
        if (object.isMesh) object.material.dispose();
      });
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, []);

  return <div className="scene-canvas" ref={mountRef} />;
}
