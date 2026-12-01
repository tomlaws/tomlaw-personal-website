import assert from 'node:assert/strict';
import {OrthographicCamera,Vector3} from 'three';
import {isMapOnly,mapTimeDate} from '../src/harbour/map-mode.mjs';
import {renderTime} from '../src/harbour/render-time.mjs';
import {fitMapOnlyCamera} from '../src/harbour/camera-framing.mjs';
import {homeView} from '../src/harbour/camera-home.mjs';

const now=new Date('2026-12-01T04:30:00Z');
assert.equal(isMapOnly('?mapOnly=1'),true);assert.equal(isMapOnly('?mapOnly=0'),false);
assert.equal(mapTimeDate('?time=21',now),now,'Normal portfolio keeps its live clock');
for(const invalid of ['','24','24:00','-1','12:60','noon','12:00:00'])
  assert.equal(mapTimeDate(`?mapOnly=1&time=${invalid}`,now),now,'Invalid time safely uses live lighting');
for(const hour of [0,12,15,18,21,23]){
  const selected=mapTimeDate(`?mapOnly=1&time=${hour}`,now);
  assert.equal(renderTime(`?mapOnly=1&time=${hour}`,now).clock,`${String(hour).padStart(2,'0')}:00:00`);
  assert.equal(selected.toISOString(),new Date(Date.UTC(2026,11,1,hour-8)).toISOString());
}
assert.equal(renderTime('?mapOnly=1&time=7%3A05',now).clock,'07:05:00');
assert.equal(renderTime('?mapOnly=1&time=21',now).night,1);
assert.equal(renderTime('?mapOnly=1&time=12',now).night,0);
assert.equal(mapTimeDate('?mapOnly=1&time=0',new Date('2026-12-01T20:00:00Z')).toISOString(),'2026-12-01T16:00:00.000Z','Hong Kong date rollover is independent of browser timezone');

const points=[];for(const x of [-16,12])for(const y of [-2,16])for(const z of [-12,16])points.push(new Vector3(x,y,z));
const home=homeView([-2,2]);
for(const[width,height]of[[390,844],[844,390],[1440,1000],[1920,1080]]){
  const camera=new OrthographicCamera(-10,10,8,-8,.1,100);camera.position.copy(home.position);camera.lookAt(home.target);
  fitMapOnlyCamera(camera,points,width,height);
  for(const point of points){const p=point.clone().project(camera),x=(p.x+1)*width/2,y=(1-p.y)*height/2;
    assert.ok(x>=0&&x<=width&&y>=0&&y<=height-Math.min(112,height*.24),'Whole map fits above the time slider');}
}
console.log('Map-only: scoped query time, Hong Kong dates, safe invalid inputs and full-map framing above the slider passed.');
