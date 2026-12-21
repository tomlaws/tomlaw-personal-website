import RAPIER from '@dimforge/rapier3d-compat';

export const CUBE_SIZE = 1;
export const CUBE_COUNT = 36;
export const CUBE_RADIUS = .095;
export const PLATFORM_SIZE = 6.4;
export const CLIFF_DEPTH = PLATFORM_SIZE * 1.5;
const STEP = 1 / 60;
const GRAVITY = 15;
let initialization;

function randomRotation(random) {
  const u = random();
  const a = 2 * Math.PI * random();
  const b = 2 * Math.PI * random();
  return {
    x: Math.sqrt(1 - u) * Math.sin(a),
    y: Math.sqrt(1 - u) * Math.cos(a),
    z: Math.sqrt(u) * Math.sin(b),
    w: Math.sqrt(u) * Math.cos(b),
  };
}

export async function createFallingCubes(random = Math.random) {
  initialization ??= RAPIER.init();
  await initialization;
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  world.timestep = STEP;
  world.numSolverIterations = 8;

  // All four edges are open: the collider is only the finite cliff platform.
  const halfGround = PLATFORM_SIZE / 2;
  world.createCollider(RAPIER.ColliderDesc.cuboid(halfGround, CLIFF_DEPTH / 2, halfGround)
    .setTranslation(0, -CLIFF_DEPTH / 2, 0).setFriction(.9).setRestitution(.05));
  const bodies = [];
  const halfCore = CUBE_SIZE / 2 - CUBE_RADIUS;
  let initialLaunched = 0;
  let queued = 0;
  const firstSide = Math.floor(random() * 4);
  let elapsed = 0;
  let accumulator = 0;
  let nextDrop = .18;
  let disposed = false;

  function launch(viewTop, colourful) {
    const angle = random() * 2 * Math.PI;
    const radius = 2.3 * Math.sqrt(random());
    let targetX = Math.cos(angle) * radius;
    let targetZ = Math.sin(angle) * radius;
    const heading = random() * 2 * Math.PI;
    const speed = .35 + random() * 1.05;
    let vx = Math.cos(heading) * speed;
    let vz = Math.sin(heading) * speed;
    // Scatter a few launches toward different edges, letting collisions and
    // momentum determine whether they catch the rim or tumble over it.
    const edgeLaunch = !colourful && initialLaunched % 8 === 6;
    if (edgeLaunch) {
      const side = (firstSide + Math.floor(initialLaunched / 8)) % 4;
      const outward = side * Math.PI / 2;
      const dx = Math.cos(outward);
      const dz = Math.sin(outward);
      const alongEdge = (random() - .5) * (PLATFORM_SIZE - 1.5);
      targetX = dx * (halfGround + .12) - dz * alongEdge;
      targetZ = dz * (halfGround + .12) + dx * alongEdge;
      vx = dx * (1.4 + random() * .7);
      vz = dz * (1.4 + random() * .7);
    }
    const downward = 7.5 + random() * 2.5;
    // Even at tall phone aspect ratios, every spawn begins above the viewport.
    const height = Math.max(12, (viewTop + 5) / Math.sqrt(2 / 3) + 1) + random() * 1.6;
    const duration = (Math.sqrt(downward ** 2 + 2 * GRAVITY * (height - .5)) - downward) / GRAVITY;
    const travel = duration * (edgeLaunch ? .55 : 1);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(targetX - vx * travel, height, targetZ - vz * travel)
      .setLinvel(vx, -downward, vz)
      .setRotation(randomRotation(random))
      .setAngvel({ x: (random() - .5) * 5, y: (random() - .5) * 5, z: (random() - .5) * 5 })
      .setLinearDamping(1.2)
      .setAngularDamping(.65)
      .setCanSleep(true)
      .setCcdEnabled(true));
    // The collider has the same rounded corners and outer dimensions as the mesh.
    world.createCollider(RAPIER.ColliderDesc.roundCuboid(halfCore, halfCore, halfCore, CUBE_RADIUS)
      .setMass(1).setFriction(.9).setRestitution(.05), body);
    body.userData = { hue: colourful ? random() : null };
    bodies.push(body);
    if (colourful) queued--;
    else initialLaunched++;
    // A short interval lets consecutive drops enter separately, even during rapid tapping.
    nextDrop = elapsed + .115 + .055 * random();
  }

  return {
    bodies,
    addBlock() {
      if (disposed) return false;
      queued++;
      return true;
    },
    get active() {
      return !disposed && (queued > 0 || initialLaunched < CUBE_COUNT || bodies.some(body => !body.isSleeping()));
    },
    advance(delta, viewTop) {
      if (disposed) return false;
      accumulator += Math.min(Math.max(delta, 0), .067);
      let changed = false;
      while (accumulator >= STEP) {
        accumulator -= STEP;
        elapsed += STEP;
        if (elapsed >= nextDrop && (queued > 0 || initialLaunched < CUBE_COUNT)) launch(viewTop, queued > 0);
        world.step();
        const offscreenY = -(viewTop + 8) / Math.sqrt(2 / 3) - 2;
        for (let index = bodies.length - 1; index >= 0; index--) {
          if (bodies[index].translation().y < offscreenY) {
            world.removeRigidBody(bodies[index]);
            bodies.splice(index, 1);
          }
        }
        changed = true;
      }
      return changed;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      queued = 0;
      world.free();
      bodies.length = 0;
    },
  };
}
