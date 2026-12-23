import assert from 'node:assert/strict';
import { createFallingCubes, CUBE_COUNT } from '../src/isometric/physics.js';
import { AIM_REACH_MULTIPLIER, CAMERA_TARGET_Y, LAUNCHER_MARGIN, aimedThrow, ballisticVelocity, arenaSwipeProgress, arenaSwipeTarget, classifyLauncherGesture, computerViewForTarget, countdownShake, launcherDragOffset, launcherMarginForViewport, playerLauncherMarginForViewport, launcherPosition, opponentLauncherPosition, opponentThrowVelocity, recordDragMotion, rotateAroundY, throwFromDrag } from '../src/isometric/throw-gesture.js';

assert.equal(arenaSwipeTarget(0, 100, 5), -Math.PI / 2, 'A right swipe turns one corner');
assert.equal(arenaSwipeTarget(0, -100, 5), Math.PI / 2, 'A left swipe turns one corner');
assert.equal(arenaSwipeTarget(Math.PI / 2, 10, 0), Math.PI / 2, 'A small movement returns to the current corner');
assert.equal(arenaSwipeTarget(0, 30, 100), 0, 'A vertical gesture does not rotate');
for (const direction of [-1, 1]) {
  const diagonal = arenaSwipeProgress(direction * 45, -70, 390);
  assert.equal(diagonal.locked, true, 'A diagonal swipe starts rotating');
  const continued = arenaSwipeProgress(direction * 70, -180, 390, diagonal.locked);
  assert.equal(continued.locked, true, 'The gesture remains locked when it becomes steeper');
  assert.ok(Math.abs(continued.progress) > Math.abs(diagonal.progress), 'Rotation continues smoothly as the finger moves horizontally');
  assert.equal(arenaSwipeTarget(0, direction * 70, -180, continued.locked), -direction * Math.PI / 2,
    'A recognized diagonal gesture snaps to the intended corner');
}
assert.equal(arenaSwipeProgress(10, -100, 390).locked, false, 'A mostly vertical gesture does not start rotation');
assert.equal(arenaSwipeTarget(0, 20, -150, true), 0, 'A short swipe still returns to its initial corner');
assert.ok(Math.abs(arenaSwipeTarget(3 * Math.PI / 2, -100, 0) - 2 * Math.PI) < 1e-9, 'Four swipes return to the original view');
assert.equal(computerViewForTarget(0, { x: -3, z: -3 }), 0, 'Computer keeps a good view');
assert.equal(computerViewForTarget(0, { x: 3, z: 3 }), Math.PI, 'Computer turns towards a distant target');

const shakePeak = Math.PI / (2 * .032);
assert.equal(countdownShake(3, shakePeak), 0, 'the warning begins only near the deadline');
assert.equal(countdownShake(0, shakePeak), 0, 'the warning stops at the deadline');
assert.ok(countdownShake(.5, shakePeak) > countdownShake(2, shakePeak), 'the shake grows as the deadline approaches');
assert.equal(countdownShake(1, 0), 0, 'the shake oscillates around the resting orientation');

assert.equal(classifyLauncherGesture(6, 3, 6), null, 'a small tap stays undecided');
assert.equal(classifyLauncherGesture(40, 5, 6), 'select', 'a horizontal swipe selects a cube');
assert.equal(classifyLauncherGesture(-40, 5, 6), 'select', 'selection works in either direction');
assert.equal(classifyLauncherGesture(30, -40, 6), 'throw', 'an upward diagonal drag aims a throw');
assert.equal(classifyLauncherGesture(40, 0, 1), 'throw', 'a single remaining cube can still be thrown sideways');

const start = { x: 100, y: 100, time: 0 };
assert.equal(throwFromDrag(start, { x: 103, y: 102, time: 100 }, 390), null);
function drag(dx, dy, interval, holdBefore = 0, holdAfter = 0) {
  const gesture = { ...start };
  let end;
  for (let i = 1; i <= 6; i++) {
    end = { x: start.x + dx * i / 6, y: start.y + dy * i / 6, time: holdBefore + interval * i };
    recordDragMotion(gesture, end);
  }
  end = { ...end, time: end.time + holdAfter };
  recordDragMotion(gesture, end);
  return throwFromDrag(gesture, end, 390);
}
// A phone drag that visually reaches the arena must also reach its depth.
const phoneViewTop = 16.8, phoneTargetY = CAMERA_TARGET_Y + 1.5;
const phoneStart = launcherPosition(phoneViewTop, phoneTargetY);
const phoneOffset = launcherDragOffset(0, -(phoneViewTop - LAUNCHER_MARGIN), 1, true);
assert.ok(Math.abs(phoneStart.x + phoneOffset.x) < 2 && Math.abs(phoneStart.z + phoneOffset.z) < 2,
  'Dragging to the arena on a phone moves the cube to the arena depth');
assert.ok(Math.abs((2 * phoneOffset.y - phoneOffset.x - phoneOffset.z) / Math.sqrt(6) - (phoneViewTop - LAUNCHER_MARGIN)) < 1e-9,
  'Depth correction preserves the pointer position on screen');
const zoomedViewTop = 12.4, phoneOrigin = launcherPosition(zoomedViewTop, phoneTargetY);
const unitsPerPixel = 2 * zoomedViewTop / 844;
const aimStart = { x: 195, y: 770, time: 0 };
const aimEnd = { x: 195, y: 770 - (zoomedViewTop - LAUNCHER_MARGIN) / (unitsPerPixel * AIM_REACH_MULTIPLIER), time: 500 };
recordDragMotion(aimStart, aimEnd);
const aimed = aimedThrow(aimStart, aimEnd, phoneOrigin, 844, unitsPerPixel);
assert.ok(aimed && aimed.x < 0 && aimed.z < 0 && aimed.y > 0, 'Aiming at the arena launches toward it from the near side');
const fullDrag = { x: 40, y: -180 };
const originalOffset = launcherDragOffset(fullDrag.x, fullDrag.y, unitsPerPixel, true);
const originalTarget = { x: phoneOrigin.x + originalOffset.x, y: phoneOrigin.y + originalOffset.y, z: phoneOrigin.z + originalOffset.z };
const shortSwipe = aimedThrow({ x: 0, y: 0, time: 0 }, { x: fullDrag.x / AIM_REACH_MULTIPLIER, y: fullDrag.y / AIM_REACH_MULTIPLIER, time: 400 }, phoneOrigin, 844, unitsPerPixel);
const originalAim = ballisticVelocity(phoneOrigin, originalTarget, 1.5);
assert.equal(AIM_REACH_MULTIPLIER, 1.05);
for (const axis of ['x', 'y', 'z']) assert.ok(Math.abs(shortSwipe[axis] - originalAim[axis]) < 1e-9, 'A five-percent reach increase shortens the required swipe');
for (const rotation of [Math.PI / 4, Math.PI / 2, Math.PI, -Math.PI / 2]) {
  const rotatedOrigin = launcherPosition(zoomedViewTop, phoneTargetY, LAUNCHER_MARGIN, rotation);
  const expectedOrigin = rotateAroundY(phoneOrigin, rotation);
  const rotatedAim = aimedThrow(aimStart, aimEnd, rotatedOrigin, 844, unitsPerPixel, rotation);
  const expectedAim = rotateAroundY(aimed, rotation);
  for (const axis of ['x', 'y', 'z']) {
    assert.ok(Math.abs(rotatedOrigin[axis] - expectedOrigin[axis]) < 1e-9, 'Player launcher follows the camera');
    assert.ok(Math.abs(rotatedAim[axis] - expectedAim[axis]) < 1e-9, 'Aiming follows the rotated view');
  }
  const opponent = opponentLauncherPosition(zoomedViewTop, phoneTargetY, LAUNCHER_MARGIN, rotation);
  const expectedOpponent = rotateAroundY(opponentLauncherPosition(zoomedViewTop, phoneTargetY), rotation);
  assert.ok(Math.abs(opponent.x - expectedOpponent.x) < 1e-9 && Math.abs(opponent.z - expectedOpponent.z) < 1e-9,
    'Opponent launcher follows the camera when rotated');
}
assert.ok(Math.hypot(aimed.x, aimed.y, aimed.z) <= 18, 'A centred phone shot can reach its target within the physics speed limit');
assert.equal(aimedThrow({x:0,y:0}, {x:2,y:1}, phoneOrigin, 844, unitsPerPixel), null, 'A tap does not throw');
const right = drag(120, 0, 16);
const down = drag(0, 120, 16);
const slow = drag(120, 0, 80);
assert.ok(right.x > 0 && right.z < 0, 'Rightward drag projects right on the isometric screen');
assert.ok(down.x > 0 && down.z > 0, 'Downward drag projects toward the camera');
assert.ok(Math.hypot(right.x, right.z) > Math.hypot(slow.x, slow.z), 'Faster drags launch harder');
assert.ok(Math.abs(Math.hypot(right.x, right.y, right.z) - 10) < 1e-9, 'Fast releases are capped for control');
const controlled = drag(30, 0, 40);
assert.ok(Math.hypot(controlled.x, controlled.y, controlled.z) < 3, 'Moderate movement produces a gentle throw');
assert.deepEqual(drag(120, 0, 16, 2000), right, 'Holding before a drag has no effect on power');
assert.deepEqual(drag(120, 0, 16, 0, 2000), {x:0,y:0,z:0}, 'Holding still before release drops the cube');
assert.equal(throwFromDrag(start, { ...start, time: 1500 }, 390), null, 'Holding without dragging does not launch');
const reversal = {x:100,y:100,time:0};
recordDragMotion(reversal,{x:250,y:100,time:100});
recordDragMotion(reversal,{x:180,y:100,time:210});
const finalFlick=throwFromDrag(reversal,{x:180,y:100,time:210},390);
assert.ok(finalFlick.x < 0 && finalFlick.z > 0, 'The final flick determines direction even after reversing');
assert.ok(drag(0,-120,16).y > 0 && down.y < 0, 'Vertical pointer velocity controls the release height velocity');
for (const viewTop of [6.9, 16.8]) {
  const position = launcherPosition(viewTop);
  const projectedY = Math.sqrt(2 / 3) * (position.y - CAMERA_TARGET_Y - position.x) / viewTop;
  assert.ok(Math.abs(projectedY - (LAUNCHER_MARGIN / viewTop - 1)) < 1e-9, 'Launcher stays anchored across aspect ratios');
  const opponent = opponentLauncherPosition(viewTop);
  const opponentScreenY = (2 * (opponent.y - CAMERA_TARGET_Y) - opponent.x - opponent.z) / Math.sqrt(6) / viewTop;
  const opponentScreenX = (opponent.x - opponent.z) / Math.sqrt(2);
  assert.equal(opponent.y, position.y, 'Both players launch from the same height');
  assert.ok(projectedY < 0 && Math.abs(opponentScreenY + projectedY) < 1e-9 && Math.abs(opponentScreenX) < 1e-9,
    'The opponent mirrors the player at the top centre');
}
for (const [viewTop, height, compact, scoreboardBottom] of [[12.4, 844, true, 128], [10.9, 1180, false, 150]]) {
  const margin = launcherMarginForViewport(viewTop, height, compact);
  const near = launcherPosition(viewTop, CAMERA_TARGET_Y, margin);
  const far = opponentLauncherPosition(viewTop, CAMERA_TARGET_Y, margin);
  const projected = p => (2 * (p.y - CAMERA_TARGET_Y) - p.x - p.z) / Math.sqrt(6);
  const centrePixels = (1 - projected(far) / viewTop) * height / 2;
  const halfCubePixels = Math.sqrt(2 / 3) * height / (2 * viewTop);
  assert.ok(centrePixels - halfCubePixels >= scoreboardBottom, 'The opponent cube clears the aligned scoreboard');
  assert.ok(Math.abs(projected(near) + projected(far)) < 1e-9, 'Both launchers remain mirrored');
}

for (const [width, height] of [[320, 568], [360, 640], [390, 844], [430, 932]]) {
  const top = Math.max(13.8, (7.6 * Math.SQRT2 / .94) / (width / height)) / 2;
  const playerMargin = playerLauncherMarginForViewport(top, height, true);
  const opponentMargin = launcherMarginForViewport(top, height, true);
  const halfCube = Math.sqrt(2 / 3) * height / (2 * top);
  const playerFromBottom = height * playerMargin / (2 * top);
  assert.ok(playerMargin < opponentMargin, 'the phone player launcher sits farther from the arena');
  assert.ok(playerFromBottom - halfCube >= 48, 'the phone launcher stays above the bottom touch area');
  const opponentFromTop = height * opponentMargin / (2 * top);
  assert.ok(opponentFromTop - halfCube >= 128, 'the opponent still clears the scoreboard');
}
for (const height of [720, 900, 1080, 1440, 2160]) {
  const margin = playerLauncherMarginForViewport(6.9, height);
  const padding = (margin - Math.sqrt(2 / 3)) * height / 13.8;
  assert.ok(padding >= 57 && padding <= 69, 'Desktop hand clears the bottom edge without reserving scoreboard space');
}
const safeAreaHeight = 932, safeAreaTop = 62, safeAreaBottom = 34;
const safeAreaViewTop = Math.max(13.8, (7.6 * Math.SQRT2 / .94) / (430 / safeAreaHeight)) / 2;
const safeAreaCubeHalf = Math.sqrt(2 / 3) * safeAreaHeight / (2 * safeAreaViewTop);
const safeAreaPlayerPixels = safeAreaHeight * playerLauncherMarginForViewport(safeAreaViewTop, safeAreaHeight, true, safeAreaBottom) / (2 * safeAreaViewTop);
const safeAreaOpponentPixels = safeAreaHeight * launcherMarginForViewport(safeAreaViewTop, safeAreaHeight, true, safeAreaTop) / (2 * safeAreaViewTop);
assert.ok(safeAreaPlayerPixels - safeAreaCubeHalf >= 48 + safeAreaBottom - 1e-9, 'the player launcher clears the bottom safe area');
assert.ok(safeAreaOpponentPixels - safeAreaCubeHalf >= 128 + safeAreaTop - 1e-9, 'the opponent launcher clears the inset scoreboard');

let seed = 3;
const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
const simulation = await createFallingCubes(random);
function settle(onFrame = () => {}) {
  for (let i = 0; i < 1800 && simulation.active; i++) {
    simulation.advance(1 / 60);
    onFrame();
  }
  assert.equal(simulation.active, false, 'Sleeping bodies and finished colours stop the simulation');
}
try {
  settle();
  assert.ok(simulation.bodies.length > 0 && simulation.bodies.length < CUBE_COUNT, 'Some cubes fall from the initial cliff');
  assert.ok(simulation.bodies.every(body => body.userData.generation === 0 && body.userData.number === 0 && body.userData.player === null), 'Initial cubes are neutral and unnumbered');
  assert.ok(simulation.bodies.every(body => Math.abs(body.mass() - 1) < 1e-5), 'Initial arena cubes retain their original mass');
  const origin = { x: 4.6, y: .8, z: 4.6 };
  assert.equal(simulation.addBlock(null, origin), false, 'Tapping cannot add a cube');
  assert.equal(simulation.active, false);
  const initial = new Set(simulation.bodies.map(body => body.handle));
  const firstColour = simulation.readyColour;
  const firstNumber = simulation.readyNumber;
  assert.ok(Number.isInteger(firstNumber) && firstNumber >= 1 && firstNumber <= 6);
  assert.equal(simulation.addBlock({ x: -3, y: 8, z: -3 }, origin), true);
  assert.equal(simulation.shotContacted, false, 'a newly thrown cube has not touched the arena');
  assert.notEqual(simulation.readyColour, firstColour, 'A fresh cube is ready after a throw');
  simulation.advance(1 / 60);
  const thrown = simulation.bodies.find(body => !initial.has(body.handle));
  assert.ok(thrown && Math.abs(thrown.translation().x - origin.x) < 1 && Math.abs(thrown.translation().y - origin.y) < 1, 'Thrown cube starts at the launcher');
  assert.ok(Math.abs(thrown.mass() - 1.1) < 1e-5, 'The launched cube is ten percent heavier');
  assert.equal(thrown.userData.landed, false, 'An airborne projectile is not yet on the arena');
  assert.equal(simulation.shotContacted, false, 'the contact flag remains false during flight');
  assert.ok(thrown.linvel().x < 0 && thrown.linvel().z < 0 && thrown.linvel().y > 0, 'An upward drag launches toward the platform');
  assert.ok(thrown.userData.targetColour.equals(firstColour), 'The thrown body retains the launcher colour');
  assert.equal(thrown.userData.number, firstNumber, 'The thrown body retains its visible number');
  let intermediate = false;
  let sawCountdown = false;
  const firstRecipients = new Set();
  const completedRecipients = new Set();
  settle(() => {
    intermediate ||= simulation.bodies.some(body => initial.has(body.handle) && body.userData.progress > 0 && body.userData.progress < 1);
    for (const body of simulation.bodies) {
      if (body !== thrown && body.userData.generation === 1) firstRecipients.add(body.handle);
      if (body !== thrown && body.userData.generation === 1 && body.userData.progress >= 1) completedRecipients.add(body.handle);
    }
    if (simulation.bodies.includes(thrown) && thrown.userData.ownWave) {
      assert.equal(thrown.userData.number, firstNumber - completedRecipients.size, 'Displayed number changes when colouring completes');
      sawCountdown ||= thrown.userData.number < firstNumber;
    }
  });
  assert.ok(firstRecipients.size > 0 && firstRecipients.size <= firstNumber, 'The entire colour wave respects the number on the cube');
  assert.equal(simulation.shotContacted, true, 'touching the arena or its pile marks the current shot');
  assert.ok(sawCountdown || thrown.userData.number === 0, 'The number counts down as colour spreads');
  if (simulation.bodies.includes(thrown)) assert.equal(thrown.userData.number, 0, 'A settled wave has no remaining displayed number');
  assert.ok(intermediate, 'The colour transfers gradually to other bodies');
  const coloured = new Set(simulation.bodies.filter(body => initial.has(body.handle) && body.userData.generation === 1).map(body => body.handle));
  assert.ok(coloured.size > 0, 'Contact propagation reaches the existing pile');
  const secondNumber = simulation.readyNumber;
  assert.ok(Number.isInteger(secondNumber) && secondNumber >= 1 && secondNumber <= 6);
  const existing = new Set(simulation.bodies);
  const secondRecipients = new Set();
  simulation.addBlock({ x: -2.8, y: 8, z: -2.2 }, origin);
  settle(() => {
    for (const body of simulation.bodies) {
      if (existing.has(body) && body.userData.generation === 2) secondRecipients.add(body.handle);
    }
  });
  assert.ok(secondRecipients.size <= secondNumber, 'A later shot has its own bounded colour wave');
  assert.ok(simulation.bodies.filter(body => !existing.has(body)).every(body => body.userData.number === 0), 'Completed or stalled waves hide the number');
  assert.ok(simulation.bodies.every(body => body.userData.progress === 1));

  // Clear the pile, then let a numbered cube settle alone on the platform.
  // Its unused number must disappear without waiting for a collision.
  for (const body of simulation.bodies) body.setTranslation({ x: 0, y: -100, z: 0 }, true);
  simulation.advance(1 / 30);
  assert.equal(simulation.bodies.length, 0);
  simulation.addBlock({ x: -3, y: 8, z: -3 }, origin);
  for (let i = 0; i < 30 && !simulation.bodies.length; i++) simulation.advance(1 / 60);
  const alone = simulation.bodies[0];
  assert.ok(alone.userData.number > 0, 'A new throw displays its number while in flight');
  alone.setTranslation({ x: 0, y: .6, z: 0 }, true);
  alone.setLinvel({ x: 0, y: 0, z: 0 }, true);
  alone.setAngvel({ x: 0, y: 0, z: 0 }, true);
  settle();
  assert.equal(alone.userData.number, 0, 'An isolated settled cube hides its unused number');
  assert.equal(simulation.shotContacted, true, 'landing directly on the platform triggers contact');
  assert.equal(simulation.shotLanded, true, 'The actual settled projectile remains in the arena');
  alone.setTranslation({ x: 12, y: -2, z: 12 }, true);
  alone.setLinvel({ x: 0, y: -3, z: 0 }, true);
  assert.equal(simulation.active, true, 'A fallen cube is still animated');
  assert.equal(simulation.arenaSettled, true, 'A descending cube below the cliff cannot delay the next turn');
  assert.equal(simulation.shotLanded, false, 'A fallen projectile earns no landing bonus');
  settle();
  simulation.addBlock({ x: 0, y: 0, z: 0 }, { x: 12, y: 4, z: 12 });
  assert.equal(simulation.shotContacted, false, 'each new shot resets the contact flag');
  settle();
  assert.equal(simulation.shotContacted, false, 'a shot missing the arena never triggers contact');

  for (const [name, impulse] of [
    ['drop', { x: 0, y: 0, z: 0 }],
    ['left', { x: -2.6, y: 3, z: 2.6 }],
    ['right', { x: 2.6, y: 3, z: -2.6 }],
  ]) {
    for (const body of simulation.bodies) body.setTranslation({ x: 0, y: -100, z: 0 }, true);
    simulation.advance(1 / 30);
    simulation.addBlock(impulse, origin);
    let shot;
    for (let frame = 0; frame < 30 && !shot; frame++) {
      simulation.advance(1 / 60);
      shot = simulation.bodies[0];
    }
    assert.ok(shot, `${name} release creates a cube`);
    const velocity=shot.linvel();
    assert.ok(Math.abs(velocity.x-impulse.x)<.2 && Math.abs(velocity.z-impulse.z)<.2, `${name} release preserves horizontal direction and speed`);
  }
  const slowFrameBody = simulation.bodies[0];
  slowFrameBody.setTranslation({ x: 0, y: 20, z: 0 }, true);
  slowFrameBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
  slowFrameBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
  simulation.advance(.1);
  assert.ok(20 - slowFrameBody.translation().y > .07, 'A 100ms frame advances physics without slow-motion truncation');

  for (const body of simulation.bodies) body.setTranslation({ x: 0, y: -100, z: 0 }, true);
  simulation.advance(1 / 30);
  assert.equal(simulation.addBlock(aimed, phoneOrigin), true);
  let launchedFromSide = false, reachedArena = false;
  for (let i = 0; i < 240; i++) {
    simulation.advance(1 / 60);
    const shot = simulation.bodies[0];
    if (!shot) continue;
    const p = shot.translation();
    if (!launchedFromSide) launchedFromSide = Math.hypot(p.x - phoneOrigin.x, p.z - phoneOrigin.z) < 2;
    if (Math.abs(p.x) < 3.8 && Math.abs(p.z) < 3.8 && p.y > 0) reachedArena = true;
  }
  assert.ok(launchedFromSide && reachedArena, 'A phone shot flies from the launcher to the arena');

  for (const body of simulation.bodies) body.setTranslation({ x: 0, y: -100, z: 0 }, true);
  simulation.advance(1 / 30);
  const opponentOrigin = opponentLauncherPosition(zoomedViewTop, phoneTargetY);
  const opponentShot = opponentThrowVelocity(opponentOrigin, { x: 0, y: 1.5, z: 0 });
  assert.ok(opponentShot.x > 0 && opponentShot.z > 0, 'The opponent shot travels from the far side toward the arena');
  assert.ok((2 * opponentShot.y - opponentShot.x - opponentShot.z) / Math.sqrt(6) > 1,
    'The opponent projectile rises visibly before falling toward the arena');
  assert.equal(simulation.addBlock(opponentShot, opponentOrigin), true);
  let opponentCrossedArena = false;
  for (let i = 0; i < 240; i++) {
    simulation.advance(1 / 60);
    const p = simulation.bodies[0]?.translation();
    if (p && Math.abs(p.x) < 3.8 && Math.abs(p.z) < 3.8 && p.y > 0) opponentCrossedArena = true;
  }
  assert.ok(opponentCrossedArena, 'The opponent projectile reaches the arena from the far side');
} finally {
  simulation.dispose();
}
assert.equal(simulation.addBlock(right, launcherPosition(7)), false, 'Disposed physics rejects input');

// Arrange a short chain: the thrown cube lands on the first cube, while the
// second touches only the first. Ordinary colour must not jump that contact.
async function checkContactMode(fire) {
  let chainSeed = 3;
  const chainRandom = () => ((chainSeed = Math.imul(chainSeed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
  const world = await createFallingCubes(chainRandom, { fireChance: fire ? 1 : 0 });
  try {
    for (let i = 0; i < 1800 && world.active; i++) world.advance(1 / 60);
    assert.equal(world.active, false);
    const [first, second, ...others] = world.bodies;
    for (const body of others) body.setTranslation({ x: 0, y: -100, z: 0 }, true);
    world.advance(1 / 30);
    for (const [body, x] of [[first, 0], [second, .98]]) {
      body.setTranslation({ x, y: .51, z: 0 }, true);
      body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    assert.equal(world.readyFire, fire);
    assert.ok(world.readyNumber >= 2, 'The chain has enough colour budget');
    first.userData.player = 'computer';
    world.setReadyColour('#55d8ca', 'human');
    world.addBlock({ x: 0, y: 0, z: 0 }, { x: -.25, y: 1.55, z: 0 });
    let shot;
    let indirect = false;
    let sawTransition = false;
    let sawFireLink = false;
    let firstContact;
    const colourEvents = [];
    for (let i = 0; i < 1200 && world.active; i++) {
      world.advance(1 / 60);
      shot ??= world.bodies.find(body => body !== first && body !== second);
      colourEvents.push(...world.drainColourEvents());
      if (first.userData.generation === 1 && first.userData.progress < 1) {
        sawTransition = true;
        assert.equal(first.userData.player, 'computer', 'Ownership remains unchanged while the new colour is still appearing');
        assert.ok(!colourEvents.some(event => event.body === first), 'No score event occurs before the colour finishes');
        firstContact ??= first.userData.inkOrigin;
        assert.ok(firstContact?.y > .39, 'A top hit starts staining on the impacted face');
        assert.equal(first.userData.inkOrigin, firstContact, 'The local stain origin stays fixed while the cube moves');
        assert.equal(first.userData.spreadFrom, fire ? shot : null, 'Only fire remembers the contact that supplied its colour');
      }
      if (second.userData.generation === 1 && !second.userData.contacts.has(shot)) {
        indirect = true;
        if (second.userData.pendingWave?.fire && second.userData.spreadFrom === first) sawFireLink = true;
      }
    }
    assert.equal(first.userData.generation, 1, 'Direct contact colours the first cube');
    assert.ok(sawTransition, 'The colour transition was observed before scoring');
    assert.equal(first.userData.inkOrigin, null, 'Completed transfers release the contact');
    assert.equal(first.userData.player, 'human', 'A hit takes ownership from the opponent');
    assert.ok(colourEvents.some(event => event.body === first && event.previousPlayer === 'computer' && event.player === 'human' && event.shotId === world.shotId), 'Recolouring reports the previous and new owner');
    assert.equal(indirect, fire, fire ? 'Fire spreads through an indirect contact' : 'Ordinary colour does not spread indirectly');
    assert.equal(sawFireLink, fire, 'The visual chain follows the actual indirect contact only for fire');
  } finally { world.dispose(); }
}
await checkContactMode(false);
await checkContactMode(true);
for (const [value, expectedNumber, expectedFire] of [[0, 1, false], [.3, 2, true]]) {
  const world = await createFallingCubes(() => value, { fireChance: 1 });
  try {
    for (let i = 0; i < 8; i++) {
      assert.equal(world.readyNumber, expectedNumber);
      assert.equal(world.readyFire, expectedFire, 'Only a cube with at least two colours can be on fire');
      world.addBlock({ x: 0, y: 0, z: 0 }, { x: 0, y: 3, z: 0 });
    }
  } finally { world.dispose(); }
}
const dealtCubeWorld = await createFallingCubes(() => .3);
try {
  assert.equal(dealtCubeWorld.setReadyCube(6, true), true);
  assert.equal(dealtCubeWorld.setReadyCube(1, true), false, 'A number-one cube cannot be special');
  assert.equal(dealtCubeWorld.readyNumber, 6);
  assert.equal(dealtCubeWorld.readyFire, true);
  dealtCubeWorld.addBlock({ x: 0, y: 0, z: 0 }, { x: 0, y: 5, z: 0 });
  for (let i = 0; i < 30 && !dealtCubeWorld.bodies.length; i++) dealtCubeWorld.advance(1 / 60);
  assert.equal(dealtCubeWorld.bodies[0].userData.number, 6, 'The throw retains the dealt number');
  assert.equal(dealtCubeWorld.bodies[0].userData.ownWave.fire, true, 'The throw retains its dealt special ability');
} finally { dealtCubeWorld.dispose(); }
// Both final cubes launch on the same physics step and share capture priority.
let pairSeed = 19;
const pairWorld = await createFallingCubes(() => ((pairSeed = Math.imul(pairSeed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296);
try {
  for (let i = 0; i < 1800 && pairWorld.active; i++) pairWorld.advance(1 / 60);
  const [target, ...rest] = pairWorld.bodies;
  for (const body of rest) body.setTranslation({ x: 0, y: -100, z: 0 }, true);
  pairWorld.advance(1 / 30);
  target.setTranslation({ x: 0, y: .51, z: 0 }, true);
  target.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
  target.setLinvel({ x: 0, y: 0, z: 0 }, true);
  target.setAngvel({ x: 0, y: 0, z: 0 }, true);
  pairWorld.setReadyColour('#55d8ca', 'human');
  pairWorld.setReadyCube(1);
  assert.equal(pairWorld.addFinalPair({ x: 0, y: 0, z: 0 }, { x: -.55, y: 1.55, z: 0 }, {
    impulse: { x: 0, y: 0, z: 0 }, origin: { x: .55, y: 1.55, z: 0 }, colour: '#ff7755', number: 1, fire: false,
  }), true);
  for (let i = 0; i < 30 && pairWorld.bodies.length === 1; i++) pairWorld.advance(1 / 60);
  const projectiles = pairWorld.bodies.filter(body => body !== target);
  assert.equal(projectiles.length, 2, 'The two final projectiles spawn together');
  assert.ok(projectiles.every(body => Math.abs(body.mass() - 1.1) < 1e-5), 'Both final shots have the heavier projectile mass');
  assert.equal(projectiles[0].userData.generation, projectiles[1].userData.generation, 'Neither wave has a later-generation advantage');
  const [humanId, computerId] = pairWorld.shotIds;
  assert.equal(projectiles.find(body => body.userData.shotId === humanId).userData.player, 'human');
  assert.equal(projectiles.find(body => body.userData.shotId === computerId).userData.player, 'computer');
  const conversions = [];
  for (let i = 0; i < 1800 && pairWorld.active; i++) {
    pairWorld.advance(1 / 60);
    conversions.push(...pairWorld.drainColourEvents());
  }
  assert.equal(conversions.filter(event => event.body === target).length, 1, 'A contested final cube is claimed by one contact wave');
  assert.equal(pairWorld.shotStatus(humanId).contacted, true);
  assert.equal(pairWorld.shotStatus(computerId).contacted, true);
} finally { pairWorld.dispose(); }
console.log('Isometric: drag direction and speed, perspective, tap rejection, foreground launches, cliff removal, numbered cubes and bounded successive colour waves passed.');
