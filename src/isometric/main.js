import * as THREE from 'three/webgpu';
import { attribute, texture, uniform, uv, vec2 } from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { contactShadows, studioEnvironment } from './studio-lighting.js';
import { createFallingCubes, CUBE_SIZE, CUBE_RADIUS, PLATFORM_SIZE, CLIFF_DEPTH } from './physics.js';
import { CAMERA_FOV, CAMERA_TARGET_Y, cameraDistance, launcherPosition, recordDragMotion, throwFromDrag } from './throw-gesture.js';
import './style.css';

let canvas = document.getElementById('isometric');
const simulation = await createFallingCubes();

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
  context.fillStyle = '#181818';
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
  scene.fog = new THREE.Fog('#d8d8d8', 36, 90);
  scene.environment = studioEnvironment();
  scene.environmentIntensity = .65;

  const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, .1, 100);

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

  // A pale top and two gently shaded cliff faces set the column apart from the page.
  const cliffFace = color => new THREE.MeshBasicMaterial({ color, toneMapped: false });
  const xFace = cliffFace('#c5c5c5');
  const zFace = cliffFace('#d2d2d2');
  const topFace = cliffFace('#f7f7f7');
  const bottomFace = cliffFace('#b9b9b9');
  const platform = new THREE.Mesh(new THREE.BoxGeometry(PLATFORM_SIZE, CLIFF_DEPTH, PLATFORM_SIZE),
    [xFace, xFace, topFace, bottomFace, zFace, zFace]);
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
  material.colorNode = texture(atlas, vec2(faceUV.x.add(attribute('cubeNumber', 'float')).div(8), faceUV.y)).rgb;
  const launcherNumber = uniform(simulation.readyNumber);
  const launcherColour = uniform(simulation.readyColour.clone());
  const launcherMaterial = material.clone();
  launcherMaterial.colorNode = texture(atlas, vec2(faceUV.x.add(launcherNumber).div(8), faceUV.y)).rgb.mul(launcherColour);
  const launcher = new THREE.Mesh(geometry, launcherMaterial);
  scene.add(launcher);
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
    const positions = simulation.bodies.map((body, index) => {
      const position = body.translation();
      transform.position.copy(position);
      transform.quaternion.copy(body.rotation());
      transform.updateMatrix();
      cubes.setMatrixAt(index, transform.matrix);
      cubes.setColorAt(index, body.userData.colour);
      numbers.setX(index, body.userData.number);
      return position;
    });
    cubes.instanceMatrix.needsUpdate = true;
    cubes.instanceColor.needsUpdate = true;
    numbers.needsUpdate = true;
    contacts.update(positions);
    launcherNumber.value = simulation.readyNumber;
    launcherColour.value.copy(simulation.readyColour);
  }
  return { scene, camera, key, sync, launcher };
}

let { scene, camera, key, sync, launcher } = createScene();
let sceneDisposed = false;
let viewTop = 6.9;

// Keep the composition fully visible at narrow and wide aspect ratios.
function fitViewport(activeRenderer) {
  const width = Math.max(1, canvas.clientWidth);
  const height = Math.max(1, canvas.clientHeight);
  const aspect = width / height;
  viewTop = Math.max(13.8, 15.5 / aspect) / 2;
  const distance = cameraDistance(viewTop);
  const target = new THREE.Vector3(0, CAMERA_TARGET_Y, 0);
  camera.aspect = aspect;
  camera.position.setScalar(distance / Math.sqrt(3)).add(target);
  camera.lookAt(target);
  camera.far = distance + viewTop * 3 + 40;
  scene.fog.near = distance + 1.4;
  scene.fog.far = distance + 55;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  gesture = undefined;
  launcher.position.copy(launcherPosition(viewTop));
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
  if (simulation.active && simulation.advance(delta, viewTop)) needsRender = true;
  if (needsRender) draw();
  if (!simulation.active) {
    renderer.setAnimationLoop(null);
    previousTime = undefined;
  }
}

let gesture;
function launcherUnitsPerPixel() {
  const depth = -launcher.position.clone().applyMatrix4(camera.matrixWorldInverse).z;
  return 2 * viewTop * depth / cameraDistance(viewTop) / Math.max(1, canvas.clientHeight);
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
  if (!renderer || disposed || gesture || event.button !== 0 || event.isPrimary === false || !overLauncher(event)) return;
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp };
  canvas.style.cursor = 'grabbing';
  try { canvas.setPointerCapture(event.pointerId); } catch { /* Capture may be unavailable. */ }
}

function moveLauncher(event) {
  const scale = launcherUnitsPerPixel();
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const offset = right.multiplyScalar((event.clientX - gesture.x) * scale)
    .addScaledVector(up, (gesture.y - event.clientY) * scale).clampLength(0, 1.25);
  launcher.position.copy(launcherPosition(viewTop)).add(offset);
}

function moveDrag(event) {
  if (!renderer || disposed) return;
  if (gesture) {
    if (event.pointerId !== gesture.id) return;
    if (!recordDragMotion(gesture, { x: event.clientX, y: event.clientY, time: event.timeStamp })) return;
    moveLauncher(event);
    needsRender = true;
    draw();
  } else if (event.pointerType === 'mouse') {
    canvas.style.cursor = overLauncher(event) ? 'grab' : 'default';
  }
}

function endDrag(event) {
  if (disposed || !gesture || event.pointerId !== gesture.id) return;
  const end = { x: event.clientX, y: event.clientY, time: event.timeStamp };
  recordDragMotion(gesture, end);
  const impulse = event.button === 0 && event.isPrimary !== false && throwFromDrag(gesture, end, canvas.clientHeight);
  const wasActive = simulation.active;
  if (impulse) {
    moveLauncher(event);
    simulation.addBlock(impulse, launcher.position);
  }
  cancelDrag();
  if (!wasActive && simulation.active && renderer && !document.hidden) {
    previousTime = undefined;
    renderer.setAnimationLoop(animate);
  }
}

function cancelDrag(event) {
  if (!gesture || (event?.type === 'pointercancel' && event.pointerId !== gesture.id)) return;
  gesture = undefined;
  launcher.position.copy(launcherPosition(viewTop));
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
  if (simulation.active) renderer.setAnimationLoop(animate);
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
  ({ scene, camera, key, sync, launcher } = createScene());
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
await startRenderer(forceWebGL || !navigator.gpu);
