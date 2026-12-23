import { Color, Quaternion, Vector3 } from 'three';
import { isArenaCube } from './physics.js';

export const VICTORY_DURATION = 5.7;
const SPREAD_END = 1.25;
const FADE_DURATION = .35;
export const VICTORY_LAUNCH_AT = 1.9;

const clamp01 = value => Math.max(0, Math.min(1, value));
const smooth = value => { const t = clamp01(value); return t * t * (3 - 2 * t); };
const projectedCube = new Vector3();

// Wait until the entire falling shower is below the camera, not merely below
// the arena. A bounding sphere covers every rotation of the rounded cubes.
export function victoryCubesBelowViewport(motion, positions, camera) {
  const radius = Math.sqrt(3) * camera.zoom / (camera.top - camera.bottom);
  for (const handle of positions.keys()) {
    const point = motion.get(handle);
    if (!point) continue;
    projectedCube.set(point.x, point.y, point.z).project(camera);
    if (projectedCube.y + radius >= -1) return false;
  }
  return true;
}

export function advanceVictoryMotion(victory, step, previousElapsed, camera, canFinish = true) {
  if (!victory.motion || victory.motionComplete) return;
  const motion = victory.motion;
  motion.advance(victory.finished ? step : Math.max(0, victory.elapsed - Math.max(previousElapsed, VICTORY_LAUNCH_AT)));
  if (victory.finished && canFinish && victoryCubesBelowViewport(motion, victory.positions, camera)) {
    victory.motionComplete = true;
    motion.dispose();
    victory.motion = undefined;
  }
}

// Compress and spring, then retract below the frame while the cubes fall.
export function victoryColumn(time) {
  const squeeze = smooth((time - 1.25) / .5);
  const release = smooth((time - 1.75) / .22);
  const settle = smooth((time - 1.97) / .45);
  const retract = smooth((time - 1.98) / 1.1);
  return { scale: 1 - .12 * squeeze + .18 * release - .06 * settle,
    top: -.48 * squeeze + .66 * release - .18 * settle - 24 * retract };
}

// Render-only trajectories keep the result and physics state unchanged.
export function victoryCube(time, index, position) {
  const age = Math.max(0, time - VICTORY_LAUNCH_AT);
  // Once launched, cubes no longer follow the column as it retracts.
  const column = victoryColumn(Math.min(time, VICTORY_LAUNCH_AT));
  const angle = index * 2.399963;
  const distance = Math.hypot(position.x, position.z);
  const dx = distance > .2 ? position.x / distance : Math.cos(angle);
  const dz = distance > .2 ? position.z / distance : Math.sin(angle);
  const burst = (1 - Math.exp(-1.4 * age)) * (2.1 + (index % 5) * .22);
  // Gravity brings the cubes back down after the burst; their slightly
  // different launch speeds make the falling shower feel less uniform.
  const rise = age * (5.2 + (index % 6) * .35) - age * age * 2.6;
  return { x: position.x * column.scale + dx * burst,
    y: position.y + column.top + rise,
    z: position.z * column.scale + dz * burst,
    spin: age * (1.8 + (index % 4) * .35) };
}

// This is a visual celebration only: final ownership and scores stay intact.
export function createVictorySpread(bodies, winner, colour) {
  const targets = winner ? { [winner]: new Color(colour) }
    : { human: new Color(colour.human), computer: new Color(colour.computer) };
  const arenaBodies = bodies.filter(isArenaCube);
  const originFor = (player, fallback) =>
    (arenaBodies.find(body => body.userData.player === player) ?? fallback)?.translation() ?? { x: 0, y: 0, z: 0 };
  const humanOrigin = originFor(winner ?? 'human', arenaBodies[0]);
  const computerOrigin = winner ? humanOrigin : originFor('computer', arenaBodies[arenaBodies.length - 1]);
  const distanceFrom = (p, origin) => Math.hypot(p.x - origin.x, (p.y - origin.y) * .8, p.z - origin.z);
  const entries = arenaBodies.map((body, index) => {
    const p = body.translation();
    const humanDistance = distanceFrom(p, humanOrigin);
    const computerDistance = distanceFrom(p, computerOrigin);
    const player = winner ?? (body.userData.player === 'human' || body.userData.player === 'computer'
      ? body.userData.player : humanDistance === computerDistance ? (index % 2 ? 'computer' : 'human')
        : humanDistance < computerDistance ? 'human' : 'computer');
    // Start on the face nearest the wave source, respecting the resting rotation.
    const origin = new Vector3().copy(player === 'human' ? humanOrigin : computerOrigin).sub(p);
    if (body.rotation) origin.applyQuaternion(new Quaternion().copy(body.rotation()).invert());
    const extent = Math.max(Math.abs(origin.x), Math.abs(origin.y), Math.abs(origin.z));
    if (extent > 0) origin.multiplyScalar(.5 / extent);
    else origin.set(0, .5, 0);
    return { body, from: body.userData.colour.clone(), target: targets[player], origin, progress: 0,
      distance: player === 'computer' && !winner ? computerDistance : humanDistance };
  });
  const maxDistance = Math.max(1, ...entries.map(entry => entry.distance));
  const byBody = new Map(entries.map(entry => [entry.body, entry]));
  for (const entry of entries) entry.start = .1 + (SPREAD_END - FADE_DURATION - .1) * entry.distance / maxDistance;
  return {
    progressFor(body) { return byBody.get(body)?.progress ?? 0; },
    inkFor(body) { return byBody.get(body); },
    update(time) {
      for (const entry of entries) {
        const t = smooth((time - entry.start) / FADE_DURATION);
        entry.progress = t;
        if (t >= 1) entry.body.userData.colour.copy(entry.target);
        else entry.body.userData.colour.lerpColors(entry.from, entry.target, t);
      }
    },
  };
}

// Small analytic bursts are drawn behind the 3D canvas: no particle objects,
// additional WebGL render passes, or continuously running animation loop.
export function createVictoryFireworks(before, colour) {
  const palette = Array.isArray(colour) ? colour : [colour];
  const canvas = document.createElement('canvas');
  canvas.className = 'victory-fireworks';
  canvas.setAttribute('aria-hidden', 'true');
  before.before(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) { canvas.remove(); return { update() {}, dispose() {} }; }
  const bursts = [
    { at: .5, x: .18, y: .28, size: .13, seed: .2 },
    { at: 1.05, x: .78, y: .19, size: .15, seed: 1.7 },
    { at: 1.65, x: .38, y: .16, size: .12, seed: 2.9 },
    { at: 2.15, x: .86, y: .38, size: .13, seed: 4.1 },
    { at: 2.75, x: .13, y: .43, size: .15, seed: 5.4 },
    { at: 3.22, x: .62, y: .26, size: .12, seed: .8 },
    { at: 4.05, x: .27, y: .21, size: .11, seed: 2.1 },
    { at: 4.55, x: .76, y: .34, size: .12, seed: 4.7 },
  ];
  let width = 0, height = 0;
  function resize() {
    const w = Math.max(1, canvas.clientWidth || window.innerWidth), h = Math.max(1, canvas.clientHeight || window.innerHeight);
    if (w === width && h === height) return;
    width = w; height = h;
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(2_000_000 / (w * h)));
    canvas.width = Math.ceil(w * ratio); canvas.height = Math.ceil(h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }
  return {
    update(time) {
      resize();
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'lighter';
      ctx.shadowBlur = 7;
      ctx.lineCap = 'round';
      for (const [index, burst] of bursts.entries()) {
        ctx.strokeStyle = palette[index % palette.length];
        ctx.shadowColor = palette[index % palette.length];
        const age = time - burst.at;
        const x = width * burst.x, y = height * burst.y;
        const scale = Math.min(width, height) * burst.size;
        if (age >= -.38 && age < 0) {
          const t = (age + .38) / .38;
          const rocketY = y + (1 - t) * height * .25;
          ctx.globalAlpha = .7 * Math.sin(t * Math.PI);
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(x, rocketY); ctx.lineTo(x, rocketY + 12); ctx.stroke();
        }
        if (age < 0 || age > 1.15) continue;
        const fade = (1 - age / 1.15) ** 1.5;
        ctx.globalAlpha = fade * .95;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let i = 0; i < 24; i++) {
          const angle = i * Math.PI * 2 / 24 + burst.seed;
          const length = scale * (.72 + .28 * Math.sin(i * 7.7 + burst.seed));
          const radius = length * (1 - Math.exp(-3 * age));
          const previous = length * (1 - Math.exp(-3 * Math.max(0, age - .08)));
          const gravity = scale * .32 * age * age;
          ctx.moveTo(x + Math.cos(angle) * previous, y + Math.sin(angle) * previous + gravity);
          ctx.lineTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius + gravity);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
      ctx.globalCompositeOperation = 'source-over';
    },
    dispose() { canvas.remove(); },
  };
}
