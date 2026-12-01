import assert from 'node:assert/strict';
import {Scene,DirectionalLight,ShaderLib} from 'three';
import {createSunshine} from '../src/harbour/sunshine.mjs';
import {createNodeSunshineMaterial} from '../src/harbour/webgpu-sunshine.mjs';

for(const material of [undefined,createNodeSunshineMaterial()]){
  const scene=new Scene(),sun=new DirectionalLight();sun.position.set(-12,20,-4);sun.shadow.intensity=.55;
  const rays=createSunshine(scene,{sun},material?{material}:{}),m=rays.mesh.material;
  rays.setTime(0);const clear=m.opacity,version=m.version;
  assert.ok(clear>0&&clear<.15);assert.equal(scene.children.length,1);
  assert.equal(rays.mesh.castShadow,false);assert.equal(rays.mesh.receiveShadow,true);
  assert.equal(m.depthTest,true);assert.equal(m.depthWrite,false);assert.equal(m.forceSinglePass,true);
  assert.equal(rays.mesh.geometry.attributes.position.count,12);
  assert.ok([...rays.mesh.geometry.attributes.position.array].every(Number.isFinite));
  rays.update(.45);assert.ok(Math.abs(m.opacity-clear*.45)<1e-10,'Shafts follow passing clouds');
  rays.setStrength(0);assert.equal(rays.mesh.visible,false,'Disabled shafts do not draw');
  rays.setStrength(1);rays.setTime(1);assert.equal(rays.mesh.visible,false);assert.equal(m.opacity,0,'No night shafts');
  rays.setTime(0);rays.update(1);assert.equal(m.opacity,clear);assert.equal(m.version,version,'Clock/cloud updates do not recompile materials');
  assert.equal(m.userData.sunshineShadowStrength.value,.55);
  if(!material){
    const shader={uniforms:{},vertexShader:ShaderLib.shadow.vertexShader,fragmentShader:ShaderLib.shadow.fragmentShader};
    m.onBeforeCompile(shader);
    assert.ok(shader.fragmentShader.includes('opacity*shape*visibility'));
    assert.ok(!shader.fragmentShader.includes('1.0 - getShadowMask()'),'Light occupies unoccluded air');
    assert.equal(shader.uniforms.sunshineShadowStrength,m.userData.sunshineShadowStrength);
  }else assert.ok(m.opacityNode.isNode);
  let gd=0,md=0;rays.mesh.geometry.addEventListener('dispose',()=>gd++);m.addEventListener('dispose',()=>md++);
  rays.dispose();assert.equal(gd,1);assert.equal(md,1);assert.equal(scene.children.length,0);
}
console.log('Sunshine: one depth-tested receiver, no extra light/caster/texture, cloud-following opacity, dark-night removal, stable materials and disposal passed.');
