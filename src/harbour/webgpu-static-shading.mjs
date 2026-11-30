import { compileWebGPUView } from './startup-work.mjs';
import { RenderTarget, HalfFloatType, NearestFilter, NodeMaterial, Mesh, Matrix4 } from 'three/webgpu';
import { texture, viewportUV, vec4, max } from 'three/tsl';
import { staticShadingGeometry } from './static-shading-cache.mjs';

function visibility(values, run) {
  const saved = values.map(([object, value]) => { const previous = object.visible; object.visible = value; return [object, previous]; });
  const restore = () => { for (const [object, value] of saved) object.visible = value; };
  try { const result = run(); if (result?.then) return result.finally(restore); restore(); return result; }
  catch (error) { restore(); throw error; }
}

// Retain only linear HDR colour. The original geometry still supplies native
// depth, clipping and coverage for AO, glass and moving objects in each view.
export function createNodeStaticShading(scene, camera, meshes, {parent = scene, interval = 100,
  canCapture = () => true, canRefresh = () => true, now = () => performance.now()} = {}) {
  scene.updateMatrixWorld(true);
  const target = new RenderTarget(1, 1, {type:HalfFloatType, depthBuffer:false,
    minFilter:NearestFilter, magFilter:NearestFilter});
  const material = new NodeMaterial();
  material.fog = false; material.toneMapped = false;
  const shading = texture(target.texture, viewportUV);
  material.fragmentNode = vec4(shading.rgb.div(max(shading.a, .000001)), 1);
  const proxy = new Mesh(staticShadingGeometry(meshes), material);
  proxy.name = 'Cached native WebGPU city shading'; proxy.visible = false; parent.add(proxy);
  const view = new Matrix4(), projection = new Matrix4();
  let valid = false, allocated = false, refreshed = -Infinity, disposed = false;
  const replacements = () => [...meshes].map(object => [object, false]).concat([[proxy, true]]);
  return {
    invalidate() { valid = false; },
    async compile(renderer) {
      // Compile the proxy against this view's real target and clipping context.
      await visibility(replacements(), () => compileWebGPUView(renderer, scene, camera));
    },
    render(renderer, destination) {
      if (disposed || !meshes.size) return false;
      if (target.width !== destination.width || target.height !== destination.height) {
        target.setSize(destination.width, destination.height); valid = false; allocated = false;
      }
      // Shadow atlas creation must see the original shadow-casting objects.
      if (!canCapture()) { valid = false; return false; }
      camera.updateMatrixWorld();
      const time = now(), elapsed = time - refreshed;
      const changed = !view.equals(camera.matrixWorld) || !projection.equals(camera.projectionMatrix);
      const refresh = !valid || changed || (elapsed >= interval && (canRefresh() || elapsed >= interval * 2));
      const autoClear = renderer.autoClear, background = scene.background;
      try {
        renderer.autoClear = true;
        if (refresh) {
          const live = [];
          scene.traverse(object => { if (object.isMesh && !meshes.has(object)) live.push([object, false]); });
          scene.background = null; renderer.setRenderTarget(destination);
          visibility(live, () => renderer.render(scene, camera));
          // Initialising through the public target API also registers resize/disposal.
          // compileAsync may already have sampled its original 1px placeholder.
          if (!allocated) {
            renderer.setRenderTarget(target); renderer.clear(true, false, false); allocated = true;
            renderer.setRenderTarget(destination);
          }
          renderer.copyTextureToTexture(destination.texture, target.texture);
          valid = true; refreshed = time; view.copy(camera.matrixWorld); projection.copy(camera.projectionMatrix);
        }
        scene.background = background; renderer.setRenderTarget(destination);
        visibility(replacements(), () => renderer.render(scene, camera));
      } finally { renderer.autoClear = autoClear; scene.background = background; renderer.setRenderTarget(destination); }
      return true;
    },
    dispose() { if (disposed) return; disposed = true; parent.remove(proxy); proxy.geometry.dispose(); material.dispose(); target.dispose(); },
  };
}
