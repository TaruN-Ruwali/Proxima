// ============================================
// kAsteria — High-Performance 3D Experience
// ============================================

import * as THREE from 'three';
import { Store } from './store.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ---- Configuration ----
const CONFIG = {
  parts: [
    { file: 'assets/models/Base.stl',        name: 'Spacecraft Bus', color: 0x1a1a1e, darkColor: 0x0f0f12, dissect: new THREE.Vector3(0, -30, 0), isGold: false },
    { file: 'assets/models/Photometer.stl',  name: 'Photometer',     color: 0xdfb15b, darkColor: 0xf5c866, dissect: new THREE.Vector3(0, 38, 10), isGold: true },
    { file: 'assets/models/Solar_array.stl', name: 'Solar Array',    color: 0x1e2634, darkColor: 0x141b26, dissect: new THREE.Vector3(-42, 10, -10), isGold: false },
    { file: 'assets/models/Stand.stl',       name: 'Support Stand',  color: 0x242428, darkColor: 0x18181c, dissect: new THREE.Vector3(0, -45, -24), isGold: false },
    { file: 'assets/models/Sun_shield.stl',  name: 'Sun Shield',     color: 0xedd59e, darkColor: 0xf7e1a8, dissect: new THREE.Vector3(25, 26, 42), isGold: true },
  ],
  camera: {
    fov: 35,
    near: 0.1,
    far: 2000,
    distance: 250,
  },
  orbit: {
    speed: 0.0004,
  },
  mouse: {
    influence: 0.0015,
    inertia: 0.12,
  },
  // Where each part flies to for the "Will you be the first to find it?"
  // breakdown section — one per screen corner, with the 5th (Photometer,
  // the gold "hero" part) floating toward the camera at center instead of
  // sharing a corner.
  breakdownCorners: [
    { x: -100, y: 74, z: 30 },   // Spacecraft Bus -> top-left
    { x: 100, y: 74, z: 55 },    // Photometer -> top-right
    { x: -100, y: -74, z: 30 },  // Solar Array -> bottom-left
    { x: 100, y: -74, z: 30 },   // Support Stand -> bottom-right
    { x: 0, y: 0, z: 95 },       // Sun Shield -> center, closest to camera
  ],
  lighting: {
    ambient: { light: 0.55, dark: 0.4 },
    key:     { light: 2.2,  dark: 2.4 },
    right:   { light: 1.9,  dark: 2.0 },
    rim:     { light: 1.3,  dark: 1.5 },
    env:     { light: 0.4,  dark: 0.3 },
  },
};

// ---- State ----
const state = {
  mouse: { x: 0, y: 0 },
  target: { x: 0, y: 0 },
  current: { x: 0, y: 0 },
  hoveredPart: null,
  isDark: true,
  loaded: 0,
  totalParts: CONFIG.parts.length,
  time: 0,
  introComplete: false,
  baseScale: 1,

  // Drag Rotation State
  isDraggingModel: false,
  modelDragStart: { x: 0, y: 0 },
  modelDragRot: { x: 0, y: 0 },

  // Scroll Position Targets (continuously lerped every frame — no discrete
  // tween library involved, so rapid scroll direction changes can never
  // leave the model stuck mid-tween)
  targetPos: new THREE.Vector3(0, 0, 0),
  currentPos: new THREE.Vector3(0, 0, 0),
  targetRotY: 0,
  currentRotY: 0,
  targetScaleMult: 1,
  currentScaleMult: 1,
  targetDissectOverride: -1,
  targetBreakdown: 0,
  currentBreakdown: 0,

  // Orbiting Feature Nodes (planet) State
  nodeRotation: 0,
  nodeVelocity: 0.0025,
  isDraggingNodes: false,
  nodeDragStartX: 0,
};

// ---- Always Start On The First Section ----
// The inline <head> script handles the initial paint; this covers the
// bfcache case (Safari/Firefox restoring a fully-frozen page on back/forward
// navigation, which skips a normal reload entirely).
window.addEventListener('pageshow', (e) => {
  if (e.persisted) {
    window.scrollTo(0, 0);
    updateScrollPosition();
  }
});

// ---- DOM References ----
const customCursor = document.getElementById('custom-cursor');
const partTooltip = document.getElementById('part-tooltip');
let lastClientX = -999;
let lastClientY = -999;
const canvas = document.getElementById('telescope-canvas');
const loadingScreen = document.getElementById('loading-screen');
const loadPercent = document.getElementById('load-percent');
const themeToggle = document.getElementById('theme-toggle');

const signalSec = document.getElementById('section-signal');
const challengeSec = document.getElementById('section-challenge');
const exploreSec = document.getElementById('section-explore');
const featuresSec = document.getElementById('section-features');
const discoverySec = document.getElementById('section-discovery');
const breakdownSec = document.getElementById('section-breakdown');
const selectorSec = document.getElementById('section-selector');

const planetStage = document.getElementById('planet-stage');
const nodeField = document.getElementById('node-field');
const featureNodes = document.querySelectorAll('.feature-node');
const pollyAvatar = document.getElementById('polly-avatar');
const pollySpeech = document.getElementById('polly-speech');
const statValueEl = document.getElementById('stat-value');

const discoveryCards = document.querySelectorAll('.discovery-card');
const decodingSubtextEl = document.getElementById('decoding-subtext');
const decodingQuestionEl = document.getElementById('decoding-question');

const selectorPrev = document.getElementById('selector-prev');
const selectorNext = document.getElementById('selector-next');
const charCards = document.querySelectorAll('.character-card');
const indicatorDots = document.querySelectorAll('.indicator-dot');

// ---- Pointer NDC & Custom Ray Follower ----
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2(-999, -999);
let pointerOverCanvas = false;

window.addEventListener('pointermove', (e) => {
  state.mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
  state.mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;

  pointerNDC.x = state.mouse.x;
  pointerNDC.y = state.mouse.y;
  lastClientX = e.clientX;
  lastClientY = e.clientY;

  if (customCursor) {
    customCursor.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -50%)`;
  }
}, { passive: true });

function addCursorHoverListeners() {
  const hoverables = document.querySelectorAll('a, button, .feature-node, .discovery-card, .polly-avatar, .selector-arrow, .character-card');
  hoverables.forEach((el) => {
    el.addEventListener('mouseenter', () => customCursor?.classList.add('hovering'));
    el.addEventListener('mouseleave', () => customCursor?.classList.remove('hovering'));
  });
}

// ---- Three.js Setup ----
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.outputColorSpace = THREE.SRGBColorSpace;
updateRendererBackground();

// ---- Scene & Camera ----
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  CONFIG.camera.fov,
  window.innerWidth / window.innerHeight,
  CONFIG.camera.near,
  CONFIG.camera.far
);
camera.position.set(0, 35, CONFIG.camera.distance);
camera.lookAt(0, 0, 0);

// ---- Environment Map (critical for near-fully-metallic materials —
// without this, metalness ~0.9 materials have nothing to reflect and
// read as flat, muddy, and dark regardless of light intensity) ----
const pmremGenerator = new THREE.PMREMGenerator(renderer);
scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.045).texture;

// ---- Studio Lighting Setup ----
const ambientLight = new THREE.AmbientLight(0xf7f0e2, CONFIG.lighting.ambient.dark);
scene.add(ambientLight);

const keyLight = new THREE.DirectionalLight(0xfff5e6, CONFIG.lighting.key.dark);
keyLight.position.set(-90, 140, 110);
scene.add(keyLight);

const rightLight = new THREE.DirectionalLight(0xffe4a0, CONFIG.lighting.right.dark);
rightLight.position.set(130, 45, 90);
scene.add(rightLight);

const rimLight = new THREE.DirectionalLight(0xb0c4ff, CONFIG.lighting.rim.dark);
rimLight.position.set(70, 35, -90);
scene.add(rimLight);

const hemiLight = new THREE.HemisphereLight(0x222226, 0x0c0c0e, CONFIG.lighting.env.dark);
scene.add(hemiLight);

// ---- Post-processing: subtle real bloom for a realistic glow off the
// gold/metal highlights and hover emissive, instead of a flat fake glow ----
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
// Bloom's internal blur passes are the expensive part of this whole
// scene — running them at half the canvas resolution instead of full
// keeps the glow but cuts that cost roughly 4x. This is the fix for
// the remaining freeze.
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth * 0.5, window.innerHeight * 0.5),
  0.45,  // strength — subtle, realistic glow rather than a filter look
  0.5,   // radius
  0.85   // threshold — only true highlights/emissive bloom
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// Small screens / touch devices tend to have far weaker GPUs — bloom's
// blur passes are exactly the kind of cost that shows up as freezing
// there. Skip it outright rather than fight for every last millisecond.
const bloomSupported = window.innerWidth >= 640 && !window.matchMedia('(pointer: coarse)').matches;

// ---- Deep Space Starfield & Shooting Stars ----
const starCount = 1000;
const starGeo = new THREE.BufferGeometry();
const starPos = new Float32Array(starCount * 3);

for (let i = 0; i < starCount * 3; i += 3) {
  starPos[i] = (Math.random() - 0.5) * 1400;
  starPos[i + 1] = (Math.random() - 0.5) * 1400;
  starPos[i + 2] = -250 + (Math.random() - 0.5) * 900;
}
starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
const starMat = new THREE.PointsMaterial({
  color: 0xf6f0e4,
  size: 1.8,
  transparent: true,
  opacity: 0.65,
});
const starField = new THREE.Points(starGeo, starMat);
scene.add(starField);

// Shooting Stars System (background only, no raycasting against these)
const shootingStarCount = 6;
const shootingStars = [];
const shootingStarGroup = new THREE.Group();

for (let i = 0; i < shootingStarCount; i++) {
  const lineGeo = new THREE.BufferGeometry();
  const linePos = new Float32Array(6);
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));

  const lineMat = new THREE.LineBasicMaterial({
    color: 0x00d2ff,
    transparent: true,
    opacity: 0.8,
    linewidth: 1.5,
  });
  const lineMesh = new THREE.Line(lineGeo, lineMat);
  shootingStarGroup.add(lineMesh);

  shootingStars.push({
    mesh: lineMesh,
    x: (Math.random() - 0.5) * 600,
    y: (Math.random() - 0.5) * 400 + 100,
    z: -120 + Math.random() * 40,
    vx: -3 - Math.random() * 3,
    vy: -2 - Math.random() * 2,
    length: 20 + Math.random() * 25,
  });
}
scene.add(shootingStarGroup);

function updateShootingStars() {
  shootingStars.forEach((star) => {
    star.x += star.vx;
    star.y += star.vy;

    if (star.x < -400 || star.y < -300) {
      star.x = 400 + Math.random() * 200;
      star.y = 300 + Math.random() * 200;
    }

    const pos = star.mesh.geometry.attributes.position.array;
    pos[0] = star.x;
    pos[1] = star.y;
    pos[2] = star.z;
    pos[3] = star.x + star.length * 0.7;
    pos[4] = star.y + star.length * 0.5;
    pos[5] = star.z;
    star.mesh.geometry.attributes.position.needsUpdate = true;
  });
}

// ---- Telescope Groups ----
const pivotGroup = new THREE.Group();
const telescopeGroup = new THREE.Group();
pivotGroup.add(telescopeGroup);
scene.add(pivotGroup);

pivotGroup.rotation.x = 0.2;
pivotGroup.rotation.z = -0.1;

// ---- Draggable 3D Model Rotation Physics ----
window.addEventListener('pointerdown', (e) => {
  if (e.target === canvas) {
    state.isDraggingModel = true;
    state.modelDragStart.x = e.clientX;
    state.modelDragStart.y = e.clientY;
  }
});

window.addEventListener('pointermove', (e) => {
  if (state.isDraggingModel) {
    const deltaX = e.clientX - state.modelDragStart.x;
    const deltaY = e.clientY - state.modelDragStart.y;

    state.modelDragRot.y += deltaX * 0.005;
    state.modelDragRot.x += deltaY * 0.005;

    state.modelDragStart.x = e.clientX;
    state.modelDragStart.y = e.clientY;
  }
});

window.addEventListener('pointerup', () => {
  state.isDraggingModel = false;
});

// ---- Metallic Material Factory ----
function createMaterial(partConfig, isDark = true) {
  const isGold = partConfig.isGold;
  const baseColor = isDark ? partConfig.darkColor : partConfig.color;

  return new THREE.MeshStandardMaterial({
    color: baseColor,
    metalness: isGold ? 0.95 : 0.88,
    roughness: isGold ? 0.22 : 0.32,
    envMapIntensity: 1.0,
    flatShading: false,
  });
}

// ---- Load STL Parts ----
const stlLoader = new STLLoader();
const partMeshes = [];
const partMaterials = [];
// Cheap invisible box proxies used ONLY for raycasting, so hover never has
// to test a ray against the full-resolution STL geometry (the Base part
// alone is ~200k triangles — raycasting that every frame is what froze
// the page). Each proxy is a child of its real mesh, so it always tracks
// that mesh's position/lift automatically.
const proxyMeshes = [];
const proxyMaterial = new THREE.MeshBasicMaterial({
  transparent: true,
  opacity: 0,
  depthWrite: false,
  colorWrite: false,
});

function loadPart(partConfig, index) {
  return new Promise((resolve) => {
    stlLoader.load(
      partConfig.file,
      (geometry) => {
        geometry.computeVertexNormals();
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();

        const material = createMaterial(partConfig, state.isDark);
        material.userData = {
          config: partConfig,
          baseColor: new THREE.Color(partConfig.color),
          darkColor: new THREE.Color(partConfig.darkColor),
          name: partConfig.name,
        };

        const mesh = new THREE.Mesh(geometry, material);
        mesh.userData.partName = partConfig.name;
        mesh.userData.partIndex = index;
        mesh.userData.config = partConfig;
        mesh.userData.dissectVector = partConfig.dissect.clone();
        mesh.userData.basePos = new THREE.Vector3(0, 0, 0);
        mesh.userData.liftProgress = 0.0;
        const corner = CONFIG.breakdownCorners[index] || { x: 0, y: 0, z: 0 };
        mesh.userData.breakdownVector = new THREE.Vector3(corner.x, corner.y, corner.z);

        telescopeGroup.add(mesh);
        partMeshes.push(mesh);
        partMaterials.push(material);

        // Build the cheap raycast proxy (a box matching this part's
        // bounding box), parented to the mesh so it inherits position.
        const box = geometry.boundingBox;
        const size = new THREE.Vector3();
        box.getSize(size);
        const center = new THREE.Vector3();
        box.getCenter(center);

        const proxyGeo = new THREE.BoxGeometry(
          Math.max(size.x, 0.001),
          Math.max(size.y, 0.001),
          Math.max(size.z, 0.001)
        );
        const proxy = new THREE.Mesh(proxyGeo, proxyMaterial);
        proxy.position.copy(center);
        proxy.userData.parentMesh = mesh;
        mesh.add(proxy);
        proxyMeshes.push(proxy);

        state.loaded++;
        const pct = Math.round((state.loaded / state.totalParts) * 100);
        loadPercent.textContent = pct;

        resolve();
      },
      undefined,
      (err) => {
        console.error(`Failed to load ${partConfig.file}:`, err);
        state.loaded++;
        resolve();
      }
    );
  });
}

function centerAndScale() {
  const box = new THREE.Box3().setFromObject(telescopeGroup);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());

  telescopeGroup.position.sub(center);

  for (const mesh of partMeshes) {
    mesh.userData.basePos.copy(mesh.position);
  }

  const maxDim = Math.max(size.x, size.y, size.z);
  const viewportFit = 120;
  const scale = viewportFit / maxDim;
  telescopeGroup.scale.setScalar(scale);
  state.baseScale = scale;

  camera.lookAt(0, 0, 0);
}

async function loadAllParts() {
  const promises = CONFIG.parts.map((part, i) => loadPart(part, i));
  await Promise.all(promises);
  centerAndScale();

  setTimeout(() => {
    loadingScreen.classList.add('hidden');
    state.introComplete = true;

    const offsetY = 8;
    pivotGroup.position.y -= offsetY;
    animateIntro(offsetY);
  }, 400);
}

function animateIntro(offsetY) {
  const startY = pivotGroup.position.y;
  const targetY = startY + offsetY;
  const duration = 1500;
  const startTime = performance.now();

  function step(now) {
    const elapsed = now - startTime;
    const t = Math.min(elapsed / duration, 1);
    const ease = 1 - Math.pow(1 - t, 3);
    pivotGroup.position.y = startY + (targetY - startY) * ease;
    if (t < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

// ---- Hover & Dissection (raycasts against cheap proxies only) ----
let lastRaycastTime = 0;
const RAYCAST_INTERVAL_MS = 32; // ~30 checks/sec, independent of monitor refresh rate

let tooltipVisible = false;
let tooltipPartName = '';

function updatePartTooltip() {
  if (!partTooltip) return;

  const shouldShow = pointerOverCanvas && !!state.hoveredPart && !state.isDraggingModel;

  if (shouldShow) {
    const name = state.hoveredPart.userData.partName || '';
    if (name !== tooltipPartName) {
      tooltipPartName = name;
      partTooltip.innerHTML = `<span class="tooltip-dot"></span>${name}`;
    }
    partTooltip.style.left = `${lastClientX}px`;
    partTooltip.style.top = `${lastClientY}px`;
    if (!tooltipVisible) {
      partTooltip.classList.add('visible');
      tooltipVisible = true;
    }
  } else if (tooltipVisible) {
    partTooltip.classList.remove('visible');
    tooltipVisible = false;
  }
}

function updateHoverAndDissection() {
  if (!state.introComplete || partMeshes.length === 0) return;

  pivotGroup.updateMatrixWorld(true);

  // Raycasting only needs to run at ~30fps to feel instant. Throttling by
  // elapsed time (rather than "every other rAF frame") keeps the cost
  // identical on a 60Hz laptop and a 144Hz gaming monitor — the old
  // frame-alternating version doubled the raycast rate (and its cost) on
  // high-refresh displays, which is exactly where the freeze-on-hover was
  // most noticeable.
  const now = performance.now();
  const dueForRaycast = now - lastRaycastTime >= RAYCAST_INTERVAL_MS;
  if (dueForRaycast) lastRaycastTime = now;

  if (pointerOverCanvas && dueForRaycast) {
    raycaster.setFromCamera(pointerNDC, camera);
    const intersects = raycaster.intersectObjects(proxyMeshes, false);

    if (intersects.length > 0) {
      state.hoveredPart = intersects[0].object.userData.parentMesh;
      customCursor?.classList.add('hovering');
    } else {
      state.hoveredPart = null;
      customCursor?.classList.remove('hovering');
    }
  } else if (!pointerOverCanvas) {
    state.hoveredPart = null;
  }

  updatePartTooltip();

  const lerpFactor = 0.12;
  // Scratch vectors reused every frame instead of allocated per-part —
  // avoids garbage-collector pressure piling up during the hover/scroll
  // interactions where this loop runs continuously.
  const _dissectOffset = new THREE.Vector3();
  const _breakdownOffset = new THREE.Vector3();

  for (const mesh of partMeshes) {
    const ud = mesh.userData;
    const isThisHovered = (state.hoveredPart === mesh);

    let targetLift = 0.0;

    if (state.targetDissectOverride >= 0) {
      targetLift = state.targetDissectOverride;
    } else if (isThisHovered) {
      targetLift = 0.5;
    }

    ud.liftProgress += (targetLift - ud.liftProgress) * lerpFactor;

    _dissectOffset.copy(ud.dissectVector).multiplyScalar(ud.liftProgress * 0.5);
    _breakdownOffset.copy(ud.breakdownVector).multiplyScalar(state.currentBreakdown);
    mesh.position.copy(ud.basePos).add(_dissectOffset).add(_breakdownOffset);

    // Each part spins slowly and independently once it has flown apart to
    // its corner; it eases back to a neutral rotation as it reassembles.
    if (state.currentBreakdown > 0.01) {
      mesh.rotation.y += 0.006 * state.currentBreakdown;
      mesh.rotation.x += 0.002 * state.currentBreakdown;
    } else {
      mesh.rotation.y *= 0.92;
      mesh.rotation.x *= 0.92;
    }

    if (isThisHovered) {
      mesh.material.emissive.set(ud.config.isGold ? 0xffd700 : 0x00d2ff);
      mesh.material.emissiveIntensity = 0.55;
    } else {
      mesh.material.emissiveIntensity = 0;
    }
  }
}

canvas.addEventListener('pointerenter', () => { pointerOverCanvas = true; });
canvas.addEventListener('pointerleave', () => { pointerOverCanvas = false; });

// ---- Scroll Position Tracking ----
// Every branch just sets a target — the per-frame lerp in animate() does
// the rest. There is no separate "fly away" tween system anymore, so
// scrolling up and down quickly can never leave two competing animations
// fighting over the same properties (that was the disappearing bug).
function updateScrollPosition() {
  const vh = window.innerHeight;
  const isDesktop = window.innerWidth > 1024;

  const signalRect = signalSec ? signalSec.getBoundingClientRect() : null;
  const challengeRect = challengeSec ? challengeSec.getBoundingClientRect() : null;
  const exploreRect = exploreSec ? exploreSec.getBoundingClientRect() : null;
  const featuresRect = featuresSec ? featuresSec.getBoundingClientRect() : null;
  const discoveryRect = discoverySec ? discoverySec.getBoundingClientRect() : null;
  const breakdownRect = breakdownSec ? breakdownSec.getBoundingClientRect() : null;
  const selectorRect = selectorSec ? selectorSec.getBoundingClientRect() : null;

  // Once scrolled to (or past) the breakdown section, the model stays
  // disassembled for the rest of the page — it should never quietly
  // reassemble itself again once broken, even while later sections (the
  // selector, the footer) are driving its position/scale/rotation.
  const pastBreakdown = breakdownRect && breakdownRect.top < vh * 0.7;

  // Reset every frame; the pastBreakdown override below re-applies as needed.
  state.targetBreakdown = 0;

  if (selectorRect && selectorRect.top < vh * 0.7) {
    state.targetPos.set(0, -10, -40);
    state.targetRotY = Math.PI * 0.5;
    state.targetScaleMult = 0.65;
    state.targetDissectOverride = 2.0;
  } else if (breakdownRect && breakdownRect.top < vh * 0.7) {
    // "Will you be the first to find it" — zoom in close, let the model
    // disassemble, and send each part drifting off to spin slowly in its
    // own corner of the screen.
    state.targetPos.set(0, 0, 90);
    state.targetRotY = Math.PI * 0.4;
    state.targetScaleMult = isDesktop ? 1.5 : 0.95;
    state.targetDissectOverride = -1;
  } else if (discoveryRect && discoveryRect.top < vh * 0.7) {
    // Hidden through Discovery — this section is card/text driven, the
    // model has no reason to be on screen here.
    state.targetPos.set(0, 190, -380);
    state.targetRotY = Math.PI * 0.55;
    state.targetScaleMult = 0.001;
    state.targetDissectOverride = -1;
  } else if (featuresRect && featuresRect.top < vh * 0.7) {
    // Hidden through Features too — the orbiting-planet visual carries
    // this section on its own.
    state.targetPos.set(0, 190, -380);
    state.targetRotY = Math.PI * 0.55;
    state.targetScaleMult = 0.001;
    state.targetDissectOverride = -1;
  } else if (exploreRect && exploreRect.top < vh * 0.7) {
    // Smoothly shrink and drift away — handled by the same continuous
    // lerp as every other branch, so it can never desync.
    state.targetPos.set(0, 190, -380);
    state.targetRotY = Math.PI * 0.55;
    state.targetScaleMult = 0.001;
    state.targetDissectOverride = -1;
  } else if (challengeRect && challengeRect.top < vh * 0.7) {
    state.targetPos.set(isDesktop ? 45 : 0, 0, 0);
    state.targetRotY = Math.PI * 0.35;
    state.targetScaleMult = isDesktop ? 0.85 : 0.75;
    state.targetDissectOverride = -1;
  } else if (signalRect && signalRect.top < vh * 0.7) {
    state.targetPos.set(0, 0, 0);
    state.targetRotY = Math.PI * 0.15;
    state.targetScaleMult = 0.8;
    state.targetDissectOverride = -1;
  } else {
    // Hero state
    state.targetPos.set(0, 0, 0);
    state.targetRotY = 0;
    state.targetScaleMult = 1.0;
    state.targetDissectOverride = -1;
  }

  // Applied last so it always wins over whatever the section branch above
  // set — the model never puts itself back together once it has broken.
  if (pastBreakdown) {
    state.targetBreakdown = 1;
    state.targetDissectOverride = -1;
  }
}

window.addEventListener('scroll', updateScrollPosition, { passive: true });

// ---- Orbiting Feature Nodes — true 3D sphere placement ----
// Each node gets a fixed (x, y, z) on a unit sphere via a Fibonacci
// distribution (evenly spaced, no clustering at the poles). Because x, y
// AND z all vary — not just x/z on a flat disc — this reads as an actual
// sphere from any angle instead of a flattened card/"cube".
const nodeBaseCoords = [];
(function buildNodeSphere() {
  const n = featureNodes.length;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / Math.max(n - 1, 1)) * 2;
    const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    nodeBaseCoords.push({
      x: Math.cos(theta) * radiusAtY,
      y: y * 0.72, // flatten slightly so labels don't crowd top/bottom
      z: Math.sin(theta) * radiusAtY,
    });
  }
})();

let featuresEntered = false;
let featuresEnterTime = 0;
if (featuresSec && 'IntersectionObserver' in window) {
  const featuresEnterObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting && !featuresEntered) {
        featuresEntered = true;
        featuresEnterTime = state.time;
        featuresEnterObserver.disconnect();
      }
    });
  }, { threshold: 0.2 });
  featuresEnterObserver.observe(featuresSec);
} else {
  featuresEntered = true;
}

function updateOrbitingNodes() {
  if (!nodeField || featureNodes.length === 0) return;

  if (!state.isDraggingNodes) {
    state.nodeRotation += state.nodeVelocity;
  }

  const isMobile = window.innerWidth <= 768;
  const radius = isMobile ? 130 : 210;
  const cos = Math.cos(state.nodeRotation);
  const sin = Math.sin(state.nodeRotation);

  featureNodes.forEach((node, i) => {
    const base = nodeBaseCoords[i];
    // Rotate around the vertical (Y) axis
    const x = base.x * cos - base.z * sin;
    const z = base.x * sin + base.z * cos;
    const y = base.y;

    const px = x * radius;
    const py = y * radius;
    const pz = z * radius;

    const depth = (z + 1) / 2; // 0 (back) .. 1 (front)
    const scale = 0.72 + depth * 0.4;

    // First-entry staggered pop: each node eases in a beat after the last,
    // instead of the whole ring just appearing at once.
    let revealT = 1;
    if (featuresEntered) {
      const tSinceEnter = state.time - featuresEnterTime;
      const staggerDelay = i * 0.07;
      const raw = Math.min(Math.max((tSinceEnter - staggerDelay) / 0.6, 0), 1);
      revealT = 1 - Math.pow(1 - raw, 3);
    } else {
      revealT = 0;
    }

    node.style.transform = `translate3d(calc(-50% + ${px}px), calc(-50% + ${py}px), ${pz}px) scale(${scale * revealT})`;
    node.style.zIndex = Math.round(depth * 100);
    node.style.opacity = String(Math.max(0.35, depth) * revealT);
  });
}

// ---- Planet F1-Score Readout ----
// Resting state: 0.92, no false-positive flags (the honest baseline number).
// Hovered state: 0.99, with FP flags shown — kAsteria's explainability layer
// surfacing the false positives it catches to get there.
let statTweenRAF = null;
function animateStatValue(from, to, duration = 450) {
  if (!statValueEl) return;
  if (statTweenRAF) cancelAnimationFrame(statTweenRAF);
  const start = performance.now();
  function step(now) {
    const t = Math.min((now - start) / duration, 1);
    const eased = 1 - Math.pow(1 - t, 3);
    statValueEl.textContent = (from + (to - from) * eased).toFixed(2);
    if (t < 1) {
      statTweenRAF = requestAnimationFrame(step);
    } else {
      statTweenRAF = null;
    }
  }
  statTweenRAF = requestAnimationFrame(step);
}

if (planetStage) {
  planetStage.addEventListener('pointerenter', () => {
    planetStage.classList.add('illuminated');
    animateStatValue(0.92, 0.99);
  });
  planetStage.addEventListener('pointerleave', () => {
    if (!state.isDraggingNodes) {
      planetStage.classList.remove('illuminated');
      animateStatValue(0.99, 0.92);
    }
  });

  planetStage.addEventListener('pointerdown', (e) => {
    state.isDraggingNodes = true;
    state.nodeDragStartX = e.clientX;
    planetStage.classList.add('illuminated');
  });

  window.addEventListener('pointermove', (e) => {
    if (!state.isDraggingNodes) return;
    const deltaX = e.clientX - state.nodeDragStartX;
    state.nodeVelocity = deltaX * 0.0006;
    state.nodeRotation += state.nodeVelocity;
    state.nodeDragStartX = e.clientX;
  });

  window.addEventListener('pointerup', () => {
    state.isDraggingNodes = false;
    planetStage.classList.remove('illuminated');
    animateStatValue(0.99, 0.92);
    if (Math.abs(state.nodeVelocity) < 0.0025) state.nodeVelocity = 0.0025;
  });
}

// ---- Polly Mascot Speech Bubble ----
if (pollyAvatar && pollySpeech) {
  pollyAvatar.addEventListener('mouseenter', () => pollySpeech.classList.add('active'));
  pollyAvatar.addEventListener('mouseleave', () => pollySpeech.classList.remove('active'));
}

// ---- Build for Discovery Hover Card Highlight + igloo.inc-style tilt ----
discoveryCards.forEach((card, idx) => {
  let tiltRAF = null;
  let pendingEvent = null;

  card.addEventListener('mouseenter', () => {
    state.targetDissectOverride = 1.0;
    if (partMeshes[idx]) {
      state.hoveredPart = partMeshes[idx];
    }
  });

  card.addEventListener('mousemove', (e) => {
    pendingEvent = e;
    if (tiltRAF) return;
    tiltRAF = requestAnimationFrame(() => {
      tiltRAF = null;
      const rect = card.getBoundingClientRect();
      const px = (pendingEvent.clientX - rect.left) / rect.width;  // 0..1
      const py = (pendingEvent.clientY - rect.top) / rect.height;  // 0..1
      const maxTilt = 7; // degrees — subtle, physical, not gimmicky
      card.style.setProperty('--tilt-y', `${(px - 0.5) * maxTilt * 2}deg`);
      card.style.setProperty('--tilt-x', `${-(py - 0.5) * maxTilt * 2}deg`);
      card.style.setProperty('--lift', '18px');
      card.style.setProperty('--mx', `${px * 100}%`);
      card.style.setProperty('--my', `${py * 100}%`);
    });
  });

  card.addEventListener('mouseleave', () => {
    state.targetDissectOverride = -1;
    state.hoveredPart = null;
    card.style.setProperty('--tilt-x', '0deg');
    card.style.setProperty('--tilt-y', '0deg');
    card.style.setProperty('--lift', '0px');
  });
});

// ---- Decoding Character Animation (question text only — the small
// subtext above it stays static, no scramble) ----
const originalQuestionText = decodingQuestionEl ? decodingQuestionEl.textContent.trim() : '';
const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*';

function triggerDecodingAnimation() {
  if (!decodingQuestionEl) return;
  let iteration = 0;

  const interval = setInterval(() => {
    decodingQuestionEl.textContent = originalQuestionText
      .split('')
      .map((char, index) => (index < iteration ? originalQuestionText[index] : chars[Math.floor(Math.random() * chars.length)]))
      .join('');

    if (iteration >= originalQuestionText.length) {
      clearInterval(interval);
      decodingQuestionEl.textContent = originalQuestionText;
    }
    iteration += 1 / 2;
  }, 35);
}

let decodingTriggered = false;
window.addEventListener('scroll', () => {
  if (breakdownSec && !decodingTriggered) {
    const rect = breakdownSec.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.8) {
      decodingTriggered = true;
      triggerDecodingAnimation();
    }
  }
}, { passive: true });

// ---- Game Character Selector (cinematic transition) ----
const characterStage = document.querySelector('.character-stage');
let currentSelectorIndex = 1;
let selectorAnimating = false;
const EXIT_MS = 400;

function goToSelectorIndex(nextIndex, dir) {
  if (selectorAnimating || nextIndex === currentSelectorIndex) return;
  selectorAnimating = true;

  if (characterStage) characterStage.setAttribute('data-dir', dir);

  const outgoing = charCards[currentSelectorIndex];
  const incoming = charCards[nextIndex];

  indicatorDots.forEach((dot, idx) => dot.classList.toggle('active', idx === nextIndex));

  outgoing.classList.remove('entering');
  outgoing.classList.add('leaving');

  window.setTimeout(() => {
    outgoing.classList.remove('leaving', 'active');

    incoming.classList.add('active');
    // Force layout so the browser registers the class before the
    // entering animation is added — otherwise it can get skipped.
    void incoming.offsetWidth;
    incoming.classList.add('entering');

    currentSelectorIndex = nextIndex;

    incoming.addEventListener('animationend', function onEnd() {
      incoming.classList.remove('entering');
      incoming.removeEventListener('animationend', onEnd);
      selectorAnimating = false;
    });
  }, EXIT_MS);
}

function updateSelectorUI() {
  charCards.forEach((card, idx) => {
    card.classList.toggle('active', idx === currentSelectorIndex);
  });
  indicatorDots.forEach((dot, idx) => {
    dot.classList.toggle('active', idx === currentSelectorIndex);
  });
}

if (selectorPrev && selectorNext) {
  selectorPrev.addEventListener('click', () => {
    const nextIndex = (currentSelectorIndex - 1 + charCards.length) % charCards.length;
    goToSelectorIndex(nextIndex, 'prev');
  });

  selectorNext.addEventListener('click', () => {
    const nextIndex = (currentSelectorIndex + 1) % charCards.length;
    goToSelectorIndex(nextIndex, 'next');
  });
}

indicatorDots.forEach((dot) => {
  dot.addEventListener('click', () => {
    const idx = parseInt(dot.getAttribute('data-index'), 10);
    if (!isNaN(idx) && idx !== currentSelectorIndex) {
      const dir = idx > currentSelectorIndex ? 'next' : 'prev';
      goToSelectorIndex(idx, dir);
    }
  });
});

// ---- Scroll Reveal — fade+rise headlines and cards in on first view.
// One-shot per element (observer.unobserve after reveal), so this adds
// zero continuous per-frame cost — unlike everything else on this page
// that runs inside the render loop.
function initScrollReveal() {
  const targets = [
    signalSec?.querySelector('.signal-headline'),
    challengeSec?.querySelector('.challenge-headline'),
    challengeSec?.querySelector('.mission-block'),
    exploreSec?.querySelector('.explore-mission-banner'),
    featuresSec?.querySelector('.features-heading .eyebrow'),
    featuresSec?.querySelector('.features-heading .display-large'),
    document.getElementById('planet-stage'),
    document.getElementById('polly-wrapper'),
    discoverySec?.querySelector('.discovery-center-title .eyebrow'),
    discoverySec?.querySelector('.discovery-center-title .display-large'),
    selectorSec?.querySelector('.eyebrow'),
  ].filter(Boolean);

  targets.forEach((el) => el.classList.add('reveal-up'));

  discoveryCards.forEach((card, i) => {
    card.classList.add('reveal-up', 'reveal-stagger');
    card.style.setProperty('--reveal-delay', `${i * 0.08}s`);
  });

  if (!('IntersectionObserver' in window)) {
    document.querySelectorAll('.reveal-up').forEach((el) => el.classList.add('revealed'));
    return;
  }

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('revealed');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.2, rootMargin: '0px 0px -10% 0px' });

  document.querySelectorAll('.reveal-up').forEach((el) => observer.observe(el));
}

// ---- Theme Toggle ----
function setTheme(isDark) {
  state.isDark = isDark;
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  Store.setSettings({ theme: isDark ? 'dark' : 'light' });

  updateRendererBackground();

  const cfg = CONFIG.lighting;
  ambientLight.intensity = isDark ? cfg.ambient.dark : cfg.ambient.light;
  keyLight.intensity = isDark ? cfg.key.dark : cfg.key.light;
  rightLight.intensity = isDark ? cfg.right.dark : cfg.right.light;
  rimLight.intensity = isDark ? cfg.rim.dark : cfg.rim.light;
  hemiLight.intensity = isDark ? cfg.env.dark : cfg.env.light;

  keyLight.color.set(isDark ? 0xfff5e6 : 0xfaf3e6);
  rightLight.color.set(isDark ? 0xffe4a0 : 0xdfb15b);

  renderer.toneMappingExposure = isDark ? 1.15 : 1.0;

  for (const mat of partMaterials) {
    const ud = mat.userData;
    mat.color.set(isDark ? ud.darkColor : ud.baseColor);
    mat.metalness = ud.config.isGold ? 0.95 : 0.88;
    mat.roughness = ud.config.isGold ? 0.22 : 0.32;
  }

  starMat.color.set(isDark ? 0xf6f0e4 : 0x3b5088);
  starMat.opacity = isDark ? 0.65 : 0.25;
}

function updateRendererBackground() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  renderer.setClearColor(isDark ? 0x050506 : 0xfcfaf7, 1);
}

function initTheme() {
  const stored = localStorage.getItem(Store.KEYS.settings);
  if (stored) {
    setTheme(Store.getSettings().theme === 'dark');
  } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    setTheme(true);
  } else {
    setTheme(true); // matches the dark data-theme already set on <html> by default
  }
}

themeToggle.addEventListener('click', () => {
  setTheme(!state.isDark);
});

// ---- Window Resize ----
function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;

  if (w < 768) {
    camera.position.z = CONFIG.camera.distance * 1.4;
  } else {
    camera.position.z = CONFIG.camera.distance;
  }

  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  // composer.setSize() just reset every pass — including bloom — back to
  // full resolution. Re-apply the half-res override, or the perf fix
  // above gets silently undone on every resize (and on the very first
  // call, since onResize() runs once during init).
  bloomPass.setSize(w * 0.5, h * 0.5);
  updateScrollPosition();
}

window.addEventListener('resize', onResize, { passive: true });

// ---- Main Render Loop ----
let animateErrorLogged = false;
function animate(time) {
  requestAnimationFrame(animate);
  try {
    animateFrame(time);
  } catch (err) {
    // A single bad frame should never mean a frozen page — log once so it's
    // still visible in devtools, then keep rendering on the next frame.
    if (!animateErrorLogged) {
      console.error('kAsteria render loop error (frame skipped, continuing):', err);
      animateErrorLogged = true;
    }
  }
}

function animateFrame(time) {
  state.time = time * 0.001;

  // Mouse Inertia
  state.target.x += (state.mouse.x - state.target.x) * CONFIG.mouse.inertia;
  state.target.y += (state.mouse.y - state.target.y) * CONFIG.mouse.inertia;
  state.current.x += (state.target.x - state.current.x) * CONFIG.mouse.inertia;
  state.current.y += (state.target.y - state.current.y) * CONFIG.mouse.inertia;

  // Scroll Lerp — always active, single source of truth
  const scrollLerp = 0.08;
  state.currentPos.lerp(state.targetPos, scrollLerp);
  state.currentRotY += (state.targetRotY - state.currentRotY) * scrollLerp;
  state.currentScaleMult += (state.targetScaleMult - state.currentScaleMult) * scrollLerp;
  state.currentBreakdown += (state.targetBreakdown - state.currentBreakdown) * scrollLerp;

  pivotGroup.position.x = state.currentPos.x;
  pivotGroup.position.y = state.currentPos.y;
  pivotGroup.position.z = state.currentPos.z;

  // Continuous Auto Spin + Drag Rotation Physics
  const orbitAngle = state.time * CONFIG.orbit.speed * Math.PI * 2;

  pivotGroup.rotation.y = orbitAngle + state.currentRotY + state.modelDragRot.y + state.current.x * CONFIG.mouse.influence * 100;
  pivotGroup.rotation.x = 0.2 + state.modelDragRot.x + state.current.y * CONFIG.mouse.influence * 50;

  if (state.introComplete) {
    telescopeGroup.scale.setScalar(state.baseScale * Math.max(state.currentScaleMult, 0.0001));
  }

  updateShootingStars();
  updateHoverAndDissection();
  updateOrbitingNodes();
  starField.rotation.y += 0.00005;
  starField.rotation.x += 0.00002;

  const interacting = pointerOverCanvas && (state.hoveredPart || state.isDraggingModel);
  if (bloomSupported && !interacting) {
    composer.render();
  } else {
    renderer.render(scene, camera);
  }
}

// ---- Initialization ----
initTheme();
addCursorHoverListeners();
initScrollReveal();
onResize();
loadAllParts();
updateScrollPosition();
updateSelectorUI();
animate(0);
