import RAPIER from '@dimforge/rapier3d-compat';
import { Color, SRGBColorSpace } from 'three';
import { throwTarget } from './throw-gesture.js';

export const CUBE_SIZE = 1;
export const CUBE_COUNT = 36;
export const CUBE_RADIUS = .095;
export const PLATFORM_SIZE = 6.4;
export const CLIFF_DEPTH = PLATFORM_SIZE * 1.5;
const STEP = 1 / 60;
const SIMULATION_SPEED = 1.2;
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

function randomColour(random) {
  return new Color().setHSL(random(), .72, .56, SRGBColorSpace);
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
  let readyColour = randomColour(random);
  let readyNumber = 1 + Math.floor(random() * 6);
  const firstSide = Math.floor(random() * 4);
  let elapsed = 0;
  let accumulator = 0;
  let nextDrop = .18;
  let disposed = false;

  function createBody(position, velocity, damping, targetColour, generation, rotation, number = 0) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(position.x, position.y, position.z)
      .setLinvel(velocity.x, velocity.y, velocity.z)
      .setRotation(rotation)
      .setAngvel({ x: (random() - .5) * 5, y: (random() - .5) * 5, z: (random() - .5) * 5 })
      .setLinearDamping(damping)
      .setAngularDamping(.65)
      .setCanSleep(true)
      .setCcdEnabled(true));
    // The collider has the same rounded corners and outer dimensions as the mesh.
    const collider = world.createCollider(RAPIER.ColliderDesc.roundCuboid(halfCore, halfCore, halfCore, CUBE_RADIUS)
      .setMass(1).setFriction(.9).setRestitution(.05).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), body);
    body.userData = {
      colour: targetColour.clone(),
      fromColour: targetColour.clone(),
      targetColour,
      generation,
      number,
      wave: number ? { remaining: number } : null,
      progress: 1,
      contacts: new Set(),
      colliderHandle: collider.handle,
    };
    cubeByCollider.set(collider.handle, body);
    bodies.push(body);
  }

  function launchInitial(viewTop) {
    const angle = random() * 2 * Math.PI;
    const radius = 2.3 * Math.sqrt(random());
    let targetX = Math.cos(angle) * radius;
    let targetZ = Math.sin(angle) * radius;
    const heading = random() * 2 * Math.PI;
    const speed = .35 + random() * 1.05;
    let vx = Math.cos(heading) * speed;
    let vz = Math.sin(heading) * speed;
    const edgeLaunch = initialLaunched % 8 === 6;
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
    const height = Math.max(12, (viewTop + 5) / Math.sqrt(2 / 3) + 1) + random() * 1.6;
    const duration = (Math.sqrt(downward ** 2 + 2 * GRAVITY * (height - .5)) - downward) / GRAVITY;
    const travel = duration * (edgeLaunch ? .55 : 1);
    createBody({ x: targetX - vx * travel, y: height, z: targetZ - vz * travel },
      { x: vx, y: -downward, z: vz }, 1.2, BLACK, 0, randomRotation(random));
    initialLaunched++;
  }

  function launchThrow(request) {
    const { origin, impulse, colour, rotation, number } = request;
    const target = throwTarget(impulse, origin, PLATFORM_SIZE);
    const dx = target.x - origin.x;
    const dz = target.z - origin.z;
    const distance = Math.hypot(dx, dz);
    const damping = .65;
    const duration = Math.min(3.1, Math.max(1.25, 1.05 + distance / 14));
    // Integrate a damped ballistic arc to the aim point, starting at the visible cube.
    const travel = -Math.expm1(-damping * duration) / damping;
    const vy = (.65 - origin.y + GRAVITY / damping * (duration - travel)) / travel;
    createBody(origin, { x: dx / travel, y: vy, z: dz / travel }, damping,
      colour, ++colourGeneration, rotation, number);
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
        if (donor.wave?.remaining > 0 && donor.generation > (source?.generation ?? state.generation) && donor.progress >= .5) source = donor;
      }
      if (!source) continue;
      // Newer throws can start fresh waves without competing colours flickering back and forth.
      state.fromColour.copy(state.colour);
      state.targetColour = source.targetColour;
      state.generation = source.generation;
      // Each throw shares one finite budget across every cube in its colour wave.
      state.wave = source.wave;
      state.wave.remaining--;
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
    get readyColour() { return readyColour; },
    get readyNumber() { return readyNumber; },
    addBlock(impulse, origin, rotation = { x: 0, y: 0, z: 0, w: 1 }) {
      if (disposed || !impulse || !origin) return false;
      if (![impulse.x, impulse.z, origin.x, origin.y, origin.z].every(Number.isFinite)) return false;
      const speed = Math.hypot(impulse.x, impulse.z);
      if (speed === 0) return false;
      const scale = Math.min(1, 8 / speed);
      queued.push({ impulse: { x: impulse.x * scale, z: impulse.z * scale },
        origin: { ...origin }, rotation: { ...rotation }, colour: readyColour, number: readyNumber });
      readyColour = randomColour(random);
      readyNumber = 1 + Math.floor(random() * 6);
      return true;
    },
    get active() {
      return !disposed && (queued.length > 0 || initialLaunched < CUBE_COUNT || bodies.some(body => !body.isSleeping() || body.userData.progress < 1));
    },
    advance(delta, viewTop) {
      if (disposed) return false;
      accumulator += Math.min(Math.max(delta, 0) * SIMULATION_SPEED, .067);
      let changed = false;
      while (accumulator >= STEP) {
        accumulator -= STEP;
        elapsed += STEP;
        if (elapsed >= nextDrop && (queued.length > 0 || initialLaunched < CUBE_COUNT)) {
          if (queued.length) launchThrow(queued.shift());
          else launchInitial(viewTop);
          nextDrop = elapsed + .115 + .055 * random();
        }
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
