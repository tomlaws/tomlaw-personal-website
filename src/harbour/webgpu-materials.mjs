import { Float32BufferAttribute, InstancedBufferAttribute } from 'three';
import {
  attribute, reference, varying, materialColor, materialEmissive, positionLocal,
  vec3, float, min, mix, smoothstep, length, step, positionWorld,
} from 'three/tsl';

// Preserve the original material objects: lighting/animation keeps updating
// those objects, and both renderer backends read the same live properties.
export function portHarbourMaterials(root, nightState, windowStates, occupancyState={value:1}) {
  prepareNodeAttributes(root);
  const features = new Map();
  root.traverse(object => {
    if (!object.isMesh) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      const flags = features.get(material) ?? { emission: false, soft: false, vehicle: false, ferry: false };
      flags.emission ||= !!object.geometry.attributes.harbourEmission;
      flags.scheduled ||= !!object.geometry.attributes.harbourOccupancy;
      flags.soft ||= !!object.geometry.attributes.harbourLightUV;
      flags.vehicle ||= !!object.geometry.attributes.vehicleLightUV;
      flags.ferry ||= material.name === 'Star Ferry warm passenger glazing';
      flags.wheel ||= !!material.userData.wheelUplightRange;
      features.set(material, flags);
    }
  });
  for (const [material, flags] of features) {
    let emission = materialEmissive;
    if (flags.emission) {
      const night = reference('value', 'float', windowStates?.get(material)??nightState);
      let diffusion = float(1);
      if (flags.soft) {
        const lightUV = attribute('harbourLightUV', 'vec2');
        const edge = min(lightUV, lightUV.oneMinus());
        const rectangular = smoothstep(0, .20, edge.x).mul(smoothstep(0, .18, edge.y));
        const circular = smoothstep(.34, .50, length(lightUV.sub(.5))).oneMinus();
        diffusion = mix(rectangular, circular, step(.5, attribute('harbourRoundWindow', 'float')));
      }
      if(flags.wheel){
        const [bottom,top]=material.userData.wheelUplightRange;
        diffusion=diffusion.mul(mix(float(1),float(.65),smoothstep(bottom,top,positionWorld.y)));
      }
      let source=attribute('harbourEmission','vec3');
      if(flags.scheduled){
        const schedule=attribute('harbourOccupancy','vec2'),time=reference('value','float',occupancyState);
        const on=step(schedule.x,time).mul(step(schedule.y,time).oneMinus()).oneMinus();
        // Two comparisons per vertex, never a random function per pixel/frame.
        source=varying(source.mul(on),'vScheduledHarbourEmission');
      }
      emission = emission.add(source.mul(night).mul(diffusion));
    }
    if (flags.vehicle) {
      const lightUV = attribute('vehicleLightUV', 'vec2');
      const edge = min(lightUV, lightUV.oneMinus());
      const softness = smoothstep(0, .13, edge.x).mul(smoothstep(0, .16, edge.y));
      material.colorNode = materialColor.mul(mix(vec3(.50, .65, .76), vec3(1), lightUV.y));
      emission = emission.mul(attribute('vehicleLightGain', 'float')).mul(softness)
        .mul(smoothstep(0, 1, lightUV.y).mul(.60).add(.40));
    }
    if (flags.ferry) {
      const height = positionLocal.y;
      const ceiling = height.lessThan(.70).select(smoothstep(.49, .65, height), smoothstep(.81, 1.01, height));
      emission = emission.mul(ceiling.mul(.82).add(.18));
    }
    if (flags.emission || flags.vehicle || flags.ferry) material.emissiveNode = emission;
  }
  // A shared finish may also occur on an unlit structural part. Supply neutral
  // attributes there, instead of changing that geometry or its appearance.
  root.traverse(object => {
    if (!object.isMesh) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    const count = object.geometry.attributes.position.count;
    const ensure = (name, size) => {
      if (!object.geometry.hasAttribute(name)) object.geometry.setAttribute(name, new Float32BufferAttribute(new Float32Array(count * size), size));
    };
    for (const material of materials) {
      const flags = features.get(material);
      if (flags?.emission) ensure('harbourEmission', 3);
      if(flags?.scheduled&&!object.geometry.hasAttribute('harbourOccupancy'))object.geometry.setAttribute('harbourOccupancy',new Float32BufferAttribute(new Float32Array(count*2).fill(1),2));
      if (flags?.soft) { ensure('harbourLightUV', 2); ensure('harbourRoundWindow', 1); }
      if (flags?.vehicle) { ensure('vehicleLightUV', 2); ensure('vehicleLightGain', 1); }
    }
  });
  return features;
}

// WebGPU requires aligned strides and has no scalar uint8/float16 format. Decode packed
// attributes through their accessors, retaining normalized/half-float values.
// Keep the compact prepared download and expand only the native GPU path.
export function prepareNodeAttributes(root) {
  const visited = new Set();
  root.traverse(object => {
    const geometry = object.geometry;
    if (!geometry || visited.has(geometry)) return;
    visited.add(geometry);
    for (const [name, attribute] of Object.entries(geometry.attributes)) {
      if (attribute.array instanceof Float32Array) continue;
      const bytes = attribute.array.BYTES_PER_ELEMENT;
      if ((attribute.itemSize * bytes) % 4 === 0 && !(attribute.itemSize === 1 && (bytes < 4 || attribute.normalized))) continue;
      const getters = ['getX','getY','getZ','getW'];
      const values = Float32Array.from({length:attribute.count * attribute.itemSize}, (_, i) =>
        attribute[getters[i % attribute.itemSize]](Math.floor(i / attribute.itemSize)));
      const decoded = attribute.isInstancedBufferAttribute
        ? new InstancedBufferAttribute(values, attribute.itemSize, false, attribute.meshPerAttribute)
        : new Float32BufferAttribute(values, attribute.itemSize);
      geometry.setAttribute(name, decoded);
    }
  });
}
