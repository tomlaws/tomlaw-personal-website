import "./map.css";
import { renderTime } from './render-time.mjs';
import { setHarbourBackdrop } from './backdrop.mjs';
import { startWorkerRenderer } from './worker-controller.mjs';
import {createMapTimeSlider} from './map-time-slider.mjs';

const initialTime=renderTime();
setHarbourBackdrop(initialTime.night,undefined,initialTime.altitude);
createMapTimeSlider();
function showError(error) {
  console.error("Harbour initialization failed", error);
  const loading = document.getElementById("loading");
  loading.hidden = false;
  loading.className = "error";
  loading.querySelector("p").textContent =
    "The harbour could not load. Please reload or try a browser with WebGL enabled.";
}

// Use WebGL by default; WebGPU remains available for explicit testing.
const requested = new URLSearchParams(location.search).get('renderer')??'webgl';
function freshCanvas() {
  const previous = document.getElementById('world');
  const canvas = previous.cloneNode(false); previous.replaceWith(canvas);
  canvas.removeAttribute('data-renderer');
  return canvas;
}
let fallbackStarted = false;
let currentRenderer;
import.meta.hot?.dispose(() => currentRenderer?.dispose());
async function startLegacy(reason) {
  if (fallbackStarted) return;
  fallbackStarted = true;
  if (reason) console.warn('Worker renderer unavailable; using main-thread WebGL.', reason);
  freshCanvas();
  const mainFixture = import.meta.env.DEV && new URLSearchParams(location.search).get('qaThread') === 'main';
  // The scene is also expensive to initialize on desktop. Keep parsing,
  // shader setup and rendering off the page's UI thread wherever supported.
  if (!reason && !mainFixture &&
      typeof Worker !== 'undefined' && 'transferControlToOffscreen' in HTMLCanvasElement.prototype) {
    try {
      currentRenderer = await startWorkerRenderer({backend:'webgl', onFailure: error => startMainWebGL(error).catch(showError)});
      return;
    } catch (error) { console.warn('Offscreen WebGL unavailable; using the main thread.', error); freshCanvas(); }
  }
  await startMainWebGL();
}
let legacyMainStarted = false;
async function startMainWebGL(reason) {
  if (legacyMainStarted) return;
  legacyMainStarted = true;
  if (reason) { console.warn('Offscreen WebGL interrupted; using the main thread.', reason); freshCanvas(); }
  const { startWebGL } = await import('./runtime.js');
  currentRenderer = await startWebGL({onFailure:showError});
}

let mainStarted = false;
async function startNativeOnMain(reason) {
  if (mainStarted) return; mainStarted = true;
  if (reason) { console.warn('Render worker unavailable; trying main-thread WebGPU.', reason); freshCanvas(); }
  const { startWebGPU } = await import('./runtime-webgpu.js');
  try { currentRenderer = await startWebGPU({onFailure:error=>startLegacy(error).catch(showError)}); }
  catch (error) { if (error.name !== 'AbortError') await startLegacy(error); }
}

try {
  if (requested === 'webgl' || !navigator.gpu) {
    await startLegacy();
  } else {
    const mainFixture = import.meta.env.DEV && new URLSearchParams(location.search).get('qaThread') === 'main';
    if (!mainFixture && typeof Worker !== 'undefined' && 'transferControlToOffscreen' in HTMLCanvasElement.prototype) {
      try { currentRenderer = await startWorkerRenderer({onFailure:error=>startNativeOnMain(error).catch(showError)}); }
      catch (error) { await startNativeOnMain(error); }
    } else await startNativeOnMain();
  }
} catch (error) { showError(error); }
