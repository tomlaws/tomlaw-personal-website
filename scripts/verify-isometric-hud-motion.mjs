import assert from 'node:assert/strict';
import { createHudMotion } from '../src/isometric/hud-motion.js';

const animations = [];
const element = { hidden: true, attributes: {},
  setAttribute(name, value) { this.attributes[name] = value; },
  removeAttribute(name) { delete this.attributes[name]; },
  animate(frames, options) {
    let resolve;
    const finished = new Promise(done => { resolve = done; });
    const animation = { frames, options, finished, resolve, cancelled: false, cancel() { this.cancelled = true; } };
    animations.push(animation);
    return animation;
  },
};
const hud = createHudMotion(element);
hud.update(true);
assert.equal(element.hidden, false, 'The whole scoreboard appears before its entrance animation');
assert.equal(animations[0].options.duration, 550);
hud.update(true);
assert.equal(animations.length, 1, 'Score and timer updates do not replay the entrance');
hud.update(false);
assert.equal(animations[0].cancelled, true);
assert.equal(element.hidden, false, 'The scoreboard remains visible during its exit');
assert.equal(element.attributes['aria-hidden'], 'true');
animations[1].resolve();
await Promise.resolve();
assert.equal(element.hidden, true, 'Scores, round and Spark hide after the exit');
hud.update(true, true);
assert.equal(element.hidden, false, 'Reduced motion shows the scoreboard immediately');
assert.equal(element.attributes['aria-hidden'], undefined);
hud.update(false, true);
assert.equal(element.hidden, true, 'Reduced motion hides the scoreboard immediately');
assert.equal(animations.length, 2);
hud.update(true);
hud.update(false);
hud.update(true);
animations[3].resolve();
await Promise.resolve();
assert.equal(element.hidden, false, 'A stale exit cannot hide a newly visible scoreboard');
hud.dispose();
assert.equal(animations.at(-1).cancelled, true);
console.log('HUD motion: entry, exit, reduced motion, interrupted transitions and cleanup passed.');
