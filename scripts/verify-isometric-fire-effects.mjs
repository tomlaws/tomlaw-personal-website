import assert from 'node:assert/strict';
import { Color, Matrix4, OrthographicCamera, Scene, Texture, Vector3 } from 'three/webgpu';
import { createFireSpreadEffects } from '../src/isometric/fire-spread-effects.js';
import { uniform } from 'three/tsl';
import { ceramicMaterial, stainRadius } from '../src/isometric/ceramic.js';

const atlas = new Texture(), glaze = new Texture(), pulse = uniform(1);
const preview = { number: uniform(5), colour: uniform(new Color('#4477ff')), heat: uniform(1) };
for (const params of [undefined, preview]) {
  const surface = ceramicMaterial(atlas, glaze, pulse, params);
  assert.ok(surface.colorNode && surface.emissiveNode && surface.normalNode, 'Pigment, heat and engraving use the same surface');
  assert.equal(surface.transparent, false, 'Neutral, painted and fire cubes are opaque');
  assert.equal(surface.depthWrite, true);
  surface.dispose();
}
atlas.dispose();
glaze.dispose();
for (const origin of [null, {x: .5, y: .1, z: -.25}, {x: -.5, y: .5, z: .5}]) {
  assert.ok(stainRadius(0, origin) < -.16, 'The leading edge starts outside the cube');
  assert.ok(stainRadius(1, origin) > Math.sqrt(3) + .16, 'The ink reaches the farthest corner');
  assert.ok(stainRadius(.2, origin) < stainRadius(.8, origin));
}

const scene = new Scene(), camera = new OrthographicCamera();
const sourcePosition = { x: 0, y: 0, z: 0 }, targetPosition = { x: 2, y: 0, z: 0 };
const source = { translation: () => sourcePosition, userData: {} };
const target = { translation: () => targetPosition, userData: {
  pendingWave: { fire: true }, spreadFrom: source, progress: .25, targetColour: new Color('#ff4477'),
} };
const effect = createFireSpreadEffects(scene, new Texture());
const embers = scene.getObjectByName('fire-spread-embers');
const matrix = new Matrix4(), position = new Vector3();
effect.update([source, target], camera);
assert.equal(embers.count, 5, 'A fire contact displays a short trail');
embers.getMatrixAt(0, matrix);
const start = position.setFromMatrixPosition(matrix).x;
target.userData.progress = .75;
effect.update([source, target], camera);
embers.getMatrixAt(0, matrix);
assert.ok(position.setFromMatrixPosition(matrix).x > start, 'The glow travels from the source toward the target');
const colour = new Color();
embers.getColorAt(0, colour);
assert.ok(colour.r > colour.g, 'The trail uses the player colour');
target.userData.pendingWave.fire = false;
effect.update([source, target], camera);
assert.equal(embers.count, 0, 'Ordinary captures do not produce fire trails');
target.userData.pendingWave.fire = true;
effect.update([source, target], camera, true);
assert.equal(embers.count, 0, 'Reduced motion disables moving embers');
effect.update([target], camera);
assert.equal(embers.count, 0, 'Removed sources do not leave orphaned trails');
embers.geometry.dispose();
embers.material.dispose();
console.log('Isometric fire: contact trails follow the wave, use the player colour and respect reduced motion.');
