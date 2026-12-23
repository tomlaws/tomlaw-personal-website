import assert from 'node:assert/strict';
import { createMatch, upgradeFireCube, MATCH_INTRO_MS, TURN_SETTLE_MS } from '../src/isometric/match.js';
import { territoryShare } from '../src/isometric/ink-rush.js';
import { formatScoreChange } from '../src/isometric/game-ui.js';
import { createTakeoverEffects } from '../src/isometric/takeover-effects.js';
import { Color, Scene } from 'three/webgpu';

assert.equal(territoryShare({ human: 0, computer: 0 }), .5, 'An unclaimed arena starts evenly split');
assert.equal(territoryShare({ human: 8, computer: 8 }), .5);
assert.equal(territoryShare({ human: 10, computer: 6 }), .625);
assert.equal(territoryShare({ human: 0, computer: 3 }), 0);
assert.equal(territoryShare({ human: 5, computer: 0 }), 1);

assert.equal(formatScoreChange(0), '+0', 'A score-neutral collision is explicit');
assert.equal(formatScoreChange(1), '+1');
assert.equal(formatScoreChange(3), '+3');
assert.equal(formatScoreChange(-2), '-2', 'A loss is shown as a negative change');
const weightedCounts = new Map();
for (let sample = 0; sample < 1500; sample++) {
  const hand = [1, 2, 3, 4, 5, 6].map(number => ({ number, fire: false }));
  const selected = upgradeFireCube(hand, 123, () => (sample + .5) / 1500);
  weightedCounts.set(selected.number, (weightedCounts.get(selected.number) ?? 0) + 1);
  assert.equal(hand[selected.index].fire, true);
  assert.equal(hand.filter(item => item.fire).length, 1);
}
assert.deepEqual([...weightedCounts], [[2, 500], [3, 400], [4, 300], [5, 200], [6, 100]], 'Every eligible number is possible and smaller numbers have larger weights');
const partialHand = [{ number: 1, fire: false }, { number: 2, fire: true }, { number: 4, fire: false }, { number: 6, fire: false }];
assert.equal(upgradeFireCube(partialHand.map(cube => ({ ...cube })), 0, () => .74).number, 4, 'Chances are recalculated from remaining eligible cubes');
assert.equal(upgradeFireCube(partialHand.map(cube => ({ ...cube })), 0, () => .75).number, 6, 'The larger eligible cube still has a chance');
assert.equal(upgradeFireCube([{ number: 1, fire: false }, { number: 2, fire: true }], 0, () => { throw Error('No draw needed'); }), null);
function cube(player, landed = true) {
  const position = { x: 0, y: .5, z: 0 };
  return { position, userData: { player, landed }, translation: () => position, linvel: () => ({ x: 0, y: -1, z: 0 }) };
}
const existing = cube('human');
const captures = [cube('computer'), cube('computer'), cube(null), cube(null), cube(null), cube(null), cube(null), cube(null)];
const victims = [cube('computer'), cube('computer')];
const neutral = cube(null);
const thrown = cube('human', false);
let events = [];
const takeovers = [];
const splashes = [];
const simulation = { active: false, arenaSettled: true, shotIds: [], shotContacted: false, shotLanded: false,
  bodies: [existing, ...captures, ...victims, neutral], setReadyColour() {}, setReadyCube(number) { this.number = number; },
  shotStatus() { return { contacted: this.shotContacted, landed: this.shotLanded }; }, drainColourEvents() { return events.splice(0); } };
let dealIndex = 0;
const game = createMatch({ simulation, humanColour: '#44ccff', computerColour: '#ff7755', startingRandom: () => 0,
  random: () => dealIndex < 16 ? ((dealIndex++ % 8 % 6) + .5) / 6 : 0,
  onChange() {}, onFinish() {}, onAutomaticThrow() {}, onKnockout(body) { splashes.push(body); }, onTakeover(event, now) { takeovers.push({ event, now }); } });
game.tick(0);
const tick = elapsed => game.tick(MATCH_INTRO_MS + elapsed);
tick(0);
assert.deepEqual(game.state.scores, {human:1, computer:4});
assert.ok(game.state.humanHand.every(cube => !cube.fire));
assert.equal(game.selectCube(game.state.humanHand.findIndex(cube => cube.number === 6)), true);
simulation.shotIds = [1];
simulation.active = true;
simulation.arenaSettled = false;
simulation.bodies.push(thrown);
assert.equal(game.submit(), true);
const originalHand = game.state.humanHand.map(cube => ({ ...cube }));
tick(1);
assert.equal(game.state.count, 0);
assert.equal(game.state.shotContacted, false);
assert.equal(game.state.scores.human, 1, 'An airborne projectile does not count');
simulation.shotContacted = true;
thrown.userData.landed = true;
tick(2);
assert.equal(game.state.count, 0, 'Landing is separate from recolouring feedback');
assert.equal(game.state.scores.human, 2, 'The landed cube contributes to the visible score');
assert.equal(game.state.scoreChange, 1, 'The landed cube contributes to the score change');
function convert(index, amount) {
  for (const target of captures.slice(index, index + amount)) {
    const previousPlayer = target.userData.player;
    target.userData.player = 'human';
    events.push({ player: 'human', previousPlayer, body: target, shotId: 1 });
  }
}
convert(0, 2);
tick(3);
assert.equal(game.state.count, 2);
assert.equal(game.state.takeovers, 2, 'Only opponent-owned cubes count as takeovers');
assert.deepEqual(takeovers.map(entry => entry.event.body), captures.slice(0,2));
assert.deepEqual(game.state.scores, {human:4, computer:2});
assert.equal(game.state.scoreChange, 3, 'The score change includes the landing and captures');
assert.equal(game.state.burstLevel, 1, 'Two coloured cubes produce Pop');
assert.equal(game.state.reward, null);
existing.position.y = neutral.position.y = -2;
tick(4);
assert.equal(game.state.count, 2, 'Falling cubes do not erase completed recolourings');
assert.equal(game.state.scores.human, 3, 'Falling cubes reduce the live score');
assert.equal(game.state.scoreChange, 2, 'A falling owned cube reduces the shot score change');
assert.equal(game.state.knockouts, 0, 'Own and neutral cubes cannot earn fire');
convert(2, 2);
tick(5);
assert.equal(game.state.count, 4);
assert.equal(game.state.burstLevel, 2, 'Four coloured cubes produce Burst');
assert.equal(game.state.scores.human, 5, 'A partial spread adds no invisible points');
assert.equal(game.state.reward, null, 'A partial spread cannot unlock fire');
convert(4, 4);
tick(6);
assert.equal(game.state.count, 8);
assert.equal(game.state.takeovers, 2, 'Neutral captures still count towards spread, but do not trigger takeovers');
assert.equal(takeovers.length, 2, 'Each completed opposing capture triggers one effect');
assert.equal(game.state.burstLevel, 3);
const reward = game.state.reward;
assert.equal(reward, null, 'Colouring does not unlock fire');
assert.equal(game.state.fireProgress.human, 0, 'Burst Spark waits for settlement');
assert.deepEqual(game.state.humanHand, originalHand);
victims[0].position.x = 20;
tick(7);
assert.equal(game.state.knockouts, 0, 'An excursion over the edge can still recover');
victims[0].position.x = 0;
tick(8);
assert.equal(game.state.reward, reward);
captures[0].position.y = -2;
tick(9);
assert.equal(game.state.knockouts, 0, 'A captured cube belongs to the shooter and cannot earn a knockout');
assert.equal(game.state.reward, reward, 'Knocking off a captured cube does not unlock another fire cube');
victims[0].position.y = -2;
tick(10);
assert.equal(game.state.knockouts, 1, 'A rival cube falling directly earns knockout feedback');
const knockoutReward = game.state.reward;
assert.equal(knockoutReward, reward, 'A knockout does not grant another reward');
assert.equal(game.state.humanHand.filter(cube => cube.fire).length, 0);
simulation.bodies.splice(simulation.bodies.indexOf(victims[1]), 1);
tick(11);
assert.equal(game.state.knockouts, 2, 'A removed rival cube is counted exactly once');
assert.deepEqual(splashes, victims, 'Only confirmed opponent knockouts trigger pigment splashes');
assert.equal(game.state.reward, knockoutReward, 'Multiple knockouts do not grant an upgrade');
assert.equal(game.state.humanHand.filter(cube => cube.fire).length, 0);
simulation.arenaSettled = true;
simulation.shotLanded = true;
tick(12);
assert.equal(simulation.active, true, 'Fallen cubes are still descending');
assert.equal(game.state.shotLanded, true);
assert.equal(game.state.fireProgress.human, 3, 'A completed six earns three Spark, regardless of excess captures');
assert.equal(game.state.count, 8);
assert.deepEqual(game.state.scores, {human:8, computer:0});
tick(12 + TURN_SETTLE_MS);
assert.equal(game.state.player, 'computer');
assert.equal(game.state.reward, null);
assert.equal(game.state.count, 0);
assert.equal(game.state.knockouts, 0);
assert.equal(game.state.takeovers, 0);
assert.ok(game.state.humanHand.every(cube => !cube.fire));
simulation.shotIds = [2];
simulation.shotLanded = false;
simulation.arenaSettled = false;
assert.equal(game.submit(), true);
captures[2].position.y = -2;
captures[3].userData.player = 'computer';
events.push({ player: 'computer', previousPlayer: 'human', body: captures[3], shotId: 2 });
tick(1000);
assert.equal(game.state.takeovers, 1, 'Computer takeovers use the same feedback');
assert.equal(takeovers.at(-1).event.body, captures[3]);
assert.equal(game.state.knockouts, 1, 'A later shot cannot take credit for cubes already falling');
assert.equal(game.state.reward, null, 'The computer does not earn a knockout reward');
assert.equal(game.state.fireProgress.computer, 0, 'A takeover does not advance Spark');
assert.deepEqual(game.state.scores, {human:6, computer:1}, 'Takeover feedback adds no hidden points');
captures[3].position.y = -2;
tick(1001);
assert.equal(game.state.knockouts, 1, 'The computer cannot earn a knockout for its newly captured cube');

const ownCube = cube('human');
const lossSimulation = { arenaSettled: true, shotIds: [], bodies: [ownCube], setReadyColour() {}, setReadyCube() {},
  shotStatus() { return { contacted: true, landed: false }; }, drainColourEvents() { return []; } };
const lossGame = createMatch({ simulation: lossSimulation, humanColour: '#44ccff', computerColour: '#ff7755',
  startingRandom: () => 0, random: () => .5, onChange() {}, onFinish() {}, onAutomaticThrow() {} });
lossGame.tick(0); lossGame.tick(MATCH_INTRO_MS);
lossSimulation.shotIds = [9]; lossSimulation.arenaSettled = false;
assert.equal(lossGame.submit(), true);
lossGame.tick(MATCH_INTRO_MS + 1);
assert.equal(lossGame.state.scoreChange, 0, 'A collision with no score change is neutral');
ownCube.position.y = -2;
lossGame.tick(MATCH_INTRO_MS + 2);
assert.equal(lossGame.state.scoreChange, -1, 'Losing an owned cube produces a negative score change');

const transitioning = cube('computer');
const pendingSimulation = { arenaSettled: true, shotIds: [], bodies: [transitioning], setReadyColour() {}, setReadyCube() {},
  shotStatus() { return { contacted: true, landed: false }; }, drainColourEvents() { return []; } };
let pendingDeal = 0;
const pendingGame = createMatch({ simulation: pendingSimulation, humanColour: '#44ccff', computerColour: '#ff7755', startingRandom: () => 0,
  random: () => pendingDeal++ < 16 ? .5 : 0, onChange() {}, onFinish() {}, onAutomaticThrow() {} });
pendingGame.tick(0);
pendingGame.tick(MATCH_INTRO_MS);
pendingSimulation.shotIds = [3];
pendingSimulation.arenaSettled = false;
assert.equal(pendingGame.submit(), true);
transitioning.userData.pendingWave = { player: 'human' };
transitioning.position.y = -2;
pendingGame.tick(MATCH_INTRO_MS + 1);
assert.equal(pendingGame.state.knockouts, 0, 'A falling cube being captured cannot count as an enemy knockout');
assert.equal(pendingGame.state.reward, null, 'An in-progress capture cannot unlock fire');

for (const player of ['human', 'computer']) for (const knockoutFirst of [false, true]) {
  const opponent = player === 'human' ? 'computer' : 'human';
  const rivals = Array.from({ length: 4 }, () => cube(opponent));
  const neutrals = Array.from({ length: 7 }, () => cube(null));
  let conversions = [];
  const testSimulation = { arenaSettled: true, shotIds: [], bodies: [...rivals, ...neutrals], setReadyColour() {}, setReadyCube() {},
    shotStatus() { return { contacted: true, landed: false }; }, drainColourEvents() { return conversions.splice(0); } };
  const testGame = createMatch({ simulation: testSimulation, humanColour: '#44ccff', computerColour: '#ff7755',
    startingRandom: () => player === 'human' ? 0 : .9, random: () => .5,
    onChange() {}, onFinish() {}, onAutomaticThrow() {} });
  testGame.tick(0);
  testGame.tick(MATCH_INTRO_MS);
  assert.equal(testGame.state.player, player);
  testSimulation.shotIds = [17];
  testSimulation.arenaSettled = false;
  assert.equal(testGame.submit(), true);
  if (knockoutFirst) {
    rivals[3].position.y = -2;
    testGame.tick(MATCH_INTRO_MS + 1);
    assert.equal(testGame.state.reward, null, 'A knockout does not unlock fire');
    assert.equal(testGame.state.fireProgress[player], 0, 'A knockout does not advance colouring progress');
  }
  const rewardBeforeCaptures = testGame.state.reward;
  for (const body of rivals.slice(0, 3)) {
    body.userData.player = player;
    conversions.push({ player, previousPlayer: opponent, body, shotId: 17 });
  }
  testGame.tick(MATCH_INTRO_MS + 2);
  assert.equal(testGame.state.takeovers, 3);
  assert.equal(testGame.state.reward, rewardBeforeCaptures, 'Three captures do not yet unlock fire');
  assert.equal(testGame.state.fireProgress[player], 0);
  for (const body of neutrals.slice(0, 2)) {
    body.userData.player = player;
    conversions.push({ player, previousPlayer: null, body, shotId: 17 });
  }
  testGame.tick(MATCH_INTRO_MS + 3);
  assert.equal(testGame.state.reward, rewardBeforeCaptures, 'Five captures do not yet unlock fire');
  assert.equal(testGame.state.fireProgress[player], 0);
  conversions.push({ player, previousPlayer: null, body: neutrals[0], shotId: 17 });
  testGame.tick(MATCH_INTRO_MS + 3.5);
  assert.equal(testGame.state.fireProgress[player], 0, 'Repeated captures do not advance Spark');
  for (const body of neutrals.slice(2, 5)) {
    body.userData.player = player;
    conversions.push({ player, previousPlayer: null, body, shotId: 17 });
  }
  testGame.tick(MATCH_INTRO_MS + 4);
  assert.equal(testGame.state.fireProgress[player], 0, 'Bonus sparks wait for settlement');
  assert.equal(testGame.state.reward, rewardBeforeCaptures, 'Captures do not grant a reward');
  const progressReward = testGame.state.reward;
  for (const body of neutrals.slice(5, 7)) {
    body.userData.player = player;
    conversions.push({ player, previousPlayer: null, body, shotId: 17 });
  }
  if (!knockoutFirst) rivals[3].position.y = -2;
  testGame.tick(MATCH_INTRO_MS + 5);
  assert.equal(testGame.state.fireProgress[player], 0);
  if (!knockoutFirst) assert.equal(testGame.state.reward, progressReward, 'A later knockout does not grant a reward');
  if (player === 'human') assert.equal(testGame.state.humanHand.filter(item => item.fire).length, 0);
}

for (const player of ['human', 'computer']) {
  const opponent = player === 'human' ? 'computer' : 'human';
  const rivals = Array.from({ length: 5 }, () => cube(opponent));
  const neutrals = Array.from({ length: 5 }, () => cube(null));
  let conversions = [];
  const testSimulation = { arenaSettled: true, shotIds: [], bodies: [...rivals, ...neutrals], ready: null,
    setReadyColour() {}, setReadyCube(number, fire) { this.ready = { number, fire }; },
    shotStatus() { return { contacted: true, landed: false }; }, drainColourEvents() { return conversions.splice(0); } };
  const makeHand = specialIndex => Array.from({ length: 8 }, (_, index) => ({ number: index === specialIndex ? 4 : 2, fire: index === specialIndex }));
  const testGame = createMatch({ simulation: testSimulation, humanColour: '#44ccff', computerColour: '#ff7755',
    startingRandom: () => player === 'human' ? 0 : .9, random: () => .5, difficulty: 2,
    dealHands: () => ({ human: makeHand(2), computer: makeHand(0) }),
    onChange() {}, onFinish() {}, onAutomaticThrow() {} });
  testGame.tick(0);
  testGame.tick(MATCH_INTRO_MS);
  assert.equal(testGame.state.player, player);
  assert.equal(testSimulation.ready.fire, true, 'The player launches a fire cube');
  testSimulation.shotIds = [42];
  testSimulation.arenaSettled = false;
  assert.equal(testGame.submit(), true);
  for (const body of rivals.slice(0, 3)) {
    body.userData.player = player;
    conversions.push({ player, previousPlayer: opponent, body, shotId: 42 });
  }
  testGame.tick(MATCH_INTRO_MS + 1);
  assert.equal(testGame.state.takeovers, 3, 'Fire captures still count as takeovers');
  assert.equal(testGame.state.reward, null, 'Rival captures do not unlock another fire cube');
  for (const body of neutrals) {
    body.userData.player = player;
    conversions.push({ player, previousPlayer: null, body, shotId: 42 });
  }
  testGame.tick(MATCH_INTRO_MS + 1.5);
  assert.equal(testGame.state.reward, null, 'Fire-cube captures do not unlock a reward');
  assert.equal(testGame.state.fireProgress[player], 0);
  const progressReward = testGame.state.reward;
  rivals[3].position.y = -2;
  testGame.tick(MATCH_INTRO_MS + 2);
  assert.equal(testGame.state.knockouts, 1, 'Fire knockouts still count');
  assert.equal(testGame.state.reward, progressReward, 'A fire knockout does not grant another upgrade');
  const reward = testGame.state.reward;
  rivals[4].position.y = -2;
  testGame.tick(MATCH_INTRO_MS + 3);
  assert.equal(testGame.state.reward, reward, 'Multiple fire knockouts grant no upgrades');
}

const scene = new Scene();
const effects = createTakeoverEffects(scene);
const oldColour = new Color('#ff7755'), newColour = new Color('#44ccff'), output = new Color();
const victim = { translation: () => ({ x: 0, y: .5, z: 0 }), userData: {
  player: 'computer', progress: .17, pendingWave: { player: 'human' }, fromColour: oldColour, colour: oldColour.clone(),
} };
effects.glow(victim, 0, output, false);
assert.ok(output.r > output.b && output.r > 0, 'The outgoing colour flashes');
victim.userData.player = null;
effects.glow(victim, 0, output, false);
assert.equal(output.getHex(), 0, 'Neutral recolouring has no takeover flash');
victim.userData.player = 'human';
victim.userData.pendingWave = null;
victim.userData.colour.copy(newColour);
effects.trigger(victim, 100);
effects.update(160, false);
effects.glow(victim, 160, output, false);
assert.ok(output.b > output.r && output.b > 0, 'The new owner colour pulses');
const sparks = scene.getObjectByName('takeover-sparks');
assert.ok(sparks.visible && sparks.count === 8);
effects.glow(victim, 160, output, true);
assert.equal(output.getHex(), 0, 'Reduced motion omits the bright pulse');
effects.update(700, false);
assert.equal(effects.active, false);
assert.equal(sparks.count, 0);
assert.equal(sparks.visible, false);
effects.trigger(victim, 710);
effects.update(720, true);
assert.equal(effects.active, false, 'Reduced motion clears active particles');
effects.splash(victim, 800);
effects.update(910, false);
assert.equal(sparks.count, 8, 'Knockouts reuse the bounded particle batch');
effects.glow(victim, 910, output, false);
assert.equal(output.getHex(), 0, 'A knockout does not trigger a capture pulse');
effects.update(1500, false);
assert.equal(effects.active, false);
sparks.geometry.dispose();
sparks.material.dispose();
sparks.dispose();
console.log('Isometric shot feedback: ownership, cumulative captures, knockout feedback, symmetric takeovers and bounded effects passed.');
