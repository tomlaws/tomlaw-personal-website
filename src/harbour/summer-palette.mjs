import {Color,MathUtils} from 'three';

// Recolour existing finishes, including the shared static batches. Material
// objects, glass response, vertex gradients and draw-call grouping stay intact.
// Original colours return at night; repeated clock updates never compound.
const finishes = new Map([
  ['Coastal planted terrain', '#acc79d'],
  ['Pastel leaf', '#91b397'], ['Pastel leafLight', '#cbdcae'], ['Pastel leafDark', '#789f91'],
  ['Pastel coastalPaving', '#f5ead4'], ['Solid island earth crust', '#f5ead4'],
  ['AIA gondola red enamel', '#d98889'], ['Pastel signBack', '#465970'],
]);
const glass = new Map([
  ['93a9c8', '#b8bdcf'], ['6f86a8', '#929eb9'], // Cheung Kong: soft lilac
  ['aabcc9', '#d4c7bb'], ['728b9e', '#b2aaa2'], // Sun Hung Kai: soft champagne
]);

export function createSummerPalette(world) {
  const seen = new Set(), bindings = [];
  world.root.traverse(object => {
    if (!object.isMesh) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!material.color || seen.has(material)) continue;
      seen.add(material);
      const colour = finishes.get(material.name)
        ?? (material.isMeshPhysicalMaterial ? glass.get(material.color.getHexString()) : undefined);
      if (colour) bindings.push({material, original:material.color.clone(), summer:new Color(colour)});
    }
  });
  function set(night) {
    const day = 1 - MathUtils.smoothstep(night, .10, .85);
    for (const {material,original,summer} of bindings) material.color.copy(original).lerp(summer,day);
  }
  return {set};
}

export const SUMMER_WATER = ['#7cc9d4', '#7cc9d4', '#b9e4e6'];
