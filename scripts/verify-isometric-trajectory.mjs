import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { createFallingCubes } from '../src/isometric/physics.js';
import { clampLaunchVelocity, predictTrajectory, PROJECTILE_DAMPING, PROJECTILE_GRAVITY, PROJECTILE_STEP } from '../src/isometric/trajectory.js';
import { impactMarker } from '../src/isometric/impact-marker.js';
import { aimedThrow, arenaFraming, ballisticVelocity, displayedShotPoint, launcherPosition,
  releasedAim, shotOrigin } from '../src/isometric/throw-gesture.js';
import { clipAimPaths } from '../src/isometric/aim-path.js';

await RAPIER.init();
const origin = { x: 20, y: 15, z: 20 }, impulse = { x: 6, y: 12, z: -3 };
const world = new RAPIER.World({ x: 0, y: -PROJECTILE_GRAVITY, z: 0 });
world.timestep = PROJECTILE_STEP;
world.numSolverIterations = 8;
const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
  .setTranslation(origin.x, origin.y, origin.z).setLinvel(impulse.x, impulse.y, impulse.z).setLinearDamping(PROJECTILE_DAMPING));
world.createCollider(RAPIER.ColliderDesc.ball(.5).setMass(1), body);
const points = predictTrajectory(origin, impulse);
assert.equal(points.length, 76, 'The preview samples a bounded 2.5 seconds');
for (let step = 1; step <= 150; step++) {
  world.step();
  if (step % 2) continue;
  const predicted = points[step / 2], actual = body.translation();
  assert.ok(Math.hypot(predicted.x - actual.x, predicted.y - actual.y, predicted.z - actual.z) < .05,
    'The curve follows the physics trajectory under gravity and damping');
}
world.free();
assert.ok(Math.abs(Math.hypot(...Object.values(clampLaunchVelocity({ x: 90, y: 0, z: 0 }))) - 18) < 1e-9,
  'The preview applies the same launch speed cap');
let casts = 0;
const stopped = predictTrajectory(origin, impulse, () => ++casts === 3 ? .5 : null);
assert.equal(stopped.length, 4, 'The curve stops at its first predicted impact');
assert.equal(casts, 3);
const clipped = clipAimPaths([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 15, y: 0 }, { x: -15, y: 0 }, { x: 0, y: 0 }], 10);
assert.equal(clipped.length, 2, 'The path separates when it crosses back over the ready cube');
for (const section of clipped) for (let i = 1; i < section.length; i++) {
  for (const t of [0, .25, .5, .75, 1]) {
    const x = section[i - 1].x * (1 - t) + section[i].x * t;
    const y = section[i - 1].y * (1 - t) + section[i].y * t;
    assert.ok(Math.hypot(x, y) >= 10 - 1e-8, 'No visible segment overlaps the ready cube');
  }
}
assert.deepEqual(clipAimPaths([{ x: 0, y: 0 }, { x: 2, y: 1 }], 10), [], 'A short trajectory stays hidden within the cube');
const project = point => ({ x: point.x - point.z, y: point.y * -2 + (point.x + point.z) * .5 });
const surface = { point: { x: .6, y: 1, z: 2 }, normal: { x: 0, y: 1, z: 0 } };
const centre = { x: 1, y: 1.5, z: 2 };
const marker = impactMarker(surface, centre, project);
assert.equal(marker.ring.length, 24, 'The impact footprint follows the isometric projection');
assert.deepEqual(marker.centre, project({ x: 1, y: 1.015, z: 2 }), 'The footprint follows the cube centre onto the hit surface, not an arbitrary witness corner');
const side = impactMarker({ point: { x: 2, y: 1, z: 1 }, normal: { x: -1, y: 0, z: 0 } }, { x: 1.5, y: 1.2, z: 1 }, project);
assert.deepEqual(side.centre, project({ x: 1.985, y: 1.2, z: 1 }), 'Side impacts place the marker on the side, not the floor');

const displayed = { origin: { x: 2, y: 1, z: 2 }, velocity: { x: -5, y: 10, z: -5 } };
assert.equal(releasedAim({ x: 0, y: 0, preview: displayed }, { x: 30, y: 30, time: 500 }, origin, 800, .02), displayed,
  'Release keeps the displayed trajectory even when finger speed changes');
assert.equal(releasedAim({ x: 0, y: 0, preview: displayed }, { x: 5, y: 5, time: 500 }, origin, 800, .02), null,
  'Returning to the start cancels even if an earlier aim was displayed');
assert.equal(releasedAim({ x: 0, y: 0, preview: displayed }, { x: 30, y: 0, time: 500 }, origin, 800, .02, 0, origin, true), null,
  'Returning anywhere inside the launcher cancels the throw');
assert.equal(releasedAim({ x: 0, y: 0 }, { x: 1, y: 1, time: 1 }, origin, 800, .02), null, 'A tap still does not launch');

// Project the same arena targets into each layout. Holding still and
// flicking at the same arena-relative speed must both agree across screens.
const viewports = [[1440, 900], [2560, 1440], [1024, 768], [844, 390, 0, 21],
  [768, 1024], [600, 810], [390, 844], [430, 932, 62, 34], [320, 568], [320, 1000]];
for (const rotation of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
  const origin = shotOrigin('human', rotation);
  const computer = shotOrigin('computer', rotation);
  assert.equal(origin.y, computer.y);
  assert.ok(Math.hypot(origin.x + computer.x, origin.z + computer.z) < 1e-9);
  for (const [x, y, z] of [[0, .8, 0], [3.8, 0, 3.8], [-3.8, .5, -3.8], [-3, .5, 3], [3, 2, -3]]) {
    for (const speed of [0, 6]) {
      let reference;
      for (const [width, height, top, bottom] of viewports) {
        const { viewTop, targetY, playerMargin } = arenaFraming(width, height, top, bottom);
        const hand = launcherPosition(viewTop, targetY, playerMargin, rotation);
        const scale = 2 * viewTop / height;
        const start = { x: width / 2, y: height - playerMargin / scale, time: 0,
          motion: [{ dx: 0, dy: -speed * .02 / scale, duration: 20, time: 500 }] };
        const end = { x: width / 2 + (x - z) / Math.SQRT2 / scale,
          y: height / 2 + (x + z - 2 * (y - targetY)) / Math.sqrt(6) / scale, time: 500 };
        const velocity = aimedThrow(start, end, origin, height, scale, rotation, hand);
        assert.ok(velocity, 'The whole arena is reachable from the hand');
        reference ??= velocity;
        for (const axis of ['x', 'y', 'z']) {
          assert.ok(Math.abs(velocity[axis] - reference[axis]) < 1e-9,
            `Equivalent aim has the same launch velocity at ${width}×${height}`);
        }
        const launch = displayedShotPoint(origin, 0, hand, origin);
        assert.ok(Math.hypot(launch.x - hand.x, launch.z - hand.z) < 1e-9);
        assert.equal(displayedShotPoint(centre, 1, hand, origin), centre, 'No visual correction at impact');
      }
    }
  }
}

const simulation = await createFallingCubes(() => .5);
for (let i = 0; i < 400; i++) simulation.advance(1 / 60);
const impact = simulation.previewShot({ x: 0, y: 0, z: 0 }, { x: 0, y: 10, z: 0 });
assert.ok(impact.hit && impact.points.length > 1 && impact.points.length < 76, 'The live arena terminates the preview');
assert.ok(impact.points.at(-1).y >= .4, 'The preview stops at a cube or the arena surface');
const miss = simulation.previewShot({ x: 0, y: 0, z: 0 }, { x: 30, y: 10, z: 30 });
assert.equal(miss.hit, false, 'A missed throw is not presented as an arena impact');
simulation.dispose();
assert.deepEqual(simulation.previewShot(impulse, origin), { points: [], hit: false, surface: null }, 'Disposed simulations do not provide previews');

// Compare the prediction against complete game launches, including collisions
// and differently spinning cubes, rather than only free flight in an empty world.
for (const [sample, x, z, targetX, targetZ] of [
  [.2, 8, 8, 0, 0], [.5, 8, 8, 0, 0], [.8, 8, 8, 0, 0],
  [.2, -8, 8, 1, -1], [.2, -8, -8, -1, 1], [.2, 8, -8, 1, 1],
]) {
  const game = await createFallingCubes(() => sample);
  for (let i = 0; i < 1000; i++) game.advance(1 / 60);
  const launch = { x, y: .8, z };
  const velocity = ballisticVelocity(launch, { x: targetX, y: 1, z: targetZ }, 1.4);
  const preview = game.previewShot(velocity, launch);
  assert.equal(preview.hit, true);
  game.setReadyColour('#ff0000', 'human'); game.setReadyCube(3, false); game.addBlock(velocity, launch);
  let contact;
  for (let i = 0; i < 200; i++) {
    game.advance(1 / 72);
    const thrown = game.bodies.find(body => body.userData.shotId === game.shotId);
    if (thrown && game.shotStatus(game.shotId).contacted) { contact = thrown.translation(); break; }
  }
  assert.ok(contact, 'The real projectile reaches the arena');
  const predicted = preview.points.at(-1);
  assert.ok(Math.hypot(contact.x - predicted.x, contact.y - predicted.y, contact.z - predicted.z) < .3,
    'The predicted endpoint agrees with the actual first contact');
  game.dispose();
}
console.log('Aim trajectory: physics accuracy, speed limit, first impact and live arena casting passed.');
