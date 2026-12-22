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
const target = { getBoundingClientRect: () => ({ left: 20, top: 100, width: 120, height: 8 }) };
flySpark(root, target, { x: 500, y: 900 }, '#55dd99', 800);
assert.equal(root.children.length, 1);
const particle = root.children[0];
assert.equal(particle['aria-hidden'], 'true');
assert.equal(particle.style['--spark-flight-colour'], '#55dd99');
assert.equal(particle.options.duration, 800);
assert.ok(particle.frames[0].transform.includes('378px, 832px'), 'Offscreen origins are brought to the viewport edge');
assert.ok(particle.frames.at(-1).transform.includes('80px, 104px'), 'The firefly arrives at the correct Spark bar');
particle.finish();
await Promise.resolve();
assert.equal(particle.removed, true, 'The temporary firefly is removed after arrival');
flySpark(root, target, { x: 1, y: 1 }, '#fff', 0);
assert.equal(created.length, 1, 'Reduced-motion transfers do not create animation elements');
delete globalThis.window; delete globalThis.document;
console.log('Spark flight: colour, viewport clamping, target position, reduced motion and cleanup passed.');
