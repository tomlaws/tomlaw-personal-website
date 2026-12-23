import RAPIER from '@dimforge/rapier3d-compat';
import { Color, SRGBColorSpace } from 'three';
import { clampLaunchVelocity, predictTrajectory, PROJECTILE_DAMPING, PROJECTILE_GRAVITY, PROJECTILE_STEP } from './trajectory.js';

export const CUBE_SIZE = 1;
export const CUBE_COUNT = 36;
export const CUBE_RADIUS = .095;
export const PLATFORM_SIZE = 7.6;
// Extend the column well below the visible scene, including tall mobile views.
export const CLIFF_DEPTH = PLATFORM_SIZE * 8;
export const PLATFORM_RADIUS = .32;
const STEP = PROJECTILE_STEP;
const SIMULATION_SPEED = 1.2;
const GRAVITY = PROJECTILE_GRAVITY;
const COLOUR_DURATION = .85;
const NEUTRAL_COLOUR = new Color('#f2ede4');
let initialization;

// A separate world lets the celebration collide without changing match bodies
// or their final ownership. The normal game has already initialized Rapier.
export function createVictoryPhysics(entries) {
  const world = new RAPIER.World({ x: 0, y: -5.2, z: 0 });
  world.timestep = STEP;
  world.numSolverIterations = 8;
  const bodies = new Map();
  const halfCore = CUBE_SIZE / 2 - CUBE_RADIUS;
  for (const entry of entries) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(entry.position.x, entry.position.y, entry.position.z)
      .setRotation(entry.rotation)
      .setLinvel(entry.velocity.x, entry.velocity.y, entry.velocity.z)
      .setAngvel(entry.angularVelocity)
      .setAngularDamping(.35).setCanSleep(false).setCcdEnabled(true));
    world.createCollider(RAPIER.ColliderDesc.roundCuboid(halfCore, halfCore, halfCore, CUBE_RADIUS)
      .setMass(1).setFriction(.35).setRestitution(.65), body);
    bodies.set(entry.handle, body);
  }
  let accumulator = 0;
  return {
    advance(delta) {
      accumulator += Math.max(0, delta);
      while (accumulator >= STEP) { world.step(); accumulator -= STEP; }
    },
    get(handle) {
      const body = bodies.get(handle);
      if (!body) return null;
      const position = body.translation();
      return { x: position.x, y: position.y, z: position.z, rotation: body.rotation() };
    },
    dispose() { world.free(); },
  };
}

export function isArenaCube(body) {
  const p = body.translation();
  return body.userData.landed !== false && p.y >= -.15 &&
    Math.abs(p.x) <= PLATFORM_SIZE / 2 + .35 && Math.abs(p.z) <= PLATFORM_SIZE / 2 + .35;
}

export function isFallingAway(body) {
  return body.translation().y < -CUBE_SIZE && body.linvel().y <= 0;
}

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

export async function createFallingCubes(random = Math.random, { fireChance = .2 } = {}) {
  initialization ??= RAPIER.init();
  await initialization;
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  world.timestep = STEP;
  world.numSolverIterations = 8;
  const events = new RAPIER.EventQueue(true);
  const cubeByCollider = new Map();

  // All four edges are open: the collider is only the finite cliff platform.
  const halfGround = PLATFORM_SIZE / 2;
  const ground = world.createCollider(RAPIER.ColliderDesc.roundCuboid(halfGround - PLATFORM_RADIUS,
    CLIFF_DEPTH / 2 - PLATFORM_RADIUS, halfGround - PLATFORM_RADIUS, PLATFORM_RADIUS)
    .setTranslation(0, -CLIFF_DEPTH / 2, 0).setFriction(.9).setRestitution(.05));
  const bodies = [];
  const halfCore = CUBE_SIZE / 2 - CUBE_RADIUS;
  const previewShape = new RAPIER.RoundCuboid(halfCore, halfCore, halfCore, CUBE_RADIUS);
  const previewRotation = { x: 0, y: 0, z: 0, w: 1 };
  let initialLaunched = 0;
  const queued = [];
  let colourGeneration = 0;
  let readyColour = randomColour(random);
  let readyPlayer = null;
  const colourEvents = [];
  let lastShotId = 0;
  let shotStartedAt = -Infinity;
  let latestShotIds = [];
  const contactedShots = new Set();
  let readyNumber = 1 + Math.floor(random() * 6);
  let readyFire = random() < fireChance && readyNumber > 1;
  const firstSide = Math.floor(random() * 4);
  let elapsed = 0;
  let accumulator = 0;
  let nextDrop = .18;
  let disposed = false;

  function createBody(position, velocity, damping, targetColour, generation, rotation, number = 0, fire = false, player = null, shotId = 0) {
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
      .setMass(shotId > 0 ? 1.1 : 1).setFriction(.9).setRestitution(.05).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS), body);
    const wave = number ? { remaining: number, total: number, completed: 0, owner: body, fire, player, shotId } : null;
    body.userData = {
      colour: targetColour.clone(),
      fromColour: targetColour.clone(),
      targetColour,
      generation,
      player,
      shotId,
      landed: generation === 0,
      pendingWave: null,
      inkOrigin: null,
      spreadFrom: null,
      number,
      wave,
      ownWave: wave,
      progress: 1,
      contacts: new Set(),
      colliderHandle: collider.handle,
    };
    cubeByCollider.set(collider.handle, body);
    bodies.push(body);
  }

  function launchInitial() {
    const angle = random() * 2 * Math.PI;
    const radius = (PLATFORM_SIZE / 2 - .9) * Math.sqrt(random());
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
    // Identical deals should form the same pile on narrow and wide screens.
    const height = 3 * PLATFORM_SIZE + random() * 1.6;
    const duration = (Math.sqrt(downward ** 2 + 2 * GRAVITY * (height - .5)) - downward) / GRAVITY;
    const travel = duration * (edgeLaunch ? .55 : 1);
    createBody({ x: targetX - vx * travel, y: height, z: targetZ - vz * travel },
      { x: vx, y: -downward, z: vz }, 1.2, NEUTRAL_COLOUR, 0, randomRotation(random));
    initialLaunched++;
  }

  function launchThrow(request) {
    shotStartedAt = elapsed - STEP;
    const { origin, impulse, colour, rotation, number, fire, player, shotId, generation } = request;
    createBody(origin, impulse, PROJECTILE_DAMPING, colour, generation, rotation, number, fire, player, shotId);
  }

  function recordShotContact(body, otherHandle, other) {
    const shotId = body?.userData.shotId;
    if (!latestShotIds.includes(shotId) || contactedShots.has(shotId) ||
        (otherHandle !== ground.handle && !other?.userData.landed)) return;
    const p = body.translation();
    if (p.y >= -.15 && Math.abs(p.x) <= halfGround + .5 && Math.abs(p.z) <= halfGround + .5) contactedShots.add(shotId);
  }

  function updateContacts() {
    events.drainCollisionEvents((a, b, started) => {
      const first = cubeByCollider.get(a);
      const second = cubeByCollider.get(b);
      if (started) {
        if (first && (b === ground.handle || second?.userData.landed)) first.userData.landed = true;
        if (second && (a === ground.handle || first?.userData.landed)) second.userData.landed = true;
        recordShotContact(first, b, second);
        recordShotContact(second, a, first);
      }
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

  // Copy the local contact once, before either cube can roll away or despawn.
  function inkContact(body, donor) {
    let origin = null;
    let depth = Infinity;
    world.contactPair(body.collider(0), donor.collider(0), (manifold, flipped) => {
      for (let i = 0; i < manifold.numContacts(); i++) {
        if (manifold.contactDist(i) >= depth) continue;
        depth = manifold.contactDist(i);
        origin = flipped ? manifold.localContactPoint2(i) : manifold.localContactPoint1(i);
      }
    });
    return origin;
  }

  function spreadColour() {
    for (const body of bodies) {
      const state = body.userData;
      if (state.progress >= 1) continue;
      state.progress = Math.min(1, state.progress + STEP / COLOUR_DURATION);
      const t = state.progress;
      state.colour.lerpColors(state.fromColour, state.targetColour, t * t * (3 - 2 * t));
      if (state.progress >= 1 && state.pendingWave) {
        const wave = state.pendingWave;
        state.pendingWave = null;
        state.inkOrigin = null;
        state.spreadFrom = null;
        wave.completed++;
        if (wave.owner.userData.ownWave === wave) wave.owner.userData.number = wave.total - wave.completed;
        if (wave.player !== null) {
          const previousPlayer = state.player;
          state.player = wave.player;
          if (previousPlayer !== state.player) colourEvents.push({ player: state.player, previousPlayer, body, shotId: wave.shotId });
        }
      }
    }
    for (const body of bodies) {
      const state = body.userData;
      let source, sourceBody;
      for (const neighbour of state.contacts) {
        const donor = neighbour.userData;
        if (donor.wave?.remaining > 0 && (donor.wave.fire || donor.wave.owner === neighbour) &&
            donor.generation > (source?.generation ?? state.generation) && donor.progress >= .5) {
          source = donor;
          sourceBody = neighbour;
        }
      }
      if (!source) continue;
      if (source.wave.player !== null && state.player === source.wave.player) {
        // A spreading cube can travel through its own colour without spending
        // a charge or awarding points for a cube already owned by its player.
        if (source.wave.fire) { state.wave = source.wave; state.generation = source.generation; }
        continue;
      }
      // Newer throws can start fresh waves without competing colours flickering back and forth.
      if (state.ownWave && state.ownWave !== source.wave) {
        state.number = 0;
        state.ownWave = null;
      }
      state.fromColour.copy(state.colour);
      state.targetColour = source.targetColour;
      state.generation = source.generation;
      state.pendingWave = source.wave;
      state.inkOrigin = inkContact(body, sourceBody);
      state.spreadFrom = source.wave.fire ? sourceBody : null;
      // Each throw shares one finite budget across every cube in its colour wave.
      state.wave = source.wave;
      state.wave.remaining--;
      state.progress = 0;
    }
  }

  function arenaSettled() {
    if (queued.length || initialLaunched < CUBE_COUNT) return false;
    return bodies.every(body => body.userData.progress >= 1 && (body.isSleeping() ||
      isFallingAway(body)));
  }

  function finishStalledWaves() {
    // Below the top of the cliff, falling cubes can no longer change the arena.
    // Resolve the shot once its remaining contacts and colour transitions settle.
    if (!arenaSettled()) return;
    for (const body of bodies) {
      const state = body.userData;
      if (state.wave) state.wave.remaining = 0;
      if (state.ownWave) {
        state.ownWave.remaining = 0;
        state.number = 0;
        state.ownWave = null;
      }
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

  function shotRequest(impulse, origin, rotation = { x: 0, y: 0, z: 0, w: 1 }) {
    if (disposed || !impulse || !origin) return null;
    if (![impulse.x, impulse.y, impulse.z, origin.x, origin.y, origin.z].every(Number.isFinite)) return null;
    return { impulse: clampLaunchVelocity(impulse),
      origin: { ...origin }, rotation: { ...rotation } };
  }

  function enqueueShots(requests) {
    // Paired final shots share a generation: the first contact claims a cube,
    // and neither simultaneous wave gets automatic priority over the other.
    const generation = ++colourGeneration;
    const batch = requests.map(request => ({ ...request, generation, shotId: ++lastShotId }));
    latestShotIds = batch.map(request => request.shotId);
    contactedShots.clear();
    queued.push(batch);
    readyColour = randomColour(random);
    readyNumber = 1 + Math.floor(random() * 6);
    readyFire = random() < fireChance && readyNumber > 1;
    return true;
  }

  function shotLanded(shotId) {
    return shotId > 0 && bodies.some(body => body.userData.shotId === shotId && isArenaCube(body));
  }

  return {
    bodies,
    previewShot(impulse, origin) {
      const request = shotRequest(impulse, origin);
      if (!request) return { points: [], hit: false, surface: null };
      let surface = null;
      const points = predictTrajectory(request.origin, request.impulse, (position, delta) => {
        const hit = world.castShape(position, previewRotation, delta, previewShape, 0, 1, false);
        if (hit) surface = { point: { x: hit.witness1.x, y: hit.witness1.y, z: hit.witness1.z },
          normal: { x: hit.normal1.x, y: hit.normal1.y, z: hit.normal1.z } };
        return hit ? hit.time_of_impact : null;
      });
      return { points, hit: Boolean(surface), surface };
    },
    get readyColour() { return readyColour; },
    get readyNumber() { return readyNumber; },
    get readyFire() { return readyFire; },
    get shotContacted() { return contactedShots.has(lastShotId); },
    get shotId() { return lastShotId; },
    get shotAge() { return elapsed - shotStartedAt; },
    get shotIds() { return [...latestShotIds]; },
    get shotLanded() { return shotLanded(lastShotId); },
    shotStatus(shotId) { return { contacted: contactedShots.has(shotId), landed: shotLanded(shotId) }; },
    get arenaSettled() { return !disposed && arenaSettled(); },
    setReadyColour(colour, player = null) {
      readyColour = new Color(colour);
      readyPlayer = player;
    },
    setReadyCube(number, fire = false) {
      if (!Number.isInteger(number) || number < 1 || number > 6 || (fire && number === 1)) return false;
      readyNumber = number;
      readyFire = Boolean(fire);
      return true;
    },
    drainColourEvents() { return colourEvents.splice(0); },
    addBlock(impulse, origin, rotation) {
      const request = shotRequest(impulse, origin, rotation);
      if (!request) return false;
      return enqueueShots([{ ...request, colour: readyColour, number: readyNumber, fire: readyFire, player: readyPlayer }]);
    },
    addFinalPair(impulse, origin, opponent) {
      const human = shotRequest(impulse, origin);
      const computer = shotRequest(opponent?.impulse, opponent?.origin);
      if (!human || !computer || !Number.isInteger(opponent.number) || opponent.number < 1 || opponent.number > 6 ||
          (opponent.fire && opponent.number === 1)) return false;
      return enqueueShots([
        { ...human, colour: readyColour, number: readyNumber, fire: readyFire, player: readyPlayer },
        { ...computer, colour: new Color(opponent.colour), number: opponent.number, fire: opponent.fire, player: 'computer' },
      ]);
    },
    get active() {
      return !disposed && (queued.length > 0 || initialLaunched < CUBE_COUNT || bodies.some(body => !body.isSleeping() || body.userData.progress < 1));
    },
    advance(delta) {
      if (disposed) return false;
      // Allow up to nine fixed steps after a slow frame, so low frame rates do
      // not make throws crawl in slow motion while still bounding catch-up work.
      accumulator += Math.min(Math.max(delta, 0) * SIMULATION_SPEED, .15);
      let changed = false;
      while (accumulator >= STEP) {
        accumulator -= STEP;
        elapsed += STEP;
        if (elapsed >= nextDrop && (queued.length > 0 || initialLaunched < CUBE_COUNT)) {
          if (queued.length) {
            const batch = queued.shift();
            if (batch.length === 2 && random() < .5) batch.reverse();
            for (const request of batch) launchThrow(request);
          } else launchInitial();
          nextDrop = elapsed + .115 + .055 * random();
        }
        world.step(events);
        updateContacts();
        spreadColour();
        // Removing bodies at different times can change the solver’s ordering.
        const offscreenY = -CLIFF_DEPTH / 2;
        for (let index = bodies.length - 1; index >= 0; index--) {
          if (bodies[index].translation().y < offscreenY) {
            removeBody(index);
          }
        }
        finishStalledWaves();
        changed = true;
      }
      return changed;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      queued.length = 0;
      colourEvents.length = 0;
      contactedShots.clear();
      latestShotIds = [];
      cubeByCollider.clear();
      events.free();
      world.free();
      bodies.length = 0;
    },
  };
}
