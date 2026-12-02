import { renderTime } from './render-time.mjs';
import { connectRenderClock } from './render-clock.mjs';
import { embeddedTopInset } from './embedded-viewport.mjs';
import { createViewportChange } from './frame-resize.mjs';

// Keep browser/DOM work out of the rendering core, which also runs off-thread.
export function createBrowserRenderHost({canvas=document.getElementById('world'),search=location.search,
  viewport=()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio}),
  connect=connectRenderClock,onReady=()=>{},signal,onDiagnostic}={}) {
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  return {
    thread:'main',
    canvas,search,
    get width() { return viewport().width; }, get height() { return viewport().height; },
    get topInset() { return embeddedTopInset(search, viewport().width); },
    get dpr() { return viewport().dpr; }, get hidden() { return document.hidden||Boolean(signal?.aborted); },
    get reducedMotion() { return preference.matches; },
    night: () => renderTime(search).night,
    solarAltitude: () => renderTime(search).altitude,
    clock: () => renderTime(search).clock,
    setNight(value) { document.body.classList.toggle('night', value > .55); },
    ready(backend) {
      document.documentElement.dataset.renderer = backend;
      document.documentElement.dataset.renderThread = 'main';
      this.canvas.dataset.renderer = backend;
      const loading = document.getElementById('loading');
      if(loading){loading.classList.add('ready');loading.hidden=true;}
      console.info(`[harbour-renderer] ${backend}`);
      onDiagnostic?.('render-surface',{backend,thread:'main',drawingBuffer:[canvas.width,canvas.height]});
      onReady(backend);
    },
    diagnostic(label, data) { console.info(`[${label}]`, JSON.stringify(data));onDiagnostic?.(label,data); },
    onResize(callback) {
      const changed = createViewportChange(viewport, callback);
      addEventListener('resize', changed); return () => removeEventListener('resize', changed);
    },
    onMotion(callback) { preference.addEventListener('change', callback); return () => preference.removeEventListener('change', callback); },
    onDispose(callback) {
      if(signal?.aborted){callback();return ()=>{};}
      addEventListener('pagehide',callback,{once:true});signal?.addEventListener('abort',callback,{once:true});
      return ()=>{removeEventListener('pagehide',callback);signal?.removeEventListener('abort',callback);};
    },
    connect:controls=>connect(controls,{search}),
  };
}

export function createWorkerRenderHost(canvas, state, send) {
  const resize = new Set(), motion = new Set(), dispose = new Set();
  let controls;
  return {
    thread:'worker',
    canvas, search: state.search,
    get width() { return state.width; }, get height() { return state.height; },
    get topInset() { return embeddedTopInset(state.search, state.width); },
    get dpr() { return state.dpr; }, get hidden() { return state.hidden; },
    get reducedMotion() { return state.reducedMotion; },
    night: () => state.night,
    solarAltitude: () => state.altitude,
    clock: () => state.clock,
    setNight() {},
    ready(backend) { send({type:'ready', backend,drawingBuffer:[canvas.width,canvas.height]}); },
    diagnostic(label, data) { send({type:'diagnostic', label, data}); },
    onResize(callback) { resize.add(callback); return () => resize.delete(callback); },
    onMotion(callback) { motion.add(callback); return () => motion.delete(callback); },
    onDispose(callback) { dispose.add(callback); return () => dispose.delete(callback); },
    connect(value) { controls = value; return () => { controls = undefined; }; },
    receive(message) {
      if (message.type === 'resize') {
        const next = message.viewport;
        if (next.width !== state.width || next.height !== state.height || next.dpr !== state.dpr) {
          Object.assign(state, next); for (const callback of resize) callback();
        }
      }
      if (message.type === 'visibility') state.hidden = message.hidden;
      if (message.type === 'motion') { state.reducedMotion = message.reducedMotion; for (const callback of motion) callback(); }
      if (message.type === 'time') { state.night = message.night; state.altitude = message.altitude; state.clock=message.clock; controls?.setTime(message.night,message.altitude,message.clock); }
      if (message.type === 'project') controls?.setProject?.(message.group);
      if (message.type === 'active') controls?.setActive(message.active);
      if (message.type === 'scrolling') controls?.setScrolling?.(message.scrolling);
      if (message.type === 'scroll') controls?.setScroll(message.progress,message.rise);
      if (message.type === 'dispose') for (const callback of [...dispose]) callback();
    },
  };
}
