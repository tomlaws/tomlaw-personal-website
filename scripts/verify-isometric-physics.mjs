import assert from 'node:assert/strict';
import { createFallingCubes, CUBE_COUNT } from '../src/isometric/physics.js';
import { throwFromDrag } from '../src/isometric/throw-gesture.js';

const start = { x: 100, y: 100, time: 0 };
assert.equal(throwFromDrag(start, { x: 103, y: 102, time: 100 }, 390), null);
const right = throwFromDrag(start, { x: 220, y: 100, time: 160 }, 390);
const down = throwFromDrag(start, { x: 100, y: 220, time: 160 }, 390);
const slower = throwFromDrag(start, { x: 220, y: 100, time: 600 }, 390);
assert.ok(right.x > 0 && right.z < 0, 'Rightward drag projects right on the isometric screen');
assert.ok(down.x > 0 && down.z > 0, 'Downward drag projects toward the camera');
assert.ok(Math.hypot(right.x, right.z) > Math.hypot(slower.x, slower.z), 'Faster drags throw harder');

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
  assert.ok(simulation.bodies.every(body => body.userData.generation === 0), 'Initial cubes are black');
  assert.equal(simulation.addBlock(null), false, 'Tapping cannot add a cube');
  assert.equal(simulation.active, false);
  const initial = new Set(simulation.bodies.map(body => body.handle));
  simulation.addBlock({ x: 3, z: -3 });
  simulation.advance(1 / 60, 7);
  const thrown = simulation.bodies.find(body => !initial.has(body.handle));
  assert.ok(thrown && thrown.translation().y > 12, 'Thrown cube starts above the view');
  assert.ok(thrown.linvel().x > 0 && thrown.linvel().z < 0, 'The body moves along the drag');
  let intermediate = false;
  settle(() => {
    intermediate ||= simulation.bodies.some(body => initial.has(body.handle) && body.userData.progress > 0 && body.userData.progress < 1);
  });
  assert.ok(intermediate, 'The colour transfers gradually to other bodies');
  const coloured = new Set(simulation.bodies.filter(body => initial.has(body.handle) && body.userData.generation === 1).map(body => body.handle));
  assert.ok(coloured.size > 0, 'Contact propagation reaches the existing pile');
  simulation.addBlock({ x: -2, z: 2 });
  settle();
  assert.ok(simulation.bodies.some(body => coloured.has(body.handle) && body.userData.generation === 2), 'A later throw can recolour existing cubes');
  assert.ok(simulation.bodies.every(body => body.userData.progress === 1));
} finally {
  simulation.dispose();
}
assert.equal(simulation.addBlock(right), false, 'Disposed physics rejects input');
console.log('Isometric: drag direction and speed, tap rejection, offscreen launches, cliff removal, gradual contact colours and successive waves passed.');
