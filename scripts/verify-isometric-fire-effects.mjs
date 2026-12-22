import assert from 'node:assert/strict';
import { Color, Matrix4, OrthographicCamera, Scene, Texture, Vector3 } from 'three/webgpu';
import { createFireSpreadEffects } from '../src/isometric/fire-spread-effects.js';
import { createFlameEnvelope } from '../src/isometric/flame-envelope.js';

const envelope = createFlameEnvelope();
assert.ok(envelope.material.positionNode && envelope.material.opacityNode, 'The single shell has animated shape and opacity');
assert.equal(envelope.material.transparent, true, 'The cube remains visible through the flame');
assert.equal(envelope.material.depthWrite, false);
const envelopeClone = envelope.material.clone();
assert.equal(envelopeClone.positionNode, envelope.material.positionNode, 'The animated shell is shared across the hand and arena');
envelope.time.value = 2;
assert.equal(envelope.time.value, 2);
envelope.material.dispose();
envelopeClone.dispose();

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
