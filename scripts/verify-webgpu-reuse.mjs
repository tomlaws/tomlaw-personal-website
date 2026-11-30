import assert from 'node:assert/strict';
import {Scene, Group, Mesh, BoxGeometry, MeshStandardMaterial, OrthographicCamera, RenderTarget, BufferAttribute, Float16BufferAttribute, DirectionalLight} from 'three';
import {ClippingGroup} from 'three/webgpu';
import {createNodeStaticShading} from '../src/harbour/webgpu-static-shading.mjs';
import {createWebGpuFrameQueue} from '../src/harbour/webgpu-frame-queue.mjs';
import {createNodeSunShadow} from '../src/harbour/webgpu-shadow.mjs';
import {prepareNodeAttributes} from '../src/harbour/webgpu-materials.mjs';

const scene=new Scene(),clip=new ClippingGroup(),root=new Group();scene.add(clip);clip.add(root);
const fixed=new Mesh(new BoxGeometry(),new MeshStandardMaterial()),moving=fixed.clone();root.add(fixed,moving);
const camera=new OrthographicCamera(-2,2,2,-2,.1,10);camera.position.z=5;camera.updateMatrixWorld(true);
const destination=new RenderTarget(40,60);let time=0,target,copies=0,draws=[],allow=true;
const renderer={autoClear:false,getRenderTarget(){return target??null;},clear(colour,depth,stencil){assert.equal(colour,true);assert.equal(depth,false);assert.equal(stencil,false);assert.equal(target.depthBuffer,false,'Cache storage allocates no duplicate depth attachment');},setRenderTarget(t){target=t;},copyTextureToTexture(from,to){
 assert.equal(from,destination.texture);assert.notEqual(from,to);copies++;
},render(){const visible=[];scene.traverseVisible(o=>{if(o.isMesh)visible.push(o);});draws.push(visible);},
 async compileAsync(){assert.equal(fixed.visible,false);await Promise.resolve();assert.equal(fixed.visible,false,'Keep proxy visibility scoped across asynchronous compilation');}};
const cache=createNodeStaticShading(scene,camera,new Set([fixed]),{parent:clip,now:()=>time,canCapture:()=>allow});
await cache.compile(renderer);assert.equal(fixed.visible,true);
assert.equal(cache.render(renderer,destination),true);assert.deepEqual(draws[0],[fixed]);assert.equal(copies,1);
const proxy=draws[1].find(o=>o!==moving);assert.ok(proxy);assert.equal(proxy.parent,clip,'Both camera proxies inherit the real water clipping context');
assert.equal(proxy.material.depthWrite,true);assert.equal(proxy.material.fog,false);assert.ok(proxy.material.fragmentNode);
assert.ok(draws[1].includes(moving));assert.ok(!draws[1].includes(fixed));
time=33;draws=[];cache.render(renderer,destination);assert.equal(draws.length,1);assert.equal(copies,1);
time=110;cache.render(renderer,destination);assert.equal(copies,2);
time++;camera.position.x++;cache.render(renderer,destination);assert.equal(copies,3);
cache.invalidate();cache.render(renderer,destination);assert.equal(copies,4);
destination.setSize(50,70);cache.render(renderer,destination);assert.equal(copies,5);
allow=false;assert.equal(cache.render(renderer,destination),false);allow=true;
renderer.render=()=>{throw Error('Native draw failure');};assert.throws(()=>cache.render(renderer,destination),/Native draw failure/);
assert.equal(fixed.visible,true);assert.equal(moving.visible,true);assert.equal(proxy.visible,false);assert.equal(renderer.autoClear,false);assert.equal(target,destination);
cache.dispose();cache.dispose();assert.equal(proxy.parent,null);destination.dispose();fixed.geometry.dispose();fixed.material.dispose();

const packed=new Group(),geometry=new BoxGeometry();
geometry.setAttribute('packedByte',new BufferAttribute(new Uint8Array([0,128,255]),1,true));
geometry.setAttribute('packedHalf',new Float16BufferAttribute(new Uint16Array([0,0x3800,0x3c00]),1));
geometry.setAttribute('packedColour',new BufferAttribute(new Uint8Array([0,128,255,255,128,0]),3,true));
packed.add(new Mesh(geometry,new MeshStandardMaterial()));prepareNodeAttributes(packed);
assert.deepEqual([...geometry.attributes.packedHalf.array],[0,.5,1]);
assert.ok(Math.abs(geometry.attributes.packedByte.getX(1)-128/255)<1e-7);
assert.ok(geometry.attributes.packedByte.array instanceof Float32Array);
assert.equal(geometry.attributes.packedColour.itemSize,3);
assert.ok(geometry.attributes.packedColour.array instanceof Float32Array,'Expand unaligned three-byte colour strides without changing component values');
assert.equal(geometry.attributes.packedColour.getZ(0),1);
geometry.dispose();packed.children[0].material.dispose();

// An allocated VSM atlas changes identity with the sun at rare profile
// breakpoints; no shader can retain a destroyed attachment from the old light.
const sun=new DirectionalLight();sun.shadow.mapSize.set(2048,2048);sun.shadow.autoUpdate=false;
const shadowScene=new Scene();shadowScene.add(sun,sun.target);const lighting={sun};
const nativeShadow=createNodeSunShadow(lighting),node=sun.shadow.shadowNode;
node.shadowMap=new RenderTarget(2048,2048);sun.shadow.map=node.shadowMap;
node.vsmShadowMapVertical=new RenderTarget(2048,2048,{depthBuffer:false});
node.vsmShadowMapHorizontal=new RenderTarget(2048,2048,{depthBuffer:false});
node.vsmMaterialVertical=new MeshStandardMaterial();node.vsmMaterialHorizontal=new MeshStandardMaterial();
let released=0;node.shadowMap.addEventListener('dispose',()=>released++);
assert.equal(nativeShadow.resize(1024),true);assert.notEqual(lighting.sun,sun);
assert.equal(lighting.sun.target,sun.target);assert.deepEqual(lighting.sun.position,sun.position);
assert.equal(lighting.sun.intensity,sun.intensity);assert.equal(lighting.sun.shadow.normalBias,sun.shadow.normalBias);
assert.equal(lighting.sun.shadow.autoUpdate,false);assert.equal(lighting.sun.shadow.mapSize.x,1024);
assert.equal(lighting.sun.shadow.needsUpdate,true);assert.equal(lighting.sun.parent,shadowScene);assert.equal(sun.parent,null);
assert.equal(released,1);const sameSun=lighting.sun;assert.equal(nativeShadow.resize(1024),false);assert.equal(lighting.sun,sameSun);
nativeShadow.dispose();nativeShadow.dispose();assert.equal(lighting.sun.shadow.shadowNode,undefined);

let clock=5;const completions=[],errors=[],pending=[];
const queue=createWebGpuFrameQueue({onSubmittedWorkDone(){return new Promise((resolve,reject)=>pending.push({resolve,reject}));}},
 {now:()=>clock,onComplete:f=>completions.push(f),onError:e=>errors.push(e)});
const flush=()=>new Promise(r=>setImmediate(r));
queue.submit({id:1});queue.submit({id:2});assert.equal(queue.full,true);assert.throws(()=>queue.submit({id:3}),/full/);
clock=10;pending[0].resolve();await flush();assert.equal(queue.pending,1);assert.deepEqual(completions,[{id:1,completed:10}]);
queue.submit({id:3});pending[1].reject(Error('Device lost'));await flush();assert.equal(errors[0].message,'Device lost');
queue.dispose();pending[2].resolve();await flush();assert.equal(completions.length,1,'Late completion must not touch a disposed renderer');assert.equal(queue.pending,0);assert.equal(queue.full,true);
console.log('WebGPU reuse: native depth/clipping, live exclusions, retained HDR colour, invalidation, packed attributes and bounded asynchronous GPU completion passed.');
