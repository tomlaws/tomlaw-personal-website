import assert from 'node:assert/strict';
import { chooseComputerShot, createRandomHands, createMatch, matchResult, MATCH_INTRO_MS, TURN_SECONDS, TURN_SETTLE_MS } from '../src/isometric/match.js';
import { isNearWhiteColour, isValidColourRGB, usesDarkInk, VALID_COLOUR_COUNT } from '../src/isometric/game-ui.js';
import { Color } from 'three';
import { createVictorySpread, VICTORY_DURATION } from '../src/isometric/victory.js';

for (const value of ['#FFFFFF', '#f7f5f8', '#E8E8E8']) assert.equal(isNearWhiteColour(value), true, `${value} is too close to white`);
for (const value of ['#CCCCCC', '#FFF0C0', '#53C9EA', '#nothex']) assert.equal(isNearWhiteColour(value), false, `${value} is not near-white`);
let validColours = 0;
for (let r = 0; r < 256; r++) for (let g = 0; g < 256; g++) for (let b = 0; b < 256; b++) {
  if (isValidColourRGB(r, g, b)) validColours++;
}
assert.equal(validColours, VALID_COLOUR_COUNT, 'The displayed count covers every valid six-digit hex colour');
assert.equal(usesDarkInk('#f8d148'), true, 'Bright winner colours use dark text');
assert.equal(usesDarkInk('#412190'), false, 'Dark winner colours use light text');
const victoryBodies = [
  { userData: { player: 'human', landed: true, colour: new Color('#22cc66') }, translation: () => ({ x: 0, y: .5, z: 0 }) },
  { userData: { player: 'computer', landed: true, colour: new Color('#cc2255') }, translation: () => ({ x: 1, y: .5, z: 0 }) },
  { userData: { player: null, landed: true, colour: new Color('#303030') }, translation: () => ({ x: 3, y: .5, z: 0 }) },
  { userData: { player: 'computer', landed: true, colour: new Color('#cc2255') }, translation: () => ({ x: 10, y: .5, z: 0 }) },
  { userData: { player: 'computer', landed: false, colour: new Color('#cc2255') }, translation: () => ({ x: 0, y: 4, z: 0 }) },
];
const originalRival = victoryBodies[1].userData.colour.clone();
const spread = createVictorySpread(victoryBodies, 'human', '#22cc66');
spread.update(0);
assert.ok(victoryBodies[1].userData.colour.equals(originalRival), 'The victory spread begins without changing the cubes');
spread.update(.5);
assert.ok(!victoryBodies[1].userData.colour.equals(originalRival), 'The winner colour spreads gradually');
assert.ok(victoryBodies[2].userData.colour.equals(new Color('#303030')), 'Distant cubes wait for the wave');
spread.update(VICTORY_DURATION);
assert.ok(victoryBodies.slice(0, 3).every(body => body.userData.colour.equals(new Color('#22cc66'))), 'All arena cubes reach the winner colour');
assert.ok(victoryBodies.slice(3).every(body => body.userData.colour.equals(originalRival)), 'Off-arena and airborne cubes are unchanged');
assert.equal(victoryBodies[1].userData.player, 'computer', 'The celebration does not alter ownership or final scores');

const handNumbers = hand => hand.map(cube => cube.number);
const sortedNumbers = hand => handNumbers(hand).sort((a, b) => a - b);
let differentHands = 0;
let duplicateHands = 0;
for (let seed = 0; seed < 200; seed++) {
  let value = seed;
  const random = () => ((value = Math.imul(value, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
  const { human, computer } = createRandomHands(random);
  assert.equal(human.length, 6);
  assert.equal(computer.length, 6);
  assert.ok([...human, ...computer].every(cube => Number.isInteger(cube.number) && cube.number >= 1 && cube.number <= 6 && !cube.fire));
  if (sortedNumbers(human).join(',') !== sortedNumbers(computer).join(',')) differentHands++;
  if (new Set(handNumbers(human)).size < 6) duplicateHands++;
}
assert.ok(differentHands > 190, 'The two hands are independently generated');
assert.ok(duplicateHands > 190, 'Random hands allow duplicate numbers');
assert.deepEqual(handNumbers(createRandomHands(() => 0).human), [1,1,1,1,1,1]);
assert.deepEqual(handNumbers(createRandomHands(() => .999).computer), [6,6,6,6,6,6]);

const randomForHands = (human, computer) => {
  const numbers = [...human, ...computer];
  let index = 0;
  return () => index < numbers.length ? (numbers[index++] - .5) / 6 : .5;
};
const cases = [
  { human: [1,1,1,1,1,5], computer: [1,1,1,1,1,1], coin: .9, first: 'human', byValue: true },
  { human: [1,1,1,1,1,1], computer: [1,1,1,1,1,5], coin: 0, first: 'computer', byValue: true },
  { human: [1,1,1,1,1,4], computer: [1,1,1,1,1,1], coin: .9, first: 'computer', byValue: false },
  { human: [1,1,1,1,1,1], computer: [1,1,1,1,1,4], coin: 0, first: 'human', byValue: false },
  { human: [1,2,3,4,5,6], computer: [2,2,3,3,5,6], coin: .9, first: 'computer', byValue: false },
];
for (const {human,computer,coin,first,byValue} of cases) {
  const simulation = { bodies: [], arenaSettled: false, drainColourEvents: () => [] };
  let draws = 0;
  const match = createMatch({ simulation, humanColour: '#00aabb', computerColour: '#ff5522',
    random: randomForHands(human,computer), startingRandom: () => { draws++; return coin; },
    onChange() {}, onFinish() {}, onAutomaticThrow() {} });
  assert.equal(match.state.player, first, 'The higher total starts at a difference of four or more; otherwise use the coin');
  assert.deepEqual(match.state.startingOrder, { player: first, byValue, totals: {
    human: human.reduce((sum,n)=>sum+n,0), computer: computer.reduce((sum,n)=>sum+n,0),
  }});
  assert.deepEqual(handNumbers(match.state.humanHand), human, 'Initiative leaves the dealt hand intact');
  assert.equal(draws, byValue ? 0 : 1);
}

const bodies = [
  { userData: { player: 'human' }, translation: () => ({x:0,y:.5,z:0}) },
  { userData: { player: 'computer' }, translation: () => ({x:1,y:.5,z:0}) },
  { userData: { player: 'computer' }, translation: () => ({x:20,y:.5,z:0}) },
  { userData: { player: 'human' }, translation: () => ({x:0,y:-2,z:0}) },
  { userData: { player: 'human', landed: false }, translation: () => ({x:0,y:10,z:0}) },
  { userData: { player: null, landed: true }, translation: () => ({x:2,y:.5,z:0}) },
];
assert.deepEqual(matchResult(bodies), {scores:{human:1, computer:1}, winner:null}, 'Only retained arena cubes count');
assert.equal(matchResult([...bodies, bodies[1]]).winner, 'computer', 'Arena majority directly determines the winner');
for (const startingRandom of [() => 0, () => .5]) {
  const first = startingRandom() < .5 ? 'human' : 'computer';
  const second = first === 'human' ? 'computer' : 'human';
  let events = [], nextId = 0, finish, game;
  const automatic = [], dealt = { human: [], computer: [] };
  const simulation = { active: true, shotIds: [], landed: false, get arenaSettled() { return !this.active; }, bodies,
    setReadyColour(colour, player) { this.ready = { colour, player }; }, setReadyCube(number, fire) { this.cube = { number, fire }; },
    shotStatus(id) { return { contacted: this.shotIds.includes(id), landed: this.landed && this.shotIds.includes(id) }; },
    drainColourEvents() { return events.splice(0); } };
  const humanNumbers = [1,2,2,4,6,6], computerNumbers = [1,3,3,4,5,5];
  game = createMatch({ simulation, humanColour: '#00aabb', computerColour: '#ff5522', startingRandom,
    random: randomForHands(humanNumbers, computerNumbers),
    onChange() {}, onFinish: result => { finish = result; }, onAutomaticThrow(player) {
      automatic.push(player);
      simulation.shotIds = game.state.finalRound ? [++nextId, ++nextId] : [++nextId];
      simulation.landed = false;
      assert.equal(game.submit(), true);
      simulation.active = true;
    } });
  game.tick(0);
  assert.equal(game.state.phase, 'preparing');
  assert.equal(game.state.startingArenaCount, null, 'The initial count waits until the pile settles');
  simulation.active = false;
  game.tick(100);
  assert.deepEqual(game.state.scores, {human:1, computer:1}, 'Scores track visible ownership');
  assert.equal(game.state.phase, 'intro');
  assert.equal(game.state.startingArenaCount, 3, 'The banner counts neutral and owned cubes still in the arena');
  assert.equal(game.state.deadline, 0, 'The opening banner does not consume turn time');
  assert.equal(game.submit(), false, 'Players cannot throw during the ready banner');
  game.tick(100 + MATCH_INTRO_MS - 1);
  assert.equal(game.state.phase, 'intro');
  assert.equal(automatic.length, 0);
  let now = 100 + MATCH_INTRO_MS;
  game.tick(now);
  assert.equal(game.state.phase, 'turn');
  assert.equal(game.state.deadline, now + TURN_SECONDS * 1000);
  assert.equal(game.state.computerAt, now + 1250);
  for (let i = 0; i < 10; i++) {
    const player = i % 2 ? second : first;
    assert.equal(game.state.player, player);
    assert.equal(game.state.round, Math.floor(i / 2) + 1);
    dealt[player].push(simulation.cube.number);
    now += player === 'human' ? TURN_SECONDS * 1000 : 1250;
    game.tick(now);
    assert.equal(game.state.phase, 'settling');
    const shotId = simulation.shotIds[0];
    events = [{player, shotId}, {player, previousPlayer: player === 'human' ? 'computer' : 'human', shotId: shotId - 1}];
    game.tick(++now);
    assert.equal(game.state.count, 1, 'Only the current shot counts');
    assert.equal(game.state.takeovers, 0, 'Late events cannot count as takeovers');
    assert.equal(game.state.reward, null, 'Captures alone cannot unlock a fire cube');
    simulation.active = false;
    simulation.landed = true;
    game.tick(++now);
    assert.equal(game.state.shotLanded, true);
    now += TURN_SETTLE_MS;
    game.tick(now);
  }
  assert.equal(game.state.round, 6);
  assert.equal(game.state.finalRound, true);
  assert.equal(game.state.player, 'human', 'The final round waits for one human release');
  assert.equal(game.state.humanHand.length, 1);
  dealt.human.push(simulation.cube.number);
  dealt.computer.push(game.state.computerCube.number);
  const lockedTarget = game.state.computerTarget;
  game.tick(now + 1250);
  assert.equal(game.state.phase, 'turn', 'The computer does not fire early in the finale');
  assert.equal(game.state.computerTarget, lockedTarget, 'The opponent commits its aim before the release');
  game.tick(now += TURN_SECONDS * 1000);
  assert.equal(game.state.humanHand.length, 0);
  assert.equal(simulation.shotIds.length, 2, 'Both final shots are submitted together');
  events = [{player:'human', previousPlayer:'computer', shotId:simulation.shotIds[0]}, {player:'computer', previousPlayer:'human', shotId:simulation.shotIds[1]}];
  game.tick(++now);
  assert.equal(game.state.count, 1);
  assert.equal(game.state.computerFeedback.count, 1, 'Simultaneous shots have independent capture counts');
  assert.equal(game.state.takeovers, 1);
  assert.equal(game.state.computerFeedback.takeovers, 1, 'Simultaneous takeover feedback remains separate');
  simulation.active = false;
  simulation.landed = true;
  game.tick(++now);
  assert.equal(game.state.shotLanded, true);
  assert.equal(game.state.computerFeedback.shotLanded, true);
  game.tick(now + TURN_SETTLE_MS);
  assert.equal(game.state.phase, 'finished');
  assert.deepEqual(finish, { scores: {human:1, computer:1}, winner:null });
  assert.equal(automatic.length, 11, 'Ten normal releases and one paired release');
  assert.deepEqual(dealt.human.sort((a,b)=>a-b), humanNumbers, 'Every independently dealt human cube is consumed once');
  assert.deepEqual(dealt.computer.sort((a,b)=>a-b), computerNumbers, 'Every independently dealt computer cube is consumed once');
}
const targets = Array.from({ length: 6 }, (_, index) => ({
  userData: { player: 'human', landed: true, contacts: new Set() },
  translation: () => ({ x: index - 2.5, y: .5, z: 0 }),
}));
for (let i = 1; i < targets.length; i++) {
  targets[i].userData.contacts.add(targets[i - 1]);
  targets[i - 1].userData.contacts.add(targets[i]);
}
assert.equal(chooseComputerShot(targets, [{number:5,fire:false}, {number:6,fire:true}], 2, () => .5).index, 1,
  'The computer saves fire for a connected cluster where it can capture more');
assert.equal(chooseComputerShot([targets[0]], [{number:1,fire:false}, {number:5,fire:false}], 2, () => .5).index, 0,
  'A single target favours a smaller cube and saves larger cubes for groups');
const easyAim = chooseComputerShot([targets[2]], [{number:1,fire:false}], 0, () => .99).target;
const hardAim = chooseComputerShot([targets[2]], [{number:1,fire:false}], 2, () => .99).target;
assert.ok(Math.abs(hardAim.x - targets[2].translation().x) < Math.abs(easyAim.x - targets[2].translation().x), 'Winning-streak difficulty improves accuracy');
console.log('Isometric match: random hands, four-point starting order, live ownership, strategic opponent, simultaneous finale and result passed.');
