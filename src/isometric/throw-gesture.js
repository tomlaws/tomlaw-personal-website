export const CAMERA_FOV = 26;
export const CAMERA_TARGET_Y = .9;
const MOTION_WINDOW_MS = 120;

export function cameraDistance(viewTop) {
  return viewTop / Math.tan(CAMERA_FOV * Math.PI / 360);
}

// Sample recent moving segments, excluding time spent holding the cube still.
export function recordDragMotion(drag, point) {
  const previous = drag.lastPoint ?? drag;
  const distance = Math.hypot(point.x - previous.x, point.y - previous.y);
  if (distance < 1) return false;
  const elapsed = point.time - previous.time;
  if (!drag.lastPoint || elapsed > MOTION_WINDOW_MS) drag.motion = [];
  const samples = drag.motion;
  const duration = samples.length ? Math.max(8, elapsed) : 1000 / 60;
  samples.push({ distance, duration, time: point.time });
  while (samples.length > 1 && point.time - samples[0].time > MOTION_WINDOW_MS) samples.shift();
  drag.lastPoint = point;
  return true;
}

// In the fixed isometric view, screen-right points along +X/-Z and
// screen-down points along +X/+Z. Correct the vertical foreshortening.
export function throwFromDrag(start, end, viewportHeight) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 12) return null;
  const height = Math.max(1, viewportHeight);
  const fraction = distance / height;
  const samples = start.motion ?? [];
  const travelled = samples.reduce((sum, sample) => sum + sample.distance, 0);
  const duration = samples.reduce((sum, sample) => sum + sample.duration, 0);
  const speed = travelled * 1000 / (Math.max(1000 / 60, duration) * height);
  const strength = Math.min(8, 2.4 + 4.5 * fraction + 1.25 * speed);
  const vertical = dy * Math.sqrt(3);
  const length = Math.hypot(dx, vertical) * Math.sqrt(2);
  return { x: strength * (dx + vertical) / length, z: strength * (-dx + vertical) / length };
}

// Intersect the bottom-centre viewing ray with the horizontal launcher plane.
// The cube occupies the same screen position as the viewport changes.
export function launcherPosition(viewTop) {
  const y = .8;
  const offsetY = y - CAMERA_TARGET_Y;
  const slope = (viewTop - 1.35) / cameraDistance(viewTop);
  const xz = (Math.sqrt(2 / 3) * offsetY + slope * (cameraDistance(viewTop) - offsetY / Math.sqrt(3)))
    / (Math.sqrt(2 / 3) + 2 * slope / Math.sqrt(3));
  return { x: xz, y, z: xz };
}

// An upward flick aims toward the platform. The angle controls the lateral
// aim and the strength controls depth; sideways/downward throws can miss.
export function throwTarget(impulse, origin, platformSize) {
  const strength = Math.hypot(impulse.x, impulse.z);
  const forward = -(impulse.x + impulse.z) / (Math.sqrt(2) * strength);
  const sideways = (impulse.x - impulse.z) / (Math.sqrt(2) * strength);
  if (forward < .2) {
    const distance = 3 + strength;
    return { x: origin.x + impulse.x / strength * distance, z: origin.z + impulse.z / strength * distance };
  }
  const lateral = sideways * platformSize * .78;
  const depth = (1 - forward) * platformSize * .65 + (4 - strength) * .9;
  return { x: (depth + lateral) / Math.sqrt(2), z: (depth - lateral) / Math.sqrt(2) };
}
