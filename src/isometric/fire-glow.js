import * as THREE from 'three/webgpu';
import { Fn, If, attribute, float, positionWorld, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import { CUBE_SIZE } from './physics.js';

const MAX_GLOWS = 6; // One per possible conversion in a throw.
const LIFETIME = 1.06;
const radius = CUBE_SIZE * .479;
const box = new THREE.Box3(new THREE.Vector3().setScalar(-radius), new THREE.Vector3().setScalar(radius));
const cream = new THREE.Color(0xfffeed);

// Sample only once per receiver per wave. Keep the nearest visible surface
// in local coordinates so a glow follows the cube as the pile settles.
function findFireGap(target, bodies, camera, active) {
  const centre = new THREE.Vector3().copy(target.translation());
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
  const back = new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion);
  const candidates = [];
  for (const body of bodies) {
    const offset = centre.clone().sub(body.translation());
    if (offset.dot(back) > CUBE_SIZE || Math.abs(offset.dot(right)) > 1.85 || Math.abs(offset.dot(up)) > 1.85) continue;
    const inverse = new THREE.Quaternion().copy(body.rotation()).invert();
    candidates.push({ body, origin: offset.addScaledVector(back, 8).applyQuaternion(inverse),
      right: right.clone().applyQuaternion(inverse), up: up.clone().applyQuaternion(inverse),
      direction: back.clone().negate().applyQuaternion(inverse) });
  }
  const ray = new THREE.Ray(), point = new THREE.Vector3();
  function sample(x, y, local) {
    let nearest = Infinity, hit;
    for (const candidate of candidates) {
      ray.origin.copy(candidate.origin).addScaledVector(candidate.right, x).addScaledVector(candidate.up, y);
      ray.direction.copy(candidate.direction);
      if (!ray.intersectBox(box, point)) continue;
      const distance = point.distanceToSquared(ray.origin);
      if (distance < nearest) {
        nearest = distance;
        hit = candidate.body;
        local?.copy(point);
      }
    }
    return hit;
  }

  // Ignore small overlaps. Rays spiral out over the projected face.
  let covered = 0;
  for (let k = 0; k < 19; k++) {
    const r = .553 * Math.sqrt(k / 19);
    const hit = sample(r * Math.sin(k * 2.4), r * Math.cos(k * 2.4));
    if (hit && hit !== target) covered++;
  }
  if (covered < 7) return null;

  // Find a nearby change in the frontmost cube. Favour gaps above the
  // receiver and spread simultaneous lights out across different seams.
  const previous = new THREE.Vector3(), current = new THREE.Vector3(), delta = new THREE.Vector3();
  const middle = new THREE.Vector3(), centreBody = sample(0, 0, middle);
  let best = Infinity, pick;
  for (let k = 0; k < 22; k++) {
    const angle = k * Math.PI / 11, dx = Math.sin(angle), dy = Math.cos(angle);
    let last = centreBody;
    previous.copy(middle);
    for (let r = .075; r < .94; r += .075) {
      const hit = sample(dx * r, dy * r, current);
      // A lone blocker may hide the whole receiver. Let light escape
      // at its outside edge only when there is no seam between cubes.
      if (last && last !== hit && (hit || last !== target)) {
        const body = last === target ? hit : last;
        const local = last === target ? current : previous;
        const world = local.clone().applyQuaternion(body.rotation()).add(body.translation());
        let separation = 1;
        for (const other of active) {
          if (!other.body) continue;
          delta.subVectors(other.position.value, world);
          separation = Math.min(separation, Math.hypot(delta.dot(right), delta.dot(up)));
        }
        const cost = r - .22 * dy + Math.max(0, .6 - separation) * 1.4 + (hit ? 0 : 3);
        if (cost < best) {
          best = cost;
          pick = { body, local: local.clone(), strength: .45 + .55 * covered / 19 };
        }
        if (hit) break;
      }
      last = hit;
      previous.copy(current);
    }
  }
  return pick ?? null;
}

// Batch the soft light and the bright cores separately for their different blending modes.
function particles(scene, cores) {
  const capacity = MAX_GLOWS * (cores ? 2 : 4);
  const geometry = new THREE.PlaneGeometry(1, 1);
  const alpha = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
  geometry.setAttribute('fireAlpha', alpha);
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false,
    blending: cores ? THREE.NormalBlending : THREE.AdditiveBlending });
  const distance = uv().sub(.5).length().mul(2);
  const profile = cores ? float(1).sub(smoothstep(.49, 1, distance)) : float(1).sub(distance).max(0).pow(2.4);
  material.opacityNode = profile.mul(attribute('fireAlpha', 'float'));
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.name = cores ? 'fire-gap-embers' : 'fire-gap-glow';
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = cores ? 7 : 6;
  mesh.setColorAt(0, cream);
  for (const buffer of [mesh.instanceMatrix, mesh.instanceColor, alpha]) buffer.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);
  const transform = new THREE.Object3D();
  return {
    reset() { mesh.count = 0; },
    add(camera, position, colour, opacity, width, height = width, angle = 0) {
      const index = mesh.count++;
      transform.position.copy(position);
      transform.quaternion.copy(camera.quaternion);
      if (angle) transform.rotateZ(angle);
      transform.scale.set(width, height, 1);
      transform.updateMatrix();
      mesh.setMatrixAt(index, transform.matrix);
      mesh.setColorAt(index, colour);
      alpha.setX(index, opacity);
    },
    flush() {
      mesh.visible = mesh.count > 0;
      if (mesh.visible) alpha.needsUpdate = mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    },
  };
}

export function createFireGlow(scene) {
  const slots = Array.from({ length: MAX_GLOWS }, () => ({
    position: uniform(new THREE.Vector3()), light: uniform(new THREE.Color(0)), colour: new THREE.Color(),
  }));
  const enabled = uniform(0);
  const emission = Fn(() => {
    const result = vec3(0).toVar();
    If(enabled.greaterThan(0), () => {
      const face = uv().sub(.5).abs();
      const edge = smoothstep(.23, .49, face.x.max(face.y));
      for (const slot of slots) {
        const delta = positionWorld.sub(slot.position);
        const falloff = float(1).sub(delta.dot(delta).mul(1.53)).max(0);
        result.addAssign(slot.light.mul(falloff.mul(falloff)));
      }
      result.assign(result.min(1.1).mul(edge.mul(.65).add(.16)));
    });
    return result;
  })();
  const haze = particles(scene, false), cores = particles(scene, true);
  const visited = new WeakMap();
  const up = new THREE.Vector3(), right = new THREE.Vector3(), point = new THREE.Vector3(), ink = new THREE.Color();
  let active = false;
  return {
    emission,
    get active() { return active; },
    update(bodies, camera, now, disabled = false) {
      if (!active && (disabled || !bodies.some(body => body.userData.pendingWave?.fire))) return;
      for (const slot of slots) {
        if (slot.body && (disabled || now - slot.start >= LIFETIME || !bodies.includes(slot.body))) slot.body = null;
      }
      if (!disabled) for (const body of bodies) {
        const { pendingWave, progress, targetColour } = body.userData;
        if (!pendingWave?.fire || progress < .09 || visited.get(body) === pendingWave) continue;
        visited.set(body, pendingWave);
        const slot = slots.find(entry => !entry.body);
        if (!slot) break;
        const gap = findFireGap(body, bodies, camera, slots);
        if (!gap) continue;
        Object.assign(slot, gap, { start: now, seed: bodies.indexOf(body) * 4.7 });
        slot.position.value.copy(gap.local).applyQuaternion(gap.body.rotation()).add(gap.body.translation());
        slot.colour.copy(targetColour);
      }
      active = slots.some(slot => slot.body);
      enabled.value = active ? 1 : 0;
      haze.reset();
      cores.reset();
      up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      right.set(1, 0, 0).applyQuaternion(camera.quaternion);
      for (const slot of slots) {
        if (!slot.body) { slot.light.value.setRGB(0, 0, 0); continue; }
        const age = now - slot.start, p = slot.position.value;
        if (age < .43) p.copy(slot.local).applyQuaternion(slot.body.rotation()).add(slot.body.translation());
        const power = slot.strength * Math.sin(Math.PI * Math.min(1, age / .77)) ** 1.45;
        slot.light.value.copy(slot.colour).multiplyScalar(power);
        if (power > .001) {
          haze.add(camera, p, slot.colour, .40 * power, 1.7 + .35 * age);
          haze.add(camera, p, slot.colour, .68 * power, .62);
        }
        for (let k = 0; k < 2; k++) {
          const t = (age - .115 - .174 * k) / (.67 + .07 * k);
          if (t <= 0 || t >= 1) continue;
          const fade = Math.sin(Math.PI * t) ** .8;
          const lateral = (k ? 1 : -1) * (.025 + .17 * t) + .088 * Math.sin(slot.seed + 4 * t + k * 2.5);
          point.copy(p).addScaledVector(up, .04 + (1.42 - .29 * k) * (1 - (1 - t) ** 1.45)).addScaledVector(right, lateral);
          const width = (k ? .069 : .091) * (.32 + .68 * fade);
          ink.copy(slot.colour).lerp(cream, k ? .42 : .84);
          cores.add(camera, point, ink, .99 * Math.sqrt(fade), width, width * 1.57, (k ? .39 : -.36) + .2 * Math.sin(t * 6 + slot.seed));
          haze.add(camera, point, slot.colour, .56 * fade, .38);
        }
      }
      haze.flush();
      cores.flush();
    },
  };
}
