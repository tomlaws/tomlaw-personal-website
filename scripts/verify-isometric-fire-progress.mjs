import assert from 'node:assert/strict';
import { createMatch, FIRE_COLOUR_THRESHOLD, FIRE_REWARD_MS, MATCH_INTRO_MS, SPARK_TRANSFER_MS, TURN_SETTLE_MS } from '../src/isometric/match.js';
import { createFallingCubes } from '../src/isometric/physics.js';

function fixture(number = 2, { fire = false, landed = true, transferDuration = 0, onTransfer = () => {}, origin } = {}) {
  let events = [];
  const simulation = { arenaSettled: true, shotIds: [], bodies: [], setReadyColour() {}, setReadyCube() {},
    shotStatus() { return { contacted: landed, landed }; }, drainColourEvents() { return events.splice(0); } };
  const hand = () => Array.from({ length: 8 }, (_, index) => ({ number, fire: fire && index === 2 }));
  const game = createMatch({ simulation, humanColour: '#44ccff', computerColour: '#ff7755',
    dealHands: () => ({ human: hand(), computer: hand() }), startingRandom: () => 0, random: () => 0,
    onChange() {}, onFinish() {}, onAutomaticThrow() {}, onSparkTransfer: onTransfer,
    sparkTransferDuration: () => transferDuration });
  let time = 0, shotId = 0;
  game.tick(time); time += MATCH_INTRO_MS; game.tick(time);
  return {
    game,
    shoot(previousPlayers) {
      const player = game.state.player;
      simulation.shotIds = [++shotId]; simulation.arenaSettled = false;
      assert.equal(game.submit(origin), true);
      for (const previousPlayer of previousPlayers) events.push({ player, previousPlayer, body: {}, shotId });
      game.tick(++time);
    },
    settle() { simulation.arenaSettled = true; game.tick(++time); },
    advance(milliseconds) { time += milliseconds; game.tick(time); },
    next() {
      this.settle();
      time += Math.max(TURN_SETTLE_MS, FIRE_REWARD_MS) + 1; game.tick(time);
    },
  };
}

assert.equal(FIRE_COLOUR_THRESHOLD, 8);
const a = fixture();
a.shoot([null, 'computer', null]);
assert.deepEqual(a.game.state.fireProgress, { human: 3, computer: 0 });
a.next();
a.shoot([null, 'human']);
assert.deepEqual(a.game.state.fireProgress, { human: 3, computer: 2 }, 'Each player retains separate progress');
a.next();
a.shoot(['computer', null, null, null, null, null]);
assert.deepEqual(a.game.state.fireProgress, { human: 1, computer: 2 }, 'Progress survives turns and carries excess');
assert.equal(a.game.state.humanHand.filter(cube => cube.fire).length, 1);

const b = fixture();
b.shoot(Array(16).fill(null));
assert.equal(b.game.state.fireProgress.human, 0);
assert.equal(b.game.state.humanHand.filter(cube => cube.fire).length, 2, 'Each full eight earns a separate upgrade');

const c = fixture(1);
c.shoot(Array(8).fill(null));
assert.equal(c.game.state.reward, null, 'A number-one cube cannot become fire');
assert.equal(c.game.state.fireProgress.human, 8, 'Progress is retained if no eligible cube remains');

const missed = fixture(6, { landed: false });
missed.shoot([]);
assert.equal(missed.game.state.fireProgress.human, 0, 'Unused charge waits until the throw resolves');
missed.settle();
assert.equal(missed.game.state.fireProgress.human, 6, 'A missed six charges Spark even after its body is gone');
assert.equal(missed.game.state.shotLanded, false, 'A miss does not gain an arena cube');
missed.settle();
assert.equal(missed.game.state.fireProgress.human, 6, 'Repeated settled updates do not credit the same throw twice');
missed.next();
missed.shoot([]);
missed.settle();
assert.deepEqual(missed.game.state.fireProgress, { human: 6, computer: 6 }, 'The computer also receives unused charge');
missed.next();
missed.shoot(['computer', null]);
assert.equal(missed.game.state.fireProgress.human, 0, 'Completed colourings can fill the Spark meter during the throw');
assert.ok(missed.game.state.reward, 'A completed meter upgrades an eligible cube');
missed.settle();
assert.equal(missed.game.state.fireProgress.human, 4, 'Only the four unused points carry forward');

for (const fire of [false, true]) {
  const partial = fixture(6, { fire });
  partial.shoot([null, 'computer']);
  assert.equal(partial.game.state.fireProgress.human, 2);
  partial.settle();
  assert.equal(partial.game.state.fireProgress.human, 6, 'Captures and unused charge total the original cube number');
  const full = fixture(6, { fire });
  full.shoot(Array(6).fill(null));
  full.settle();
  assert.equal(full.game.state.fireProgress.human, 6, 'A fully spent cube adds no unused charge');
}

const transfers = [];
const start = { x: 9, y: 2, z: 3 };
const animated = fixture(6, { landed: false, transferDuration: SPARK_TRANSFER_MS, onTransfer: event => transfers.push(event), origin: start });
animated.shoot([]);
animated.settle();
assert.deepEqual(transfers, [{ player: 'human', amount: 6, duration: SPARK_TRANSFER_MS, origin: start }], 'A missed cube emits one flight towards its owner');
assert.equal(animated.game.state.fireProgress.human, 0, 'Spark waits for the firefly to arrive');
animated.advance(SPARK_TRANSFER_MS - 1);
assert.equal(animated.game.state.fireProgress.human, 0);
assert.equal(animated.game.state.phase, 'settling', 'The next turn waits while the firefly travels');
animated.advance(1);
assert.equal(animated.game.state.fireProgress.human, 6, 'Unused charge is credited at arrival');
assert.equal(animated.game.state.player, 'computer');
animated.shoot([]);
animated.settle();
assert.equal(transfers.length, 2);
assert.equal(transfers[1].player, 'computer', 'The computer flight targets its own Spark bar');
animated.advance(SPARK_TRANSFER_MS);
assert.deepEqual(animated.game.state.fireProgress, { human: 6, computer: 6 });

const reducedEvents = [];
const reduced = fixture(6, { transferDuration: 0, onTransfer: event => reducedEvents.push(event) });
reduced.shoot([]); reduced.settle();
assert.equal(reduced.game.state.fireProgress.human, 6, 'Reduced motion credits the unused charge immediately');
assert.equal(reducedEvents.length, 0, 'Reduced motion does not launch a firefly');

const threshold = fixture(6, { transferDuration: SPARK_TRANSFER_MS });
threshold.game.state.fireProgress.human = 4;
threshold.shoot([]);
threshold.settle();
assert.equal(threshold.game.state.fireProgress.human, 4);
threshold.advance(SPARK_TRANSFER_MS);
assert.equal(threshold.game.state.fireProgress.human, 2, 'Overflow carries after the firefly arrives');
assert.ok(threshold.game.state.reward, 'The fire cube unlocks at arrival');
assert.equal(threshold.game.state.phase, 'settling', 'The reward animation completes before the next turn');
threshold.advance(FIRE_REWARD_MS - 1);
assert.equal(threshold.game.state.phase, 'settling');
threshold.advance(1);
assert.equal(threshold.game.state.player, 'computer');

const noRemainderEvents = [];
const noRemainder = fixture(6, { transferDuration: SPARK_TRANSFER_MS, onTransfer: event => noRemainderEvents.push(event) });
noRemainder.shoot(Array(6).fill(null));
noRemainder.settle();
assert.equal(noRemainderEvents.length, 0, 'A fully used cube produces no firefly');
noRemainder.advance(TURN_SETTLE_MS);
assert.equal(noRemainder.game.state.player, 'computer', 'There is no unnecessary flight delay');

// Exercise a real missed throw: the physics engine clears the visible number
// at settlement, but the match must still credit the original unused charge.
const real = await createFallingCubes(() => .5, { fireChance: 0 });
for (let frame = 0; frame < 1800 && !real.arenaSettled; frame++) real.advance(1 / 60, 7);
assert.equal(real.arenaSettled, true, 'The initial arena settles for the integration test');
const realHand = () => Array.from({ length: 8 }, () => ({ number: 6, fire: false }));
const realTransfers = [];
const realGame = createMatch({ simulation: real, humanColour: '#44ccff', computerColour: '#ff7755',
  dealHands: () => ({ human: realHand(), computer: realHand() }), startingRandom: () => 0, random: () => .5,
  onChange() {}, onFinish() {}, onAutomaticThrow() {}, onSparkTransfer: event => realTransfers.push(event),
  sparkTransferDuration: () => SPARK_TRANSFER_MS });
realGame.tick(0); realGame.tick(MATCH_INTRO_MS);
assert.equal(realGame.state.player, 'human');
assert.equal(real.addBlock({ x: 0, y: 0, z: 0 }, { x: 20, y: 4, z: 20 }), true);
assert.equal(realGame.submit(), true);
for (let frame = 1; frame <= 900 && realGame.state.phase === 'settling'; frame++) {
  real.advance(1 / 60, 7);
  realGame.tick(MATCH_INTRO_MS + frame * 1000 / 60);
}
assert.equal(realGame.state.fireProgress.human, 6, 'A real throw into the void contributes all six unused points');
assert.equal(realGame.state.player, 'computer', 'The resolved miss continues to the next player');
assert.equal(realTransfers.length, 1);
assert.ok(realTransfers[0].origin && Object.values(realTransfers[0].origin).every(Number.isFinite), 'The real falling cube supplies the firefly origin');
real.dispose();
console.log('Fire progress: both players, capture and unused charge, misses, once-only settlement, carryover and ineligible hands passed.');
