import * as THREE from 'three/webgpu';

const MAX_LINKS = 36;
const EMBERS_PER_LINK = 5;

// One shared batch follows the actual contact that passed on each fire wave.
export function createFireSpreadEffects(scene, texture) {
  const material = new THREE.MeshBasicNodeMaterial({ map: texture, transparent: true,
    depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const embers = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, MAX_LINKS * EMBERS_PER_LINK);
  embers.name = 'fire-spread-embers';
  embers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  embers.setColorAt(0, new THREE.Color('#ffffff'));
  embers.instanceColor.setUsage(THREE.DynamicDrawUsage);
  embers.frustumCulled = false;
  embers.renderOrder = 4;
  embers.count = 0;
  embers.visible = false;
  scene.add(embers);
  const transform = new THREE.Object3D();
  const colour = new THREE.Color();
  const white = new THREE.Color('#ffffff');
  return {
    update(bodies, camera, disabled = false) {
      let count = 0;
      const present = new Set(bodies);
      if (!disabled) for (const body of bodies) {
        const state = body.userData;
        if (!state.pendingWave?.fire || !state.spreadFrom || !present.has(state.spreadFrom) || state.progress >= 1) continue;
        const from = state.spreadFrom.translation(), to = body.translation();
        const progress = THREE.MathUtils.clamp(state.progress, 0, 1);
        const head = progress * progress * (3 - 2 * progress);
        const fade = Math.min(1, progress * 6) * Math.min(1, (1 - progress) * 4);
        for (let index = 0; index < EMBERS_PER_LINK && count < MAX_LINKS * EMBERS_PER_LINK; index++) {
          const t = Math.max(0, head - index * .12);
          const tail = 1 - index / (EMBERS_PER_LINK + 1);
          transform.position.set(THREE.MathUtils.lerp(from.x, to.x, t),
            THREE.MathUtils.lerp(from.y, to.y, t) + .25 + .18 * Math.sin(Math.PI * t),
            THREE.MathUtils.lerp(from.z, to.z, t));
          transform.quaternion.copy(camera.quaternion);
          transform.scale.setScalar((.16 + .38 * tail) * fade);
          transform.updateMatrix();
          embers.setMatrixAt(count, transform.matrix);
          colour.copy(state.targetColour).lerp(white, .12).multiplyScalar(1.2 * tail * fade);
          embers.setColorAt(count, colour);
          count++;
        }
      }
      embers.count = count;
      embers.visible = count > 0;
      if (count) { embers.instanceMatrix.needsUpdate = true; embers.instanceColor.needsUpdate = true; }
    },
  };
}
