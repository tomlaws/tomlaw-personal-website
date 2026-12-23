import * as THREE from 'three/webgpu';
import { PLATFORM_SIZE } from './physics.js';

const DURATION_MS = 600;
const MAX_BURSTS = 12;
const PARTICLES_PER_BURST = 8;

// One bounded instance batch serves both players.
export function createTakeoverEffects(scene) {
  const sparks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicNodeMaterial({
    color: '#ffffff', toneMapped: false,
  }), MAX_BURSTS * PARTICLES_PER_BURST);
  sparks.name = 'takeover-sparks';
  sparks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  sparks.setColorAt(0, new THREE.Color('#ffffff'));
  sparks.instanceColor.setUsage(THREE.DynamicDrawUsage);
  sparks.frustumCulled = false;
  sparks.count = 0;
  sparks.visible = false;
  scene.add(sparks);

  const bursts = [];
  const pulses = new Map();
  const transform = new THREE.Object3D();
  const colour = new THREE.Color();
  const white = new THREE.Color('#ffffff');
  let sequence = 0;

  function clear() {
    bursts.length = 0;
    pulses.clear();
    sparks.count = 0;
    sparks.visible = false;
  }

  function burst(body, now, knockout) {
    const { x, y, z } = body.translation();
    // A confirmed knockout is already below the rim. Spray the lost pigment
    // from the cliff lip along the direction the cube left the board.
    const edge = PLATFORM_SIZE / 2 / Math.max(.001, Math.abs(x), Math.abs(z));
    const origin = knockout ? { x: x * edge, y: .08, z: z * edge } : { x, y, z };
    const entry = { startedAt: now, origin, knockout, colour: body.userData.colour.clone(), phase: sequence++ * 2.399963 };
    if (bursts.length === MAX_BURSTS) bursts.shift();
    bursts.push(entry);
    return entry;
  }

  return {
    get active() { return bursts.length > 0 || pulses.size > 0; },
    trigger(body, now) {
      pulses.set(body, burst(body, now, false));
    },
    splash(body, now) { burst(body, now, true); },
    glow(body, now, output, reducedMotion) {
      output.setRGB(0, 0, 0);
      if (reducedMotion) return;
      const state = body.userData;
      if (state.player && state.pendingWave?.player && state.pendingWave.player !== state.player) {
        // The existing recolouring progress supplies the outgoing colour flash.
        const progress = Math.min(1, state.progress / .34);
        output.copy(state.fromColour).multiplyScalar(.85 * Math.sin(Math.PI * progress));
        return;
      }
      const pulse = pulses.get(body);
      if (!pulse) return;
      const age = Math.max(0, Math.min(1, (now - pulse.startedAt) / DURATION_MS));
      const strength = Math.min(1, age / .12) * (1 - age) ** 1.5;
      output.copy(pulse.colour).multiplyScalar(1.4 * strength);
    },
    update(now, reducedMotion) {
      if (reducedMotion) { clear(); return; }
      for (const [body, pulse] of pulses) {
        if (now - pulse.startedAt >= DURATION_MS) pulses.delete(body);
      }
      while (bursts.length && now - bursts[0].startedAt >= DURATION_MS) bursts.shift();
      let count = 0;
      for (const burst of bursts) {
        const age = Math.max(0, (now - burst.startedAt) / DURATION_MS);
        const fade = 1 - age;
        const distance = .42 + 1.12 * (1 - fade * fade);
        colour.copy(burst.colour).lerp(white, burst.knockout ? .04 : .2);
        const outward = Math.atan2(burst.origin.z, burst.origin.x);
        for (let index = 0; index < PARTICLES_PER_BURST; index++) {
          const angle = burst.knockout ? outward + (index - 3.5) * .43 : burst.phase + index * Math.PI * 2 / PARTICLES_PER_BURST;
          const variation = Math.sin(index * 2.4);
          const radius = burst.knockout ? age * (1.5 + .55 * variation) : distance;
          const rise = burst.knockout ? age * (4 + 1.5 * variation - 6 * age)
            : .44 + (.7 + .2 * variation) * Math.sin(age * Math.PI * .7) - .24 * age * age;
          transform.position.set(burst.origin.x + Math.cos(angle) * radius,
            burst.origin.y + rise, burst.origin.z + Math.sin(angle) * radius);
          transform.rotation.set(angle + age * 3, index + age * 2, age * 4);
          const size = (.075 + (index % 3) * .018) * fade ** .65;
          transform.scale.set(size, size * (burst.knockout ? 1.85 : 1.45), size);
          transform.updateMatrix();
          sparks.setMatrixAt(count, transform.matrix);
          sparks.setColorAt(count, colour);
          count++;
        }
      }
      sparks.count = count;
      sparks.visible = count > 0;
      if (count) {
        sparks.instanceMatrix.needsUpdate = true;
        sparks.instanceColor.needsUpdate = true;
      }
    },
    clear,
  };
}
