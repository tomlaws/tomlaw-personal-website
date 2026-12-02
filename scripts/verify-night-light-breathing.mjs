import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from 'three';
import {readSceneData} from '../src/harbour/scene-codec.mjs';
import {restorePreparedWorld} from '../src/harbour/prepared-world.mjs';
import {createHarbourTime} from '../src/harbour/harbour-time.mjs';
import {createCoastalLighting} from '../src/harbour/coastal-lighting.mjs';
import {portHarbourMaterials} from '../src/harbour/webgpu-materials.mjs';
import {nightLightFactor,createNightLightBreathing} from '../src/harbour/night-light-breathing.mjs';

for(const group of ['city','hkcec','peak','boc','ifc','street','wheel','tram','neon']){
 let previous=1;
 for(let frame=0;frame<30*120;frame++){
  const t=frame/30,value=nightLightFactor(t,group);
  assert.ok(value>=.76&&value<=1,'Dim gently without brighter HDR peaks or darkness');
  assert.ok(Math.abs(value-previous)<.003,'No flicker or phase jumps');previous=value;
  assert.equal(nightLightFactor(t,group,0),1,'Day sources retain their normal output');
  assert.equal(nightLightFactor(t,group,1,false),1,'Reduced motion restores steady original output');
 }
}
assert.equal(nightLightFactor(NaN,'city'),1);assert.equal(nightLightFactor(Infinity,'city'),1);
assert.notEqual(nightLightFactor(12,'city'),nightLightFactor(12,'street'),'Different city systems have independent phases');
const controller=createNightLightBreathing(),fixture={value:2};controller.bind(fixture,'value');controller.capture(1);
controller.update(8);const value=fixture.value;controller.update(8);assert.equal(fixture.value,value,'Never multiply the previous pulsed value');
controller.restore();assert.equal(fixture.value,2);controller.capture(1);controller.update(8);assert.equal(fixture.value,value);
controller.update(8,false);assert.equal(fixture.value,2);

const asset=JSON.parse(await readFile('src/harbour/world-asset.json'));
const world=restorePreparedWorld(await readSceneData(new Response(await readFile('public/world/'+asset.file))));
const scene=new Scene();scene.add(world.root);const lighting=createCoastalLighting(scene,world),time=createHarbourTime(scene,world,lighting);
time.set(1);const nightValues={sun:lighting.sun.intensity,sky:lighting.sky.intensity,rim:lighting.rim.intensity,
 sea:world.materials.sea.emissiveIntensity,water:world.ocean.sides.material.emissiveIntensity,waterColour:world.materials.sea.color.clone()};
const materialVersions=new Map();world.root.traverse(o=>{if(o.isMesh)for(const m of Array.isArray(o.material)?o.material:[o.material])materialVersions.set(m,m.version);});
const bus=world.cars[0].g;const vehicleGains=[];bus.traverse(o=>{if(o.material?.emissive)vehicleGains.push([o.material,o.material.emissiveIntensity]);});
const uniform=time.windowUniforms.get(world.materials.hkcecGlass);
const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <emissivemap_fragment>'};
world.materials.hkcecGlass.onBeforeCompile(shader);assert.equal(shader.uniforms.harbourNight,uniform);
time.updateSun(8,true);time.updateNight(8,true);
assert.equal(lighting.sun.intensity,nightValues.sun);assert.equal(lighting.sky.intensity,nightValues.sky);assert.equal(lighting.rim.intensity,nightValues.rim);
assert.equal(world.materials.sea.emissiveIntensity,nightValues.sea);assert.equal(world.ocean.sides.material.emissiveIntensity,nightValues.water);assert.ok(world.materials.sea.color.equals(nightValues.waterColour));
assert.ok(uniform.value<1);assert.equal(time.windowUniform.value,1,'Astronomical night state stays independent of artificial emission');
const streetGain=nightLightFactor(8,'street');assert.equal(time.lamps[0].intensity,5*streetGain);assert.equal(world.materials.warm.emissiveIntensity,2.4*streetGain,'Lamp lens and light pool breathe together');
assert.equal(time.wheelUplights[0].intensity,5*nightLightFactor(8,'wheel'));assert.equal(time.trackLights[0].intensity,1.75*time.trackLights[0].userData.washGain*nightLightFactor(8,'tram'));
for(const[m,gain]of vehicleGains)assert.equal(m.emissiveIntensity,gain,'Traffic is unchanged');
for(const[m,version]of materialVersions)assert.equal(m.version,version,'Routine breathing never recompiles materials');
const pulsed=uniform.value;for(let i=0;i<5;i++){time.set(1);assert.equal(uniform.value,pulsed,'Periodic clock updates do not compound dimming or reset the phase');}
time.updateNight(8,false);assert.equal(uniform.value,1);assert.equal(time.lamps[0].intensity,5);assert.equal(world.materials.warm.emissiveIntensity,2.4);
time.set(0);const dayWarm=world.materials.warm.emissiveIntensity;time.updateNight(12,true);assert.equal(uniform.value,0);assert.equal(world.materials.warm.emissiveIntensity,dayWarm);
// TSL must reference the same per-material state as the existing GLSL hook.
portHarbourMaterials(world.root,time.windowUniform,time.windowUniforms);
let found=false;world.materials.hkcecGlass.emissiveNode.traverse(node=>{if(node.property==='value'&&node.object===uniform)found=true;});assert.ok(found,'Both APIs animate the same window uniform');
console.log('Night breathing: independent stronger slow envelopes, source-only changes, steady sky/sea/traffic, matched lamp glow/pools, phase continuity, no recompilation and reduced-motion restoration passed.');
