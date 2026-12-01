import assert from 'node:assert/strict';
import {Scene,Mesh,BoxGeometry,MeshStandardMaterial,OrthographicCamera,WebGLRenderTarget} from 'three';
import {createShadowSchedule} from '../src/harbour/frame-pacing.mjs';
import {createStaticShadingCache} from '../src/harbour/static-shading-cache.mjs';

const schedule=createShadowSchedule();assert.equal(schedule(NaN),false);assert.equal(schedule(0,false),false);
assert.equal(schedule(0),true);assert.equal(schedule(100),false);assert.equal(schedule(167),true);
assert.equal(schedule(334,false),false);assert.equal(schedule(10_000),true);assert.equal(schedule(10_001),false,'No catch-up burst after suspension');
const steady=createShadowSchedule(),updates=[];for(let t=0;t<10_000;t+=1000/60)if(steady(t))updates.push(t);
assert.ok(updates.length>=59&&updates.length<=61,'An active scene refreshes near 6 Hz, independently of the 30 FPS draw cap');
for(let i=1;i<updates.length;i++)assert.ok(updates[i]-updates[i-1]>=1000/6-.5);

// Drive actual cache visibility scopes. An atlas refresh must see the moving
// tram, and its changed shadow must replace the retained receiver shading.
const scene=new Scene(),material=new MeshStandardMaterial(),geometry=new BoxGeometry();
const ground=new Mesh(geometry,material),tram=new Mesh(geometry,material);ground.castShadow=tram.castShadow=true;scene.add(ground,tram);
const camera=new OrthographicCamera(-5,5,5,-5,.1,100);camera.position.z=10;camera.updateMatrixWorld();
const target=new WebGLRenderTarget(100,100);let pending=true,time=0,shadowX,shadeX;
const renderer={autoClear:true,setRenderTarget(){},initRenderTarget(){},copyTextureToTexture(){},render(){
 if(pending){assert.equal(tram.visible,true,'Never refresh the atlas inside a cache capture that hides the tram');assert.equal(ground.visible,true);shadowX=tram.position.x;pending=false;}
 if(ground.visible)shadeX=shadowX;
}};
const cache=createStaticShadingCache(scene,camera,new Set([ground]),{canCapture:()=>!pending,now:()=>time});
function render(){if(!cache.render(renderer,target))renderer.render(scene,camera);}
render();assert.equal(shadowX,0);time=33;render();assert.equal(shadeX,0);
tram.position.x=2;time=100;render();assert.equal(shadowX,0,'A changed caster requires an explicit scheduled atlas refresh');
pending=true;time=167;render();assert.equal(shadowX,2);time=200;render();assert.equal(shadeX,2,'New static receiver shading uses the current moving shadow');
assert.equal(tram.visible,true);assert.equal(ground.visible,true);cache.dispose();target.dispose();geometry.dispose();material.dispose();
console.log('Moving shadows: bounded active-only atlas refresh, no resume bursts, original casters visible during updates and retained receiver shading refreshed passed.');
