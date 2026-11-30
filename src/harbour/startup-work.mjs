import { Scene } from 'three';

// Bound expensive driver compilation rather than asking it to build dozens of
// PBR pipelines concurrently. This only changes preparation, never render quality.
export function createWorkQueue(concurrency=2) {
  let active=0;
  const waiting=[];
  function pump(){
    while(active<concurrency&&waiting.length){
      const {task,resolve,reject}=waiting.shift();active++;
      let result;
      try { result=task(); } catch(error) { result=Promise.reject(error); }
      Promise.resolve(result).then(resolve,reject).finally(()=>{active--;pump();});
    }
  }
  return task=>new Promise((resolve,reject)=>{waiting.push({task,resolve,reject});pump();});
}

// WebGL shader keys include render-target colour space and tone mapping.
// Compile against the real target, preserving the caller's render state.
export function compileWebGLView(renderer,scene,camera,target) {
  const previous=renderer.getRenderTarget(),autoClear=renderer.autoClear;
  try {
    renderer.setRenderTarget(target);renderer.autoClear=false;
    // compileAsync does not initialise WebGLClipping. An empty render sets
    // the requested plane count without clearing or drawing any geometry.
    renderer.render(new Scene(),camera);
    return renderer.compileAsync(scene,camera);
  } finally { renderer.setRenderTarget(previous);renderer.autoClear=autoClear; }
}

// In r180 compileAsync reuses the last render's frustum. That can skip city
// materials when the preceding camera was a shadow or fullscreen pass. Visit
// every visible object during preparation, then restore normal draw culling.
export async function compileWebGPUView(renderer, scene, camera) {
  const depth = renderer.depth, stencil = renderer.stencil, target = renderer.getRenderTarget();
  const culled = [];
  scene.traverse(object => { culled.push([object, object.frustumCulled]); object.frustumCulled = false; });
  if (target) { renderer.depth = target.depthBuffer; renderer.stencil = target.stencilBuffer; }
  try { await renderer.compileAsync(scene, camera); }
  finally {
    for (const [object, value] of culled) object.frustumCulled = value;
    renderer.depth = depth; renderer.stencil = stencil;
  }
}

export async function warmScenePipelines(renderer,compile,{concurrency=2}={}) {
  const device=renderer.backend.device;
  const nativeCompile=device.createRenderPipelineAsync;
  const copy=renderer.copyFramebufferToTexture;
  const queued=createWorkQueue(concurrency);
  let failed;
  const failure=new Promise((_,reject)=>{failed=reject;});
  device.createRenderPipelineAsync=descriptor=>queued(async()=>{
    try{return await nativeCompile.call(device,descriptor);}
    catch(error){
      // r180's compileAsync wrapper does not forward a rejected driver promise.
      // Reject our outer warmup immediately so normal renderer fallback can run.
      failed(error);return new Promise(()=>{});
    }
  });
  // Compilation has no active framebuffer pass. Allocate transmission snapshots
  // for binding validation; their real contents are copied on the first draw.
  renderer.copyFramebufferToTexture=texture=>renderer._textures.updateTexture(texture,{renderTarget:renderer.getRenderTarget()});
  try {await Promise.race([compile(),failure]);}
  finally {device.createRenderPipelineAsync=nativeCompile;renderer.copyFramebufferToTexture=copy;}
}
