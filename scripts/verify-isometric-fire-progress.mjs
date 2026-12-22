import assert from 'node:assert/strict';
import { createMatch, FIRE_COLOUR_THRESHOLD, FIRE_REWARD_MS, MATCH_INTRO_MS, TURN_SETTLE_MS } from '../src/isometric/match.js';

function fixture(number = 2) {
  let events = [];
  const simulation = { arenaSettled: true, shotIds: [], bodies: [], setReadyColour() {}, setReadyCube() {},
    shotStatus() { return { contacted: true, landed: true }; }, drainColourEvents() { return events.splice(0); } };
  const hand = () => Array.from({ length: 8 }, () => ({ number, fire: false }));
  const game = createMatch({ simulation, humanColour: '#44ccff', computerColour: '#ff7755',
    dealHands: () => ({ human: hand(), computer: hand() }), startingRandom: () => 0, random: () => 0,
    onChange() {}, onFinish() {}, onAutomaticThrow() {} });
  let time = 0, shotId = 0;
  game.tick(time); time += MATCH_INTRO_MS; game.tick(time);
  return {
    game,
    shoot(previousPlayers) {
      const player = game.state.player;
      simulation.shotIds = [++shotId]; simulation.arenaSettled = false;
      assert.equal(game.submit(), true);
      for (const previousPlayer of previousPlayers) events.push({ player, previousPlayer, body: {}, shotId });
      game.tick(++time);
    },
    next() {
      simulation.arenaSettled = true; game.tick(++time);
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
console.log('Fire progress: both players, across turns, mixed captures, carryover, repeated thresholds and ineligible hands passed.');
