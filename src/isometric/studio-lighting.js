import * as THREE from 'three/webgpu';
import { attribute, float, min, positionWorld, step } from 'three/tsl';

// A small linear HDR environment with broad, smooth studio softboxes.
// Three prefilters it once for the materials' roughness levels on either backend.
export function studioEnvironment() {
  const width = 128;
  const height = 64;
  const data = new Uint16Array(width * height * 4);
  const key = new THREE.Vector3(.5, .95, .8).normalize();
  const fill = new THREE.Vector3(-1, .45, .3).normalize();
  const rim = new THREE.Vector3(.4, .8, -1).normalize();
  const direction = new THREE.Vector3();
  for (let y = 0; y < height; y++) {
    const elevation = Math.PI * ((y + .5) / height - .5);
    for (let x = 0; x < width; x++) {
      const longitude = 2 * Math.PI * ((x + .5) / width - .5);
      direction.set(Math.cos(longitude) * Math.cos(elevation), Math.sin(elevation), Math.sin(longitude) * Math.cos(elevation));
      const radiance = .17 + .22 * Math.max(0, direction.y)
        + 2.1 * Math.exp(7 * (direction.dot(key) - 1))
        + .85 * Math.exp(5 * (direction.dot(fill) - 1))
        + 1.5 * Math.exp(9 * (direction.dot(rim) - 1));
      const index = (y * width + x) * 4;
      const value = THREE.DataUtils.toHalfFloat(radiance);
      data.set([value, value, value, THREE.DataUtils.toHalfFloat(1)], index);
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.LinearSRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// One instanced contact shadow per falling body. The shadow becomes narrower
// and stronger as a cube approaches the floor, without another render pass.
export function contactShadows(count, size, platformSize) {
  const resolution = 64;
  const data = new Uint8Array(resolution * resolution * 4);
  for (let y = 0; y < resolution; y++) {
    for (let x = 0; x < resolution; x++) {
      const u = 2 * (x + .5) / resolution - 1;
      const v = 2 * (y + .5) / resolution - 1;
      const distance = Math.hypot(u, v);
      const alpha = 1 - THREE.MathUtils.smoothstep(distance, .28, 1);
      data[(y * resolution + x) * 4 + 3] = Math.round(255 * alpha * alpha);
    }
  }
  const texture = new THREE.DataTexture(data, resolution, resolution);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const geometry = new THREE.PlaneGeometry(1, 1);
  const opacity = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  opacity.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('contactOpacity', opacity);
  const material = new THREE.MeshBasicNodeMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false, fog: false });
  const edge = min(float(platformSize / 2).sub(positionWorld.x.abs()),
    float(platformSize / 2).sub(positionWorld.z.abs()));
  material.opacityNode = attribute('contactOpacity', 'float').mul(step(0, edge));
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  const transform = new THREE.Object3D();
  transform.rotation.x = -Math.PI / 2;
  return {
    mesh,
    update(positions) {
      mesh.count = positions.length;
      positions.forEach((position, index) => {
        const height = Math.max(0, position.y - size / 2);
        const fade = (1 - THREE.MathUtils.smoothstep(height, 0, 1.2))
          * THREE.MathUtils.smoothstep(position.y, .05, .4);
        const width = size * (1.9 + .4 * Math.min(height, 1.2));
        transform.position.set(position.x, .004, position.z);
        transform.scale.set(width, width, 1);
        transform.updateMatrix();
        mesh.setMatrixAt(index, transform.matrix);
        opacity.setX(index, .48 * fade);
      });
      mesh.instanceMatrix.needsUpdate = true;
      opacity.needsUpdate = true;
    },
    dispose() {
      material.dispose();
      geometry.dispose();
      texture.dispose();
      mesh.dispose();
    },
  };
}
