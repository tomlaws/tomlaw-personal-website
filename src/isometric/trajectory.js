export const PROJECTILE_GRAVITY = 15;
export const PROJECTILE_DAMPING = .2;
export const PROJECTILE_MAX_SPEED = 18;
export const PROJECTILE_STEP = 1 / 60;
export const PREVIEW_INTERVAL = 2 * PROJECTILE_STEP;

export function clampLaunchVelocity(velocity) {
  const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
  const scale = Math.min(1, PROJECTILE_MAX_SPEED / Math.max(speed, .001));
  return { x: velocity.x * scale, y: velocity.y * scale, z: velocity.z * scale };
}

// Follow the same fixed-step gravity and damping as the physics engine.
// Cast every two steps to keep the preview inexpensive on touch devices.
export function predictTrajectory(origin, impulse, castSegment = () => null) {
  const velocity = clampLaunchVelocity(impulse);
  const position = { ...origin };
  const points = [{ ...position }];
  let last = { ...position };
  const dt = PROJECTILE_STEP;
  const damping = 1 / (1 + PROJECTILE_DAMPING * dt);
  for (let step = 1; step <= 150; step++) {
    position.x += velocity.x * dt;
    position.y += velocity.y * dt - PROJECTILE_GRAVITY * dt * dt * .625;
    position.z += velocity.z * dt;
    velocity.x *= damping;
    velocity.y = (velocity.y - PROJECTILE_GRAVITY * dt) * damping;
    velocity.z *= damping;
    if (step % 2) continue;
    const delta = { x: position.x - last.x, y: position.y - last.y, z: position.z - last.z };
    const hit = castSegment(last, delta);
    if (hit !== null) {
      const fraction = Math.max(0, Math.min(1, hit));
      points.push({ x: last.x + delta.x * fraction, y: last.y + delta.y * fraction, z: last.z + delta.z * fraction });
      break;
    }
    points.push({ ...position });
    last = { ...position };
  }
  return points;
}
