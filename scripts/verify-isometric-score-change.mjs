import assert from 'node:assert/strict';
import { createMatch, TURN_SETTLE_MS, FIRE_REWARD_MS } from '../src/isometric/match.js';
import { formatScoreChange } from '../src/isometric/game-ui.js';
assert.equal(formatScoreChange(0), '+0');
assert.equal(formatScoreChange(3), '+3');
function cube(player, landed = true) {
  const position = { x: 0, y: .5, z: 0 };
  return { position, userData: { player, landed }, translation: () => position };
}
const existing = cube('human');
const captures = [cube('computer'), cube('computer'), cube(null), cube(null), cube(null), cube(null)];
const thrown = cube('human', false);
let events = [];
const simulation = { active: false, arenaSettled: true, shotIds: [], shotContacted: false, shotLanded: false,
  bodies: [existing, ...captures], setReadyColour() {}, setReadyCube(number) { this.number = number; },
  shotStatus() { return { contacted: this.shotContacted, landed: this.shotLanded }; }, drainColourEvents() { return events.splice(0); } };
const game = createMatch({ simulation, humanColour: '#44ccff', computerColour: '#ff7755', startingRandom: () => 0, random: () => 0,
  onChange() {}, onFinish() {}, onAutomaticThrow() {} });
game.tick(0);
assert.deepEqual(game.state.scores, {human:1, computer:2});
assert.equal(game.selectCube(game.state.humanHand.findIndex(cube => cube.number === 6)), true);
simulation.shotIds = [1];
simulation.active = true;
simulation.arenaSettled = false;
simulation.bodies.push(thrown);
assert.equal(game.submit(), true);
game.tick(1);
assert.equal(game.state.count, 0);
assert.equal(game.state.shotContacted, false);
assert.equal(game.state.scores.human, 1, 'An airborne projectile does not count');
simulation.shotContacted = true;
thrown.userData.landed = true;
game.tick(2);
assert.equal(game.state.count, 0, 'Landing is separate from recolouring feedback');
assert.equal(game.state.scores.human, 2, 'The landed cube contributes to the visible score');
function convert(index, amount) {
  for (const target of captures.slice(index, index + amount)) {
    target.userData.player = 'human';
    events.push({ player: 'human', shotId: 1 });
  }
}
convert(0, 2);
game.tick(3);
assert.equal(game.state.count, 2);
assert.deepEqual(game.state.scores, {human:4,computer:0});
assert.equal(game.state.fullSpread, false);
assert.equal(game.state.bigHit, false);
assert.equal(game.state.reward, null);
existing.position.x = 20;
game.tick(4);
assert.equal(game.state.count, 2, 'Falling cubes do not erase completed recolourings');
assert.equal(game.state.scores.human, 3, 'Falling cubes reduce the live score');
convert(2, 2);
const priorFire = game.state.humanHand.filter(cube => cube.fire).length;
const lowest = Math.min(...game.state.humanHand.filter(cube => !cube.fire && cube.number > 1).map(cube => cube.number));
game.tick(5);
assert.equal(game.state.count, 4);
assert.equal(game.state.fullSpread, false, 'A big hit does not require full capacity');
assert.equal(game.state.bigHit, true);
assert.equal(game.state.scores.human, 5, 'A big hit adds no invisible points');
const reward = game.state.reward;
assert.equal(reward.number, lowest, 'The lowest eligible remaining cube receives fire');
assert.equal(game.state.humanHand[reward.index].number, reward.number);
assert.equal(game.state.humanHand[reward.index].fire, true, 'The chosen remaining cube is actually upgraded');
assert.equal(game.state.humanHand.filter(cube => cube.fire).length, priorFire + 1);
convert(4, 2);
game.tick(6);
assert.equal(game.state.count, 6);
assert.equal(game.state.fullSpread, true);
assert.equal(game.state.reward, reward, 'Finishing a big hit cannot upgrade a second cube');
simulation.arenaSettled = true;
simulation.shotLanded = true;
game.tick(7);
assert.equal(simulation.active, true, 'Fallen cubes are still descending');
assert.equal(game.state.shotLanded, true);
assert.equal(game.state.count, 6);
assert.equal(game.state.scores.human, 7);
game.tick(7 + TURN_SETTLE_MS);
assert.equal(game.state.player, 'human', 'Reward animation has time to complete');
game.tick(5 + FIRE_REWARD_MS);
assert.equal(game.state.player, 'computer');
assert.equal(game.state.reward, null);
assert.equal(game.state.count, 0);
assert.equal(game.state.humanHand[reward.index].fire, true, 'The fire upgrade survives the turn transition');
simulation.shotIds = [2];
simulation.shotLanded = false;
simulation.arenaSettled = false;
const computerNumber = simulation.number;
assert.equal(game.submit(), true);
events.push(...Array.from({length:computerNumber},()=>({player:'computer',shotId:2})));
game.tick(1000);
assert.equal(game.state.fullSpread, true);
assert.ok(computerNumber >= 4 && game.state.bigHit);
assert.equal(game.state.reward?.number, 3, 'The computer also upgrades its lowest eligible cube');
let smallEvents = [];
const smallSimulation = { bodies: [], arenaSettled: true, shotIds: [1], setReadyColour() {}, setReadyCube() {},
  shotStatus: () => ({contacted:true, landed:false}), drainColourEvents: () => smallEvents.splice(0) };
const smallGame = createMatch({simulation:smallSimulation, humanColour:'#55d8ca', computerColour:'#ff7755',
  startingRandom:()=>0, random:()=>0, onChange(){}, onFinish(){}, onAutomaticThrow(){}});
smallGame.tick(0);
smallGame.selectCube(smallGame.state.humanHand.findIndex(cube => cube.number === 2));
assert.equal(smallGame.submit(), true);
const smallHand = smallGame.state.humanHand.map(cube => ({ ...cube }));
smallEvents.push({player:'human', shotId:1}, {player:'human', shotId:1});
smallSimulation.arenaSettled = false;
smallGame.tick(1);
assert.equal(smallGame.state.fullSpread, true);
assert.equal(smallGame.state.bigHit, false);
assert.equal(smallGame.state.reward, null, 'A perfect small cube cannot unlock fire');
assert.deepEqual(smallGame.state.humanHand, smallHand);
console.log('Isometric shot feedback: live ownership, big-hit threshold, lowest eligible fire cube, full-spread independence and symmetric rewards passed.');
