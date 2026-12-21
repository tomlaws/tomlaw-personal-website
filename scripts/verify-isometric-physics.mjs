import assert from 'node:assert/strict';
import { createFallingCubes, CUBE_COUNT } from '../src/isometric/physics.js';
import { CAMERA_FOV, CAMERA_TARGET_Y, cameraDistance, launcherPosition, recordDragMotion, throwFromDrag } from '../src/isometric/throw-gesture.js';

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
const right = drag(120, 0, 16);
const down = drag(0, 120, 16);
const slow = drag(120, 0, 80);
assert.ok(right.x > 0 && right.z < 0, 'Rightward drag projects right on the isometric screen');
assert.ok(down.x > 0 && down.z > 0, 'Downward drag projects toward the camera');
assert.ok(Math.hypot(right.x, right.z) > Math.hypot(slow.x, slow.z), 'Faster drags launch harder');
assert.deepEqual(drag(120, 0, 16, 2000), right, 'Holding before a drag has no effect on power');
assert.deepEqual(drag(120, 0, 16, 0, 2000), right, 'Holding after a drag has no effect on power');
assert.equal(throwFromDrag(start, { ...start, time: 1500 }, 390), null, 'Holding without dragging does not launch');
for (const viewTop of [6.9, 16.8]) {
  const distance = cameraDistance(viewTop);
  const position = launcherPosition(viewTop);
  const depth = distance - (position.x + position.z + position.y - CAMERA_TARGET_Y) / Math.sqrt(3);
  const projectedY = Math.sqrt(2 / 3) * (position.y - CAMERA_TARGET_Y - position.x) / (depth * Math.tan(CAMERA_FOV * Math.PI / 360));
  assert.ok(Math.abs(projectedY - (1.35 / viewTop - 1)) < 1e-9, 'Launcher stays anchored across aspect ratios');
  assert.ok(distance / depth > 1.15 && distance / depth < 1.4, 'Foreground cube has subtle perspective magnification');
}

let seed = 3;
const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
const simulation = await createFallingCubes(random);
function settle(onFrame = () => {}) {
  for (let i = 0; i < 1800 && simulation.active; i++) {
    simulation.advance(1 / 60, 7);
    onFrame();
  }
  assert.equal(simulation.active, false, 'Sleeping bodies and finished colours stop the simulation');
}
try {
  settle();
  assert.ok(simulation.bodies.length > 0 && simulation.bodies.length < CUBE_COUNT, 'Some cubes fall from the initial cliff');
  assert.ok(simulation.bodies.every(body => body.userData.generation === 0 && body.userData.number === 0), 'Initial cubes are black and unnumbered');
  const origin = launcherPosition(7);
  assert.equal(simulation.addBlock(null, origin), false, 'Tapping cannot add a cube');
  assert.equal(simulation.active, false);
  const initial = new Set(simulation.bodies.map(body => body.handle));
  const firstColour = simulation.readyColour;
  const firstNumber = simulation.readyNumber;
  assert.ok(Number.isInteger(firstNumber) && firstNumber >= 1 && firstNumber <= 6);
  assert.equal(simulation.addBlock({ x: -3, z: -3 }, origin), true);
  assert.notEqual(simulation.readyColour, firstColour, 'A fresh cube is ready after a throw');
  simulation.advance(1 / 60, 7);
  const thrown = simulation.bodies.find(body => !initial.has(body.handle));
  assert.ok(thrown && Math.abs(thrown.translation().x - origin.x) < 1 && Math.abs(thrown.translation().y - origin.y) < 1, 'Thrown cube starts at the launcher');
  assert.ok(thrown.linvel().x < 0 && thrown.linvel().z < 0 && thrown.linvel().y > 0, 'An upward drag launches toward the platform');
  assert.ok(thrown.userData.targetColour.equals(firstColour), 'The thrown body retains the launcher colour');
  assert.equal(thrown.userData.number, firstNumber, 'The thrown body retains its visible number');
  let intermediate = false;
  const firstRecipients = new Set();
  settle(() => {
    intermediate ||= simulation.bodies.some(body => initial.has(body.handle) && body.userData.progress > 0 && body.userData.progress < 1);
    for (const body of simulation.bodies) {
      if (body !== thrown && body.userData.generation === 1) firstRecipients.add(body.handle);
    }
  });
  assert.ok(firstRecipients.size > 0 && firstRecipients.size <= firstNumber, 'The entire colour wave respects the number on the cube');
  assert.ok(intermediate, 'The colour transfers gradually to other bodies');
  const coloured = new Set(simulation.bodies.filter(body => initial.has(body.handle) && body.userData.generation === 1).map(body => body.handle));
  assert.ok(coloured.size > 0, 'Contact propagation reaches the existing pile');
  const secondNumber = simulation.readyNumber;
  assert.ok(Number.isInteger(secondNumber) && secondNumber >= 1 && secondNumber <= 6);
  const existing = new Set(simulation.bodies);
  const secondRecipients = new Set();
  simulation.addBlock({ x: -2.8, z: -2.2 }, origin);
  settle(() => {
    for (const body of simulation.bodies) {
      if (existing.has(body) && body.userData.generation === 2) secondRecipients.add(body.handle);
    }
  });
  assert.ok(secondRecipients.size <= secondNumber, 'A later shot has its own bounded colour wave');
  assert.ok(simulation.bodies.filter(body => !existing.has(body)).every(body => body.userData.number === secondNumber));
  assert.ok(simulation.bodies.some(body => coloured.has(body.handle) && body.userData.generation === 2), 'A later throw can recolour existing cubes');
  assert.ok(simulation.bodies.every(body => body.userData.progress === 1));
} finally {
  simulation.dispose();
}
assert.equal(simulation.addBlock(right, launcherPosition(7)), false, 'Disposed physics rejects input');
console.log('Isometric: drag direction and speed, perspective, tap rejection, foreground launches, cliff removal, numbered cubes and bounded successive colour waves passed.');
