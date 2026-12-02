import {peakTramOperating} from './peak-tram-service.mjs';
import {nightAtmosphere} from './night-atmosphere.mjs';
import {sharedLightTime} from './night-light-breathing.mjs';
import {harmoniseWaterSky} from './atmosphere-palette.mjs';
import * as T from 'three/webgpu';
import { createCoastalLighting, DAYLIGHT } from './coastal-lighting.mjs';
import { loadHarbourWorld } from './prepared-world-loader.mjs';
import { CITY_LAYOUT as site } from './layout.mjs';
import { fitMapCamera,fitMapOnlyCamera } from './camera-framing.mjs';
import { homeView } from './camera-home.mjs';
import { createHarbourTime } from './harbour-time.mjs';
import { createRenderProfiler } from './render-profiler.mjs';
import { harbourTheme } from '../harbour-theme.mjs';
import { portfolioCameraPose, keepMobileMapVisible, fitScrollFrame, smoothScroll } from './portfolio-camera.mjs';
import { createAdaptiveRenderQuality, harbourRenderProfile } from './render-quality.mjs';
import { portHarbourMaterials } from './webgpu-materials.mjs';
import { createNodeEnvironment, mixedSky } from './webgpu-sky.mjs';
import { createNodeWaterReflection } from './webgpu-reflection.mjs';
import { createNodePostProcessing } from './webgpu-post.mjs';
import { isolateFramebufferTextures } from './webgpu-compat.mjs';
import { createBrowserRenderHost } from './render-host.mjs';
import { animationDelta, nextBackgroundFrame, createReflectionSchedule, createShadowSchedule, backgroundFrameBudget, backgroundFrameDue } from './frame-pacing.mjs';
import { warmScenePipelines } from './startup-work.mjs';
import { CompactLighting } from './compact-lighting.mjs';
import { createFrameResize, resizeWebGpuBuffer } from './frame-resize.mjs';
import { staticShadingMeshes } from './static-shading-cache.mjs';
import { createNodeSunShadow } from './webgpu-shadow.mjs';
import { createWebGpuFrameQueue } from './webgpu-frame-queue.mjs';
import { createMobileGlazing } from './mobile-glazing.mjs';
import { applyEmbeddedView } from './embedded-viewport.mjs';

export async function startWebGPU({ host = createBrowserRenderHost(), onFailure = () => {} } = {}) {
  const canvas = host.canvas;
  const params = new URLSearchParams(host.search);
  const mapOnly=params.get('mapOnly')==='1';
  const startupAt = performance.now();
  let stageAt = startupAt;
  const report = (name,started) => {
    if(params.has('profile'))host.diagnostic('startup-stage',{name,ms:Math.round(performance.now()-started),totalMs:Math.round(performance.now()-startupAt)});
  };
  const stage = name => {
    const now = performance.now();
    if (params.has('profile')) host.diagnostic('startup-stage', {name,ms:Math.round(now-stageAt),totalMs:Math.round(now-startupAt)});
    stageAt = now;
  };
  const capturing = params.has('capture');
  const temporalQA = import.meta.env.DEV && params.has('qaTemporal');
  isolateFramebufferTextures();
  const renderer = new T.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  if(import.meta.env.DEV&&params.get('qaLighting')==='compact')renderer.lighting=new CompactLighting();
  let cleanup = () => { renderer.onDeviceLost = () => {}; renderer.dispose(); renderer.backend.device?.destroy(); };
  let stopped = false;
  const stop = () => { stopped = true; cleanup(); };
  const disconnectDispose = host.onDispose(stop);
  import.meta.hot?.dispose(stop);
  const checkAlive = () => { if (stopped) { cleanup(); throw new DOMException('Renderer disposed', 'AbortError'); } };
  let validationDevice, validationOpen = false;
  const preparedWorld=(async()=>{
    const started=performance.now();
    const world=await loadHarbourWorld({procedural:import.meta.env.DEV&&params.get('qaWorld')==='procedural',
      diagnostic:(label,data)=>{if(params.has('profile'))host.diagnostic(label,data);},
    });
    report('world-load',started);checkAlive();
    return world;
  })().then(world=>({world}),error=>({error}));
  try {
    const adapterStarted=performance.now();
    await renderer.init();
    report('adapter',adapterStarted);stageAt=performance.now();
    checkAlive();
    if (!renderer.backend.isWebGPUBackend) throw new Error('A native WebGPU adapter is unavailable');
    const backend = 'webgpu';
    validationDevice = renderer.backend.device;
    if (validationDevice) { validationDevice.pushErrorScope('validation'); validationOpen = true; }
    const quality = createAdaptiveRenderQuality({
      viewport: () => ({width:host.width, height:host.height, dpr:host.dpr}),
      onChange: () => requestResize(),
    });
    const ratio = () => quality.pixelRatio();
    renderer.setPixelRatio(ratio()); renderer.setSize(host.width, host.height, false);
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.VSMShadowMap;
    renderer.toneMapping = T.NeutralToneMapping; renderer.toneMappingExposure = .98;
    renderer.setClearColor(0x000000);
    const scene = new T.Scene(); scene.background = new T.Color(0x000000);
    scene.fog = new T.Fog('#bedfe9', 70, 240);
    const environment = await createNodeEnvironment(renderer); scene.environment = environment.texture;
    stage('environment');
    checkAlive();
    const home = homeView(site.center);
    const camera = new T.OrthographicCamera(-10, 10, 8, -8, .1, 80);
    camera.coordinateSystem = renderer.coordinateSystem; camera.position.copy(home.position);
    const look = () => { camera.lookAt(home.target); camera.updateMatrixWorld(true); };
    look();
    const prepared=await preparedWorld;
    if(prepared.error)throw prepared.error;
    const world=prepared.world;
    checkAlive();
    const clippedWorld = new T.ClippingGroup(); clippedWorld.add(world.root); scene.add(clippedWorld);
    const lighting = createCoastalLighting(scene, world);
    const sunShadow = createNodeSunShadow(lighting);
    sunShadow.resize(harbourRenderProfile(host.width).shadowResolution);
    lighting.sun.shadow.autoUpdate = false; lighting.sun.shadow.needsUpdate = true;
    const timeLighting = createHarbourTime(scene, world, lighting);
    portHarbourMaterials(world.root, timeLighting.windowUniform, timeLighting.windowUniforms,timeLighting.occupancyUniform);
    const staticMeshes = staticShadingMeshes(world);
    const glazing = createMobileGlazing(world.root);
    let reflectionUpdated = false;
    const canCapture = () => !lighting.sun.shadow.needsUpdate;
    const mirror = createNodeWaterReflection(renderer, scene, camera, world, clippedWorld,
      {resolution:harbourRenderProfile(host.width).reflectionResolution, staticMeshes, canCapture});
    const post = createNodePostProcessing(renderer, scene, camera,
      {search:host.search, profile:harbourRenderProfile(host.width), staticMeshes,
        cacheOptions:{parent:clippedWorld, canCapture, canRefresh:()=>!reflectionUpdated}});
    let scrollTarget = 0, scrollAmount = 0, riseTarget=0, portfolioFrame, cameraDirty=false, reflectionDirty = true;
    let active = true, scrolling = false, motion = !capturing && !temporalQA && !host.reducedMotion;
    let time = 0, previousFrame, nextFrameAt = -Infinity, lastNight;
    const updateReflection = createReflectionSchedule();
    const updateShadows = createShadowSchedule();
    function pose() {
      const value = portfolioCameraPose(home, scrollAmount, host.width <= 650);
      camera.position.copy(value.position); camera.zoom = mapOnly?1:value.zoom; look();
      if(portfolioFrame)fitScrollFrame(camera,world.framingPoints,portfolioFrame,host.width,host.height + host.topInset,riseTarget*value.phase,value.zoomFactor);
      applyEmbeddedView(camera,host.width,host.height,host.topInset);
      cameraDirty=false;
    }
    function resize() {
      const profile = harbourRenderProfile(host.width);
      glazing.setWidth(host.width);
      sunShadow.resize(profile.shadowResolution);
      mirror.setResolution(profile.reflectionResolution);
      post.setQuality(profile);
      const bufferResized = resizeWebGpuBuffer(renderer, host.width, host.height, ratio());
      camera.position.copy(home.position); camera.zoom = 1; look();
      const fullHeight = host.height + host.topInset;
      if(mapOnly){fitMapOnlyCamera(camera,world.framingPoints,host.width,fullHeight);portfolioFrame=undefined;pose();reflectionDirty=true;return bufferResized;}
      const aspect = host.width / fullHeight, sideSpace = host.width > 650 ? .34 : 0;
      fitMapCamera(camera, world.framingPoints, aspect * (1 - sideSpace), 1.12);
      const halfHeight = (camera.top - camera.bottom) / 2, centerX = (camera.left + camera.right) / 2;
      camera.left = centerX - halfHeight * aspect * (1 + sideSpace);
      camera.right = centerX + halfHeight * aspect * (1 - sideSpace);
      const shift = halfHeight * (host.width <= 650 ? .55 : T.MathUtils.clamp((aspect - 1.1) * .30, 0, .20));
      camera.top += shift; camera.bottom += shift;
      if(host.width<=650)keepMobileMapVisible(camera,world.framingPoints,fullHeight,portfolioCameraPose(home,0,true).zoom);
      portfolioFrame={left:camera.left,right:camera.right,top:camera.top,bottom:camera.bottom};
      pose();
      reflectionDirty = true;
      return bufferResized;
    }
    const pendingResize=createFrameResize(resize);
    const requestResize=()=>{pendingResize.request();reflectionDirty=true;};
    let lastAltitude;
    function setTime(value,altitude,clock) {
      const occupancyChanged=timeLighting.setClock(clock??host.clock?.());
      world.peakTram.setOperating(peakTramOperating(clock??host.clock?.()??'12:00:00'));
      const t = T.MathUtils.clamp(value, 0, 1), haze = T.MathUtils.smoothstep(t, .35, .95),nightAir=nightAtmosphere(t);
      if(t===lastNight&&altitude===lastAltitude){
        if(occupancyChanged){post.invalidateLighting();mirror.invalidate();reflectionDirty=true;}
        return;
      } lastNight = t; lastAltitude = altitude;
      timeLighting.set(t,altitude);timeLighting.updateNight(sharedLightTime(),motion); host.setNight(t);
      mirror.setNight(t,altitude);mirror.setTime(time,motion);
      scene.fog.color.set('#bedfe9').lerp(new T.Color(nightAir.fogColour), t);
      scene.fog.near=nightAir.near;scene.fog.far=nightAir.far;
      renderer.toneMappingExposure = T.MathUtils.lerp(.98, .72, t);
      environment.update(t,altitude); scene.environmentIntensity = T.MathUtils.lerp(DAYLIGHT.environment, .38, t);
      post.setTime(t); post.setBackground(harbourTheme(t,altitude)['--background']);
      mirror.updateSky(harmoniseWaterSky({...mixedSky(t),sunDirection:lighting.sun.position.toArray()},t,altitude)); lighting.sun.shadow.needsUpdate = true; reflectionDirty = true;
    }
    resize(); world.animate(0); lighting.update(); setTime(host.night(),host.solarAltitude?.(),host.clock?.());
    stage('materials-and-lights');
    // Warm the actual HDR/clipped targets, with bounded asynchronous driver work.
    // Avoid both a giant first-submit compilation spike and unused canvas variants.
    await warmScenePipelines(renderer,async()=>{
      await mirror.compile();checkAlive();await post.compileScene();checkAlive();await post.compileEffects();checkAlive();
    },{concurrency:host.width > 650 ? 4 : 2});
    stage('pipeline-warmup');
    // compileAsync can consume the shadow update while only preparing draws.
    // Populate the real atlas before either visible camera samples it.
    lighting.sun.shadow.needsUpdate = true;
    mirror.update();
    stage('first-reflection');
    checkAlive();
    // Compile the post-processing node graph and validate its first submitted frame.
    post.render();
    stage('first-main-and-effects');
    if (renderer.backend.device) await renderer.backend.device.queue.onSubmittedWorkDone();
    stage('gpu-ready');
    checkAlive();
    if (validationOpen) {
      const error = await validationDevice.popErrorScope(); validationOpen = false;
      if (error) throw new Error(`WebGPU validation: ${error.message}`);
    }
    // The page can finish layout or resize while shaders initialize off-thread.
    // Refit from the latest host dimensions before declaring the scene ready;
    // otherwise the old drawing buffer gets stretched into the new viewport.
    if (resize()) {
      // setDrawingBufferSize clears the canvas. If the viewport changed while
      // compiling, paint the full-quality frame before reporting readiness.
      mirror.update(); post.render();
      if (renderer.backend.device) await renderer.backend.device.queue.onSubmittedWorkDone();
      checkAlive();
    }
    const onMotion = () => { post.invalidateLighting(); mirror.invalidate(); motion = !capturing && !temporalQA && !host.reducedMotion; if (!motion) { scrollTarget = scrollAmount = riseTarget = 0; pose(); } reflectionDirty = true; };
    const disconnectMotion = host.onMotion(onMotion), disconnectResize = host.onResize(requestResize);
    const disconnect = host.connect({
      setTime,
      setProject(group) { timeLighting.setProject(group,sharedLightTime());post.invalidateLighting();mirror.invalidate();reflectionDirty=true; },
      setActive(value) { active = value; if (value) reflectionDirty = true; },
      setScrolling(value) { scrolling = value; },
      setScroll(value,rise=0) { scrollTarget = motion ? value : 0; riseTarget=motion?rise:0; cameraDirty=true; reflectionDirty=true; },
    });
    const profiler = params.has('profile') ? createRenderProfiler(renderer, data => host.diagnostic('render-profile', data)) : null;
    let disposed = false;
    cleanup = () => {
      if (disposed) return; disposed = true;
      renderer.setAnimationLoop(null); frameQueue.dispose(); disconnectResize(); disconnectMotion();
      validationDevice?.removeEventListener('uncapturederror', onGPUError);
      disconnectDispose();
      disconnect();
      post.dispose(); mirror.dispose(); sunShadow.dispose(); environment.dispose(); renderer.dispose();
      renderer.backend.device?.destroy();
    };
    let failed = false;
    function fail(error) { if (failed || disposed) return; failed = true; cleanup(); onFailure(error); }
    function onGPUError(event) { event.preventDefault(); fail(new Error(`WebGPU rendering failed: ${event.error.message}`)); }
    validationDevice?.addEventListener('uncapturederror', onGPUError);
    renderer.onDeviceLost = info => fail(new Error(`WebGPU device lost: ${info.message}`));
    const frameQueue = createWebGpuFrameQueue(renderer.backend.device.queue, {
      capacity:host.thread === 'worker' ? 2 : 1, onError:fail,
      onComplete(frame) {
        quality.observe(frame.frameMs, frame.submissionMs, frame.completed-frame.started);
        profiler?.end(frame.timestamp,{cpuMs:frame.submissionMs,completeMs:frame.completed-frame.started,...frame.stats});
      },
    });
    let framePending = false, qaFrame = 0;
    renderer.setAnimationLoop(async timestamp => {
      if (framePending || frameQueue.full) return;
      if (failed || host.hidden || (!active && !reflectionDirty && Math.abs(scrollAmount-scrollTarget)<=.0001)) { previousFrame = undefined; return; }
      if (!motion && !reflectionDirty && !temporalQA) { previousFrame = undefined; return; }
      if (temporalQA && qaFrame >= 16) return;
      if (!backgroundFrameDue(performance.now(),nextFrameAt)) return;
      const started = performance.now(), frameMs = previousFrame === undefined ? 0 : timestamp - previousFrame;
      const delta = animationDelta(previousFrame, timestamp); previousFrame = timestamp;
      try {
        framePending = true;
        pendingResize.flush();
        profiler?.begin(timestamp); if (motion) time += delta;
        const moving = Math.abs(scrollAmount - scrollTarget) > .0001;
        if (moving) {
          scrollAmount = smoothScroll(scrollAmount, scrollTarget, frameMs || 1000 / 60);
        }
        if(moving||cameraDirty){
          pose(); reflectionDirty = true;
        }
        world.animate(time);mirror.setTime(time,motion); timeLighting.updateSun(time,motion); timeLighting.updateNight(sharedLightTime(),motion); lighting.update(); look(); profiler?.mark('animation');
        // Schedule the shared sun atlas before either camera consumes it.
        if (updateShadows(timestamp,motion)) lighting.sun.shadow.needsUpdate = true;
        // Match WebGL's live reflection cadence; camera and lighting changes
        // still refresh immediately. City animation advances on every frame.
        const updateMirror = temporalQA ? qaFrame % 2 === 0 :
          updateReflection(host.width, reflectionDirty, timestamp, motion);
        reflectionUpdated = updateMirror;
        if (updateMirror) {
          mirror.update(); reflectionDirty = false;
        }
        profiler?.mark('reflection');
        post.render(); profiler?.mark('mainAndEffects');
        const submissionMs = performance.now() - started;
        const submittedAt = performance.now();
        frameQueue.submit({started,timestamp,frameMs,submissionMs,stats:profiler?.snapshot()});
        // Reserve additional compositor headroom during phone scrolling.
        const budget = backgroundFrameBudget(host.width, scrolling);
        nextFrameAt = nextBackgroundFrame(nextFrameAt, started, submittedAt, budget.fps, budget.duty);
        if (temporalQA) host.diagnostic('temporal-qa', { frame: qaFrame++, mirror: updateMirror, ...await post.temporalSample() });
      } catch (error) { fail(error); }
      finally { framePending = false; }
    });
    host.ready(backend);
    return { renderer, dispose: cleanup, backend };
  } catch (error) {
    const cancelled = stopped;
    stopped = true;
    if (validationOpen) await validationDevice.popErrorScope().catch(() => {});
    cleanup(); disconnectDispose();
    if (cancelled) throw new DOMException('Renderer disposed', 'AbortError');
    throw error;
  }
}
