import assert from 'node:assert/strict';
import { createMatch } from '../src/isometric/match.js';

let events = [];
const bodies = [
  { userData: { player: 'human' }, translation: () => ({x:0,y:.5,z:0}) },
  { userData: { player: 'computer' }, translation: () => ({x:1,y:.5,z:0}) },
  { userData: { player: 'computer' }, translation: () => ({x:20,y:.5,z:0}) },
  { userData: { player: 'human' }, translation: () => ({x:0,y:-2,z:0}) },
  { userData: { player: 'human', landed: false }, translation: () => ({x:0,y:10,z:0}) },
];
const simulation = { active: true, bodies, setReadyColour(colour, player) { this.ready = { colour, player }; }, drainColourEvents() { return events.splice(0); } };
let finish, automatic = [], updates = 0, game;
game = createMatch({ simulation, humanColour: '#00aabb', computerColour: '#ff5522', onChange: () => updates++, onFinish: result => { finish = {...result}; }, onAutomaticThrow: player => { automatic.push(player); assert.equal(game.submit(), true); simulation.active = true; } });
game.tick(0);
assert.equal(game.state.phase, 'preparing');
simulation.active = false;
game.tick(100);
assert.equal(game.state.phase, 'turn');
assert.equal(game.state.player, 'human');
assert.deepEqual(simulation.ready, {colour:'#00aabb',player:'human'});
assert.deepEqual(game.state.scores, {human:1, computer:1}, 'Only cubes on the arena count');
let now = 100;
for (let i = 0; i < 12; i++) {
  const player = i % 2 ? 'computer' : 'human';
  assert.equal(game.state.player, player);
  assert.equal(game.state.round, Math.floor(i / 2) + 1);
  now += player === 'human' ? 10000 : 1250;
  game.tick(now);
  assert.equal(game.state.phase, 'settling');
  assert.equal(automatic.at(-1), player);
  events = [{player}, {player}];
  game.tick(++now);
  assert.equal(game.state.count, 2, 'Each coloured cube increments the current throw');
  simulation.active = false;
  game.tick(++now);
}
assert.equal(game.state.phase, 'finished');
assert.deepEqual(finish, { human: 1, computer: 1 });
assert.equal(automatic.length, 12, 'Timeouts and computer turns each submit one throw');
assert.ok(updates > 12);
console.log('Isometric match: turn timing, automatic throws, ownership scoring, six rounds, counters and result passed.');
