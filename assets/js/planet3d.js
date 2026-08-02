// Small reusable 3D widget shared by Dashboard, Analysis Lab, About and the
// 404 page. Not a copy-paste of the landing hero — this is a lighter,
// self-contained scene (procedural planet + starfield + slow orbit ring)
// sized to sit inside a card instead of behind a full page.
import * as THREE from 'three';

export function mountPlanet3D(canvas, opts = {}) {
  if (!canvas || canvas.dataset.mounted === '1') return;
  canvas.dataset.mounted = '1';

  const reduced = document.documentElement.getAttribute('data-motion') === 'reduced';
  const accent = opts.accent || 0xe8b94a;
  const wireframe = !!opts.wireframe;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  camera.position.set(0, 0.6, 4.4);

  const group = new THREE.Group();
  scene.add(group);

  const planetGeo = new THREE.IcosahedronGeometry(1.15, wireframe ? 1 : 4);
  const planetMat = wireframe
    ? new THREE.MeshBasicMaterial({ color: accent, wireframe: true, transparent: true, opacity: 0.55 })
    : new THREE.MeshStandardMaterial({ color: 0x171716, roughness: 0.85, metalness: 0.15, emissive: 0x050505 });
  const planet = new THREE.Mesh(planetGeo, planetMat);
  group.add(planet);

  if (!wireframe) {
    const ringGeo = new THREE.TorusGeometry(1.9, 0.008, 8, 128);
    const ringMat = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.55 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2.35;
    group.add(ring);

    const rim = new THREE.PointLight(accent, 6, 12);
    rim.position.set(-2.5, 1.5, 2);
    scene.add(rim);
    scene.add(new THREE.AmbientLight(0xffffff, 0.35));
  }

  // Starfield
  const starGeo = new THREE.BufferGeometry();
  const starCount = 220;
  const positions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const r = 6 + Math.random() * 6;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = r * Math.cos(phi);
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.02, transparent: true, opacity: 0.6 }));
  scene.add(stars);

  function resize() {
    const w = canvas.clientWidth || canvas.parentElement.clientWidth || 220;
    const h = canvas.clientHeight || w;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  let raf;
  const clock = new THREE.Clock();
  function tick() {
    raf = requestAnimationFrame(tick);
    const dt = reduced ? 0 : clock.getDelta();
    group.rotation.y += dt * 0.18;
    group.rotation.x = Math.sin(clock.elapsedTime * 0.15) * 0.08;
    stars.rotation.y += dt * 0.02;
    renderer.render(scene, camera);
  }
  tick();

  return () => { cancelAnimationFrame(raf); ro.disconnect(); renderer.dispose(); };
}

export function mountAllPlanets() {
  document.querySelectorAll('canvas[data-planet3d]').forEach((canvas) => {
    mountPlanet3D(canvas, {
      wireframe: canvas.dataset.planet3d === 'wireframe',
      accent: canvas.dataset.accent ? parseInt(canvas.dataset.accent, 16) : undefined,
    });
  });
}
