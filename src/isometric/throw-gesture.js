import { PLATFORM_SIZE } from './physics.js';
import { PROJECTILE_DAMPING, PROJECTILE_GRAVITY } from './trajectory.js';

export const CAMERA_TARGET_Y = .9;
export const LAUNCHER_MARGIN = 2.25;
export const AIM_REACH_MULTIPLIER = 1.05;
const LAUNCH_AXIS = 6;
const LAUNCH_HEIGHT = .8;
const ISO_HEIGHT = Math.sqrt(2 / 3);
const MOTION_WINDOW_MS = 90;
const RELEASE_SENSITIVITY = .5;
const MAX_RELEASE_SPEED = 10;

export function cameraDistance(viewTop) {
  return viewTop * 4;
}

// Decide once, from the initial movement, whether this is a horizontal hand
// swipe or a throw. A single remaining cube never needs hand navigation.
export function classifyLauncherGesture(dx, dy, handCount) {
  if (Math.hypot(dx, dy) < 12) return null;
  return handCount > 1 && Math.abs(dx) > Math.abs(dy) * 1.35 ? 'select' : 'throw';
}

// A visual-only warning: begin gently at three seconds and build towards zero.
export function countdownShake(remaining, timeMs) {
  if (!Number.isFinite(remaining) || !Number.isFinite(timeMs) || remaining <= 0 || remaining >= 3) return 0;
  const urgency = (3 - remaining) / 3;
  return Math.sin(timeMs * .032) * .14 * urgency * urgency;
}

// Sample recent moving segments, excluding time spent holding the cube still.
export function recordDragMotion(drag, point) {
  const previous = drag.lastPoint ?? drag;
  const dx = point.x - previous.x, dy = point.y - previous.y;
  const distance = Math.hypot(dx, dy);
  drag.dragged ||= Math.hypot(point.x - drag.x, point.y - drag.y) >= 12;
  if (distance < 1) return false;
  const elapsed = point.time - previous.time;
  if (!drag.lastPoint || elapsed > MOTION_WINDOW_MS) drag.motion = [];
  const samples = drag.motion;
  const duration = samples.length ? Math.max(8, elapsed) : 1000 / 60;
  samples.push({ dx, dy, duration, time: point.time });
  while (samples.length > 1 && point.time - samples[0].time > MOTION_WINDOW_MS) samples.shift();
  drag.lastPoint = point;
  return true;
}

// Project the last portion of pointer velocity onto the camera's screen plane.
// Holding still before release produces zero velocity, allowing a natural drop.
export function throwFromDrag(start, end, viewportHeight, unitsPerPixel = 14 / Math.max(1, viewportHeight)) {
  if (!start.dragged && Math.hypot(end.x - start.x, end.y - start.y) < 12) return null;
  const samples = (start.motion ?? []).filter(sample => end.time - sample.time <= MOTION_WINDOW_MS);
  if (!samples.length) return { x: 0, y: 0, z: 0 };
  const duration = samples.reduce((sum, sample) => sum + sample.duration, 0)
    + Math.max(0, end.time - samples[samples.length - 1].time);
  const factor = 1000 * unitsPerPixel / duration;
  const vx = samples.reduce((sum, sample) => sum + sample.dx, 0) * factor;
  const vy = -samples.reduce((sum, sample) => sum + sample.dy, 0) * factor;
  const right = vx / Math.sqrt(2), up = vy / Math.sqrt(6);
  const velocity = { x: right - up, y: 2 * up, z: -right - up };
  const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
  const scale = Math.min(RELEASE_SENSITIVITY, MAX_RELEASE_SPEED / Math.max(speed, .001));
  return { x: velocity.x * scale, y: velocity.y * scale, z: velocity.z * scale };
}

// Map screen movement into the camera plane. On touch-sized views, also
// move along the viewing ray so pointing at the pile actually reaches its
// depth instead of leaving the cube far in front of the arena.
export function launcherDragOffset(dx, dy, unitsPerPixel, alignDepth = false) {
  const right = dx * unitsPerPixel / Math.sqrt(2);
  const up = -dy * unitsPerPixel / Math.sqrt(6);
  const offset = { x: right - up, y: 2 * up, z: -right - up };
  if (alignDepth) {
    const height = Math.max(-.35, Math.min(3, -dy * unitsPerPixel * .14));
    const depth = height - offset.y;
    offset.x += depth;
    offset.y = height;
    offset.z += depth;
  }
  return offset;
}

// Both players throw from the same distance, independent of camera framing,
// screen insets and the opponent's wind-up animation.
export function shotOrigin(player, rotation = 0) {
  const axis = player === 'computer' ? -LAUNCH_AXIS : LAUNCH_AXIS;
  return rotateAroundY({ x: axis, y: LAUNCH_HEIGHT, z: axis }, rotation);
}

// Only the empty space between the hand and the near edge stretches with
// the window. Beyond that edge, one cube of drag always moves aim one cube
// (before the common reach assist). Small drags still start at zero.
function aimDragY(dy, unitsPerPixel, displayOrigin, origin) {
  const distance = p => Math.hypot(p.x, p.z) / Math.sqrt(3);
  const correction = distance(origin) - distance(displayOrigin);
  const gap = Math.max(.5, distance(displayOrigin) - (PLATFORM_SIZE / 2 + LAUNCH_HEIGHT) * ISO_HEIGHT);
  const fraction = Math.max(0, Math.min(1, -dy * unitsPerPixel / gap));
  return dy - correction * fraction / unitsPerPixel;
}

// Join the visible launcher to the simulated arc before the cube lands.
// The guide and the flying mesh use exactly the same camera-space correction.
export function displayedShotPoint(point, age, displayOrigin, origin) {
  if (age >= .6) return point;
  const t = age / .6;
  const weight = (1 - t) ** 2 * (1 + 2 * t);
  return { x: point.x + (displayOrigin.x - origin.x) * weight, y: point.y,
    z: point.z + (displayOrigin.z - origin.z) * weight };
}

// A drag chooses a destination, but the cube always travels there as a
// projectile from the launcher rather than being carried to the endpoint.
export function aimedThrow(start, end, origin, viewportHeight, unitsPerPixel, rotation = 0, displayOrigin = origin) {
  const dx = end.x - start.x, screenDy = end.y - start.y;
  if (Math.hypot(dx, screenDy) < 12) return null;
  const dy = aimDragY(screenDy, unitsPerPixel, displayOrigin, origin);
  const offset = rotateAroundY(launcherDragOffset(dx, dy, unitsPerPixel * AIM_REACH_MULTIPLIER, true), rotation);
  const target = { x: origin.x + offset.x, y: origin.y + offset.y, z: origin.z + offset.z };
  const flick = throwFromDrag(start, end, viewportHeight, unitsPerPixel);
  const speed = flick ? Math.hypot(flick.x, flick.y, flick.z) : 0;
  const duration = 1.5 - Math.min(.22, speed * .022);
  return ballisticVelocity(origin, target, duration);
}

// Once shown, launch the exact trajectory the player saw. A release can
// arrive between animation frames or after their finger has slowed down.
export function releasedAim(start, end, origin, viewportHeight, unitsPerPixel, rotation = 0, displayOrigin = origin, overLauncher = false) {
  if (overLauncher || Math.hypot(end.x - start.x, end.y - start.y) < 12) return null;
  if (start.preview) return start.preview;
  const velocity = aimedThrow(start, end, origin, viewportHeight, unitsPerPixel, rotation, displayOrigin);
  return velocity ? { origin, velocity } : null;
}

export function ballisticVelocity(origin, target, duration = 1.4) {
  const damping = PROJECTILE_DAMPING;
  const travel = (1 - Math.exp(-damping * duration)) / damping;
  return { x: (target.x - origin.x) / travel, z: (target.z - origin.z) / travel,
    y: (target.y - origin.y + PROJECTILE_GRAVITY * (duration - travel) / damping) / travel };
}

// Give the opponent a visible upward arc, while keeping the launch within
// the same speed limit used by the physics simulation.
export function opponentThrowVelocity(origin, target) {
  const preferred = ballisticVelocity(origin, target, 1.4);
  if (Math.hypot(preferred.x, preferred.y, preferred.z) <= 17.5) return preferred;
  let best;
  let bestSpeed = Infinity;
  for (let step = 0; step <= 40; step++) {
    const velocity = ballisticVelocity(origin, target, .7 + step * .025);
    const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
    if (speed < bestSpeed) { best = velocity; bestSpeed = speed; }
    if (speed <= 17.5) return velocity;
  }
  return best;
}
// Fit the arena to portrait phones without crowding the hand on shorter windows.
export function arenaFraming(width, height, safeTop = 0, safeBottom = 0) {
  const compact = width <= 600;
  const portraitPhone = compact && height > width;
  const worldWidth = compact ? PLATFORM_SIZE * Math.SQRT2 / .94 : 15.5;
  const viewTop = Math.max(13.8, worldWidth * height / width) / 2;
  const playerMargin = playerLauncherMarginForViewport(viewTop, height, portraitPhone, safeBottom);
  const opponentMargin = launcherMarginForViewport(viewTop, height, compact, safeTop);
  // Reserve space between the hand and the near corner.
  const handY = (viewTop - playerMargin) / ISO_HEIGHT - PLATFORM_SIZE / 2;
  const targetY = Math.min(CAMERA_TARGET_Y + (portraitPhone ? 1.05 : -.86), handY - 2.21);
  // Visible height at the midpoint of either front wall in the resting view.
  const wallHeight = viewTop / ISO_HEIGHT - targetY - PLATFORM_SIZE / 4;
  return { viewTop, targetY, playerMargin, opponentMargin, wallHeight };
}

export function launcherMarginForViewport(viewTop, height, compact = false, safeInset = 0) {
  const cubeHalfPixels = ISO_HEIGHT * height / (2 * viewTop);
  const safeTopPixels = (compact ? 128 : 150) + cubeHalfPixels + 8 + safeInset;
  return Math.min(viewTop * .82, Math.max(LAUNCHER_MARGIN, 2 * viewTop * safeTopPixels / height));
}

// The player has no header beneath the launcher. On phones, put the cube
// nearer the bottom while leaving room for the home indicator and touch input.
export function playerLauncherMarginForViewport(viewTop, height, compact = false, safeInset = 0) {
  const padding = compact ? 56 : Math.min(68, height * .08);
  const margin = ISO_HEIGHT + 2 * viewTop * (padding + safeInset) / height;
  return Math.min(viewTop * .82, compact ? Math.max(LAUNCHER_MARGIN, margin) : margin);
}

export function rotateAroundY(vector, angle) {
  const cosine = Math.cos(angle), sine = Math.sin(angle);
  return { x: vector.x * cosine + vector.z * sine, y: vector.y, z: -vector.x * sine + vector.z * cosine };
}

// Follow the camera's orbit so hand cubes keep the same screen orientation.
export function launcherYaw(orbitAngle) {
  return orbitAngle;
}

// Recognize diagonal swipes and keep rotating once the direction is established.
export function arenaSwipeProgress(dx, dy, width, locked = false) {
  const active = locked || (Math.abs(dx) >= 12 && Math.abs(dx) > Math.abs(dy) * .55);
  return { locked: active, progress: active ? Math.max(-1, Math.min(1, dx / Math.max(1, Math.min(180, width * .45)))) : 0 };
}

// A deliberate swipe advances exactly one of the four corners.
export function arenaSwipeTarget(baseAngle, dx, dy, locked = false) {
  if (Math.abs(dx) < 36 || (!locked && Math.abs(dx) <= Math.abs(dy) * .55)) return baseAngle;
  return baseAngle - Math.sign(dx) * Math.PI / 2;
}

export function launcherPosition(viewTop, targetY = CAMERA_TARGET_Y, margin = LAUNCHER_MARGIN, rotation = 0) {
  const y = LAUNCH_HEIGHT;
  const offsetY = y - targetY;
  const xz = offsetY + (viewTop - margin) / ISO_HEIGHT;
  return rotateAroundY({ x: xz, y, z: xz }, rotation);
}

// Place the opponent at the top centre, opposite the player's launcher.
export function opponentLauncherPosition(viewTop, targetY = CAMERA_TARGET_Y, margin = LAUNCHER_MARGIN, rotation = 0) {
  const y = LAUNCH_HEIGHT;
  const screenY = viewTop - margin;
  const midpoint = y - targetY - screenY / ISO_HEIGHT;
  return rotateAroundY({ x: midpoint, y, z: midpoint }, rotation);
}

export function computerViewForTarget(currentAngle, target) {
  const base = Math.round(currentAngle / (Math.PI / 2)) * Math.PI / 2;
  let best = base, bestDistance = Infinity;
  for (const step of [0, -1, 1, 2]) {
    const angle = base + step * Math.PI / 2;
    const origin = shotOrigin('computer', angle);
    const distance = Math.hypot(target.x - origin.x, target.z - origin.z);
    if (distance < bestDistance - .25) { best = angle; bestDistance = distance; }
  }
  return best;
}
