import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { contactShadows, studioEnvironment } from './studio-lighting.js';
import { createFallingCubes, CUBE_SIZE, CUBE_RADIUS, PLATFORM_SIZE, CLIFF_DEPTH } from './physics.js';
import { throwFromDrag } from './throw-gesture.js';
import './style.css';

let canvas = document.getElementById('isometric');
const simulation = await createFallingCubes();
function createScene() {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#d8d8d8', 36, 90);
  scene.environment = studioEnvironment();
  scene.environmentIntensity = .65;

  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, .1, 100);
  const target = new THREE.Vector3(0, .9, 0);
  camera.position.copy(target).add(new THREE.Vector3(20, 20, 20));
  camera.lookAt(target);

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
  const material = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: .93, metalness: 0, specularIntensity: .08 });
  const transform = new THREE.Object3D();
  const colour = new THREE.Color();
  let capacity = Math.max(64, simulation.bodies.length);
  let cubes;
  let contacts;

  function allocateBatches() {
    if (cubes) {
      scene.remove(cubes, contacts.mesh);
      cubes.dispose();
      contacts.dispose();
    }
    cubes = new THREE.InstancedMesh(geometry, material, capacity);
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
      return position;
    });
    cubes.instanceMatrix.needsUpdate = true;
    cubes.instanceColor.needsUpdate = true;
    contacts.update(positions);
  }
  return { scene, camera, key, sync };
}

let { scene, camera, key, sync } = createScene();
let sceneDisposed = false;

// Keep the composition fully visible at narrow and wide aspect ratios.
function fitViewport(activeRenderer) {
  const width = Math.max(1, canvas.clientWidth);
  const height = Math.max(1, canvas.clientHeight);
  const aspect = width / height;
  const span = Math.max(13.8, 15.5 / aspect);
  camera.left = -span * aspect / 2;
  camera.right = span * aspect / 2;
  camera.top = span / 2;
  camera.bottom = -span / 2;
  camera.updateProjectionMatrix();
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
  if (simulation.advance(delta, camera.top)) {
    needsRender = true;
    draw();
  }
  if (!simulation.active) {
    renderer.setAnimationLoop(null);
    previousTime = undefined;
  }
}

let gesture;
function beginDrag(event) {
  if (event.button !== 0 || event.isPrimary === false || disposed) return;
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp };
  if (event.target === canvas) {
    try { canvas.setPointerCapture(event.pointerId); } catch { /* Capture may be unavailable. */ }
  }
}

function endDrag(event) {
  if (disposed || !gesture || event.pointerId !== gesture.id) return;
  const start = gesture;
  gesture = undefined;
  if (event.button !== 0 || event.isPrimary === false) return;
  const impulse = throwFromDrag(start,
    { x: event.clientX, y: event.clientY, time: event.timeStamp },
    Math.min(canvas.clientWidth, canvas.clientHeight));
  if (!impulse) return;
  const wasActive = simulation.active;
  simulation.addBlock(impulse);
  if (!wasActive && renderer && !document.hidden) {
    previousTime = undefined;
    renderer.setAnimationLoop(animate);
  }
}

function cancelDrag() { gesture = undefined; }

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
  ({ scene, camera, key, sync } = createScene());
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
document.addEventListener('pointerup', endDrag, pointerOptions);
document.addEventListener('pointercancel', cancelDrag, pointerOptions);
window.addEventListener('blur', cancelDrag);
document.addEventListener('visibilitychange', resume);
window.addEventListener('pageshow', resume);
window.addEventListener('pagehide', onPageHide);
import.meta.hot?.dispose(dispose);

const forceWebGL = new URLSearchParams(location.search).get('renderer') === 'webgl';
await startRenderer(forceWebGL || !navigator.gpu);
