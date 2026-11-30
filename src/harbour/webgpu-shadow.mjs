import { ShadowNode } from 'three/webgpu';
import { setSunShadowResolution } from './render-quality.mjs';

// Three r180 retains sampled VSM texture bindings after an atlas resize. Swap
// the sun/owned shadow node at a profile breakpoint so every camera receives
// fresh light bindings. Ordinary frames retain the same light and pipelines.
export function createNodeSunShadow(lighting) {
  let node = new ShadowNode(lighting.sun), disposed = false;
  lighting.sun.shadow.shadowNode = node;
  return {
    resize(resolution) {
      const previous = lighting.sun;
      if (previous.shadow.mapSize.x === resolution && previous.shadow.mapSize.y === resolution) return false;
      if (!node.shadowMap) return setSunShadowResolution(previous, resolution);
      const next = previous.clone(false), oldNode = node;
      next.target = previous.target;
      next.shadow.autoUpdate = previous.shadow.autoUpdate;
      next.shadow.needsUpdate = true;
      setSunShadowResolution(next, resolution);
      node = new ShadowNode(next); next.shadow.shadowNode = node;
      previous.parent?.add(next); previous.removeFromParent();
      lighting.sun = next;
      oldNode.dispose(); delete previous.shadow.shadowNode;
      return true;
    },
    dispose() {
      if (disposed) return; disposed = true;
      if (node.shadowMap) node.dispose();
      delete lighting.sun.shadow.shadowNode;
    },
  };
}
