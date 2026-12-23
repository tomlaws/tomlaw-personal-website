import assert from 'node:assert/strict';
import { createInkCountdown } from '../src/isometric/ink-countdown.js';
import { createScoreOdometer } from '../src/isometric/score-odometer.js';

const animations = [];
function animatedPart() {
  return {
    style: {},
    animate(frames, options) {
      const animation = { frames, options, cancelled: false, cancel() { this.cancelled = true; } };
      animations.push(animation);
      return animation;
    },
  };
}
const arc = animatedPart();
const bead = animatedPart();
const ink = {
  toggleAttribute(name, value) { assert.equal(name, 'hidden'); this.hidden = value; },
};
const dial = {
  ...ink,
  querySelector(selector) { return { '.dial-arc': arc, '.dial-bead': bead, '.dial-ink': ink }[selector]; },
};
const countdown = createInkCountdown(dial, 15);
countdown.update(false, 15);
assert.equal(dial.hidden, true);
countdown.update(true, 15);
assert.equal(dial.hidden, false);
assert.equal(ink.hidden, false);
const [drain, sweep] = animations;
assert.deepEqual(drain.frames.map(frame => frame.strokeDashoffset), ['0', '100']);
assert.deepEqual(sweep.frames.map(frame => frame.transform), ['rotate(360deg)', 'rotate(0deg)']);
for (const animation of animations) {
  assert.equal(animation.options.duration, 15000);
  assert.equal(animation.options.easing, 'linear');
  assert.equal(animation.currentTime, 0);
  animation.currentTime = 975;
}
countdown.update(true, 14);
assert.equal(animations.length, 2, 'Score updates do not restart the countdown');
assert.ok(animations.every(a => a.currentTime === 975), 'Small clock differences do not interrupt the animation');
countdown.update(true, 5);
assert.ok(animations.every(a => Math.abs(a.currentTime - 10000) < .01), 'Resuming seeks both parts together');
countdown.update(false, 0);
assert.ok(animations.every(a => a.cancelled));
assert.equal(dial.hidden, true, 'Settling hides the timer');
countdown.update(true, 7.5, true);
assert.equal(arc.style.strokeDashoffset, '50');
assert.equal(bead.style.transform, 'rotate(180deg)');
assert.equal(animations.length, 2, 'Reduced motion updates without continuous animation');
countdown.update(true, 3);
assert.deepEqual(animations.slice(2).map(a => a.currentTime), [12000, 12000], 'Re-enabling motion preserves time left');
countdown.dispose();
assert.ok(animations.every(a => a.cancelled));
assert.equal(dial.hidden, true);
delete arc.animate;
countdown.update(true, 15);
assert.equal(arc.style.strokeDashoffset, '0', 'Fallback starts full on a new turn');
assert.equal(bead.style.transform, 'rotate(360deg)');
countdown.update(true, 0);
assert.equal(arc.style.strokeDashoffset, '100');
assert.equal(bead.style.transform, 'rotate(0deg)');
assert.equal(ink.hidden, true, 'No marker remains when the dial is empty');

const round = { textContent: '1', attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } };
const roundCounter = createScoreOdometer(round, 1);
roundCounter.update(1);
assert.equal(round.textContent, '1', 'The first round starts at one');
roundCounter.update(2, true);
assert.equal(round.textContent, '2', 'The round uses the same reduced-motion handling as scores');
console.log('Ink countdown: active turns, progress, reduced motion, resuming and round counter passed.');
