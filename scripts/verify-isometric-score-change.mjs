import assert from 'node:assert/strict';
import { createMatch } from '../src/isometric/match.js';
import { formatScoreChange } from '../src/isometric/game-ui.js';

assert.equal(formatScoreChange(0), '+0');
assert.equal(formatScoreChange(3), '+3');
assert.equal(formatScoreChange(-2), '-2');

function cube(player, landed = true) {
  const position = { x: 0, y: .5, z: 0 };
  return { position, userData: { player, landed }, translation: () => position };
}
const existing = cube('human');
const opponent = cube('computer');
const thrown = cube('human', false);
const simulation = { active: false, shotContacted: false, bodies: [existing, opponent], setReadyColour() {}, setReadyCube() {}, drainColourEvents() { return []; } };
const game = createMatch({ simulation, humanColour: '#44ccff', computerColour: '#ff7755', startingRandom: () => 0, onChange() {}, onFinish() {}, onAutomaticThrow() {} });
game.tick(0);
assert.equal(game.state.scores.human, 1);
// Queuing a projectile does not count until it lands on the arena.
simulation.bodies.push(thrown);
simulation.active = true;
assert.equal(game.submit(), true);
game.tick(1);
assert.equal(game.state.count, 0, 'the initial score change is zero');
assert.equal(game.state.shotContacted, false, 'the score indicator stays hidden while the cube is in flight');
thrown.userData.landed = true;
simulation.shotContacted = true;
game.tick(2);
assert.equal(game.state.count, 1, 'the thrown cube counts when it lands');
assert.equal(game.state.shotContacted, true, 'the score indicator appears after contact');
opponent.userData.player = 'human';
game.tick(3);
assert.equal(game.state.count, 2, 'a recoloured cube increases the score change');
existing.position.x = 20;
game.tick(4);
assert.equal(game.state.count, 1, 'a falling owned cube reduces the score change');
thrown.position.y = -1;
game.tick(5);
assert.equal(game.state.count, 0, 'the score change returns to zero');
opponent.position.x = 20;
game.tick(6);
assert.equal(game.state.count, -1, 'the score change can become negative');
simulation.active = false;
game.tick(7);
assert.equal(game.state.count, -1, 'the final change remains visible when the cubes settle');
game.tick(656);
assert.equal(game.state.player, 'human');
game.tick(657);
assert.equal(game.state.player, 'computer', 'the next turn starts after the final change is visible');
console.log('Isometric score change: landing, recolouring, falling, negative and zero values passed.');
