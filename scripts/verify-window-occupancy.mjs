import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Scene} from 'three';
import {windowSchedule,windowScheduleTime,windowIsOn} from '../src/harbour/window-occupancy.mjs';
import {readSceneData} from '../src/harbour/scene-codec.mjs';
import {restorePreparedWorld} from '../src/harbour/prepared-world.mjs';
import {createCoastalLighting} from '../src/harbour/coastal-lighting.mjs';
import {createHarbourTime} from '../src/harbour/harbour-time.mjs';
import {portHarbourMaterials} from '../src/harbour/webgpu-materials.mjs';

const schedules=Array.from({length:10000},(_,i)=>windowSchedule(`building:pane:${i}`));
const always=schedules.filter(([off])=>off===1).length/schedules.length;
assert.ok(always>.73&&always<.77,'Most window groups stay on overnight');
assert.equal(windowScheduleTime('20:00:00'),0);
assert.equal(windowScheduleTime('00:00:00'),240/1440);
assert.equal(windowScheduleTime('05:00:00'),540/1440);
assert.equal(windowScheduleTime('08:00:00'),.5);
assert.equal(windowScheduleTime('invalid'),1);
const offBins=new Set(),onBins=new Set();
for(const [i,schedule] of schedules.entries()){
  assert.deepEqual(schedule,windowSchedule(`building:pane:${i}`),'Reloading never rerolls a room');
  for(const clock of ['08:00','12:00','19:59','20:00'])assert.equal(windowIsOn(schedule,windowScheduleTime(clock)),true);
  const [off,on]=schedule;if(off===1){assert.equal(on,1);assert.equal(windowIsOn(schedule,windowScheduleTime('05:00')),true);continue;}
  assert.ok(off>0&&off<540/1440&&on>=540/1440&&on<.5);
  assert.equal(windowIsOn(schedule,off-1e-8),true);assert.equal(windowIsOn(schedule,off),false,'Switch off abruptly');
  assert.equal(windowIsOn(schedule,on-1e-8),false);assert.equal(windowIsOn(schedule,on),true,'Switch back on abruptly');
  assert.equal(windowIsOn(schedule,windowScheduleTime('05:00')),false);
  offBins.add(Math.floor(off*24));onBins.add(Math.floor(on*24));
}
assert.equal(offBins.size,9,'Switch-offs are scattered across all nine hours');assert.equal(onBins.size,3);
const asset=JSON.parse(await readFile('src/harbour/world-asset.json'));
const world=restorePreparedWorld(await readSceneData(new Response(await readFile('public/world/'+asset.file))));
let lit=0,retained=0,triangles=0;const unique=new Set();
world.root.traverse(object=>{
  const geometry=object.geometry,a=geometry?.attributes.harbourOccupancy,e=geometry?.attributes.harbourEmission;if(!a)return;
  assert.equal(a.count,geometry.attributes.position.count);
  for(let i=0;i<a.count;i++)if(Math.max(e.getX(i),e.getY(i),e.getZ(i))>0){lit++;retained+=Number(a.getX(i)===1);unique.add(`${a.getX(i)},${a.getY(i)}`);}
  const count=geometry.index?.count??a.count;
  for(let i=0;i<count;i+=3){
    const indices=[0,1,2].map(j=>geometry.index?geometry.index.getX(i+j):i+j);triangles++;
    for(const index of indices){assert.equal(a.getX(index),a.getX(indices[0]),'No interpolated patch/triangle dimming');assert.equal(a.getY(index),a.getY(indices[0]));}
  }
});
assert.ok(lit>10000&&unique.size>100,'Scattering survives prepared assets and batching');
assert.ok(retained/lit>.70&&retained/lit<.85,'Most actual luminous glazing remains lit at the darkest point');
const scene=new Scene();scene.add(world.root);const lighting=createCoastalLighting(scene,world),time=createHarbourTime(scene,world,lighting);
time.set(1);time.updateNight(12,false);time.setClock('20:00');
const unchanged=[time.lamps[0],time.wheelUplights[0],time.tramInteriors[0]].map(light=>light.intensity);
const material=world.materials.hkcecGlass,shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <emissivemap_fragment>'};
material.onBeforeCompile(shader);assert.equal(shader.uniforms.harbourOccupancyTime,time.occupancyUniform);
const versions=new Map();world.root.traverse(o=>{if(o.isMesh)for(const m of Array.isArray(o.material)?o.material:[o.material])versions.set(m,m.version);});
for(const clock of ['00:00','05:00','08:00','20:00']){
  time.setClock(clock);time.updateNight(20,false);
  assert.equal(time.occupancyUniform.value,windowScheduleTime(clock),'Manual jumps and reduced motion retain occupancy');
  assert.deepEqual([time.lamps[0],time.wheelUplights[0],time.tramInteriors[0]].map(light=>light.intensity),unchanged,'Public lighting remains independent');
}
for(const [m,version]of versions)assert.equal(m.version,version,'Clock changes never recompile materials');
portHarbourMaterials(world.root,time.windowUniform,time.windowUniforms,time.occupancyUniform);
let shared=false,vertex=false;material.emissiveNode.traverse(node=>{
  if(node.object===time.occupancyUniform)shared=true;
  if(node.name==='vScheduledHarbourEmission')vertex=true;
});assert.ok(shared&&vertex,'WebGPU uses the identical clock, evaluated at vertices');
console.log(`Window occupancy: stable 75% overnight selection, scattered discrete off/on times, midnight wrap, ${unique.size} prepared schedules, ${triangles} seam-free triangles, shared WebGL/WebGPU clock and independent public lights passed.`);
