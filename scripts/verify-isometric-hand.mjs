import assert from 'node:assert/strict';
import { createRandomHands, createMatch, draggedHandPosition, handOffset, handSpacingForViewport, movingHandOffset, nearestHandIndex, MATCH_INTRO_MS, MATCH_ROUNDS, TURN_SECONDS, TURN_SETTLE_MS } from '../src/isometric/match.js';
import { shiftHandSelection } from '../src/isometric/game-ui.js';
import { launcherYaw, rotateAroundY } from '../src/isometric/throw-gesture.js';
import { OrthographicCamera, Vector3 } from 'three/webgpu';

const camera = new OrthographicCamera(-4, 4, 4, -4, .1, 50);
const up = new Vector3(0, 1, 0);
const corners = [new Vector3(.5, .5, .5), new Vector3(-.5, .5, .5), new Vector3(.5, -.5, -.5)];
let reference;
for (const angle of [0, .23, Math.PI / 4, Math.PI / 2, Math.PI, -Math.PI / 2]) {
  const view = rotateAroundY({ x: 8, y: 8, z: 8 }, angle);
  camera.position.set(view.x, view.y, view.z);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  const projected = corners.map(corner => corner.clone().applyAxisAngle(up, launcherYaw(angle)).project(camera));
  reference ??= projected;
  for (let i = 0; i < projected.length; i++) {
    assert.ok(Math.abs(projected[i].x - reference[i].x) < 1e-10 && Math.abs(projected[i].y - reference[i].y) < 1e-10,
      'The hand cube keeps the same screen orientation during and after arena rotation');
  }
}

assert.equal(shiftHandSelection(0, -1, 6), 0, 'scrolling past the start stops at the first cube');
assert.equal(shiftHandSelection(5, 1, 6), 5, 'scrolling past the end stops at the last cube');
assert.equal(shiftHandSelection(2, 2, 5), 4, 'multiple scroll steps select the matching cube');
assert.equal(shiftHandSelection(0, 1, 0), 0, 'an empty hand is safe');
assert.equal(movingHandOffset(3, 2.5, 6), .5, 'approaching cubes move continuously towards the centre');
assert.equal(movingHandOffset(0, 5, 6), -5, 'the first cube stays on the first side of the hand');
assert.equal(movingHandOffset(5, .25, 6), 4.75, 'the last cube stays on the last side of the hand');
assert.equal(draggedHandPosition(2, 25, 100), 1.75, 'the hand tracks partial finger movement');
assert.equal(draggedHandPosition(2, -100, 100), 3, 'one cube spacing of finger movement moves one slot');
assert.equal(nearestHandIndex(2.49, 6), 2, 'release snaps to the nearest cube');
assert.equal(nearestHandIndex(2.51, 6), 3, 'release snaps to the next cube past the midpoint');
assert.equal(nearestHandIndex(-.8, 6), 0, 'snapping stops at the first cube');
assert.equal(nearestHandIndex(6.8, 6), 5, 'snapping stops at the last cube');
assert.equal(handSpacingForViewport(390, .03), (390 - 55) / 6, 'Phone spacing remains unchanged');
for (const [width, units] of [[1280, 13.8 / 900], [1920, 13.8 / 1080], [2560, 13.8 / 1440]]) {
  assert.ok(handSpacingForViewport(width, units) >= Math.SQRT2 * .85 / units + 10 - 1e-9,
    'Desktop cubes have a visible gap even at their widest projected orientation');
}
assert.equal(draggedHandPosition(0, 100, 50, 6), 0, 'dragging cannot pass the first cube');
assert.equal(draggedHandPosition(5, -100, 50, 6), 5, 'dragging cannot pass the last cube');

for (let count = 1; count <= MATCH_ROUNDS; count++) for (let selected = 0; selected < count; selected++) {
  const offsets = Array.from({ length: count }, (_, index) => handOffset(index, selected, count));
  assert.equal(offsets[selected], 0, 'the selected cube stays centred');
  assert.equal(new Set(offsets).size, count, 'each remaining cube has a separate position');
  assert.deepEqual(offsets, Array.from({ length: count }, (_, index) => index - selected), 'the hand keeps its fixed order');
}

const randomFromSeed = () => { let value = 87; return () => ((value = Math.imul(value, 1664525) + 1013904223 | 0) >>> 0) / 4294967296; };
const expected = createRandomHands(randomFromSeed());
const simulation = { active: false, shotId: 0, get shotIds() { return [this.shotId]; }, shotStatus() { return { contacted:false, landed:false }; }, get arenaSettled() { return !this.active; }, bodies: [],
  setReadyColour() {}, setReadyCube(number, fire) { this.ready = { number, fire }; },
  drainColourEvents() { return []; } };
let game, automaticCube;
game = createMatch({ simulation, humanColour: '#12aabb', computerColour: '#dd2244', random: randomFromSeed(), startingRandom: () => 0,
  onChange() {}, onFinish() {}, onAutomaticThrow() { automaticCube = { ...simulation.ready }; simulation.shotId++; game.submit(); simulation.active = true; } });
game.tick(0);
assert.equal(game.state.phase, 'intro');
const tick = elapsed => game.tick(MATCH_INTRO_MS + elapsed);
tick(0);
assert.deepEqual(game.state.humanHand, expected.human, 'the complete human hand is visible at the first turn');
assert.equal(game.selectCube(-1), false);
assert.equal(game.selectCube(MATCH_ROUNDS), false);
const chosen = expected.human[4];
assert.equal(game.selectCube(4), true);
assert.deepEqual(simulation.ready, chosen, 'selecting a cube changes the ready projectile');
assert.equal(game.state.humanHand.length, MATCH_ROUNDS, 'selection alone never consumes a cube');
const timeout = TURN_SECONDS * 1000;
tick(timeout - 1);
assert.equal(game.state.phase, 'turn', 'The player retains the full fifteen-second turn');
tick(timeout);
assert.deepEqual(automaticCube, chosen, 'a timeout throws the selected cube');
assert.equal(game.state.humanHand.length, MATCH_ROUNDS - 1, 'the chosen cube is consumed exactly once on submission');
assert.deepEqual(game.state.humanHand, expected.human.filter((_, index) => index !== 4));
assert.equal(game.selectCube(0), false, 'selection is locked while the throw settles');
assert.equal(game.submit(), false, 'a second submission cannot consume another cube');
simulation.active = false;
tick(timeout + 1);
const computerStart = timeout + 1 + TURN_SETTLE_MS;
tick(computerStart);
assert.equal(game.state.player, 'computer');
assert.equal(game.selectCube(0), false, 'the computer turn cannot change the human hand');
assert.ok(expected.computer.some(cube => cube.number === simulation.ready.number && cube.fire === simulation.ready.fire), 'the computer chooses from its random hand');
tick(computerStart + 1250);
simulation.active = false;
tick(computerStart + 1251);
tick(computerStart + 1251 + TURN_SETTLE_MS);
assert.equal(game.state.player, 'human');
assert.equal(game.state.humanHand.length, MATCH_ROUNDS - 1, 'unthrown cubes carry over to the next turn');
assert.deepEqual(simulation.ready, game.state.humanHand[game.state.selectedIndex], 'the remaining selected cube is ready on the next turn');
console.log('Isometric hand: selection, timeout, consumption, computer turn and carryover passed.');
