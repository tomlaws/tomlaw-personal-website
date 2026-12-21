import RAPIER from '@dimforge/rapier3d-compat';
import { Color, SRGBColorSpace } from 'three';

export const CUBE_SIZE = 1;
export const CUBE_COUNT = 36;
export const CUBE_RADIUS = .095;
export const PLATFORM_SIZE = 6.4;
export const CLIFF_DEPTH = PLATFORM_SIZE * 1.5;
const STEP = 1 / 60;
const GRAVITY = 15;
const COLOUR_DURATION = .85;
const BLACK = new Color('#303030');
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

// Estimate the lateral travel under Rapier's linear damping so a thrown cube
// crosses the requested direction and reaches the platform from above.
function travelTime(height, downward, damping) {
  const terminal = GRAVITY / damping;
  let low = 0;
  let high = 10;
  for (let i = 0; i < 14; i++) {
    const time = (low + high) / 2;
    const distance = terminal * time + (downward - terminal) * -Math.expm1(-damping * time) / damping;
    if (distance < height - CUBE_SIZE / 2) low = time;
    else high = time;
  }
  return -Math.expm1(-damping * (low + high) / 2) / damping;
}

export async function createFallingCubes(random = Math.random) {
  initialization ??= RAPIER.init();
  await initialization;
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  world.timestep = STEP;
  world.numSolverIterations = 8;
  const events = new RAPIER.EventQueue(true);
  const cubeByCollider = new Map();

  // All four edges are open: the collider is only the finite cliff platform.
  const halfGround = PLATFORM_SIZE / 2;
  world.createCollider(RAPIER.ColliderDesc.cuboid(halfGround, CLIFF_DEPTH / 2, halfGround)
    .setTranslation(0, -CLIFF_DEPTH / 2, 0).setFriction(.9).setRestitution(.05));
  const bodies = [];
  const halfCore = CUBE_SIZE / 2 - CUBE_RADIUS;
  let initialLaunched = 0;
  const queued = [];
  let colourGeneration = 0;
  const firstSide = Math.floor(random() * 4);
  let elapsed = 0;
  let accumulator = 0;
  let nextDrop = .18;
  let disposed = false;

  function launch(viewTop, impulse) {
    const colourful = Boolean(impulse);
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
    if (impulse) {
      vx = impulse.x;
      vz = impulse.z;
      targetX = targetX * .45 + vx * .08;
      targetZ = targetZ * .45 + vz * .08;
    }
    const damping = colourful ? .65 : 1.2;
    const downward = 7.5 + random() * 2.5;
    // Even at tall phone aspect ratios, every spawn begins above the viewport.
    let height = Math.max(12, (viewTop + 5) / Math.sqrt(2 / 3) + 1) + random() * 1.6;
    const duration = (Math.sqrt(downward ** 2 + 2 * GRAVITY * (height - .5)) - downward) / GRAVITY;
    let travel = duration * (edgeLaunch ? .55 : 1);
    if (colourful) {
      for (let attempt = 0; attempt < 4; attempt++) {
        travel = travelTime(height, downward, damping);
        const projectedY = Math.sqrt(2 / 3) * (height - .9)
          - (targetX + targetZ - (vx + vz) * travel) / Math.sqrt(6);
        if (projectedY >= viewTop + 2) break;
        height += (viewTop + 2 - projectedY) / Math.sqrt(2 / 3) + .3;
      }
      travel = travelTime(height, downward, damping);
    }
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(targetX - vx * travel, height, targetZ - vz * travel)
      .setLinvel(vx, -downward, vz)
      .setRotation(randomRotation(random))
      .setAngvel({ x: (random() - .5) * 5, y: (random() - .5) * 5, z: (random() - .5) * 5 })
      .setLinearDamping(damping)
      .setAngularDamping(.65)
      .setCanSleep(true)
      .setCcdEnabled(true));
    // The collider has the same rounded corners and outer dimensions as the mesh.
    const collider = world.createCollider(RAPIER.ColliderDesc.roundCuboid(halfCore, halfCore, halfCore, CUBE_RADIUS)
      .setMass(1).setFriction(.9).setRestitution(.05).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), body);
    const targetColour = colourful ? new Color().setHSL(random(), .72, .56, SRGBColorSpace) : BLACK;
    body.userData = {
      colour: targetColour.clone(),
      fromColour: targetColour.clone(),
      targetColour,
      generation: colourful ? ++colourGeneration : 0,
      progress: 1,
      contacts: new Set(),
      colliderHandle: collider.handle,
    };
    cubeByCollider.set(collider.handle, body);
    bodies.push(body);
    if (colourful) queued.shift();
    else initialLaunched++;
    // A short interval lets consecutive drops enter separately, even during rapid tapping.
    nextDrop = elapsed + .115 + .055 * random();
  }

  function updateContacts() {
    events.drainCollisionEvents((a, b, started) => {
      const first = cubeByCollider.get(a);
      const second = cubeByCollider.get(b);
      if (!first || !second) return;
      if (started) {
        first.userData.contacts.add(second);
        second.userData.contacts.add(first);
      } else {
        first.userData.contacts.delete(second);
        second.userData.contacts.delete(first);
      }
    });
  }

  function spreadColour() {
    for (const body of bodies) {
      const state = body.userData;
      if (state.progress >= 1) continue;
      state.progress = Math.min(1, state.progress + STEP / COLOUR_DURATION);
      const t = state.progress;
      state.colour.lerpColors(state.fromColour, state.targetColour, t * t * (3 - 2 * t));
    }
    for (const body of bodies) {
      const state = body.userData;
      let source;
      for (const neighbour of state.contacts) {
        const donor = neighbour.userData;
        if (donor.generation > (source?.generation ?? state.generation) && donor.progress >= .5) source = donor;
      }
      if (!source) continue;
      // Newer throws can start fresh waves without competing colours flickering back and forth.
      state.fromColour.copy(state.colour);
      state.targetColour = source.targetColour;
      state.generation = source.generation;
      state.progress = 0;
    }
  }

  function removeBody(index) {
    const body = bodies[index];
    const state = body.userData;
    for (const neighbour of state.contacts) neighbour.userData.contacts.delete(body);
    state.contacts.clear();
    cubeByCollider.delete(state.colliderHandle);
    world.removeRigidBody(body);
    bodies.splice(index, 1);
  }

  return {
    bodies,
    addBlock(impulse) {
      if (disposed || !impulse || !Number.isFinite(impulse.x) || !Number.isFinite(impulse.z)) return false;
      const speed = Math.hypot(impulse.x, impulse.z);
      if (speed === 0) return false;
      const scale = Math.min(1, 8 / speed);
      queued.push({ x: impulse.x * scale, z: impulse.z * scale });
      return true;
    },
    get active() {
      return !disposed && (queued.length > 0 || initialLaunched < CUBE_COUNT || bodies.some(body => !body.isSleeping() || body.userData.progress < 1));
    },
    advance(delta, viewTop) {
      if (disposed) return false;
      accumulator += Math.min(Math.max(delta, 0), .067);
      let changed = false;
      while (accumulator >= STEP) {
        accumulator -= STEP;
        elapsed += STEP;
        if (elapsed >= nextDrop && (queued.length > 0 || initialLaunched < CUBE_COUNT)) launch(viewTop, queued[0]);
        world.step(events);
        updateContacts();
        spreadColour();
        const offscreenY = -(viewTop + 8) / Math.sqrt(2 / 3) - 2;
        for (let index = bodies.length - 1; index >= 0; index--) {
          if (bodies[index].translation().y < offscreenY) {
            removeBody(index);
          }
        }
        changed = true;
      }
      return changed;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      queued.length = 0;
      cubeByCollider.clear();
      events.free();
      world.free();
      bodies.length = 0;
    },
  };
}
