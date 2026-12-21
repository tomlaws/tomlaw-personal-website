export const CAMERA_TARGET_Y = .9;
export const LAUNCHER_MARGIN = 2.25;
const MOTION_WINDOW_MS = 90;
const RELEASE_SENSITIVITY = .5;
const MAX_RELEASE_SPEED = 10;

export function cameraDistance(viewTop) {
  return viewTop * 4;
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
// Intersect the bottom-centre viewing ray with the horizontal launcher plane.
// The cube occupies the same screen position as the viewport changes.
export function launcherPosition(viewTop, targetY = CAMERA_TARGET_Y) {
  const y = .8;
  const offsetY = y - targetY;
  const xz = offsetY + (viewTop - LAUNCHER_MARGIN) / Math.sqrt(2 / 3);
  return { x: xz, y, z: xz };
}

// Place the opponent above and behind the arena, opposite the player's cube.
export function opponentLauncherPosition(viewTop, targetY = CAMERA_TARGET_Y) {
  const y = Math.min(7.5, viewTop * .55 + 1.5);
  // Keep the launcher below the scoreboard while giving its shot a long path.
  const screenHeight = viewTop * .6;
  const xz = y - targetY - screenHeight / Math.sqrt(2 / 3);
  // Offset across the screen as well as away from the arena. Its trajectory
  // then travels diagonally across the view instead of reading as a drop.
  const side = 2.8 / Math.sqrt(2);
  return { x: xz - side, y, z: xz + side };
}
