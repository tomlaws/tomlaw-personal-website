import * as THREE from 'three/webgpu';
import { attribute, bumpMap, float, mix, normalView, normalWorld, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { contactShadows, studioEnvironment } from './studio-lighting.js';
import { createFallingCubes, createVictoryPhysics, isArenaCube, CUBE_SIZE, CUBE_RADIUS, PLATFORM_SIZE, PLATFORM_RADIUS, CLIFF_DEPTH } from './physics.js';
import { CAMERA_TARGET_Y, aimedThrow, arenaSwipeTarget, ballisticVelocity, cameraDistance, classifyLauncherGesture, computerViewForTarget, countdownShake, launcherMarginForViewport, playerLauncherMarginForViewport, launcherPosition, opponentLauncherPosition, opponentThrowVelocity, recordDragMotion, releasedAim, rotateAroundY } from './throw-gesture.js';
import { createGameUI } from './game-ui.js';
import { createTakeoverEffects } from './takeover-effects.js';
import { createFireSpreadEffects } from './fire-spread-effects.js';
import { impactMarker } from './impact-marker.js';
import { createFallCueTracker } from './fall-cues.js';
import { createMatch, draggedHandPosition, handSpacingForViewport, MATCH_ROUNDS, movingHandOffset, nearestHandIndex, SPARK_TRANSFER_MS, TURN_SECONDS } from './match.js';
import { advanceVictoryMotion, createVictoryFireworks, createVictorySpread, victoryColumn, victoryCube, VICTORY_DURATION, VICTORY_LAUNCH_AT } from './victory.js';
import fredokaUrl from '@fontsource/fredoka/files/fredoka-latin-700-normal.woff2?url';
import './style.css';

// Load alongside the physics engine; the atlas can render immediately with a
// fallback and refresh when the local font finishes loading.
const cubeFontReady = new FontFace('Cube Fredoka', `url(${fredokaUrl})`, { weight: '700' }).load()
  .then(font => { document.fonts.add(font); return true; })
  .catch(() => false);
const NEUTRAL_COLUMN_COLOUR = '#6e777d';
let canvas = document.getElementById('isometric');
const simulation = await createFallingCubes(Math.random, { fireChance: 0 });
let match;
let ui;
let lastMatchView = '';
let lastMatchUi = '';
let lastReadyCube = '';
let lastLeader = null;
let playerColours = {};
let computerAim;
let victory;
let victorySpread;
const fallCueTracker = createFallCueTracker();
const handMotion = { value: 0, target: 0, count: 0, active: false, dragging: false, dragStart: 0 };

// One small atlas covers all six numerals and a blank tile for the initial pile.
function createNumberAtlas() {
  const tileSize = 128;
  const image = document.createElement('canvas');
  image.width = tileSize * 8;
  image.height = tileSize;
  const context = image.getContext('2d');
  function paint(font) {
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, image.width, image.height);
    // The grey mark modulates the cube colour and supplies the engraved bump.
    context.fillStyle = '#b6b6b6';
    context.font = `700 84px ${font}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    for (let number = 1; number <= 6; number++) {
      context.fillText(String(number), (number + .5) * tileSize, tileSize * .52);
    }
  }
  paint('system-ui, sans-serif');
  const atlas = new THREE.CanvasTexture(image);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 4;
  cubeFontReady.then(loaded => {
    if (!loaded || disposed) return;
    paint('"Cube Fredoka", system-ui, sans-serif');
    atlas.needsUpdate = true;
    needsRender = true;
    draw();
  });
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

  // The rounded column uses a frosted top and a more translucent reflective side.
  const columnFadeStart = uniform(-3);
  const columnFadeEnd = uniform(-10);
  const platformMaterial = new THREE.MeshPhysicalNodeMaterial({ color: NEUTRAL_COLUMN_COLOUR, roughness: .3,
    metalness: 0, transparent: true, depthWrite: true, alphaTest: .005 });
  const topSurface = smoothstep(.12, .9, normalWorld.y);
  const sideSurface = float(1).sub(topSurface);
  const columnEdge = float(1).sub(normalView.z.abs()).pow(2);
  platformMaterial.roughnessNode = mix(.28, .8, topSurface);
  platformMaterial.specularIntensityNode = mix(.8, .12, topSurface);
  platformMaterial.opacityNode = smoothstep(columnFadeEnd, columnFadeStart, positionWorld.y)
    .mul(mix(.74, 1, topSurface).add(columnEdge.mul(.13).mul(sideSurface)));
  platformMaterial.emissiveNode = vec3(.12, .16, .19).mul(columnEdge).mul(sideSurface);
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
  const handColour = uniform(new THREE.Color('#ffffff'));
  const opponentPreviewColour = uniform(new THREE.Color('#ffffff'));
  function createPreview(previewColour) {
    const number = uniform(0);
    const brightness = uniform(.78);
    const previewMaterial = material.clone();
    const mark = texture(atlas, vec2(faceUV.x.add(number).div(8), faceUV.y));
    previewMaterial.colorNode = mark.rgb.mul(previewColour).mul(brightness);
    previewMaterial.normalNode = bumpMap(mark, float(.035));
    const mesh = new THREE.Mesh(geometry, previewMaterial);
    mesh.scale.setScalar(.7);
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, number, brightness };
  }
  const handPreviews = Array.from({ length: MATCH_ROUNDS }, () => createPreview(handColour));
  const opponentPreview = createPreview(opponentPreviewColour);
  // A rounded, view-dependent rim and a few embers mark the spreading cube.
  const glowMaterial = new THREE.MeshBasicNodeMaterial({ color: '#ffffff', transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending });
  glowMaterial.opacityNode = float(1).sub(normalView.z.abs()).pow(1.35).mul(1.1);
  const emberCanvas = document.createElement('canvas');
  emberCanvas.width = emberCanvas.height = 32;
  const emberContext = emberCanvas.getContext('2d');
  const emberGlow = emberContext.createRadialGradient(16, 16, 0, 16, 16, 16);
  emberGlow.addColorStop(0, 'rgba(255, 255, 255, .95)');
  emberGlow.addColorStop(.25, 'rgba(255, 255, 255, .8)');
  emberGlow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  emberContext.fillStyle = emberGlow;
  emberContext.fillRect(0, 0, 32, 32);
  const emberTexture = new THREE.CanvasTexture(emberCanvas);
  emberTexture.colorSpace = THREE.SRGBColorSpace;
  const fireSpreadEffects = createFireSpreadEffects(scene, emberTexture);
  const emberMaterial = new THREE.SpriteMaterial({ map: emberTexture, transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending });
  const haloCanvas = document.createElement('canvas');
  haloCanvas.width = haloCanvas.height = 64;
  const haloContext = haloCanvas.getContext('2d');
  const haloGradient = haloContext.createRadialGradient(32, 32, 5, 32, 32, 32);
  haloGradient.addColorStop(0, 'rgba(255, 255, 255, .46)');
  haloGradient.addColorStop(.55, 'rgba(255, 255, 255, .28)');
  haloGradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
  haloContext.fillStyle = haloGradient;
  haloContext.fillRect(0, 0, 64, 64);
  const haloTexture = new THREE.CanvasTexture(haloCanvas);
  haloTexture.colorSpace = THREE.SRGBColorSpace;
  const haloMaterial = new THREE.SpriteMaterial({ map: haloTexture, transparent: true, depthWrite: false });
  scene.userData.flameTemplates = [glowMaterial, emberMaterial, haloMaterial];
  const flameBehind = new THREE.Vector3();
  function createFlame() {
    const group = new THREE.Group();
    const [rimMaterial, sparkMaterial, auraMaterial] = scene.userData.flameTemplates.map(template => template.clone());
    group.userData.materials = [rimMaterial, sparkMaterial, auraMaterial];
    const rim = new THREE.Mesh(geometry, rimMaterial);
    rim.scale.setScalar(1.025);
    group.add(rim);
    for (let i = 0; i < 4; i++) group.add(new THREE.Sprite(sparkMaterial));
    const halo = new THREE.Sprite(auraMaterial);
    halo.position.set(-.65, -.65, -.65);
    halo.scale.set(2.25, 2.25, 1);
    group.add(halo);
    group.userData.halo = halo;
    return group;
  }
  function updateFlame(group, position, rotation, time, cubeColour) {
    group.position.copy(position);
    group.children[0].quaternion.copy(rotation);
    // The halo belongs behind the cube from the current camera angle.
    group.userData.halo.position.copy(flameBehind);
    for (const flameMaterial of group.userData.materials) flameMaterial.color.copy(cubeColour);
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
  const handFlames = handPreviews.map(() => {
    const flame = createFlame();
    flame.visible = false;
    scene.add(flame);
    return flame;
  });
  const opponentFlame = createFlame();
  opponentFlame.visible = false;
  scene.add(opponentFlame);
  const cameraRight = new THREE.Vector3();
  const bodyFlames = new Map();
  const takeoverEffects = createTakeoverEffects(scene);
  const takeoverGlow = new THREE.Color();
  material.emissiveNode = cubeMark.rgb.mul(attribute('takeoverGlow', 'vec3'));
  // A second instance batch provides translucent faces and studio reflections.
  // It becomes identical to the solid cube material as the colour wave fills it.
  const glassFill = attribute('glassFill', 'float');
  const glassness = float(1).sub(glassFill);
  const glassEdge = float(1).sub(normalView.z.abs()).pow(2);
  const glassMaterial = new THREE.MeshPhysicalNodeMaterial({
    color: '#ffffff', roughness: .23, metalness: 0, transparent: true, depthWrite: false,
  });
  glassMaterial.roughnessNode = mix(.23, .93, glassFill);
  glassMaterial.specularIntensityNode = mix(.85, .08, glassFill);
  glassMaterial.opacityNode = mix(.68, 1, glassFill).add(glassEdge.mul(.18).mul(glassness));
  glassMaterial.emissiveNode = vec3(.30, .35, .40).mul(glassEdge).mul(glassness);
  const spillColour = new THREE.Color();
  const celebrationAxis = new THREE.Vector3(1, 1, 1).normalize();
  const transform = new THREE.Object3D();
  const colour = new THREE.Color();
  let capacity = Math.max(64, simulation.bodies.length);
  let cubes;
  let glassCubes;
  let glassFills;
  let numbers;
  let takeoverColours;
  let contacts;

  function allocateBatches() {
    if (cubes) {
      scene.remove(cubes, glassCubes, contacts.mesh);
      cubes.dispose();
      cubes.geometry.dispose();
      glassCubes.dispose();
      glassCubes.geometry.dispose();
      contacts.dispose();
    }
    const cubeGeometry = geometry.clone();
    numbers = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    numbers.setUsage(THREE.DynamicDrawUsage);
    cubeGeometry.setAttribute('cubeNumber', numbers);
    takeoverColours = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    takeoverColours.setUsage(THREE.DynamicDrawUsage);
    cubeGeometry.setAttribute('takeoverGlow', takeoverColours);
    cubes = new THREE.InstancedMesh(cubeGeometry, material, capacity);
    cubes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    cubes.setColorAt(0, colour.set('#303030'));
    cubes.instanceColor.setUsage(THREE.DynamicDrawUsage);
    cubes.castShadow = true;
    cubes.receiveShadow = true;
    cubes.frustumCulled = false;
    cubes.count = 0;
    scene.add(cubes);
    const glassGeometry = geometry.clone();
    glassFills = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    glassFills.setUsage(THREE.DynamicDrawUsage);
    glassGeometry.setAttribute('glassFill', glassFills);
    glassCubes = new THREE.InstancedMesh(glassGeometry, glassMaterial, capacity);
    glassCubes.name = 'neutral-glass-cubes';
    glassCubes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    glassCubes.setColorAt(0, colour.set('#46535b'));
    glassCubes.instanceColor.setUsage(THREE.DynamicDrawUsage);
    glassCubes.castShadow = true;
    glassCubes.receiveShadow = true;
    glassCubes.frustumCulled = false;
    glassCubes.count = 0;
    glassCubes.renderOrder = 2;
    scene.add(glassCubes);
    contacts = contactShadows(capacity, CUBE_SIZE, PLATFORM_SIZE);
    scene.add(contacts.mesh);
  }
  allocateBatches();

  function sync() {
    camera.getWorldDirection(flameBehind).multiplyScalar(.65 * Math.sqrt(3));
    if (simulation.bodies.length > capacity) {
      capacity = Math.max(capacity * 2, simulation.bodies.length);
      allocateBatches();
    }
    const column = victory ? victoryColumn(victory.elapsed) : { scale: 1, top: 0 };
    platform.scale.set(column.scale, column.scale, column.scale);
    platform.position.y = column.top - CLIFF_DEPTH * column.scale / 2;
    floor.scale.set(column.scale, column.scale, 1);
    floor.position.y = column.top + .002;
    const time = performance.now();
    const fireSources = simulation.bodies.filter(body => !victory && body.userData.ownWave?.fire && body.userData.ownWave.remaining > 0)
      .map(body => ({ position: body.translation(), colour: body.userData.colour }));
    const showHand = match?.state.phase === 'turn' && match.state.player === 'human';
    const reward = match?.state.phase === 'settling' ? match.state.reward : null;
    const rewardingHuman = reward && match.state.player === 'human';
    const rewardingComputer = reward && match.state.player === 'computer';
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (takeoverEffects.active) takeoverEffects.update(time, reducedMotion);
    const rewardAge = reward ? time - reward.startedAt : 0;
    const emberProgress = reducedMotion ? 1 : THREE.MathUtils.clamp((rewardAge - 130) / 420, 0, 1);
    const rewardPulse = reducedMotion ? 0 : Math.sin(Math.PI * THREE.MathUtils.clamp((rewardAge - 550) / 350, 0, 1));
    const shake = showHand && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? countdownShake(match.state.remaining, time) : 0;
    // Turn the ready cube and the whole hand with the changing view while
    // retaining their screen position for selection and aiming.
    launcher.rotation.y = -orbitAngle;
    launcher.rotation.z = shake;
    const handMoving = showHand && (handMotion.dragging || Math.abs(handMotion.target - handMotion.value) > .001);
    launcher.visible = match?.state.phase === 'turn' && !handMoving;
    if (launcher.visible && simulation.readyFire) fireSources.push({ position: launcher.position, colour: simulation.readyColour });
    let solidCount = 0;
    const glassEntries = [];
    function paintCube(body, position, celebration, fill, index) {
      transform.position.copy(position);
      transform.quaternion.copy(position.rotation ?? body.rotation());
      if (celebration && !position.rotation) transform.rotateOnAxis(celebrationAxis, position.spin);
      transform.updateMatrix();
      const batch = fill < 1 ? glassCubes : cubes;
      batch.setMatrixAt(index, transform.matrix);
      colour.copy(body.userData.colour);
      let intensity = 0;
      for (const source of fireSources) {
        const distance = Math.hypot(position.x - source.position.x, position.y - source.position.y, position.z - source.position.z);
        const candidate = distance > .05 ? .12 * Math.max(0, 1 - distance / 2) : 0;
        if (candidate > intensity) { intensity = candidate; spillColour.copy(source.colour); }
      }
      batch.setColorAt(index, colour.lerp(spillColour, intensity));
      if (fill < 1) glassFills.setX(index, fill);
      else {
        numbers.setX(index, body.userData.number);
        takeoverEffects.glow(body, time, takeoverGlow, reducedMotion || Boolean(victory));
        takeoverColours.setXYZ(index, takeoverGlow.r, takeoverGlow.g, takeoverGlow.b);
      }
    }
    const positions = simulation.bodies.map(body => {
      const celebration = victory?.positions.get(body.handle);
      if (celebration && victory.motionComplete) return body.translation();
      const position = celebration ? victory.motion?.get(body.handle) ?? victoryCube(victory.elapsed, celebration.index, celebration.position) : body.translation();
      const state = body.userData;
      // Use the same easing as the existing colour wave, including victory.
      const fill = state.player !== null ? 1 : victorySpread ? victorySpread.progressFor(body) : THREE.MathUtils.smoothstep(state.pendingWave?.player ? state.progress : 0, 0, 1);
      if (fill < 1) {
        const depth = flameBehind.x * position.x + flameBehind.y * position.y + flameBehind.z * position.z;
        glassEntries.push({ body, position, celebration, fill, depth });
      } else paintCube(body, position, celebration, 1, solidCount++);
      return position;
    });
    // Three sorts transparent meshes, so sort the individual glass instances here.
    glassEntries.sort((a, b) => b.depth - a.depth);
    glassEntries.forEach(({ body, position, celebration, fill }, index) => paintCube(body, position, celebration, fill, index));
    cubes.count = solidCount;
    glassCubes.count = glassEntries.length;
    cubes.visible = solidCount > 0;
    glassCubes.visible = glassEntries.length > 0;
    if (solidCount) {
      cubes.instanceMatrix.needsUpdate = true;
      cubes.instanceColor.needsUpdate = true;
      numbers.needsUpdate = true;
      takeoverColours.needsUpdate = true;
    }
    if (glassEntries.length) {
      glassCubes.instanceMatrix.needsUpdate = true;
      glassCubes.instanceColor.needsUpdate = true;
      glassFills.needsUpdate = true;
    }
    contacts.mesh.visible = !victory || victory.elapsed < 1.98;
    contacts.mesh.position.y = column.top;
    contacts.update(positions);
    launcherNumber.value = simulation.readyNumber;
    launcherColour.value.copy(simulation.readyColour);
    launcherFlame.visible = launcher.visible && simulation.readyFire;
    if (launcherFlame.visible) updateFlame(launcherFlame, launcher.position, launcher.quaternion, time, simulation.readyColour);
    for (const flame of handFlames) flame.visible = false;
    let rewardTarget;
    if (showHand || rewardingHuman) {
      const hand = match.state.humanHand;
      const selected = match.state.selectedIndex;
      const step = handSpacing();
      const base = showHand ? launcher.position : launcherPosition(viewTop, cameraTargetY, playerLaunchMargin, orbitAngle);
      const centre = screenPosition(base);
      const pixelsToWorld = launcherUnitsPerPixel();
      handColour.value.set(playerColours.human);
      cameraRight.setFromMatrixColumn(camera.matrixWorld, 0);
      const targets = hand.map((cube, index) => {
        const offset = showHand ? movingHandOffset(index, handMotion.value, hand.length) : index - (hand.length - 1) / 2;
        const preview = handPreviews[index];
        const rewarded = rewardingHuman && index === reward.index;
        const centreWeight = showHand ? Math.max(0, 1 - Math.abs(offset)) : rewarded ? .75 : 0;
        const scale = (.7 + .3 * centreWeight) * (1 + (rewarded ? .25 * rewardPulse : 0));
        preview.mesh.visible = Boolean(rewardingHuman || handMoving || index !== selected);
        preview.mesh.scale.setScalar(scale);
        preview.mesh.rotation.y = -orbitAngle;
        preview.mesh.rotation.z = showHand && index === selected ? shake : 0;
        preview.number.value = cube.number;
        preview.brightness.value = .78 + .22 * centreWeight + (rewarded ? .4 * rewardPulse : 0);
        preview.mesh.position.copy(base).addScaledVector(cameraRight, offset * step * pixelsToWorld);
        if (cube.fire && preview.mesh.visible && (!rewarded || emberProgress >= 1)) {
          const flame = handFlames[index];
          flame.visible = true;
          flame.scale.setScalar(scale);
          updateFlame(flame, preview.mesh.position, preview.mesh.quaternion, time, handColour.value);
        }
        const target = { x: centre.x + offset * step, y: centre.y };
        if (rewarded) rewardTarget = target;
        return target;
      });
      for (let index = hand.length; index < handPreviews.length; index++) handPreviews[index].mesh.visible = false;
      if (showHand) ui.positionHand(targets, Math.min(step * .8, Math.max(48, .7 * Math.SQRT2 / pixelsToWorld)), step);
    } else {
      for (const preview of handPreviews) preview.mesh.visible = false;
    }
    opponentPreview.mesh.visible = Boolean(rewardingComputer);
    opponentFlame.visible = false;
    if (opponentPreview.mesh.visible) {
      const cube = { number: reward.number, fire: true };
      const scale = 1 + (rewardingComputer ? .25 * rewardPulse : 0);
      opponentPreviewColour.value.set(playerColours.computer);
      opponentPreview.number.value = cube.number;
      opponentPreview.brightness.value = 1 + (rewardingComputer ? .4 * rewardPulse : 0);
      opponentPreview.mesh.position.copy(opponentLauncherPosition(viewTop, cameraTargetY, launchMargin, orbitAngle));
      opponentPreview.mesh.rotation.y = -orbitAngle;
      opponentPreview.mesh.scale.setScalar(scale);
      if (cube.fire && (!rewardingComputer || emberProgress >= 1)) {
        opponentFlame.visible = true;
        opponentFlame.scale.setScalar(scale);
        updateFlame(opponentFlame, opponentPreview.mesh.position, opponentPreview.mesh.quaternion, time, opponentPreviewColour.value);
      }
      if (rewardingComputer) rewardTarget = screenPosition(opponentPreview.mesh.position);
    }
    ui.positionRewardEmber(rewardTarget, emberProgress);
    fireSpreadEffects.update(simulation.bodies, camera, reducedMotion || Boolean(victory));
    const burning = new Set();
    for (const body of simulation.bodies) {
      const state = body.userData;
      const spreading = state.pendingWave?.fire && state.progress < 1;
      if (victory || (!spreading && (!state.ownWave?.fire || state.ownWave.remaining <= 0))) continue;
      burning.add(body.handle);
      let flame = bodyFlames.get(body.handle);
      if (!flame) {
        flame = createFlame();
        bodyFlames.set(body.handle, flame);
        scene.add(flame);
      }
      updateFlame(flame, body.translation(), body.rotation(), time, spreading ? state.targetColour : state.colour);
    }
    for (const [handle, flame] of bodyFlames) {
      if (!burning.has(handle)) {
        scene.remove(flame);
        for (const flameMaterial of flame.userData.materials) flameMaterial.dispose();
        bodyFlames.delete(handle);
      }
    }
  }
  return { scene, camera, key, sync, launcher, columnFadeStart, columnFadeEnd, platformMaterial, takeoverEffects };
}

let { scene, camera, key, sync, launcher, columnFadeStart, columnFadeEnd, platformMaterial, takeoverEffects } = createScene();
const neutralColumn = new THREE.Color(NEUTRAL_COLUMN_COLOUR);
const targetColumn = neutralColumn.clone();
let sceneDisposed = false;
let viewTop = 6.9;
let cameraTargetY = CAMERA_TARGET_Y;
let touchAiming = false;
let launchMargin = 2.25;
let playerLaunchMargin = 2.25;
let orbitAngle = 0;
let orbitTarget = 0;
let orbitGesture;

function updateCameraOrbit() {
  const base = cameraDistance(viewTop) / Math.sqrt(3);
  const position = rotateAroundY({ x: base, y: base, z: base }, orbitAngle);
  camera.position.set(position.x, position.y + cameraTargetY, position.z);
  camera.lookAt(0, cameraTargetY, 0);
  camera.updateMatrixWorld(true);
  if (match?.state.phase === 'turn') {
    launcher.position.copy(match.state.player === 'computer'
      ? opponentLauncherPosition(viewTop, cameraTargetY, launchMargin, orbitAngle)
      : launcherPosition(viewTop, cameraTargetY, playerLaunchMargin, orbitAngle));
  }
  needsRender = true;
}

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
  const safeArea = getComputedStyle(document.documentElement);
  const safeTop = Math.max(0, parseFloat(safeArea.getPropertyValue('--safe-top')) || 0);
  const safeBottom = Math.max(0, parseFloat(safeArea.getPropertyValue('--safe-bottom')) || 0);
  launchMargin = launcherMarginForViewport(viewTop, height, width <= 600, safeTop);
  playerLaunchMargin = playerLauncherMarginForViewport(viewTop, height, width <= 600, safeBottom);
  columnFadeStart.value = -viewTop * .35;
  columnFadeEnd.value = -viewTop * 1.05;
  const distance = cameraDistance(viewTop);
  camera.left = -viewTop * aspect;
  camera.right = viewTop * aspect;
  camera.top = viewTop;
  camera.bottom = -viewTop;
  updateCameraOrbit();
  camera.far = distance + viewTop * 3 + 40;
  scene.fog.near = distance + 1.4;
  scene.fog.far = distance + 55;
  camera.updateProjectionMatrix();
  gesture = undefined;
  orbitGesture = undefined;
  launcher.position.copy(match?.state.player === 'computer' && match.state.phase === 'turn'
    ? opponentLauncherPosition(viewTop, cameraTargetY, launchMargin, orbitAngle) : launcherPosition(viewTop, cameraTargetY, playerLaunchMargin, orbitAngle));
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
  let orbitTransitioning = false;
  if (!orbitGesture && !gesture && Math.abs(orbitTarget - orbitAngle) > .0001) {
    orbitAngle += (orbitTarget - orbitAngle) * (1 - Math.exp(-12 * Math.min(delta, .1)));
    if (Math.abs(orbitTarget - orbitAngle) < .001) orbitAngle = orbitTarget;
    updateCameraOrbit();
    orbitTransitioning = orbitAngle !== orbitTarget;
  }
  const columnTransitioning = Math.abs(platformMaterial.color.r - targetColumn.r) + Math.abs(platformMaterial.color.g - targetColumn.g)
      + Math.abs(platformMaterial.color.b - targetColumn.b) > .001;
  if (columnTransitioning) {
    platformMaterial.color.lerp(targetColumn, 1 - Math.exp(-Math.min(delta, .1) * 2));
    needsRender = true;
  }
  if (match?.state.phase === 'turn' && match.state.player === 'computer') {
    const base = opponentLauncherPosition(viewTop, cameraTargetY, launchMargin, orbitAngle);
    const elapsed = TURN_SECONDS * 1000 - (match.state.deadline - timestamp);
    const windup = THREE.MathUtils.clamp((elapsed - 450) / 800, 0, 1);
    const reach = windup * windup * .9;
    const distance = Math.max(.001, Math.hypot(base.x, base.z));
    launcher.position.set(base.x - base.x / distance * reach, base.y, base.z - base.z / distance * reach);
    if (computerAim && timestamp - lastComputerPreview >= 80) {
      showTrajectory(launcher.position, opponentThrowVelocity(launcher.position, computerAim), 'var(--computer-colour)');
      lastComputerPreview = timestamp;
    }
    needsRender = true;
  }
  match?.tick(timestamp);
  if (match && !victory && match.state.phase !== 'finished') {
    fallCueTracker.update(simulation.bodies, (body, owner) => {
      const point = screenPosition(body.translation());
      ui.showFallCue(point.x, point.y, playerColours[owner]);
    });
  } else fallCueTracker.clear();
  if (takeoverEffects.active) needsRender = true;
  if (handMotion.active && Math.abs(handMotion.target - handMotion.value) > .001) {
    handMotion.value += (handMotion.target - handMotion.value) * (1 - Math.exp(-12 * Math.min(delta, .1)));
    if (Math.abs(handMotion.target - handMotion.value) <= .001) handMotion.value = handMotion.target;
    needsRender = true;
  }
  let completedVictory;
  if (victory && (!victory.finished || !victory.motionComplete)) {
    const previousElapsed = victory.elapsed;
    const step = Math.max(0, Math.min(delta, .1));
    if (!victory.finished) victory.elapsed += step;
    if (!victory.motion && victory.elapsed >= VICTORY_LAUNCH_AT) {
      const entries = Array.from(victory.positions, ([handle, entry]) => {
        const position = victoryCube(VICTORY_LAUNCH_AT, entry.index, entry.position);
        const distance = Math.hypot(entry.position.x, entry.position.z);
        const angle = entry.index * 2.399963;
        const dx = distance > .2 ? entry.position.x / distance : Math.cos(angle);
        const dz = distance > .2 ? entry.position.z / distance : Math.sin(angle);
        const speed = 2.1 + (entry.index % 5) * .25;
        return { handle, position, rotation: entry.rotation,
          velocity: { x: dx * speed, y: 5.8 + (entry.index % 6) * .35, z: dz * speed },
          angularVelocity: { x: 1.4 + entry.index % 3, y: .6 + (entry.index % 4) * .4, z: 1.2 + (entry.index % 5) * .3 } };
      });
      victory.motion = createVictoryPhysics(entries);
    }
    advanceVictoryMotion(victory, step, previousElapsed, camera, !needsResize);
    if (!victory.finished) {
      victorySpread.update(victory.elapsed);
      victory.fireworks.update(victory.elapsed);
    }
    needsRender = true;
    if (!victory.finished && victory.elapsed >= VICTORY_DURATION) {
      completedVictory = victory.result;
      victory.fireworks.dispose();
      victory.finished = true;
    }
  }
  if ((match?.state.phase === 'turn' && simulation.readyFire) ||
      (match?.state.phase === 'settling' && match.state.reward)) needsRender = true;
  if (match?.state.phase === 'turn' && match.state.player === 'human' && match.state.remaining < 3 &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches) needsRender = true;
  if (needsRender) draw();
  if (completedVictory) ui.finish(completedVictory);
  if ((!simulation.active || victory?.finished) && !columnTransitioning && !orbitTransitioning && (!victory || (victory.finished && victory.motionComplete)) && (!match || match.state.phase === 'finished')) {
    renderer.setAnimationLoop(null);
    previousTime = undefined;
  }
}

let gesture;
let aimRestTimer;
let aimFrame;
let pendingAim;
let lastComputerPreview = -Infinity;
const trajectoryProjection = new THREE.Vector3();
function launcherUnitsPerPixel() {
  return 2 * viewTop / Math.max(1, canvas.clientHeight);
}

function handSpacing() {
  return handSpacingForViewport(canvas.clientWidth, launcherUnitsPerPixel());
}

function screenPosition(position) {
  const bounds = canvas.getBoundingClientRect();
  const projected = new THREE.Vector3(position.x, position.y, position.z).project(camera);
  return { x: bounds.left + (projected.x + 1) * bounds.width / 2,
    y: bounds.top + (1 - projected.y) * bounds.height / 2 };
}

function showTrajectory(origin, velocity, colour) {
  const bounds = canvas.getBoundingClientRect();
  const project = point => {
    trajectoryProjection.set(point.x, point.y, point.z).project(camera);
    return { x: bounds.left + (trajectoryProjection.x + 1) * bounds.width / 2,
      y: bounds.top + (1 - trajectoryProjection.y) * bounds.height / 2 };
  };
  const prediction = simulation.previewShot(velocity, origin);
  const points = prediction.points.map(project);
  const marker = prediction.hit ? impactMarker(prediction.surface, prediction.points.at(-1), project) : null;
  const launcherRadius = CUBE_SIZE * Math.sqrt(3) / (2 * launcherUnitsPerPixel()) + 8;
  ui.showAim(points, marker, colour, launcherRadius);
}

function scheduleHumanAim(end) {
  pendingAim = end;
  if (aimFrame !== undefined) return;
  aimFrame = requestAnimationFrame(() => {
    aimFrame = undefined;
    if (!gesture || gesture.mode !== 'throw' || !pendingAim) return;
    const origin = launcherPosition(viewTop, cameraTargetY, playerLaunchMargin, orbitAngle);
    const velocity = aimedThrow(gesture, pendingAim, origin, canvas.clientHeight, launcherUnitsPerPixel(), orbitAngle);
    if (velocity) {
      showTrajectory(origin, velocity);
      // Release exactly the velocity the player saw, even if their finger
      // slows down between the last displayed frame and pointer-up.
      gesture.preview = { origin, velocity };
    }
    else ui.hideAim();
  });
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
  if (!renderer || disposed || !match || match.state.phase === 'finished' || gesture || orbitGesture || event.button !== 0 || event.isPrimary === false) return;
  if (event.target !== canvas) return;
  if (match.state.phase === 'turn' && match.state.player === 'computer') return;
  if (match.state.phase !== 'turn' || match.state.player !== 'human' || !overLauncher(event)) {
    orbitGesture = { id: event.pointerId, x: event.clientX, y: event.clientY, angle: orbitAngle, base: orbitTarget };
    canvas.style.cursor = 'grabbing';
    try { canvas.setPointerCapture(event.pointerId); } catch { /* Capture may be unavailable. */ }
    return;
  }
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp };
  canvas.style.cursor = 'grabbing';
  try { canvas.setPointerCapture(event.pointerId); } catch { /* Capture may be unavailable. */ }
}

function moveDrag(event) {
  if (!renderer || disposed) return;
  if (orbitGesture) {
    if (event.pointerId !== orbitGesture.id) return;
    const dx = event.clientX - orbitGesture.x, dy = event.clientY - orbitGesture.y;
    const progress = Math.abs(dx) > Math.abs(dy) * 1.2 ? THREE.MathUtils.clamp(dx / Math.min(180, canvas.clientWidth * .45), -1, 1) : 0;
    orbitAngle = orbitGesture.angle - progress * Math.PI / 2;
    updateCameraOrbit();
    draw();
    return;
  }
  if (gesture) {
    if (event.pointerId !== gesture.id) return;
    if (!recordDragMotion(gesture, { x: event.clientX, y: event.clientY, time: event.timeStamp })) return;
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    if (!gesture.mode) {
      gesture.mode = classifyLauncherGesture(dx, dy, match.state.humanHand.length);
      if (gesture.mode === 'select' && !startHandSwipe()) gesture.mode = 'throw';
    }
    if (gesture.mode === 'select') {
      moveHandSwipe(dx, handSpacing());
      ui.hideAim();
    } else if (gesture.mode === 'throw') {
      const end = { x: event.clientX, y: event.clientY, time: event.timeStamp };
      scheduleHumanAim(end);
      clearTimeout(aimRestTimer);
      aimRestTimer = setTimeout(() => scheduleHumanAim({ ...end, time: end.time + 100 }), 100);
    }
  } else if (event.pointerType === 'mouse' && match?.state.phase === 'turn' && match.state.player === 'human') {
    canvas.style.cursor = overLauncher(event) ? 'grab' : 'default';
  }
}

function endDrag(event) {
  if (orbitGesture && event.pointerId === orbitGesture.id) {
    orbitTarget = arenaSwipeTarget(orbitGesture.base, event.clientX - orbitGesture.x, event.clientY - orbitGesture.y);
    orbitGesture = undefined;
    canvas.style.cursor = 'default';
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { orbitAngle = orbitTarget; updateCameraOrbit(); draw(); }
    return;
  }
  if (disposed || !gesture || event.pointerId !== gesture.id) return;
  const end = { x: event.clientX, y: event.clientY, time: event.timeStamp };
  recordDragMotion(gesture, end);
  if (!gesture.mode) {
    gesture.mode = classifyLauncherGesture(end.x - gesture.x, end.y - gesture.y, match.state.humanHand.length);
    if (gesture.mode === 'select' && startHandSwipe()) moveHandSwipe(end.x - gesture.x, handSpacing());
  }
  if (gesture.mode === 'select') {
    endHandSwipe();
    cancelDrag();
    return;
  }
  const launchOrigin = launcherPosition(viewTop, cameraTargetY, playerLaunchMargin, orbitAngle);
  const release = event.button === 0 && event.isPrimary !== false &&
    releasedAim(gesture, end, launchOrigin, canvas.clientHeight, launcherUnitsPerPixel(), orbitAngle);
  const wasActive = simulation.active;
  if (release && match?.state.phase === 'turn' && match.state.player === 'human') {
    if (launchCurrentShot(release.velocity, release.origin)) match.submit(release.origin);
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

function launchCurrentShot(impulse, origin) {
  return simulation.addBlock(impulse, origin);
}

function automaticThrow(player) {
  if (!match || match.state.phase !== 'turn' || match.state.player !== player) return;
  const target = player === 'computer' && computerAim ? computerAim : chooseAutomaticTarget(player);
  let origin, impulse;
  if (player === 'computer') {
    origin = { x: launcher.position.x, y: launcher.position.y, z: launcher.position.z };
    impulse = opponentThrowVelocity(origin, target);
  } else if (gesture?.preview) {
    ({ origin, velocity: impulse } = gesture.preview);
  } else {
    origin = launcherPosition(viewTop, cameraTargetY, playerLaunchMargin, orbitAngle);
    impulse = ballisticVelocity(origin, target, 1.4);
  }
  if (launchCurrentShot(impulse, origin)) {
    match.submit(origin);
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

function readWinStreak() {
  try { return Math.max(0, Math.min(999, Number.parseInt(localStorage.getItem('inkclash-win-streak'), 10) || 0)); }
  catch { return 0; }
}

function startMatch(humanColour) {
  const computerColour = opponentColour(humanColour);
  const winStreak = readWinStreak();
  playerColours = { human: humanColour, computer: computerColour };
  ui.start(humanColour, computerColour);
  match = createMatch({ simulation, humanColour, computerColour, difficulty: Math.min(2, Math.floor(winStreak / 2)),
    onAutomaticThrow: automaticThrow,
    sparkTransferDuration: () => window.matchMedia('(prefers-reduced-motion: reduce)').matches || !Element.prototype.animate ? 0 : SPARK_TRANSFER_MS,
    onSparkTransfer({ player, origin, duration }) {
      const fallback = player === 'computer'
        ? opponentLauncherPosition(viewTop, cameraTargetY, launchMargin, orbitAngle)
        : launcherPosition(viewTop, cameraTargetY, playerLaunchMargin, orbitAngle);
      ui.flySpark(player, screenPosition(origin ?? fallback), duration);
    },
    onTakeover(event, now) {
      if (!simulation.bodies.includes(event.body) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      takeoverEffects.trigger(event.body, now);
    },
    onChange(state) {
      const humanTurn = state.phase === 'turn' && state.player === 'human';
      if (humanTurn) {
        if (!handMotion.active || handMotion.count !== state.humanHand.length) {
          handMotion.value = handMotion.target = state.selectedIndex;
          handMotion.count = state.humanHand.length;
        } else if (!handMotion.dragging) {
          handMotion.target = handMotion.value + movingHandOffset(state.selectedIndex, handMotion.value, handMotion.count);
          if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) handMotion.value = handMotion.target;
        }
      }
      handMotion.active = humanTurn;
      if (!humanTurn) handMotion.dragging = false;
      const leader = state.phase === 'finished' ? state.winner : state.scores.human === state.scores.computer ? null
        : state.scores.human > state.scores.computer ? 'human' : 'computer';
      if (leader !== lastLeader) {
        lastLeader = leader;
        targetColumn.copy(neutralColumn);
        if (leader) targetColumn.lerp(new THREE.Color(playerColours[leader]), .48);
        document.body.style.setProperty('--leader-colour', leader ? playerColours[leader] : '#808080');
        document.body.style.setProperty('--leader-opacity', leader ? '.18' : '0');
      }
      const uiState = `${state.phase}:${state.player}:${state.round}:${Math.ceil(state.remaining)}:${state.count}:${state.shotContacted}:${state.shotLanded}:${state.fullSpread}:${state.bigHit}:${state.takeovers}:${state.knockouts}:${state.reward?.number}:${state.reward?.startedAt}:${state.scores.human}:${state.scores.computer}:${state.fireProgress.human}:${state.fireProgress.computer}:${state.selectedIndex}:${state.humanHand.length}`;
      if (uiState !== lastMatchUi) { lastMatchUi = uiState; ui.update(state); }
      const ready = `${state.phase}:${state.player}:${simulation.readyNumber}:${simulation.readyFire}:${state.selectedIndex}:${state.humanHand.length}:${state.reward?.number}`;
      if (ready !== lastReadyCube) { lastReadyCube = ready; needsRender = true; }
      const view = `${state.phase}:${state.player}:${state.round}`;
      if (view !== lastMatchView) {
        lastMatchView = view;
        needsRender = true;
        if (state.phase === 'turn') {
          launcher.position.copy(state.player === 'computer'
            ? opponentLauncherPosition(viewTop, cameraTargetY, launchMargin, orbitAngle) : launcherPosition(viewTop, cameraTargetY, playerLaunchMargin, orbitAngle));
          if (state.player === 'computer') {
            computerAim = state.computerTarget;
            orbitGesture = undefined;
            orbitTarget = computerViewForTarget(viewTop, cameraTargetY, launchMargin, orbitTarget, computerAim);
            if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { orbitAngle = orbitTarget; updateCameraOrbit(); }
          }
        }
        if (state.phase !== 'turn' || state.player !== 'human') canvas.style.cursor = 'default';
      }
    },
    onFinish(result) {
      takeoverEffects.clear();
      const { winner } = result;
      try {
        const nextStreak = winner === 'human' ? winStreak + 1 : winner === 'computer' ? 0 : winStreak;
        localStorage.setItem('inkclash-win-streak', String(nextStreak));
      } catch { /* The game also works without persistent storage. */ }
      const colour = winner ? playerColours[winner] : playerColours;
      victorySpread = createVictorySpread(simulation.bodies, winner, colour);
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        victorySpread.update(VICTORY_DURATION);
        needsRender = true;
        ui.finish(result);
        return;
      }
      const positions = new Map(simulation.bodies.filter(isArenaCube).map((body, index) => {
        const { x, y, z } = body.translation();
        const rotation = body.rotation();
        return [body.handle, { position: { x, y, z }, rotation: { x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w }, index }];
      }));
      victory = { result, elapsed: 0, positions, finished: false,
        fireworks: createVictoryFireworks(canvas, winner ? colour : [playerColours.human, playerColours.computer]) };
      needsRender = true;
    },
  });
  if (renderer && !document.hidden) {
    previousTime = undefined;
    renderer.setAnimationLoop(animate);
  }
}

function cancelDrag(event) {
  if (orbitGesture && (!event || event.pointerId === orbitGesture.id)) {
    orbitTarget = orbitGesture.base;
    orbitGesture = undefined;
    canvas.style.cursor = 'default';
  }
  if (!gesture || (event?.type === 'pointercancel' && event.pointerId !== gesture.id)) return;
  if (gesture.mode === 'select') endHandSwipe();
  clearTimeout(aimRestTimer);
  if (aimFrame !== undefined) cancelAnimationFrame(aimFrame);
  aimFrame = pendingAim = undefined;
  gesture = undefined;
  ui?.hideAim();
  launcher.position.copy(launcherPosition(viewTop, cameraTargetY, playerLaunchMargin, orbitAngle));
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
  if ((!victory && simulation.active) || (victory && (!victory.finished || !victory.motionComplete)) || (match && match.state.phase !== 'finished')) renderer.setAnimationLoop(animate);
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
  ({ scene, camera, key, sync, launcher, columnFadeStart, columnFadeEnd, platformMaterial, takeoverEffects } = createScene());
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
  cancelDrag();
  renderer?.setAnimationLoop(null);
  victory?.fireworks.dispose();
  victory?.motion?.dispose();
  victory = undefined;
  victorySpread = undefined;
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
  window.visualViewport?.removeEventListener('resize', resize);
  viewportObserver.disconnect();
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
  takeoverEffects.clear();
  const geometries = new Set();
  const materials = new Set(scene.userData.flameTemplates ?? []);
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
window.visualViewport?.addEventListener('resize', resize);
const viewportObserver = new ResizeObserver(resize);
viewportObserver.observe(document.body);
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

function startHandSwipe() {
  if ((gesture && gesture.mode !== 'select') || !handMotion.active || handMotion.count < 2) return false;
  handMotion.dragging = true;
  handMotion.dragStart = handMotion.value;
  return true;
}

function moveHandSwipe(distance, spacing) {
  if (!handMotion.dragging || !handMotion.active) return;
  handMotion.value = handMotion.target = draggedHandPosition(handMotion.dragStart, distance, spacing, handMotion.count);
  match.selectCube(nearestHandIndex(handMotion.value, handMotion.count));
  needsRender = true;
}

function endHandSwipe() {
  if (!handMotion.dragging) return;
  handMotion.dragging = false;
  handMotion.target = Math.round(handMotion.value);
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) handMotion.value = handMotion.target;
  match?.selectCube(nearestHandIndex(handMotion.target, handMotion.count));
  needsRender = true;
}

const forceWebGL = new URLSearchParams(location.search).get('renderer') === 'webgl';
ui = createGameUI({ onStart: startMatch, onRestart: () => location.reload(),
  onSelectCube: index => { if (!gesture) match?.selectCube(index); },
  onHandDragStart: startHandSwipe, onHandDragMove: moveHandSwipe, onHandDragEnd: endHandSwipe });
await startRenderer(forceWebGL || !navigator.gpu);
