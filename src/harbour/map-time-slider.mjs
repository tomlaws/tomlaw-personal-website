import {isMapOnly} from './map-mode.mjs';
import {renderTime} from './render-time.mjs';

export function createMapTimeSlider(){
  if(!isMapOnly(location.search))return ()=>{};
  const panel=document.createElement('div');panel.className='map-time-controls';
  const label=document.createElement('label');label.htmlFor='map-time';
  const output=document.createElement('output');output.htmlFor='map-time';label.append(output);
  const slider=document.createElement('input');
  Object.assign(slider,{type:'range',id:'map-time',min:'0',max:'1439',step:'1'});
  slider.setAttribute('aria-label','Time in Hong Kong');panel.append(label,slider);document.body.append(panel);
  let selected=0,adjusted=false,sendTimer,urlTimer,lastSent=-Infinity,lastUrl=-Infinity;
  const formatted=()=>`${String(Math.floor(selected/60)).padStart(2,'0')}:${String(selected%60).padStart(2,'0')}`;
  function draw(){output.textContent=`${formatted()} HKT`;slider.setAttribute('aria-valuetext',`${formatted()} Hong Kong time`);}
  function sync(){const[hour,minute]=renderTime().clock.split(':').map(Number);selected=hour*60+minute;slider.value=String(selected);draw();}
  function selectedUrl(){const url=new URL(location.href);url.searchParams.set('time',formatted());return url;}
  function send(){
    clearTimeout(sendTimer);sendTimer=undefined;lastSent=performance.now();
    dispatchEvent(new CustomEvent('map-time-change',{detail:{search:selectedUrl().search}}));
  }
  function input(){
    adjusted=true;selected=Number(slider.value);draw();
    if(performance.now()-lastSent>=120)send();
    else if(sendTimer===undefined)sendTimer=setTimeout(send,120-(performance.now()-lastSent));
  }
  function change(){
    adjusted=true;selected=Number(slider.value);draw();send();clearTimeout(urlTimer);
    // Bound Safari history mutations separately from live rendering updates.
    urlTimer=setTimeout(()=>{history.replaceState(history.state,'',selectedUrl());lastUrl=performance.now();send();},Math.max(0,600-(performance.now()-lastUrl)));
  }
  const syncIfLive=()=>{if(!adjusted&&!new URLSearchParams(location.search).has('time'))sync();};
  sync();const timer=setInterval(syncIfLive,30_000);
  slider.addEventListener('input',input);slider.addEventListener('change',change);
  function dispose(){clearInterval(timer);clearTimeout(sendTimer);clearTimeout(urlTimer);panel.remove();removeEventListener('pagehide',dispose);}
  addEventListener('pagehide',dispose,{once:true});
  import.meta.hot?.dispose(dispose);
  return dispose;
}
