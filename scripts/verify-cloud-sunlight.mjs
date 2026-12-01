import assert from 'node:assert/strict';
import {cloudSunFactor} from '../src/harbour/cloud-sunlight.mjs';
import {solarColour} from '../src/harbour/solar-colour.mjs';
import {renderTime} from '../src/harbour/render-time.mjs';
import {Color} from 'three';

assert.equal(cloudSunFactor(0),1);
assert.equal(cloudSunFactor(.5),1);
assert.ok(Math.abs(cloudSunFactor(4.5)-.45)<1e-10,'The first cloud is apparent within five animation seconds');
assert.ok(Math.abs(cloudSunFactor(6)-.45)<1e-10);
assert.equal(cloudSunFactor(12),1,'Return fully to the original sunlight');
assert.equal(cloudSunFactor(20),1,'Leave a clear spell between clouds');
for(const t of [-1,NaN,Infinity])assert.equal(cloudSunFactor(t),1);
let previous=1,low=1;
for(let frame=0;frame<30*3600;frame++){
  const t=frame/30,value=cloudSunFactor(t);
  assert.ok(value>=.40&&value<=1,'Clouds block up to 60% of direct sun, while steady fill stays separate');
  assert.ok(Math.abs(value-previous)<.009,'No jumps or flicker, including cycle boundaries');
  assert.equal(cloudSunFactor(t,1),1,'Night lighting is unchanged');
  assert.equal(cloudSunFactor(t,0,false),1,'Reduced motion keeps steady original sunlight');
  previous=value;low=Math.min(low,value);
}
assert.ok(low<.45);
assert.ok(cloudSunFactor(4.5,.5)>cloudSunFactor(4.5,0),'Fade the cloud effect toward dusk');
assert.notEqual(cloudSunFactor(4.5),cloudSunFactor(28.5),'Successive clouds have different timing/depth');
console.log('Cloud sunlight: continuous 52–60% direct-sun envelopes, first dip within five seconds, full recovery, clear spells, irregular cycles, steady night and reduced motion passed.');

const noon=renderTime('?mapOnly=1&time=12',new Date('2026-12-01T04:00:00Z'));
const afternoon=renderTime('?mapOnly=1&time=16',new Date('2026-12-01T04:00:00Z'));
assert.equal(noon.night,afternoon.night,'Both times are fully daylight');
const warmNoon=solarColour(noon.night,noon.altitude),warmAfternoon=solarColour(afternoon.night,afternoon.altitude);
assert.ok(warmNoon.r>warmNoon.g&&warmNoon.g>warmNoon.b,'Noon key is pale yellow');
assert.ok(warmAfternoon.b<warmNoon.b&&warmAfternoon.g<warmNoon.g,'Low sun turns more golden even before dusk');
assert.ok(solarColour(1,10).getHex()===new Color('#a5b9ed').getHex(),'Original night key stays unchanged');
assert.ok(solarColour(0,NaN).equals(solarColour(0,50)),'Invalid solar data safely defaults to noon');
for(let a=-8;a<70;a+=.1){
  const current=solarColour(0,a),next=solarColour(0,a+.1);
  assert.ok(Math.abs(current.g-next.g)<.004&&Math.abs(current.b-next.b)<.004,'Solar colour has no abrupt hour boundary');
}
console.log('Solar colour: yellow noon, gold low sun before dusk, smooth transitions and preserved moonlight passed.');
