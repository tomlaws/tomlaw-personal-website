import assert from 'node:assert/strict';
import { updateCelebrationHud } from '../src/isometric/game-ui.js';

const elements = {
  '#shot-feedback': { hidden: true },
  '#aim-guide': { attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } },
  '#reward-ember': { hidden: false },
};
const cues = Array.from({ length: 2 }, () => ({ removed: false, remove() { this.removed = true; } }));
const root = { querySelector: selector => elements[selector], querySelectorAll: selector => {
  assert.equal(selector, '.spark-flight');
  return cues;
} };
updateCelebrationHud(root, false);
assert.equal(elements['#shot-feedback'].hidden, false);
updateCelebrationHud(root, true);
assert.equal(elements['#shot-feedback'].hidden, true);
assert.ok(Object.hasOwn(elements['#aim-guide'].attributes, 'hidden'));
assert.equal(elements['#reward-ember'].hidden, true);
assert.ok(cues.every(cue => cue.removed), 'Spark flights are cleared before fireworks');
console.log('Celebration HUD: scoreboard and temporary gameplay overlays are hidden at match end.');
