import assert from 'node:assert/strict';
import { flySpark } from '../src/isometric/spark-flight.js';

const created = [];
globalThis.window = { innerWidth: 390, innerHeight: 844 };
globalThis.document = { createElement() {
  let finish;
  const element = { style: { setProperty(name, value) { this[name] = value; } }, removed: false,
    setAttribute(name, value) { this[name] = value; }, remove() { this.removed = true; },
    animate(frames, options) { this.frames = frames; this.options = options; return { finished: new Promise(resolve => { finish = resolve; }) }; },
    finish() { finish(); } };
  created.push(element);
  return element;
} };
const root = { children: [], append(element) { this.children.push(element); } };
const slots = Array.from({ length: 8 }, (_, index) => ({
  getBoundingClientRect: () => ({ left: 20 + index * 15, top: 100, width: 10, height: 8 }),
}));
const target = { getBoundingClientRect: () => ({ left: 20, top: 100, width: 120, height: 8 }),
  querySelectorAll: () => slots };
flySpark(root, target, Array(4).fill({ x: 500, y: 900 }), '#55dd99', 800, 2);
assert.equal(root.children.length, 4, 'Each unused point creates one firefly');
const particle = root.children[0];
assert.equal(particle['aria-hidden'], 'true');
assert.equal(particle.style['--spark-flight-colour'], '#55dd99');
assert.equal(particle.options.duration, 800);
assert.ok(particle.frames[0].transform.includes('378px, 832px'), 'Offscreen origins are brought to the viewport edge');
assert.ok(particle.frames.at(-1).transform.includes('55px, 104px'), 'The first firefly reaches the next empty slot');
assert.equal(new Set(root.children.map(item => item.frames[2].transform)).size, 4, 'Fireflies take distinct paths');
for (const [index, item] of root.children.entries()) {
  assert.equal(item.options.duration, 800);
  assert.equal(item.options.delay, index * 120, 'Firefly arrivals are staggered to match the bar');
  assert.ok(item.frames.at(-1).transform.includes(`${55 + index * 15}px, 104px`), 'Each firefly reaches its own slot');
  item.finish();
}
await Promise.resolve();
assert.ok(root.children.every(item => item.removed), 'Temporary fireflies are removed after arrival');
const sources = [{ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 145, y: 170 }, { x: 270, y: 180 }];
flySpark(root, target, sources, '#fff', 800, 6, true);
assert.ok(created[6].frames[0].transform.includes('145px, 170px'), 'The firefly starts at its supplied origin');
assert.ok(created[7].frames[0].transform.includes('270px, 180px'), 'Full Spread spark starts at its own badge');
assert.deepEqual(root.children.slice(4).map(item => item.frames.at(-1).transform.match(/translate3d\(([^,]+)/)[1]),
  ['115px', '130px', '25px', '40px'], 'Overflow targets the start of the next meter');
assert.deepEqual(root.children.slice(4).map(item => item.options.delay), [0, 120, 500, 620],
  'Overflow fireflies wait while the full meter is displayed');
flySpark(root, target, sources.slice(1), '#fff', 800, 7, false);
assert.ok(root.children.slice(8).every(item => item.frames.at(-1).transform.includes('130px, 104px')),
  'Without an eligible fire cube, overflow stays at the full meter');
flySpark(root, target, sources, '#fff', 0);
flySpark(root, target, [], '#fff', 800);
assert.equal(created.length, 11, 'Reduced motion and zero unused points create no fireflies');
delete globalThis.window; delete globalThis.document;
console.log('Spark flight: colour, viewport clamping, target position, reduced motion and cleanup passed.');
