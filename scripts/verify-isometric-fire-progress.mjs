import assert from 'node:assert/strict';
import { burstSpark, createMatch, FIRE_COLOUR_THRESHOLD, FIRE_REWARD_MS, MATCH_INTRO_MS, SPARK_TRANSFER_MS, TURN_SETTLE_MS } from '../src/isometric/match.js';
import { createFallingCubes } from '../src/isometric/physics.js';
import { SPARK_FULL_HOLD_MS, SPARK_STAGGER_MS } from '../src/isometric/spark-timing.js';

function fixture(number, { fire = false, landed = true, duration = 0, onTransfer = () => {} } = {}) {
  let events = [];
  const simulation = { arenaSettled: true, shotIds: [], bodies: [], setReadyColour() {}, setReadyCube() {},
    shotStatus() { return { contacted: landed, landed }; }, drainColourEvents() { return events.splice(0); } };
  const hand = () => Array.from({ length: 8 }, (_, index) => ({ number, fire: fire && index === 2 }));
  const game = createMatch({ simulation, humanColour: '#44ccff', computerColour: '#ff7755',
    dealHands: () => ({ human: hand(), computer: hand() }), startingRandom: () => 0, random: () => 0,
    onChange() {}, onFinish() {}, onAutomaticThrow() {}, onSparkTransfer: onTransfer,
    sparkTransferDuration: () => duration });
  let time = 0, shotId = 0;
  game.tick(time); time += MATCH_INTRO_MS; game.tick(time);
  return {
    game,
    shoot(count) {
      const player = game.state.player;
      simulation.shotIds = [++shotId]; simulation.arenaSettled = false;
      assert.equal(game.submit(), true);
      for (let i = 0; i < count; i++) events.push({ player, previousPlayer: i % 2 ? (player === 'human' ? 'computer' : 'human') : null, body: {}, shotId });
      game.tick(++time);
    },
    settle() { simulation.arenaSettled = true; game.tick(++time); },
    advance(ms) { time += ms; game.tick(time); },
    next() { this.settle(); this.advance(Math.max(TURN_SETTLE_MS, FIRE_REWARD_MS) + 1); },
  };
}

assert.equal(FIRE_COLOUR_THRESHOLD, 8);
assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(burstSpark), [0, 1, 1, 2, 2, 3, 3]);
for (const fire of [false, true]) for (const number of [1, 2, 3, 4, 5, 6]) {
  for (let coloured = 0; coloured <= number; coloured++) {
    const expected = Math.ceil(coloured / 2);
    const shot = fixture(number, { fire, landed: false });
    shot.shoot(coloured);
    assert.equal(shot.game.state.burstLevel, expected, 'The coloured count selects the tier');
    assert.equal(shot.game.state.fireProgress.human, 0, 'Spark waits for settlement');
    shot.settle();
    assert.equal(shot.game.state.fireProgress.human, expected, 'The tier determines Spark for ordinary and fire cubes');
    shot.settle();
    assert.equal(shot.game.state.fireProgress.human, expected, 'Repeated settlement cannot duplicate Spark');
  }
}

const events = [];
const both = fixture(4, { landed: false, duration: SPARK_TRANSFER_MS, onTransfer: event => events.push(event) });
for (const player of ['human', 'computer']) {
  both.shoot(4); both.settle();
  assert.deepEqual(events.at(-1), { player, amount: 2, duration: SPARK_TRANSFER_MS, progress: 0, canWrap: true });
  assert.equal(both.game.state.fireProgress[player], 0, 'The bar waits for the fireflies');
  both.advance(SPARK_TRANSFER_MS);
  assert.equal(both.game.state.fireProgress[player], 1);
  both.advance(SPARK_STAGGER_MS);
  assert.equal(both.game.state.fireProgress[player], 2, 'Both players receive the same tier reward');
}

const computerPartial = fixture(6, { landed: false });
computerPartial.shoot(0); computerPartial.next();
computerPartial.shoot(5); computerPartial.settle();
assert.equal(computerPartial.game.state.fireProgress.computer, 3, 'The computer also earns Mega Burst for five coloured cubes');

const noEligible = fixture(1);
noEligible.game.state.fireProgress.human = 7;
noEligible.shoot(1); noEligible.settle();
assert.equal(noEligible.game.state.fireProgress.human, 8, 'Progress is retained if no eligible cube remains');
assert.equal(noEligible.game.state.reward, null);

const thresholdEvents = [];
const threshold = fixture(6, { duration: SPARK_TRANSFER_MS, onTransfer: event => thresholdEvents.push(event) });
threshold.game.state.fireProgress.human = 7;
threshold.shoot(6); threshold.settle();
assert.equal(thresholdEvents[0].amount, 3, 'Mega Burst creates three fireflies');
threshold.advance(SPARK_TRANSFER_MS);
assert.equal(threshold.game.state.fireProgress.human, 8, 'The full bar is displayed before it resets');
assert.equal(threshold.game.state.reward, null);
threshold.advance(SPARK_FULL_HOLD_MS - 1);
assert.equal(threshold.game.state.fireProgress.human, 8);
threshold.advance(1);
assert.equal(threshold.game.state.fireProgress.human, 0);
assert.ok(threshold.game.state.reward);
threshold.advance(SPARK_STAGGER_MS * 2);
assert.equal(threshold.game.state.fireProgress.human, 2, 'Extra Spark carries over');
threshold.advance(FIRE_REWARD_MS - SPARK_STAGGER_MS * 2);
assert.equal(threshold.game.state.player, 'computer', 'The next turn waits for the reward');

const reduced = fixture(6);
reduced.game.state.fireProgress.human = 7;
reduced.shoot(6); reduced.settle();
assert.equal(reduced.game.state.fireProgress.human, 2, 'Reduced motion immediately applies and carries the reward');
assert.ok(reduced.game.state.reward);

// An actual throw into the void cannot grant Spark or start a firefly.
const real = await createFallingCubes(() => .5, { fireChance: 0 });
for (let frame = 0; frame < 1800 && !real.arenaSettled; frame++) real.advance(1 / 60, 7);
assert.equal(real.arenaSettled, true);
const realHand = () => Array.from({ length: 8 }, () => ({ number: 6, fire: false }));
const realEvents = [];
const game = createMatch({ simulation: real, humanColour: '#44ccff', computerColour: '#ff7755',
  dealHands: () => ({ human: realHand(), computer: realHand() }), startingRandom: () => 0, random: () => .5,
  onChange() {}, onFinish() {}, onAutomaticThrow() {}, onSparkTransfer: event => realEvents.push(event),
  sparkTransferDuration: () => SPARK_TRANSFER_MS });
game.tick(0); game.tick(MATCH_INTRO_MS);
assert.equal(real.addBlock({ x: 0, y: 0, z: 0 }, { x: 20, y: 4, z: 20 }), true);
assert.equal(game.submit(), true);
for (let frame = 1; frame <= 900 && game.state.phase === 'settling'; frame++) {
  real.advance(1 / 60, 7); game.tick(MATCH_INTRO_MS + frame * 1000 / 60);
}
assert.equal(game.state.fireProgress.human, 0, 'A real miss earns no Spark');
assert.equal(game.state.player, 'computer');
assert.equal(realEvents.length, 0);
real.dispose();
console.log('Spark progress: all tiers, both players, ordinary and fire cubes, partial shots, misses, animation and carryover passed.');
