import assert from 'node:assert/strict';
import { createBalancedDecks, createMatch } from '../src/isometric/match.js';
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

const key = cube => `${cube.number}:${cube.fire}`;
for (let seed = 0; seed < 200; seed++) {
  let value = seed;
  const random = () => ((value = Math.imul(value, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
  const { human, computer } = createBalancedDecks(random);
  assert.equal(human.length, 6);
  assert.deepEqual(human.map(key).sort(), computer.map(key).sort(), 'Both players receive the same six cubes');
  assert.equal(human.filter(cube => cube.fire).length, 1, 'Each player receives exactly one special cube');
  assert.ok(human.find(cube => cube.fire).number > 1, 'The special cube has a useful number');
}
const allOnes = createBalancedDecks(() => 0);
assert.deepEqual(allOnes.human.map(key).sort(), allOnes.computer.map(key).sort());
assert.equal(allOnes.human.filter(cube => cube.fire && cube.number === 2).length, 1, 'An all-ones draw still has one valid special cube');

let events = [];
const bodies = [
  { userData: { player: 'human' }, translation: () => ({x:0,y:.5,z:0}) },
  { userData: { player: 'computer' }, translation: () => ({x:1,y:.5,z:0}) },
  { userData: { player: 'computer' }, translation: () => ({x:20,y:.5,z:0}) },
  { userData: { player: 'human' }, translation: () => ({x:0,y:-2,z:0}) },
  { userData: { player: 'human', landed: false }, translation: () => ({x:0,y:10,z:0}) },
];
const simulation = { active: true, bodies, setReadyColour(colour, player) { this.ready = { colour, player }; }, setReadyCube(number, fire) { this.cube = { number, fire }; }, drainColourEvents() { return events.splice(0); } };
let finish, automatic = [], updates = 0, game;
game = createMatch({ simulation, humanColour: '#00aabb', computerColour: '#ff5522', startingRandom: () => 0, onChange: () => updates++, onFinish: result => { finish = {...result}; }, onAutomaticThrow: player => { automatic.push(player); assert.equal(game.submit(), true); simulation.active = true; } });
game.tick(0);
assert.equal(game.state.phase, 'preparing');
simulation.active = false;
game.tick(100);
assert.equal(game.state.phase, 'turn');
assert.equal(game.state.player, 'human');
assert.deepEqual(simulation.ready, {colour:'#00aabb',player:'human'});
assert.deepEqual(game.state.scores, {human:1, computer:1}, 'Only cubes on the arena count');
let now = 100;
const dealt = { human: [], computer: [] };
for (let i = 0; i < 12; i++) {
  const player = i % 2 ? 'computer' : 'human';
  assert.equal(game.state.player, player);
  assert.equal(game.state.round, Math.floor(i / 2) + 1);
  dealt[player].push({ ...simulation.cube });
  now += player === 'human' ? 10000 : 1250;
  game.tick(now);
  assert.equal(game.state.phase, 'settling');
  assert.equal(automatic.at(-1), player);
  events = [{player}, {player}];
  game.tick(++now);
  assert.equal(game.state.count, 0, 'Colour events alone do not change the score indicator');
  simulation.active = false;
  game.tick(++now);
  now += 650;
  game.tick(now);
}
assert.equal(game.state.phase, 'finished');
assert.deepEqual(finish, { human: 1, computer: 1 });
assert.equal(automatic.length, 12, 'Timeouts and computer turns each submit one throw');
assert.deepEqual(dealt.human.map(key).sort(), dealt.computer.map(key).sort(), 'All 12 turns use the balanced decks');
assert.ok(updates > 12);
// Starting with the computer must still give each player six turns, with the
// round changing only after both players have played.
simulation.active = false;
let computerFirst;
let computerFirstFinish = false;
computerFirst = createMatch({ simulation, humanColour: '#00aabb', computerColour: '#ff5522', startingRandom: () => .5,
  onChange() {}, onFinish() { computerFirstFinish = true; }, onAutomaticThrow() { computerFirst.submit(); simulation.active = true; } });
computerFirst.tick(0);
let computerNow = 0;
for (let i = 0; i < 12; i++) {
  assert.equal(computerFirst.state.player, i % 2 ? 'human' : 'computer');
  assert.equal(computerFirst.state.round, Math.floor(i / 2) + 1);
  computerNow += i % 2 ? 10000 : 1250;
  computerFirst.tick(computerNow);
  assert.equal(computerFirst.state.phase, 'settling');
  simulation.active = false;
  computerFirst.tick(++computerNow);
  computerNow += 650;
  computerFirst.tick(computerNow);
}
assert.equal(computerFirst.state.phase, 'finished');
assert.equal(computerFirstFinish, true);
assert.equal(computerFirst.state.humanHand.length, 0, 'The human uses all six cubes when going second');
console.log('Isometric match: turn timing, automatic throws, ownership scoring, six rounds, counters and result passed.');
