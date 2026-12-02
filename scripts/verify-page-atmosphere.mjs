import assert from 'node:assert/strict';
import {nightAtmosphere,harbourMood} from '../src/harbour/night-atmosphere.mjs';
import {createNightLightBreathing,projectLightGroup,projectLightEnvelope,sharedLightTime} from '../src/harbour/night-light-breathing.mjs';
import {createPageAtmosphere} from '../src/page-atmosphere.mjs';

const day=nightAtmosphere(0),night=nightAtmosphere(1);
assert.equal(day.mist,0);assert.equal(day.near,70);assert.equal(day.far,240);assert.equal(day.strength,.12);
assert.equal(night.mist,1);assert.ok(night.near>16&&night.far<65,'Retain clear foreground and increase distant haze');
assert.ok(Math.abs(night.strength-.62)<1e-10&&Math.abs(night.threshold-.70)<1e-10&&Math.abs(night.radius-.90)<1e-10,'Retain the previous night glow strength, threshold and radius');
let previous=day;for(let i=0;i<=1000;i++){
 const air=nightAtmosphere(i/1000);assert.ok(air.near<air.far&&air.mist>=previous.mist);
 assert.ok(Math.abs(air.mist-previous.mist)<.004,'Mist enters/exits continuously with solar night');previous=air;
}
assert.equal(harbourMood({night:1,clock:'05:00:00',phase:'After dark'}),'Before dawn');
assert.equal(harbourMood({night:1,clock:'21:00:00',phase:'After dark'}),'After dark');
assert.equal(harbourMood({night:0,clock:'12:00:00',phase:'Daylight'}),'Daylight');
assert.equal(projectLightGroup('flixhk'),'hkcec');assert.equal(projectLightGroup('wordle'),'boc');
assert.equal(projectLightGroup('some-repo'),projectLightGroup('some-repo'));
assert.equal(projectLightEnvelope(20,20),0);assert.ok(projectLightEnvelope(20.5,20)>.9);assert.equal(projectLightEnvelope(24,20),0);
assert.equal(projectLightEnvelope(24,20,false),1,'Reduced motion keeps a steady focused response');
assert.equal(sharedLightTime(Date.UTC(2026,0,1)+12500),12.5);
const lights=createNightLightBreathing(),selected={value:1},other={value:1};
lights.bind(selected,'value','boc');lights.bind(other,'value','ifc');lights.capture(1);lights.update(20);
const priorOther=other.value;lights.setProject('boc',20);lights.update(20.5);
assert.equal(selected.value,1,'Focused building returns to its original peak without overdriving emission');assert.ok(other.value<=1,'Other buildings keep ordinary breathing');
for(let frame=0;frame<120;frame++){lights.update(20+frame/30);assert.ok(selected.value<=1&&other.value<=1,'No project response can exceed original night brightness');}
lights.setProject(null,21);lights.update(21);assert.ok(selected.value<=1,'Focus clears without leaving a stuck bright building');
lights.restore();selected.value=other.value=0;lights.capture(0);lights.setProject('boc',20);lights.update(20.5);
assert.ok(selected.value>0&&selected.value<=.06);assert.equal(other.value,0,'Daytime response is confined to the selected glazing');

const keys=['document','matchMedia','setInterval','clearInterval','performance'];
const saved=new Map(keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
let clock=12000,amount=1,cleared=0,cadence;
const docEvents=new Map(),motionEvents=new Map(),motion={matches:false,addEventListener(k,v){motionEvents.set(k,v);},removeEventListener(k){motionEvents.delete(k);}};
const dot=group=>({dataset:{harbourPulse:group},style:{opacity:''}}),dots=[dot('ifc'),dot('street')],glow={style:{opacity:''}};
try{
 const doc={hidden:false,querySelectorAll:()=>dots,addEventListener(k,v){docEvents.set(k,v);},removeEventListener(k){docEvents.delete(k);}};
 for(const[k,value]of Object.entries({document:doc,matchMedia:()=>motion,setInterval(fn,ms){cadence=ms;return 1;},clearInterval(){cleared++;},performance:{timeOrigin:Date.UTC(2026,0,1),now:()=>clock}}))Object.defineProperty(globalThis,k,{value,configurable:true,writable:true});
 const page=createPageAtmosphere({root:doc,night:()=>amount});assert.equal(cadence,250);
 assert.ok(Number(dots[0].style.opacity)<1);const before=dots.map(d=>d.style.opacity);clock+=2000;page.sync();assert.notDeepEqual(dots.map(d=>d.style.opacity),before,'Small accents follow the shared light phase');
 page.setProject({querySelector:()=>glow},'boc');assert.ok(Number(glow.style.opacity)>0);
 doc.hidden=true;const hidden=glow.style.opacity;clock+=3000;page.sync();assert.equal(glow.style.opacity,hidden,'Hidden pages do no decorative work');
 doc.hidden=false;motion.matches=true;page.sync();assert.equal(Number(dots[0].style.opacity),1,'Reduced motion keeps steady accents');
 page.setProject(null,null);assert.equal(glow.style.opacity,'');amount=0;page.sync();assert.equal(Number(dots[1].style.opacity),1);
 page.dispose();page.dispose();assert.equal(cleared,1);assert.equal(docEvents.size,0);assert.equal(motionEvents.size,0);assert.ok(dots.every(d=>d.style.opacity===''));
}finally{for(const[k,descriptor]of saved)if(descriptor)Object.defineProperty(globalThis,k,descriptor);else delete globalThis[k];}
console.log('Page atmosphere: shared phase, scoped project lights, stable day/mist transitions, bounded decorative updates, reduced motion and cleanup passed.');
