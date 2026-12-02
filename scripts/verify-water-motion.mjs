import assert from 'node:assert/strict';
import {Scene,OrthographicCamera} from 'three';
import {ClippingGroup} from 'three/webgpu';
import {WATER_RIPPLES,updateWaterPhase,sampleWaterRipple} from '../src/harbour/water-motion.mjs';
import {createWaterReflection} from '../src/harbour/water-reflection.mjs';
import {createNodeWaterReflection} from '../src/harbour/webgpu-reflection.mjs';

const bounds={center:[2,-1],halfSize:12},phase={x:0,y:0};let sum=0,count=0;
for(const time of [0,1,8,30,3600,86400]){
 updateWaterPhase(phase,time);assert.ok(phase.x>=0&&phase.x<Math.PI*2&&phase.y>=0&&phase.y<Math.PI*2,'Stable bounded phases for long-running pages');
 for(let x=-10;x<=14;x+=.5)for(let z=-13;z<=11;z+=.5){
  const r=sampleWaterRipple(x,z,phase,bounds);
  assert.ok(Math.abs(r.x)<=.0310001&&Math.abs(r.z)<=.0250001,'Reflection distortion stays within four centimetres');
  assert.ok(Math.abs(r.light)<=.0550001,'Low-contrast surface shimmer has bounded brightness');
  if(x===-10||x===14||z===-13||z===11)assert.ok(Object.values(r).every(v=>Math.abs(v)<1e-10),'Cutaway edges stay fixed');
  assert.ok(Object.values(sampleWaterRipple(x,z,phase,bounds,0)).every(v=>Math.abs(v)<1e-10),'Reduced motion restores calm water');
  sum+=r.light;count++;
 }
}
assert.ok(Math.abs(sum/count)<.001,'Ripples do not introduce a global colour/brightness pulse');
const first=sampleWaterRipple(3,4,updateWaterPhase({},0),bounds),later=sampleWaterRipple(3,4,updateWaterPhase({},3),bounds);
assert.notDeepEqual(first,later,'Water changes between scene reflection captures');
for(const rate of [WATER_RIPPLES.a[2],WATER_RIPPLES.b[2]]){
 const wrap=Math.PI*2/Math.abs(rate),a=sampleWaterRipple(3,4,updateWaterPhase({},wrap-.0001),bounds),b=sampleWaterRipple(3,4,updateWaterPhase({},wrap+.0001),bounds);
 assert.ok(Object.keys(a).every(k=>Math.abs(a[k]-b[k])<.00002),'Phase wrapping causes no visible jump');
}
for(const bad of [NaN,Infinity,-1])assert.deepEqual(updateWaterPhase({},bad),{x:0,y:0});
for(const backend of ['webgl','webgpu']){
 const scene=new Scene(),camera=new OrthographicCamera(-18,18,14,-14,.1,100);camera.position.set(-18,17,18);camera.lookAt(0,0,0);
 let captures=0;const renderer={render(){captures++;}};
 const world={ocean:{level:-.35},worldSize:24,worldCenter:[0,0]},clip=new ClippingGroup();scene.add(clip);
 const mirror=backend==='webgl'?createWaterReflection(renderer,scene,camera,{level:-.35,size:24}):createNodeWaterReflection(renderer,scene,camera,world,clip);
 const positions=mirror.mesh.geometry.attributes.position.array.slice(),position=mirror.mesh.position.clone(),version=mirror.mesh.material.version;
 for(let i=0;i<240;i++)mirror.setTime(i/30,true);
 assert.equal(captures,0,'Updating wave uniforms never requests extra scene captures');
 assert.deepEqual(mirror.mesh.geometry.attributes.position.array,positions);assert.deepEqual(mirror.mesh.position,position,'Coastline geometry is never displaced');
 assert.equal(mirror.mesh.material.version,version,'Motion does not recompile water shaders');
 if(backend==='webgl'){
  assert.equal((mirror.mesh.material.fragmentShader.match(/texture2D\(\s*tReflection/g)??[]).length,1,'Keep one reflection texture sample');
  mirror.setTime(3,false);assert.equal(mirror.mesh.material.uniforms.uWaveAmount.value,0);
 }
 mirror.dispose();
}
console.log('Water motion: bounded ripples, fixed edges/geometry, stable long-running phases, unchanged reflection captures/sample count, no recompilation and reduced motion passed.');
