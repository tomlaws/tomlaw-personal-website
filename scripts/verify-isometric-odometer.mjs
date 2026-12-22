import assert from 'node:assert/strict';
import { createScoreOdometer, scoreReels } from '../src/isometric/score-odometer.js';

assert.deepEqual(scoreReels(8, 12), [['\u00a0', '1'], ['8', '9', '0', '1', '2']], 'Carries roll through intermediate digits');
assert.deepEqual(scoreReels(10, 9), [['1', '\u00a0'], ['0', '9']], 'Borrows remove the leading digit');
assert.deepEqual(scoreReels(20, 18), [['2', '1'], ['0', '9', '8']], 'Decreases roll backwards');

const pending = [];
class FakeElement {
  constructor() { this.children = []; this.attributes = {}; this.textContent = ''; }
  setAttribute(name, value) { this.attributes[name] = value; }
  append(child) { this.children.push(child); }
  replaceChildren(fragment) { this.children = fragment.children; }
  animate(frames) {
    let resolve;
    const finished = new Promise(done => { resolve = done; });
    pending.push({ frames, resolve });
    return { finished };
  }
}
globalThis.document = { createElement: () => new FakeElement(), createDocumentFragment: () => new FakeElement() };
const score = new FakeElement();
const odometer = createScoreOdometer(score);
odometer.update(9);
assert.equal(score.attributes['aria-label'], '9', 'Accessible score changes immediately');
assert.equal(pending.length, 1);
odometer.update(9);
assert.equal(pending.length, 1, 'Unchanged scores do not restart animation');
odometer.update(10);
assert.equal(pending.length, 3, 'Both digits roll on a carry');
odometer.update(9);
assert.ok(pending.at(-1).frames[0].transform.startsWith('translateY(-'), 'Decreases roll in reverse');
for (const animation of pending) animation.resolve();
await new Promise(resolve => setTimeout(resolve, 0));
assert.equal(score.textContent, '9', 'A stale animation cannot overwrite a newer score');
odometer.update(8, true);
assert.equal(score.textContent, '8', 'Reduced motion updates without animation');
assert.equal(score.attributes['aria-label'], '8');
console.log('Score odometer: carries, borrows, rapid updates, accessibility and reduced motion passed.');
