import {peakTramBoundaryDelay} from './peak-tram-service.mjs';
import {renderTime} from './render-time.mjs';
import {setHarbourBackdrop} from './backdrop.mjs';
import {isMapOnly} from './map-mode.mjs';

// Standalone renderer clock. All renderer controls stay in this document.
export function connectRenderClock({setTime},{search=globalThis.location?.search??''}={}) {
  const manual=isMapOnly(search),current=globalThis.location?.search??'';
  let selectedSearch=manual&&isMapOnly(current)?current:search;
  let boundary;
  const sync=()=>{if(document.hidden)return;const now=renderTime(selectedSearch);setHarbourBackdrop(now.night,undefined,now.altitude);setTime(now.night,now.altitude,now.clock);
    clearTimeout(boundary);boundary=setTimeout(sync,peakTramBoundaryDelay(now.iso)+25);
    if(manual&&document.documentElement.dataset)document.documentElement.dataset.mapTime=now.clock;};
  const select=event=>{if(typeof event.detail?.search==='string'&&isMapOnly(event.detail.search)){selectedSearch=event.detail.search;sync();}};
  if(manual)addEventListener('map-time-change',select);
  document.addEventListener('visibilitychange',sync);
  sync();const timer=setInterval(sync,30_000);
  function disconnect(){clearInterval(timer);clearTimeout(boundary);removeEventListener('pagehide',disconnect);document.removeEventListener('visibilitychange',sync);if(manual)removeEventListener('map-time-change',select);}
  addEventListener('pagehide',disconnect,{once:true});
  return disconnect;
}
