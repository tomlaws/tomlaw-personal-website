import assert from 'node:assert/strict';
import { createCountdownBorder } from '../src/isometric/countdown-border.js';
import { createScoreOdometer } from '../src/isometric/score-odometer.js';

const animations = [];
const stroke = { style: {}, animate(frames, options) {
  const animation = { frames, options, cancelled: false, cancel() { this.cancelled = true; } };
  animations.push(animation);
  return animation;
} };
const outline = { hidden: true, querySelector: () => stroke,
  toggleAttribute(name, value) { assert.equal(name, 'hidden'); this.hidden = value; } };
const border = createCountdownBorder(outline, 15);
border.update(false, 15);
assert.equal(outline.hidden, true);
border.update(true, 15);
assert.equal(outline.hidden, false, 'The active player receives a countdown border');
assert.deepEqual(animations[0].frames, [{ strokeDashoffset: 0 }, { strokeDashoffset: 100 }]);
assert.equal(animations[0].options.duration, 15000);
border.update(true, 14);
assert.equal(animations.length, 1, 'Score updates do not restart the countdown');
animations[0].currentTime = 1000;
border.update(true, 5);
assert.equal(animations[0].cancelled, true, 'A suspended countdown is replaced when it drifts from the turn clock');
assert.equal(animations[1].options.duration, 5000);
border.update(false, 0);
assert.equal(animations[1].cancelled, true);
assert.equal(outline.hidden, true, 'The border disappears when the turn ends');
border.update(true, 6, true);
assert.equal(stroke.style.strokeDashoffset, '60', 'Reduced motion shows the remaining time without continuous motion');
border.update(true, 3, true);
assert.equal(stroke.style.strokeDashoffset, '80');
border.update(true, 3, false);
assert.equal(animations[2].options.duration, 3000, 'Re-enabling motion uses the remaining time');
border.dispose();
assert.equal(animations[2].cancelled, true);
assert.equal(outline.hidden, true);

const round = { textContent: '1', attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } };
const roundCounter = createScoreOdometer(round, 1);
roundCounter.update(1);
assert.equal(round.textContent, '1', 'The first round starts at one');
roundCounter.update(2, true);
assert.equal(round.textContent, '2', 'The round uses the same reduced-motion handling as scores');
console.log('Countdown border: active turns, progress, reduced motion, resuming and round counter passed.');
