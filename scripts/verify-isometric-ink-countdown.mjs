import assert from 'node:assert/strict';
import { createInkCountdown } from '../src/isometric/ink-countdown.js';
import { createScoreOdometer } from '../src/isometric/score-odometer.js';

const animations = [];
const level = {
  style: {},
  animate(frames, options) {
    const animation = { frames, options, cancelled: false, cancel() { this.cancelled = true; } };
    animations.push(animation);
    return animation;
  },
};
const cube = {
  querySelector(selector) { assert.equal(selector, '.ink-level'); return level; },
  toggleAttribute(name, value) { assert.equal(name, 'hidden'); this.hidden = value; },
};
const countdown = createInkCountdown(cube, 15);
countdown.update(false, 15);
assert.equal(cube.hidden, true);
countdown.update(true, 15);
assert.equal(cube.hidden, false);
const [first] = animations;
assert.equal(first.options.duration, 15000);
assert.equal(first.currentTime, 0);
const heights = first.frames.map(({ transform }) => parseFloat(transform.slice('translateY('.length)));
assert.equal(heights[0], 0, 'The active cube starts full');
assert.equal(heights.at(-1), 51, 'The surface reaches the bottom of the cube');
assert.ok(heights.every((y, i) => !i || y > heights[i - 1]), 'The ink drains continuously');
first.currentTime = 975;
countdown.update(true, 14);
assert.equal(animations.length, 1, 'Score updates do not restart the countdown');
assert.equal(first.currentTime, 975, 'Small clock differences do not interrupt the animation');
countdown.update(true, 5);
assert.ok(Math.abs(first.currentTime - 10000) < .01, 'Returning from a suspended tab restores the level');
countdown.update(false, 0);
assert.equal(first.cancelled, true);
assert.equal(cube.hidden, true, 'Settling hides the timer');
countdown.update(true, 7.5, true);
assert.equal(level.style.transform, 'translateY(25.5px)');
assert.equal(animations.length, 1, 'Reduced motion updates without continuous animation');
countdown.update(true, 3);
assert.equal(animations[1].currentTime, 12000, 'Re-enabling motion preserves the time left');
countdown.dispose();
assert.equal(animations[1].cancelled, true);
assert.equal(cube.hidden, true);
delete level.animate;
countdown.update(true, 15);
assert.equal(level.style.transform, 'translateY(0px)', 'Fallback starts full on a new turn');
countdown.update(true, 0);
assert.equal(level.style.transform, 'translateY(51px)');

const round = { textContent: '1', attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } };
const roundCounter = createScoreOdometer(round, 1);
roundCounter.update(1);
assert.equal(round.textContent, '1', 'The first round starts at one');
roundCounter.update(2, true);
assert.equal(round.textContent, '2', 'The round uses the same reduced-motion handling as scores');
console.log('Ink countdown: active turns, progress, reduced motion, resuming and round counter passed.');
