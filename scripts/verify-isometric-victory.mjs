import assert from 'node:assert/strict';
import { Color } from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { createVictoryPhysics } from '../src/isometric/physics.js';
import { matchResult } from '../src/isometric/match.js';
import { createVictoryFireworks, createVictorySpread, victoryColumn, victoryCube, VICTORY_DURATION } from '../src/isometric/victory.js';

const initial = { x: 1, y: .6, z: -.5 };
const body = (player, x, colour) => ({ translation: () => ({ ...initial, x }),
  userData: { player, colour: new Color(colour), landed: true } });
const bodies = [body('human', 1, '#aa3355'), body('computer', -2, '#55aa88')];
const result = matchResult([...bodies, body('human', 2, '#aa3355')]);
assert.equal(result.winner, 'human', 'The player with more arena cubes wins');
const spread = createVictorySpread(bodies, result.winner, '#aa3355');
spread.update(1.3);
assert.ok(bodies.every(cube => cube.userData.colour.equals(new Color('#aa3355'))), 'spread completes before the launch');
assert.equal(bodies[1].userData.player, 'computer', 'celebration does not change ownership');
const tieBodies = [body('human', 1, '#aa3355'), body('computer', -2, '#55aa88'), body('computer', 2, '#55aa88')];
const tieResult = matchResult(tieBodies);
assert.equal(tieResult.winner, 'computer');
createVictorySpread(tieBodies, tieResult.winner, '#55aa88').update(1.3);
assert.ok(tieBodies.every(cube => cube.userData.colour.equals(new Color('#55aa88'))), 'An arena majority uses the actual winner colour');
const drawBodies = [body('human', -2, '#aa3355'), body('computer', 2, '#55aa88'),
  body(null, -1, '#303030'), body(null, 1, '#303030')];
const drawSpread = createVictorySpread(drawBodies, null, { human: '#aa3355', computer: '#55aa88' });
drawSpread.update(1.3);
assert.ok(drawBodies[0].userData.colour.equals(new Color('#aa3355')) && drawBodies[2].userData.colour.equals(new Color('#aa3355')), 'one side spreads the human colour');
assert.ok(drawBodies[1].userData.colour.equals(new Color('#55aa88')) && drawBodies[3].userData.colour.equals(new Color('#55aa88')), 'the other side spreads the computer colour');
assert.equal(drawBodies[2].userData.player, null, 'the draw celebration leaves ownership unchanged');
const neutralDraw = [body(null, 0, '#46535b'), body(null, 0, '#46535b')];
const fallen = body(null, 20, '#46535b');
const neutralSpread = createVictorySpread([...neutralDraw, fallen], null, { human: '#aa3355', computer: '#55aa88' });
assert.equal(neutralSpread.progressFor(neutralDraw[0]), 0, 'Neutral cubes begin translucent');
neutralSpread.update(.275);
assert.ok(neutralSpread.progressFor(neutralDraw[0]) > 0 && neutralSpread.progressFor(neutralDraw[0]) < 1, 'The victory wave progressively fills neutral cubes');
neutralSpread.update(1.3);
assert.ok(neutralDraw.every(cube => neutralSpread.progressFor(cube) === 1 && cube.userData.player === null), 'Victory fills the glass without changing ownership');
assert.equal(neutralSpread.progressFor(fallen), 0, 'Off-arena cubes are excluded from the victory wave');
assert.ok(!neutralDraw[0].userData.colour.equals(neutralDraw[1].userData.colour), 'a scoreless draw still shares both colours');
const fireworkColours = [];
const context = { setTransform() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() { fireworkColours.push(this.strokeStyle); } };
let removed = false;
globalThis.window = { innerWidth: 390, innerHeight: 844, devicePixelRatio: 1 };
globalThis.document = { createElement() { return { setAttribute() {}, getContext() { return context; }, remove() { removed = true; } }; } };
const fireworks = createVictoryFireworks({ before() {} }, ['#aa3355', '#55aa88']);
fireworks.update(2.3);
assert.ok(fireworkColours.includes('#aa3355') && fireworkColours.includes('#55aa88'), 'draw fireworks use both colours');
fireworks.dispose();
assert.ok(removed, 'fireworks clean up their canvas');
delete globalThis.window;
delete globalThis.document;
assert.ok(victoryColumn(1.75).scale < victoryColumn(0).scale, 'column contracts');
assert.ok(victoryColumn(1.97).scale > 1, 'column expands past its resting size');
assert.ok(Math.abs(victoryColumn(VICTORY_DURATION).scale - 1) < .001, 'column returns to its resting size');
assert.ok(victoryColumn(3.1).top < -20, 'column retracts below the scene before cubes return');
assert.equal(victoryCube(1.5, 0, initial).y < initial.y, true, 'cubes follow the contracting column');
assert.ok(victoryCube(3, 0, initial).y > initial.y + 2, 'cubes launch upward');
assert.ok(victoryCube(3, 0, initial).x > initial.x, 'cubes spread outward');
for (let index = 0; index < 6; index++) {
  assert.ok(victoryCube(4.2, index, initial).y < victoryCube(3, index, initial).y, 'each cube falls after its upward arc');
  assert.ok(victoryCube(4.2, index, initial).y > victoryColumn(4.2).top + 1, 'falling cubes clear the retracted column');
  assert.ok(victoryCube(VICTORY_DURATION, index, initial).y < initial.y, 'cubes fall before the result appears');
}
await RAPIER.init();
const rotation = { x: 0, y: 0, z: 0, w: 1 };
const angularVelocity = { x: 0, y: 0, z: 0 };
const celebration = createVictoryPhysics([
  { handle: 1, position: { x: -.8, y: 4, z: 0 }, rotation, angularVelocity, velocity: { x: 3, y: 0, z: 0 } },
  { handle: 2, position: { x: .8, y: 4, z: 0 }, rotation, angularVelocity, velocity: { x: -3, y: 0, z: 0 } },
]);
for (let frame = 0; frame < 60; frame++) celebration.advance(1 / 60);
const left = celebration.get(1), right = celebration.get(2);
assert.ok(left.x < -.8 && right.x > .8, 'Celebration cubes collide and rebound rather than passing through');
assert.ok(left.y < 4 && right.y < 4, 'Celebration cubes still fall under gravity');
assert.equal(celebration.get(3), null, 'Only celebration cubes are included');
celebration.dispose();
console.log('Isometric victory: colour spread, column retraction, collision and falling celebration cubes passed.');
