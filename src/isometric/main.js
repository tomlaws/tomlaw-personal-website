import * as THREE from 'three/webgpu';
import { attribute, bumpMap, float, normalView, positionWorld, smoothstep, texture, uniform, uv, vec2 } from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { contactShadows, studioEnvironment } from './studio-lighting.js';
import { createFallingCubes, CUBE_SIZE, CUBE_RADIUS, PLATFORM_SIZE, PLATFORM_RADIUS, CLIFF_DEPTH } from './physics.js';
import { CAMERA_TARGET_Y, aimedThrow, ballisticVelocity, cameraDistance, launcherMarginForViewport, launcherPosition, opponentLauncherPosition, opponentThrowVelocity, recordDragMotion } from './throw-gesture.js';
import { createGameUI } from './game-ui.js';
import { createMatch } from './match.js';
import './style.css';

let canvas = document.getElementById('isometric');
const simulation = await createFallingCubes();
let match;
let ui;
let lastMatchView = '';
let lastMatchUi = '';
let lastLeader = null;
let playerColours = {};
let computerAim;

// One small atlas covers all six numerals and a blank tile for the initial pile.
function createNumberAtlas() {
  const tileSize = 128;
  const image = document.createElement('canvas');
  image.width = tileSize * 8;
  image.height = tileSize;
  const context = image.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, image.width, image.height);
  context.font = '700 92px Arial, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  // The atlas modulates the cube's own colour; this medium-grey recess is
  // shaded by the same lights as the surface instead of painted black.
  context.fillStyle = '#b6b6b6';
  for (let number = 1; number <= 6; number++) {
    context.fillText(String(number), (number + .5) * tileSize, tileSize * .52);
  }
  const atlas = new THREE.CanvasTexture(image);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 4;
  return atlas;
}

function createScene() {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#1e1e1e', 36, 90);
  scene.environment = studioEnvironment();
  scene.environmentIntensity = .65;

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 100);

  const fill = new THREE.HemisphereLight('#ffffff', '#cccccc', 1.05);
  const key = new THREE.DirectionalLight('#ffffff', 1.7);
  key.position.set(8, 16, 12);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: .5, far: 45 });
  key.shadow.radius = 12;
  key.shadow.blurSamples = 12;
  key.shadow.intensity = .55;
  key.shadow.normalBias = .015;
  key.shadow.bias = -.00015;
  const rim = new THREE.DirectionalLight('#f7f7f7', .35);
  rim.position.set(5, 8, -9);
  scene.add(fill, key, rim);

  // One lit material lets the normals shade continuously across every rounded edge.
  const columnFadeStart = uniform(-3);
  const columnFadeEnd = uniform(-10);
  const platformMaterial = new THREE.MeshStandardNodeMaterial({ color: '#737373', roughness: .82,
    metalness: .06, transparent: true, depthWrite: false });
  platformMaterial.opacityNode = smoothstep(columnFadeEnd, columnFadeStart, positionWorld.y);
  const platform = new THREE.Mesh(new RoundedBoxGeometry(PLATFORM_SIZE, CLIFF_DEPTH, PLATFORM_SIZE, 7, PLATFORM_RADIUS), platformMaterial);
  platform.position.y = -CLIFF_DEPTH / 2;
  platform.renderOrder = -1;
  scene.add(platform);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(PLATFORM_SIZE, PLATFORM_SIZE),
    new THREE.ShadowMaterial({ color: '#545454', opacity: .30, fog: false, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = .002;
  floor.receiveShadow = true;
  scene.add(floor);

  const geometry = new RoundedBoxGeometry(CUBE_SIZE, CUBE_SIZE, CUBE_SIZE, 5, CUBE_RADIUS);
  const atlas = createNumberAtlas();
  const material = new THREE.MeshPhysicalNodeMaterial({ map: atlas, roughness: .93, metalness: 0, specularIntensity: .08 });
  const faceUV = uv();
  const cubeMark = texture(atlas, vec2(faceUV.x.add(attribute('cubeNumber', 'float')).div(8), faceUV.y));
  material.colorNode = cubeMark.rgb;
  material.normalNode = bumpMap(cubeMark, float(.035));
  const launcherNumber = uniform(simulation.readyNumber);
  const launcherColour = uniform(simulation.readyColour.clone());
  const launcherMaterial = material.clone();
  const launcherMark = texture(atlas, vec2(faceUV.x.add(launcherNumber).div(8), faceUV.y));
  launcherMaterial.colorNode = launcherMark.rgb.mul(launcherColour);
  launcherMaterial.normalNode = bumpMap(launcherMark, float(.035));
  const launcher = new THREE.Mesh(geometry, launcherMaterial);
  scene.add(launcher);
  // A rounded, view-dependent rim and a few embers mark the spreading cube.
  const glowMaterial = new THREE.MeshBasicNodeMaterial({ color: '#ff9a38', transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending });
  glowMaterial.opacityNode = float(1).sub(normalView.z.abs()).pow(1.35).mul(1.1);
  const emberCanvas = document.createElement('canvas');
  emberCanvas.width = emberCanvas.height = 32;
  const emberContext = emberCanvas.getContext('2d');
  const emberGlow = emberContext.createRadialGradient(16, 16, 0, 16, 16, 16);
  emberGlow.addColorStop(0, 'rgba(255, 235, 170, .95)');
  emberGlow.addColorStop(.25, 'rgba(255, 157, 53, .8)');
  emberGlow.addColorStop(1, 'rgba(255, 115, 28, 0)');
  emberContext.fillStyle = emberGlow;
  emberContext.fillRect(0, 0, 32, 32);
  const emberTexture = new THREE.CanvasTexture(emberCanvas);
  emberTexture.colorSpace = THREE.SRGBColorSpace;
  const emberMaterial = new THREE.SpriteMaterial({ map: emberTexture, transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending });
  const haloCanvas = document.createElement('canvas');
  haloCanvas.width = haloCanvas.height = 64;
  const haloContext = haloCanvas.getContext('2d');
  const haloGradient = haloContext.createRadialGradient(32, 32, 5, 32, 32, 32);
  haloGradient.addColorStop(0, 'rgba(255, 161, 60, .46)');
  haloGradient.addColorStop(.55, 'rgba(255, 164, 70, .28)');
  haloGradient.addColorStop(1, 'rgba(255, 157, 63, 0)');
  haloContext.fillStyle = haloGradient;
  haloContext.fillRect(0, 0, 64, 64);
  const haloTexture = new THREE.CanvasTexture(haloCanvas);
  haloTexture.colorSpace = THREE.SRGBColorSpace;
  const haloMaterial = new THREE.SpriteMaterial({ map: haloTexture, transparent: true, depthWrite: false });
  function createFlame() {
    const group = new THREE.Group();
    const rim = new THREE.Mesh(geometry, glowMaterial);
    rim.scale.setScalar(1.025);
    group.add(rim);
    for (let i = 0; i < 4; i++) group.add(new THREE.Sprite(emberMaterial));
    const halo = new THREE.Sprite(haloMaterial);
    halo.position.set(-.65, -.65, -.65);
    halo.scale.set(2.25, 2.25, 1);
    group.add(halo);
    return group;
  }
  function updateFlame(group, position, rotation, time) {
    group.position.copy(position);
    group.children[0].quaternion.copy(rotation);
    for (let i = 0; i < 4; i++) {
      const phase = (time * .00028 + i / 4) % 1;
      const angle = i * 2.4;
      const ember = group.children[i + 1];
      ember.position.set(Math.cos(angle + phase) * .4, .5 + phase * .85, Math.sin(angle + phase) * .4);
      const size = .15 * Math.sin(Math.PI * phase);
      ember.scale.set(size, size, 1);
    }
  }
  const launcherFlame = createFlame();
  scene.add(launcherFlame);
  const bodyFlames = new Map();
  const warmLight = new THREE.Color('#ffae60');
  const transform = new THREE.Object3D();
  const colour = new THREE.Color();
  let capacity = Math.max(64, simulation.bodies.length);
  let cubes;
  let numbers;
  let contacts;

  function allocateBatches() {
    if (cubes) {
      scene.remove(cubes, contacts.mesh);
      cubes.dispose();
      cubes.geometry.dispose();
      contacts.dispose();
    }
    const cubeGeometry = geometry.clone();
    numbers = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    numbers.setUsage(THREE.DynamicDrawUsage);
    cubeGeometry.setAttribute('cubeNumber', numbers);
    cubes = new THREE.InstancedMesh(cubeGeometry, material, capacity);
    cubes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    cubes.setColorAt(0, colour.set('#303030'));
    cubes.instanceColor.setUsage(THREE.DynamicDrawUsage);
    cubes.castShadow = true;
    cubes.receiveShadow = true;
    cubes.frustumCulled = false;
    cubes.count = 0;
    scene.add(cubes);
    contacts = contactShadows(capacity, CUBE_SIZE, PLATFORM_SIZE);
    scene.add(contacts.mesh);
  }
  allocateBatches();

  function sync() {
    if (simulation.bodies.length > capacity) {
      capacity = Math.max(capacity * 2, simulation.bodies.length);
      allocateBatches();
    }
    cubes.count = simulation.bodies.length;
    const fireSources = simulation.bodies.filter(body => body.userData.ownWave?.fire && body.userData.ownWave.remaining > 0)
      .map(body => body.translation());
    launcher.visible = match?.state.phase === 'turn';
    if (launcher.visible && simulation.readyFire) fireSources.push(launcher.position);
    const positions = simulation.bodies.map((body, index) => {
      const position = body.translation();
      transform.position.copy(position);
      transform.quaternion.copy(body.rotation());
      transform.updateMatrix();
      cubes.setMatrixAt(index, transform.matrix);
      colour.copy(body.userData.colour);
      let warmth = 0;
      for (const source of fireSources) {
        const distance = Math.hypot(position.x - source.x, position.y - source.y, position.z - source.z);
        if (distance > .05) warmth = Math.max(warmth, .12 * Math.max(0, 1 - distance / 2));
      }
      cubes.setColorAt(index, colour.lerp(warmLight, warmth));
      numbers.setX(index, body.userData.number);
      return position;
    });
    cubes.instanceMatrix.needsUpdate = true;
    cubes.instanceColor.needsUpdate = true;
    numbers.needsUpdate = true;
    contacts.update(positions);
    launcherNumber.value = simulation.readyNumber;
    launcherColour.value.copy(simulation.readyColour);
    const time = performance.now();
    launcherFlame.visible = launcher.visible && simulation.readyFire;
    if (launcherFlame.visible) updateFlame(launcherFlame, launcher.position, launcher.quaternion, time);
    const burning = new Set();
    for (const body of simulation.bodies) {
      if (!body.userData.ownWave?.fire || body.userData.ownWave.remaining <= 0) continue;
      burning.add(body.handle);
      let flame = bodyFlames.get(body.handle);
      if (!flame) {
        flame = createFlame();
        bodyFlames.set(body.handle, flame);
        scene.add(flame);
      }
      updateFlame(flame, body.translation(), body.rotation(), time);
    }
    for (const [handle, flame] of bodyFlames) {
      if (!burning.has(handle)) { scene.remove(flame); bodyFlames.delete(handle); }
    }
  }
  return { scene, camera, key, sync, launcher, columnFadeStart, columnFadeEnd, platformMaterial };
}

let { scene, camera, key, sync, launcher, columnFadeStart, columnFadeEnd, platformMaterial } = createScene();
const neutralColumn = new THREE.Color('#737373');
const targetColumn = neutralColumn.clone();
let sceneDisposed = false;
let viewTop = 6.9;
let cameraTargetY = CAMERA_TARGET_Y;
let touchAiming = false;
let launchMargin = 2.25;

// Keep the composition fully visible at narrow and wide aspect ratios.
function fitViewport(activeRenderer) {
  const width = Math.max(1, canvas.clientWidth);
  const height = Math.max(1, canvas.clientHeight);
  const aspect = width / height;
  cameraTargetY = CAMERA_TARGET_Y + (width <= 600 ? 1.5 : 0);
  touchAiming = width <= 600 || window.matchMedia('(pointer: coarse)').matches;
  // Use nearly the full phone width for the playing surface, so cubes stay
  // legible and easier to target without changing their physical dimensions.
  const worldWidth = width <= 600 ? PLATFORM_SIZE * Math.SQRT2 / .94 : 15.5;
  viewTop = Math.max(13.8, worldWidth / aspect) / 2;
  launchMargin = launcherMarginForViewport(viewTop, height, width <= 600);
  columnFadeStart.value = -viewTop * .35;
  columnFadeEnd.value = -viewTop * 1.05;
  const distance = cameraDistance(viewTop);
  const target = new THREE.Vector3(0, cameraTargetY, 0);
  camera.left = -viewTop * aspect;
  camera.right = viewTop * aspect;
  camera.top = viewTop;
  camera.bottom = -viewTop;
  camera.position.setScalar(distance / Math.sqrt(3)).add(target);
  camera.lookAt(target);
  camera.far = distance + viewTop * 3 + 40;
  scene.fog.near = distance + 1.4;
  scene.fog.far = distance + 55;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  gesture = undefined;
  launcher.position.copy(match?.state.player === 'computer' && match.state.phase === 'turn'
    ? opponentLauncherPosition(viewTop, cameraTargetY, launchMargin) : launcherPosition(viewTop, cameraTargetY, launchMargin));
  canvas.style.cursor = 'default';
  activeRenderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2, Math.sqrt(3_000_000 / (width * height))));
  activeRenderer.setSize(width, height, false);
}

let renderer;
let disposed = false;
let pendingFrame = false;
let needsResize = false;
let needsRender = false;
let previousTime;

function draw() {
  if (!renderer || disposed || document.hidden || pendingFrame) return;
  const active = renderer;
  try {
    if (needsResize) fitViewport(active);
    needsResize = false;
    needsRender = false;
    sync();
    active.render(scene, camera);
    if (active.backend.isWebGPUBackend) {
      // Only one frame may remain in flight, even under GPU load.
      pendingFrame = true;
      active.backend.device.queue.onSubmittedWorkDone().then(() => {
        if (renderer !== active) return;
        pendingFrame = false;
        if (needsResize || needsRender) draw();
      }).catch(error => recover(active, error));
    }
  } catch (error) {
    recover(active, error);
  }
}

function resize() {
  needsResize = true;
  needsRender = true;
  draw();
}

function animate(timestamp) {
  if (!renderer || disposed || document.hidden) return;
  const delta = previousTime === undefined ? 0 : (timestamp - previousTime) / 1000;
  previousTime = timestamp;
  if (simulation.active && simulation.advance(delta, viewTop, touchAiming ? 1.2 : 1)) needsRender = true;
  const columnTransitioning = Math.abs(platformMaterial.color.r - targetColumn.r) + Math.abs(platformMaterial.color.g - targetColumn.g)
      + Math.abs(platformMaterial.color.b - targetColumn.b) > .001;
  if (columnTransitioning) {
    platformMaterial.color.lerp(targetColumn, 1 - Math.exp(-Math.min(delta, .1) * 2));
    needsRender = true;
  }
  if (match?.state.phase === 'turn' && match.state.player === 'computer') {
    const base = opponentLauncherPosition(viewTop, cameraTargetY, launchMargin);
    const elapsed = 10000 - (match.state.deadline - timestamp);
    const windup = THREE.MathUtils.clamp((elapsed - 450) / 800, 0, 1);
    const reach = windup * windup * .9;
    const distance = Math.max(.001, Math.hypot(base.x, base.z));
    launcher.position.set(base.x - base.x / distance * reach, base.y, base.z - base.z / distance * reach);
    if (computerAim) {
      const start = screenPosition(launcher.position);
      const end = screenPosition(computerAim);
      ui.showAim(start.x, start.y, end.x, end.y, 'var(--computer-colour)');
    }
    needsRender = true;
  }
  match?.tick(timestamp);
  if (match?.state.phase === 'turn' && simulation.readyFire) needsRender = true;
  if (needsRender) draw();
  if (!simulation.active && !columnTransitioning && (!match || match.state.phase === 'finished')) {
    renderer.setAnimationLoop(null);
    previousTime = undefined;
  }
}

let gesture;
function launcherUnitsPerPixel() {
  return 2 * viewTop / Math.max(1, canvas.clientHeight);
}

function screenPosition(position) {
  const bounds = canvas.getBoundingClientRect();
  const projected = new THREE.Vector3(position.x, position.y, position.z).project(camera);
  return { x: bounds.left + (projected.x + 1) * bounds.width / 2,
    y: bounds.top + (1 - projected.y) * bounds.height / 2 };
}

function overLauncher(event) {
  const bounds = canvas.getBoundingClientRect();
  const projected = launcher.position.clone().project(camera);
  const x = bounds.left + (projected.x + 1) * bounds.width / 2;
  const y = bounds.top + (1 - projected.y) * bounds.height / 2;
  const radius = Math.max(28, CUBE_SIZE * .9 / launcherUnitsPerPixel());
  return Math.hypot(event.clientX - x, event.clientY - y) <= radius;
}

function beginDrag(event) {
  if (!renderer || disposed || match?.state.phase !== 'turn' || match.state.player !== 'human' || gesture || event.button !== 0 || event.isPrimary === false || !overLauncher(event)) return;
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp };
  const bounds = canvas.getBoundingClientRect();
  const projected = launcher.position.clone().project(camera);
  gesture.anchorX = bounds.left + (projected.x + 1) * bounds.width / 2;
  gesture.anchorY = bounds.top + (1 - projected.y) * bounds.height / 2;
  canvas.style.cursor = 'grabbing';
  try { canvas.setPointerCapture(event.pointerId); } catch { /* Capture may be unavailable. */ }
}

function moveDrag(event) {
  if (!renderer || disposed) return;
  if (gesture) {
    if (event.pointerId !== gesture.id) return;
    if (!recordDragMotion(gesture, { x: event.clientX, y: event.clientY, time: event.timeStamp })) return;
    ui.showAim(gesture.anchorX, gesture.anchorY,
      gesture.anchorX + event.clientX - gesture.x, gesture.anchorY + event.clientY - gesture.y);
  } else if (event.pointerType === 'mouse' && match?.state.phase === 'turn' && match.state.player === 'human') {
    canvas.style.cursor = overLauncher(event) ? 'grab' : 'default';
  }
}

function endDrag(event) {
  if (disposed || !gesture || event.pointerId !== gesture.id) return;
  const end = { x: event.clientX, y: event.clientY, time: event.timeStamp };
  recordDragMotion(gesture, end);
  const origin = launcherPosition(viewTop, cameraTargetY, launchMargin);
  const impulse = event.button === 0 && event.isPrimary !== false && aimedThrow(gesture, end, origin, canvas.clientHeight, launcherUnitsPerPixel());
  const wasActive = simulation.active;
  if (impulse && match?.state.phase === 'turn' && match.state.player === 'human') {
    if (simulation.addBlock(impulse, origin)) match.submit();
  }
  cancelDrag();
  if (!wasActive && simulation.active && renderer && !document.hidden) {
    previousTime = undefined;
    renderer.setAnimationLoop(animate);
  }
}

function chooseAutomaticTarget(player) {
  const candidates = simulation.bodies.filter(body => {
    const p = body.translation();
    return body.userData.player !== player && p.y >= 0 && Math.abs(p.x) < PLATFORM_SIZE / 2 - .5 && Math.abs(p.z) < PLATFORM_SIZE / 2 - .5;
  });
  const target = candidates.length ? candidates[Math.floor(Math.random() * candidates.length)].translation() : { x: 0, y: .5, z: 0 };
  return { x: target.x + (Math.random() - .5) * .8,
    y: target.y + 1, z: target.z + (Math.random() - .5) * .8 };
}

function automaticThrow(player) {
  if (!match || match.state.phase !== 'turn' || match.state.player !== player) return;
  const target = player === 'computer' && computerAim ? computerAim : chooseAutomaticTarget(player);
  let origin, impulse;
  if (player === 'computer') {
    origin = { x: launcher.position.x, y: launcher.position.y, z: launcher.position.z };
    impulse = opponentThrowVelocity(origin, target);
  } else {
    origin = launcherPosition(viewTop, cameraTargetY, launchMargin);
    impulse = ballisticVelocity(origin, target, 1.4);
  }
  if (simulation.addBlock(impulse, origin)) {
    match.submit();
    ui.hideAim();
    computerAim = undefined;
    cancelDrag();
    needsRender = true;
  }
}

function opponentColour(human) {
  const colour = new THREE.Color(human);
  const hsl = colour.getHSL({}, THREE.SRGBColorSpace);
  const opponent = new THREE.Color().setHSL((hsl.h + .5) % 1, .78, .62, THREE.SRGBColorSpace);
  return `#${opponent.getHexString(THREE.SRGBColorSpace)}`;
}

function startMatch(humanColour) {
  const computerColour = opponentColour(humanColour);
  playerColours = { human: humanColour, computer: computerColour };
  ui.start(humanColour, computerColour);
  match = createMatch({ simulation, humanColour, computerColour,
    onAutomaticThrow: automaticThrow,
    onChange(state) {
      const leader = state.scores.human === state.scores.computer ? null
        : state.scores.human > state.scores.computer ? 'human' : 'computer';
      if (leader !== lastLeader) {
        lastLeader = leader;
        targetColumn.copy(neutralColumn);
        if (leader) targetColumn.lerp(new THREE.Color(playerColours[leader]), .48);
        document.body.style.setProperty('--leader-colour', leader ? playerColours[leader] : '#808080');
        document.body.style.setProperty('--leader-opacity', leader ? '.18' : '0');
      }
      const uiState = `${state.phase}:${state.player}:${state.round}:${Math.ceil(state.remaining)}:${state.count}:${state.scores.human}:${state.scores.computer}`;
      if (uiState !== lastMatchUi) { lastMatchUi = uiState; ui.update(state); }
      const view = `${state.phase}:${state.player}:${state.round}`;
      if (view !== lastMatchView) {
        lastMatchView = view;
        needsRender = true;
        if (state.phase === 'turn') {
          launcher.position.copy(state.player === 'computer'
            ? opponentLauncherPosition(viewTop, cameraTargetY, launchMargin) : launcherPosition(viewTop, cameraTargetY, launchMargin));
          if (state.player === 'computer') computerAim = chooseAutomaticTarget('computer');
        }
        if (state.phase !== 'turn' || state.player !== 'human') canvas.style.cursor = 'default';
      }
    },
    onFinish(scores) { ui.finish(scores); needsRender = true; },
  });
  if (renderer && !document.hidden) {
    previousTime = undefined;
    renderer.setAnimationLoop(animate);
  }
}

function cancelDrag(event) {
  if (!gesture || (event?.type === 'pointercancel' && event.pointerId !== gesture.id)) return;
  gesture = undefined;
  ui?.hideAim();
  launcher.position.copy(launcherPosition(viewTop, cameraTargetY, launchMargin));
  canvas.style.cursor = 'default';
  needsRender = true;
  draw();
}

function resume() {
  previousTime = undefined;
  if (!renderer) return;
  if (document.hidden) {
    cancelDrag();
    renderer.setAnimationLoop(null);
    return;
  }
  resize();
  if (simulation.active || (match && match.state.phase !== 'finished')) renderer.setAnimationLoop(animate);
}

function releaseRenderer(active) {
  if (!active) return;
  active.onDeviceLost = () => {};
  const device = active.backend.isWebGPUBackend ? active.backend.device : null;
  try {
    if (active.hasInitialized()) active.dispose();
  } catch (error) {
    console.warn('Renderer cleanup failed', error);
  } finally {
    device?.destroy();
  }
}

function freshCanvas() {
  const next = canvas.cloneNode(false);
  next.removeAttribute('data-ready');
  next.removeAttribute('data-renderer');
  document.documentElement.removeAttribute('data-renderer');
  canvas.replaceWith(next);
  canvas = next;
  // A fresh scene also clears the shadow nodes cached by the previous GPU backend.
  gesture = undefined;
  ({ scene, camera, key, sync, launcher, columnFadeStart, columnFadeEnd, platformMaterial } = createScene());
  sceneDisposed = false;
}

async function initialize(forceWebGL) {
  const active = new THREE.WebGPURenderer({
    canvas, alpha: true, antialias: true, powerPreference: 'low-power', forceWebGL,
  });
  let startupError;
  const failure = error => {
    if (renderer === active) queueMicrotask(() => recover(active, error));
    else startupError = error;
  };
  active.onDeviceLost = info => failure(new Error(info.message || 'Graphics device lost'));
  active.debug.onShaderError = () => failure(new Error('Shader compilation failed'));
  try {
    // Three selects its WebGL 2 backend automatically if an adapter is unavailable.
    await active.init();
    if (disposed) { releaseRenderer(active); return; }
    active.setClearColor(0x000000, 0);
    active.outputColorSpace = THREE.SRGBColorSpace;
    active.toneMapping = THREE.NeutralToneMapping;
    active.toneMappingExposure = 1;
    active.shadowMap.enabled = true;
    active.shadowMap.type = THREE.VSMShadowMap;
    camera.coordinateSystem = active.coordinateSystem;
    const device = active.backend.isWebGPUBackend ? active.backend.device : null;
    device?.addEventListener('uncapturederror', event => {
      event.preventDefault();
      failure(new Error(event.error.message));
    });
    fitViewport(active);
    device?.pushErrorScope('validation');
    sync();
    active.render(scene, camera);
    if (device) {
      await device.queue.onSubmittedWorkDone();
      const error = await device.popErrorScope();
      if (error) throw new Error(error.message);
    }
    if (startupError) throw startupError;
    if (disposed) { releaseRenderer(active); return; }
    renderer = active;
    pendingFrame = false;
    const backend = active.backend.isWebGPUBackend ? 'webgpu' : 'webgl';
    canvas.dataset.renderer = backend;
    document.documentElement.dataset.renderer = backend;
    canvas.dataset.ready = 'true';
    resume();
  } catch (error) {
    if (!disposed) disposeScene();
    releaseRenderer(active);
    throw error;
  }
}

async function startRenderer(forceWebGL = false) {
  try {
    await initialize(forceWebGL);
  } catch (error) {
    if (disposed) return;
    if (forceWebGL) {
      console.error('Isometric rendering failed', error);
      return;
    }
    console.warn('WebGPU initialization failed; switching to WebGL 2.', error);
    freshCanvas();
    await startRenderer(true);
  }
}

function recover(active, error) {
  if (disposed || renderer !== active) return;
  renderer = undefined;
  pendingFrame = false;
  previousTime = undefined;
  active.setAnimationLoop(null);
  disposeScene();
  releaseRenderer(active);
  if (!active.backend.isWebGPUBackend) {
    console.error('Isometric rendering failed', error);
    return;
  }
  console.warn('WebGPU interrupted; switching to WebGL 2.', error);
  freshCanvas();
  void startRenderer(true);
}

function dispose() {
  if (disposed) return;
  disposed = true;
  renderer?.setAnimationLoop(null);
  simulation.dispose();
  ui?.dispose();
  document.body.style.removeProperty('--leader-colour');
  document.body.style.removeProperty('--leader-opacity');
  disposeScene();
  releaseRenderer(renderer);
  renderer = undefined;
  window.removeEventListener('pageshow', resume);
  window.removeEventListener('pagehide', onPageHide);
  window.removeEventListener('resize', resize);
  document.removeEventListener('pointerdown', beginDrag, true);
  document.removeEventListener('pointermove', moveDrag, true);
  document.removeEventListener('pointerup', endDrag, true);
  document.removeEventListener('pointercancel', cancelDrag, true);
  window.removeEventListener('blur', cancelDrag);
  document.removeEventListener('visibilitychange', resume);
}

function disposeScene() {
  if (sceneDisposed) return;
  sceneDisposed = true;
  const geometries = new Set();
  const materials = new Set();
  const instances = [];
  const textures = new Set([scene.environment]);
  scene.traverse(object => {
    if (object.isInstancedMesh) instances.push(object);
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) {
      for (const material of [].concat(object.material)) {
        materials.add(material);
        if (material.map) textures.add(material.map);
      }
    }
  });
  for (const resource of [...materials, ...geometries, ...instances, ...textures, key.shadow]) {
    try { resource.dispose(); }
    catch (error) { console.warn('Scene cleanup failed', error); }
  }
}

function onPageHide(event) {
  if (event.persisted) renderer?.setAnimationLoop(null);
  else dispose();
}

window.addEventListener('resize', resize);
const pointerOptions = { capture: true, passive: true };
document.addEventListener('pointerdown', beginDrag, pointerOptions);
document.addEventListener('pointermove', moveDrag, pointerOptions);
document.addEventListener('pointerup', endDrag, pointerOptions);
document.addEventListener('pointercancel', cancelDrag, pointerOptions);
window.addEventListener('blur', cancelDrag);
document.addEventListener('visibilitychange', resume);
window.addEventListener('pageshow', resume);
window.addEventListener('pagehide', onPageHide);
import.meta.hot?.dispose(dispose);

const forceWebGL = new URLSearchParams(location.search).get('renderer') === 'webgl';
ui = createGameUI({ onStart: startMatch, onRestart: () => location.reload() });
await startRenderer(forceWebGL || !navigator.gpu);
