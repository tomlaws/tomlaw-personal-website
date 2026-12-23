import { FIRE_COLOUR_THRESHOLD, MATCH_INTRO_MS, MATCH_ROUNDS, TURN_SECONDS } from './match.js';
import { createScoreOdometer } from './score-odometer.js';
import { createTurnCue } from './turn-cue.js';
import { createInkCountdown } from './ink-countdown.js';
import { clipAimPaths } from './aim-path.js';
import { createHudMotion } from './hud-motion.js';
import { flySpark } from './spark-flight.js';

// Exact count of valid 24-bit hex colours; verified against the rules below.
export const VALID_COLOUR_COUNT = 15_541_658;

function isNearWhiteRGB(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  return max >= 230 && (max - min) * 25 < max * 3;
}

function isTooDarkRGB(r, g, b) {
  return Math.max(r, g, b) < 90 || (r - 48) ** 2 + (g - 48) ** 2 + (b - 48) ** 2 < 4900;
}

export function isValidColourRGB(r, g, b) {
  return !isNearWhiteRGB(r, g, b) && !isTooDarkRGB(r, g, b);
}

export function isNearWhiteColour(value) {
  if (!/^#[0-9a-f]{6}$/i.test(value)) return false;
  return isNearWhiteRGB(...[1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16)));
}

export function usesDarkInk(value) {
  const channels = [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16) / 255)
    .map(channel => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4);
  return .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2] > .179;
}

export function shiftHandSelection(selected, steps, count) {
  return Math.max(0, Math.min(count - 1, selected + steps));
}

export function formatScoreChange(count) {
  return count >= 0 ? `+${count}` : `${count}`;
}

export function updateCelebrationHud(root, finished) {
  root.querySelector('#shot-feedback').hidden = finished;
  if (!finished) return;
  root.querySelector('#aim-guide').setAttribute('hidden', '');
  root.querySelector('#reward-ember').hidden = true;
  root.querySelectorAll('.spark-flight').forEach(spark => spark.remove());
}

// Both cues use the same bevel and burst, with one tile per letter or word.
function cueTitle(label) {
  const tiles = label.includes(' ') ? label.split(' ') : [...label];
  const burst = `<svg class="cue-burst" viewBox="0 0 64 100" fill="currentColor">
    <rect x="16" y="10" width="14" height="14" rx="4" transform="rotate(-22 23 17)" />
    <rect x="42" y="81" width="9" height="9" rx="2.5" transform="rotate(24 46 85)" />
    <path d="M54 39 38 29M48 53 14 50M50 65 28 74" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>
  </svg>`;
  return `<span class="screen-reader-only">${label}</span>
    <div class="cue-title" aria-hidden="true">
      ${burst}${tiles.map(tile => `<span class="cue-tile">${tile}</span>`).join('')}${burst}
    </div>`;
}

// The three faces follow the same ink as the player's cubes in the arena.
const cubeOutline = 'M20 2Q24 0 28 2L44 11Q47 13 47 17V35Q47 39 44 41L28 50Q24 52 20 50L4 41Q1 39 1 35V17Q1 13 4 11Z';
const inkCube = `<svg class="ink-cube" aria-hidden="true" viewBox="0 0 48 52">
  <path fill="currentColor" d="${cubeOutline}"/>
  <path fill="#fff" opacity=".26" d="M20 2Q24 0 28 2L44 11Q47 13 44 15L28 24Q24 26 20 24L4 15Q1 13 4 11Z"/>
  <path fill="#121621" opacity=".22" d="M25 29Q25 26 28 25L44 16Q47 14 47 17V35Q47 39 44 41L28 50Q25 51 25 48Z"/>
  <path fill="#17171f" opacity=".06" d="M23 29Q23 26 20 25L4 16Q1 14 1 17V35Q1 39 4 41L20 50Q23 51 23 48Z"/>
</svg>`;

function inkCountdown(side) {
  return `<svg class="ink-countdown" id="${side}-countdown" viewBox="0 0 48 48" hidden>
    <circle cx="24" cy="24" r="21" fill="none" stroke="#cbbfb1" stroke-width="5.6"/>
    <circle cx="24" cy="24" r="21" fill="none" stroke="#e4dccf" stroke-width="4.5"/>
    <g class="dial-ink">
      <circle class="dial-arc" cx="24" cy="24" r="21" fill="none" stroke="currentColor" stroke-width="4.7"
        stroke-linecap="round" transform="rotate(-90 24 24)" pathLength="100" stroke-dasharray="100"/>
      <g class="dial-bead">
        <circle cx="24" cy="3" r="3.7" fill="currentColor" stroke="#b9ad9f" stroke-width=".6"/>
        <circle cx="24" cy="3" r="1.65" fill="#fffdf5"/>
      </g>
    </g>
  </svg>`;
}

function playerCard(side, name) {
  const opponent = side === 'computer';
  return `<div class="player-card${opponent ? ' opponent' : ''}" id="${side}-card">
    <div class="player-row">
      <span class="player-emblem" aria-hidden="true">
        ${inkCountdown(side)}
        ${inkCube}
      </span>
      <span class="player-name">${name}<small id="${side}-hex"></small></span>
      <strong id="${side}-score">0</strong>
    </div>
    <div class="fire-progress" id="${side}-fire-progress" role="progressbar"
      aria-label="${opponent ? 'Computer' : 'Your'} progress to a fire cube"
      aria-valuemin="0" aria-valuemax="${FIRE_COLOUR_THRESHOLD}" aria-valuenow="0">
      <svg class="fire-progress-icon" aria-hidden="true" viewBox="0 0 16 16"><path d="M8 .8C8.9 4.8 11.2 7.1 15.2 8c-4 .9-6.3 3.2-7.2 7.2C7.1 11.2 4.8 8.9.8 8 4.8 7.1 7.1 4.8 8 .8Z"/></svg>
      <div class="fire-progress-pips" id="${side}-fire-pips" aria-hidden="true">${'<i></i>'.repeat(FIRE_COLOUR_THRESHOLD)}</div>
    </div>
    <span class="screen-reader-only" id="${side}-time" role="timer"></span>
  </div>`;
}

const wordmark = `<div class="wordmark">Ink<span>Clash</span></div>`;
const trophy = `<svg class="trophy" viewBox="0 0 180 122" fill="none" aria-hidden="true">
  <ellipse cx="90" cy="113" rx="44" ry="5" fill="#362e2220"/>
  <g stroke="currentColor" stroke-width="9" stroke-linejoin="round">
    <path d="M62 27H33C33 55 48 63 69 63M118 27H147C147 55 132 63 111 63"/>
    <path d="M90 73V99" stroke-width="14"/>
  </g>
  <path fill="currentColor" d="M53 14H127L123 48Q120 78 90 83Q60 78 57 48Z"/>
  <path fill="#000" opacity=".15" d="M112 14H127L123 48Q120 78 90 83Q109 72 110 44Z"/>
  <path stroke="#fff" opacity=".5" d="M65 28L67 44" stroke-linecap="round" stroke-width="5"/>
  <rect x="47" y="9" width="86" height="15" rx="7" fill="currentColor"/>
  <rect x="47" y="9" width="86" height="11" rx="6" fill="#fff" opacity=".25"/>
  <path fill="var(--result-ink)" d="M90 30L96 41 108 43 99 52 101 64 90 58 79 64 81 52 72 43 84 41Z" stroke="var(--result-ink)" stroke-linejoin="round" stroke-width="2"/>
  <path d="M76 90H104L118 106H62Z" fill="currentColor"/>
  <rect x="57" y="100" width="66" height="14" rx="6" fill="#282931"/>
  <rect x="57" y="100" width="66" height="9" rx="5" fill="#44464e"/>
  <path stroke="currentColor" d="M12 45L20 49M21 79L31 75M168 45L160 49M159 79L149 75" stroke-width="5" stroke-linecap="round"/>
  <path fill="#ed9831" d="M17 14Q26 14 26 4Q26 14 35 14Q26 14 26 24Q26 14 17 14M140 84Q151 84 151 72Q151 84 162 84Q151 84 151 96Q151 84 140 84"/>
</svg>`;

function resultScore(side, name) {
  return `<div class="result-score ${side}">
    <span class="result-player">${inkCube}${name}</span>
    <strong id="result-${side}-score"></strong>
    <small>CUBES</small>
  </div>`;
}

export function createGameUI({ onStart, onRestart, onSelectCube = () => {},
  onHandDragStart = () => true, onHandDragMove = () => {}, onHandDragEnd = () => {} }) {
  const root = document.createElement('div');
  root.className = 'game-ui';
  root.innerHTML = `
    <section class="match-bar" id="match-bar" hidden aria-label="Arena ownership">
      ${playerCard('human', 'You')}
      <div class="turn-status"><small class="round-label">Round</small><strong id="round-number">1</strong></div>
      ${playerCard('computer', 'Computer')}
    </section>
    <div class="turn-cue" id="match-start" role="status" style="--turn-cue-duration:${MATCH_INTRO_MS}ms" hidden>${cueTitle('START')}</div>
    <div class="turn-cue" id="turn-cue" role="status" aria-live="polite" hidden>${cueTitle('YOUR TURN')}</div>
    <div class="shot-feedback" id="shot-feedback" aria-live="polite">
      <div class="gain" id="gain"></div>
      <div class="shot-bonuses">
        <span class="burst-bonus" id="burst-bonus" hidden>
          <svg class="burst-accent burst-accent-left" viewBox="0 0 24 32" fill="none" aria-hidden="true"><path d="M17 6 11 2M14 15H3M17 24 11 28" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>
          <span class="burst-emblem" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M8 .8C8.9 4.8 11.2 7.1 15.2 8c-4 .9-6.3 3.2-7.2 7.2C7.1 11.2 4.8 8.9.8 8 4.8 7.1 7.1 4.8 8 .8Z"/></svg></span>
          <span class="burst-title"><span class="burst-word"></span> <span class="burst-word-extra" hidden></span></span>
          <svg class="burst-accent burst-accent-right" viewBox="0 0 24 32" fill="none" aria-hidden="true"><path d="M17 6 11 2M14 15H3M17 24 11 28" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>
        </span>
      </div>
      <span class="fire-unlocked" id="fire-unlocked-bonus" hidden>
        <svg class="ignite-rays ignite-rays-left" viewBox="0 0 24 32" fill="none" aria-hidden="true"><path d="M17 6 11 2M14 15H3M17 24 11 28" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/></svg>
        <span class="ignite-emblem" aria-hidden="true"><svg class="ignite-flame" viewBox="3 0 18 22"><path class="ignite-flame-body" d="M12 1.5c.9 4.2 6.8 5.8 6.8 11.3 0 4.4-2.9 7.5-6.8 7.5s-6.8-3.1-6.8-7.3c0-2.9 1.3-4.7 3.4-6.9-.1 2.4 1 3.3 1.9 2.3 1.4-1.5.9-4.5 1.5-6.9Z"/><path class="ignite-flame-core" d="M12.2 10.5c.4 1.9 2.6 2.8 2.6 5.1 0 1.8-1.2 3.1-2.9 3.1s-2.9-1.3-2.9-3.1c0-1.6.8-2.5 1.9-3.5 0 1.1.5 1.5.9 1 .5-.5.3-1.5.4-2.6Z"/></svg></span>
        <span class="ignite-tile">CUBE</span> <span class="ignite-tile ignite-tile-strong">IGNITED!</span>
        <svg class="ignite-rays ignite-rays-right" viewBox="0 0 24 32" fill="none" aria-hidden="true"><path d="M17 6 11 2M14 15H3M17 24 11 28" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/></svg>
      </span>
      <span class="knockout-cue" id="knockout-cue" hidden>
        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
          <path d="m3 3 5 4 5-4m-10 6 5 4 5-4"/>
        </svg>
        KNOCKOUT! <b hidden></b>
      </span>
    </div>
    <div class="reward-ember" id="reward-ember" aria-hidden="true" hidden></div>
    <svg class="aim-guide" id="aim-guide" hidden aria-hidden="true"><path id="aim-path-halo" /><path id="aim-path" /><circle id="aim-end" r="3" /><g id="aim-impact" hidden><path id="aim-impact-halo" /><path id="aim-impact-ring" /><circle id="aim-impact-centre" r="3" /></g></svg>
    <div class="cube-hand" id="cube-hand" role="listbox" aria-label="Choose a cube to throw" hidden></div>
    <div class="game-overlay" id="setup-overlay">
      <div class="panel-stack">
        ${wordmark}
        <div class="setup-card">
          <h1>Pick your colour<span>.</span></h1>
          <p class="colour-count"><strong>${VALID_COLOUR_COUNT.toLocaleString('en-US')}</strong> valid hex colours available</p>
          <div class="picker-layout">
            <div class="wheel-wrap">
              <canvas id="colour-wheel" width="220" height="220" aria-label="Colour wheel; use the hex field for keyboard entry"></canvas>
              ${inkCube}<span id="wheel-marker"></span>
            </div>
            <div class="picker-controls">
              <div>
                <label for="colour-value">Your colour</label>
                <div class="hex-control"><input id="colour-value" value="#55D8CA" spellcheck="false" maxlength="7" aria-label="Colour hex code" aria-describedby="colour-error"></div>
              </div>
              <div>
                <label for="colour-brightness">Brightness</label>
                <input type="range" min="45" max="100" value="100" id="colour-brightness" aria-label="Colour brightness">
              </div>
            </div>
          </div>
          <p id="colour-error" class="colour-error" role="alert" hidden></p>
          <button id="start-game" type="button">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 5Q5 1 9 3L21 10Q24 12 21 14L9 21Q5 23 5 19Z"/></svg>
            Let’s play
          </button>
        </div>
      </div>
    </div>
    <div class="game-overlay" id="result-overlay" hidden>
      <div class="panel-stack">
        ${wordmark}
        <div class="setup-card result-card" role="dialog" aria-modal="true" aria-labelledby="result-title">
          ${trophy}
          <div class="tie-cubes" aria-hidden="true">${inkCube}${inkCube}</div>
          <h1 id="result-title"></h1>
          <p class="result-detail" id="result-detail"></p>
          <div class="result-scores" aria-label="Final arena ownership">
            ${resultScore('human', 'You')}${resultScore('computer', 'Computer')}
          </div>
          <button type="button" id="play-again">
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4V10H10M4.5 9a8.5 8.5 0 1 1 .6 8"/></svg>
            Play again
          </button>
        </div>
      </div>
    </div>`;
  document.body.append(root);
  const get = id => root.querySelector(`#${id}`);
  const hudMotion = createHudMotion(get('match-bar'));
  const turnCue = createTurnCue(get('turn-cue'));
  const scoreOdometers = { human: createScoreOdometer(get('human-score')), computer: createScoreOdometer(get('computer-score')) };
  const roundOdometer = createScoreOdometer(get('round-number'), 1);
  const countdowns = {
    human: createInkCountdown(get('human-countdown'), TURN_SECONDS),
    computer: createInkCountdown(get('computer-countdown'), TURN_SECONDS),
  };
  const wheel = get('colour-wheel');
  const ctx = wheel.getContext('2d');
  const marker = get('wheel-marker');
  const hex = get('colour-value');
  const brightness = get('colour-brightness');
  const minimumSaturation = .3;
  let playerColours = { human: '#ffffff', computer: '#ffffff' };
  let previousGain;
  let previousKnockouts = 0;
  let rewardOrigin;
  let handSignature = '';
  let handEnabled = false;
  let handSelected = 0, handStep = 1, handPointer, handBounds, wheelRemainder = 0, lastWheelTime = 0;
  const handControl = get('cube-hand');
  function scrollHand(event) {
    if (!handEnabled || !handBounds || handControl.children.length < 2 ||
        event.clientX < handBounds.left || event.clientX > handBounds.right ||
        event.clientY < handBounds.top || event.clientY > handBounds.bottom) return;
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (!delta) return;
    event.preventDefault();
    if (event.timeStamp - lastWheelTime > 250) wheelRemainder = 0;
    lastWheelTime = event.timeStamp;
    wheelRemainder += delta * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? handStep : 1);
    const steps = Math.trunc(wheelRemainder / 40);
    if (steps) {
      wheelRemainder -= steps * 40;
      onSelectCube(shiftHandSelection(handSelected, steps, handControl.children.length));
    }
  }
  document.addEventListener('wheel', scrollHand, { passive: false });
  handControl.addEventListener('keydown', event => {
    if (!handEnabled || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    const current = Array.from(handControl.children).indexOf(document.activeElement);
    if (current < 0) return;
    const next = shiftHandSelection(current, event.key === 'ArrowRight' ? 1 : -1, handControl.children.length);
    event.preventDefault();
    onSelectCube(next);
    handControl.children[next].focus();
  });
  function updateHand(hand, selectedIndex, enabled) {
    handEnabled = enabled;
    handSelected = selectedIndex;
    const signature = hand.map(cube => `${cube.number}:${cube.fire ? 1 : 0}`).join(',');
    if (signature !== handSignature) {
      handSignature = signature;
      handControl.replaceChildren();
      hand.forEach((cube, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'hand-cube-target';
        button.setAttribute('role', 'option');
        button.setAttribute('aria-label', `${cube.number}${cube.fire ? ', spreading cube' : ''}`);
        button.addEventListener('pointerdown', event => {
          if (!handEnabled) return;
          handPointer = { id: event.pointerId, startX: event.clientX, index, dragging: false };
          button.setPointerCapture(event.pointerId);
        });
        button.addEventListener('pointermove', event => {
          if (!handEnabled || handPointer?.id !== event.pointerId) return;
          const dx = event.clientX - handPointer.startX;
          if (!handPointer.dragging && Math.abs(dx) > 5) handPointer.dragging = onHandDragStart() !== false;
          if (handPointer.dragging) onHandDragMove(dx, handStep);
        });
        button.addEventListener('pointerup', event => {
          if (!handEnabled || handPointer?.id !== event.pointerId) return;
          const dx = event.clientX - handPointer.startX;
          const pointer = handPointer;
          handPointer = undefined;
          if (pointer.dragging) { onHandDragMove(dx, handStep); onHandDragEnd(); }
          else onSelectCube(pointer.index);
        });
        button.addEventListener('pointercancel', () => {
          if (handPointer?.dragging) onHandDragEnd();
          handPointer = undefined;
        });
        button.addEventListener('click', event => { if (event.detail === 0 && handEnabled) onSelectCube(index); });
        handControl.append(button);
      });
    }
    Array.from(handControl.children).forEach((button, index) => {
      button.setAttribute('aria-selected', String(index === selectedIndex));
      button.disabled = !enabled;
    });
  }
  let selected;
  let hue = Math.random() * 360, saturation = .55 + Math.random() * .3;
  function hsv(h, s, v) {
    const f = n => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
    return [f(5), f(3), f(1)].map(c => Math.round(c * 255));
  }
  selected = '#' + hsv(hue, saturation, .82 + Math.random() * .16).map(n => n.toString(16).padStart(2, '0')).join('');
  function paintWheel() {
    const image = ctx.createImageData(220, 220);
    for (let y = 0; y < 220; y++) for (let x = 0; x < 220; x++) {
      const dx = x + .5 - 110, dy = y + .5 - 110;
      const distance = Math.hypot(dx, dy);
      // Blend pixels crossing either circle boundary for smooth edges.
      const coverage = Math.max(0, Math.min(1, 108.5 - distance, distance - 108 * minimumSaturation + .5));
      if (!coverage) continue;
      const radius = Math.min(1, distance / 108);
      const angle = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
      const rgb = hsv(angle, radius, 1), i = (y * 220 + x) * 4;
      image.data[i] = rgb[0]; image.data[i + 1] = rgb[1]; image.data[i + 2] = rgb[2]; image.data[i + 3] = Math.round(coverage * 255);
    }
    ctx.putImageData(image, 0, 0);
  }
  function chooseFromWheel(event) {
    const rect = wheel.getBoundingClientRect();
    const dx = (event.clientX - rect.left) / rect.width * 220 - 110;
    const dy = (event.clientY - rect.top) / rect.height * 220 - 110;
    hue = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
    saturation = Math.max(minimumSaturation, Math.min(1, Math.hypot(dx, dy) / 108));
    selectColour();
  }
  function selectColour() {
    selected = '#' + hsv(hue, saturation, brightness.value / 100).map(n => n.toString(16).padStart(2, '0')).join('');
    get('colour-error').hidden = true;
    updateColour();
  }
  function updateColour() {
    hex.value = selected.toUpperCase();
    root.style.setProperty('--your-colour', selected);
    wheel.style.filter = 'brightness(' + brightness.value + '%)';
    brightness.style.setProperty('--full-colour', 'rgb(' + hsv(hue, saturation, 1).join(',') + ')');
    root.style.setProperty('--button-text', usesDarkInk(selected) ? '#102025' : '#ffffff');
    const angle = hue * Math.PI / 180;
    marker.hidden = saturation < minimumSaturation;
    marker.style.left = `${50 + Math.cos(angle) * saturation * 49}%`;
    marker.style.top = `${50 + Math.sin(angle) * saturation * 49}%`;
  }
  function fromHex(value) {
    if (!/^#[0-9a-f]{6}$/i.test(value)) {
      get('colour-error').textContent = 'Enter a six-digit hex colour.';
      get('colour-error').hidden = false;
      return false;
    }
    if (isNearWhiteColour(value)) {
      get('colour-error').textContent = 'Choose a colour that is not white or near-white.';
      get('colour-error').hidden = false;
      return false;
    }
    get('colour-error').hidden = true;
    selected = value.toLowerCase();
    const rgb = [1, 3, 5].map(i => parseInt(selected.slice(i, i + 2), 16) / 255);
    const max = Math.max(...rgb), min = Math.min(...rgb), delta = max - min;
    saturation = max ? delta / max : 0;
    hue = delta ? (max === rgb[0] ? (rgb[1] - rgb[2]) / delta : max === rgb[1] ? 2 + (rgb[2] - rgb[0]) / delta : 4 + (rgb[0] - rgb[1]) / delta) * 60 : 0;
    hue = (hue + 360) % 360;
    brightness.value = Math.max(45, Math.round(max * 100));
    updateColour();
    return true;
  }
  wheel.addEventListener('pointerdown', event => {
    const rect = wheel.getBoundingClientRect();
    const dx = (event.clientX - rect.left) / rect.width * 220 - 110;
    const dy = (event.clientY - rect.top) / rect.height * 220 - 110;
    const distance = Math.hypot(dx, dy);
    if (distance < 108 * minimumSaturation || distance > 110) return;
    wheel.setPointerCapture(event.pointerId);
    chooseFromWheel(event);
  });
  wheel.addEventListener('pointermove', event => { if (wheel.hasPointerCapture(event.pointerId)) chooseFromWheel(event); });
  hex.addEventListener('change', () => { fromHex(hex.value); });
  brightness.addEventListener('input', () => {
    saturation = Math.max(minimumSaturation, saturation);
    selectColour();
  });
  get('start-game').addEventListener('click', () => {
    if (!fromHex(hex.value)) return;
    const rgb = [1, 3, 5].map(i => parseInt(selected.slice(i, i + 2), 16));
    const tooDark = isTooDarkRGB(...rgb);
    if (tooDark) get('colour-error').textContent = 'Choose a brighter colour so it stands out against the arena.';
    get('colour-error').hidden = !tooDark;
    if (!tooDark) onStart(selected);
  });
  get('play-again').addEventListener('click', onRestart);
  // Draw hue and saturation once. The slider scales the wheel’s brightness in CSS.
  paintWheel();
  fromHex(selected);
  function updateKnockout(count, reducedMotion) {
    // A later hit replaces the message. Score and spark updates must not replay it.
    if (count === previousKnockouts) return;
    previousKnockouts = count;
    const cue = get('knockout-cue');
    cue.getAnimations().forEach(animation => animation.cancel());
    cue.hidden = !count;
    if (!count) return;
    const multiplier = cue.querySelector('b');
    multiplier.textContent = count > 1 ? `×${count}` : '';
    multiplier.hidden = count < 2;
    const animation = cue.animate({
      opacity: [0, 1, 1, 0],
      offset: [0, .12, .72, 1],
      transform: reducedMotion ? [] : ['translateY(-5px)', 'translateY(0)', 'translateY(3px)', 'translateY(14px)'],
    }, { duration: 1100, easing: 'ease-out', fill: 'forwards' });
    animation.onfinish = () => { cue.hidden = true; };
  }
  function updateBonus(id, visible, replay = false) {
    const badge = get(id);
    if (badge.hidden === !visible && !replay) return;
    badge.hidden = !visible;
    if (visible && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      badge.getAnimations().forEach(animation => animation.cancel());
      badge.animate([{ transform: 'translateY(9px) scale(.75)', opacity: 0 },
        { transform: 'translateY(-2px) scale(1.06)', opacity: 1, offset: .7 },
        { transform: 'translateY(0) scale(1)', opacity: 1 }], { duration: 260, easing: 'ease-out' });
    }
  }
  function renderFeedback(player, shot, active) {
    const feedback = get('shot-feedback');
    const gain = get('gain');
    const gainText = active && shot.shotContacted ? formatScoreChange(shot.scoreChange) : '';
    const gainKey = `${player}:${gainText}`;
    const colour = playerColours[player];
    if (gainKey !== previousGain) {
      previousGain = gainKey;
      gain.textContent = gainText;
      feedback.style.setProperty('--gain-colour', colour);
      feedback.style.setProperty('--gain-ink', usesDarkInk(colour) ? '#111111' : '#ffffff');
      if (gainText && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        gain.getAnimations().forEach(animation => animation.cancel());
        gain.animate([
          { transform: 'rotate(-8deg) scale(.75)', opacity: .6 },
          { transform: 'rotate(2deg) scale(1.12)', opacity: 1, offset: .55 },
          { transform: 'rotate(-3deg) scale(1)', opacity: 1 },
        ], { duration: 260, easing: 'ease-out' });
      }
    }
    let tierChanged = false;
    if (active && shot.burstLevel) {
      const badge = get('burst-bonus');
      tierChanged = badge.dataset.level !== String(shot.burstLevel);
      badge.querySelector('.burst-word').textContent = ['POP!', 'BURST!', 'MEGA'][shot.burstLevel - 1];
      const extra = badge.querySelector('.burst-word-extra');
      extra.textContent = shot.burstLevel === 3 ? 'BURST!' : '';
      extra.hidden = shot.burstLevel !== 3;
      badge.dataset.level = shot.burstLevel;
    }
    updateBonus('burst-bonus', active && shot.burstLevel > 0, tierChanged);
  }
  return {
    flySpark({ player, amount, duration, progress, canWrap }) {
      const badge = get('burst-bonus').getBoundingClientRect();
      const origins = Array.from({ length: amount }, () => ({ x: badge.left + badge.width / 2, y: badge.top + badge.height / 2 }));
      flySpark(root, get(`${player}-fire-progress`), origins, playerColours[player], duration, progress, canWrap);
    },
    showAim(points, marker, colour = 'var(--your-colour)', launcherRadius = 0) {
      const line = get('aim-guide');
      line.style.setProperty('--aim-colour', colour);
      line.toggleAttribute('hidden', points.length < 2);
      if (points.length < 2) return;
      const path = clipAimPaths(points, launcherRadius).map(section =>
        section.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ')).join(' ');
      get('aim-path-halo').setAttribute('d', path);
      get('aim-path').setAttribute('d', path);
      const end = points[points.length - 1];
      get('aim-end').setAttribute('cx', end.x);
      get('aim-end').setAttribute('cy', end.y);
      get('aim-end').toggleAttribute('hidden', Math.hypot(end.x - points[0].x, end.y - points[0].y) < launcherRadius);
      get('aim-impact').toggleAttribute('hidden', !marker);
      if (marker) {
        const ring = `${marker.ring.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ')} Z`;
        get('aim-impact-halo').setAttribute('d', ring);
        get('aim-impact-ring').setAttribute('d', ring);
        get('aim-impact-centre').setAttribute('cx', marker.centre.x);
        get('aim-impact-centre').setAttribute('cy', marker.centre.y);
      }
    },
    hideAim() { get('aim-guide').setAttribute('hidden', ''); },
    start(human, computer) {
      playerColours = { human, computer };
      get('setup-overlay').hidden = true;
      hudMotion.update(true, window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      get('cube-hand').hidden = false;
      get('human-hex').textContent = human.toUpperCase();
      get('computer-hex').textContent = computer.toUpperCase();
      root.style.setProperty('--computer-colour', computer);
      root.style.setProperty('--computer-ink', usesDarkInk(computer) ? '#211b23' : '#fff');
    },
    update(state) {
      const { phase, player, round, remaining, scores, fireProgress, humanHand, selectedIndex, reward } = state;
      const humanTurn = phase === 'turn' && player === 'human';
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      hudMotion.update(phase !== 'finished', reducedMotion);
      updateCelebrationHud(root, phase === 'finished');
      turnCue.update(phase, player);
      get('cube-hand').hidden = !humanTurn;
      updateHand(humanHand, selectedIndex, humanTurn);
      get('match-start').hidden = phase !== 'intro';
      roundOdometer.update(Math.min(round, MATCH_ROUNDS), reducedMotion);
      scoreOdometers.human.update(scores.human, reducedMotion);
      scoreOdometers.computer.update(scores.computer, reducedMotion);
      for (const side of ['human', 'computer']) {
        const active = phase === 'turn' && player === side;
        const card = get(`${side}-card`);
        card.classList.toggle('active', active);
        card.classList.toggle('inactive', (phase === 'turn' || phase === 'settling') && player !== side);
        card.classList.toggle('urgent', active && remaining <= 3);
        countdowns[side].update(active, remaining, reducedMotion);
        const seconds = Math.ceil(remaining);
        get(`${side}-time`).textContent = active ? `${side === 'human' ? 'Your' : 'Computer'} turn: ${seconds} second${seconds === 1 ? '' : 's'} remaining` : '';
        const value = Math.min(FIRE_COLOUR_THRESHOLD, fireProgress[side]);
        get(`${side}-fire-progress`).setAttribute('aria-valuenow', value);
        Array.from(get(`${side}-fire-pips`).children).forEach((pip, index) => pip.classList.toggle('filled', index < value));
      }
      const settling = phase === 'settling';
      renderFeedback(player, state, settling);
      updateKnockout(settling ? state.knockouts : 0, reducedMotion);
      updateBonus('fire-unlocked-bonus', settling && Boolean(reward));
      if (reward) {
        const colour = playerColours[player];
        const badge = get('fire-unlocked-bonus');
        badge.style.setProperty('--ignite-colour', colour);
        badge.style.setProperty('--ignite-ink', usesDarkInk(colour) ? '#211b23' : '#fffdf8');
        get('reward-ember').style.setProperty('--ember-colour', colour);
      }
    },
    positionRewardEmber(target, progress) {
      const ember = get('reward-ember');
      if (!target) rewardOrigin = undefined;
      ember.hidden = !target || progress <= 0 || progress >= 1;
      if (ember.hidden) return;
      if (!rewardOrigin) {
        const bounds = get('fire-unlocked-bonus').getBoundingClientRect();
        rewardOrigin = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      }
      const t = progress * progress * (3 - 2 * progress);
      const dx = target.x - rewardOrigin.x, dy = target.y - rewardOrigin.y;
      const curve = Math.sin(Math.PI * t) * Math.min(60, Math.hypot(dx, dy) * .16);
      ember.style.transform = `translate3d(${rewardOrigin.x + dx * t + curve}px, ${rewardOrigin.y + dy * t}px, 0) translate(-50%, -50%) scale(${.85 + .4 * Math.sin(Math.PI * t)})`;
    },
    finish({ scores, winner }) {
      const title = !winner ? 'It’s a draw.' : winner === 'human' ? 'You win.' : 'Computer wins.';
      const overlay = get('result-overlay');
      const card = overlay.querySelector('.result-card');
      const resultColour = winner ? playerColours[winner] : '#303039';
      overlay.style.setProperty('--accent', winner ? resultColour : 'var(--your-colour)');
      card.classList.toggle('draw', !winner);
      card.style.setProperty('--result-colour', resultColour);
      card.style.setProperty('--result-ink', usesDarkInk(resultColour) ? '#18191e' : '#fffdf8');
      get('result-title').textContent = title;
      get('result-detail').textContent = !winner ? 'Evenly matched, cube for cube.' : winner === 'human' ? 'The arena is yours.' : 'The computer claimed the arena.';
      get('result-human-score').textContent = scores.human;
      get('result-computer-score').textContent = scores.computer;
      overlay.hidden = false;
      get('play-again').focus();
    },
    positionHand(items, size, step) {
      handStep = step;
      if (items.length) handBounds = { left: Math.min(...items.map(item => item.x)) - step / 2,
        right: Math.max(...items.map(item => item.x)) + step / 2,
        top: items[0].y - Math.max(size, 42), bottom: items[0].y + Math.max(size, 42) };
      items.forEach(({ x, y }, index) => {
        const button = handControl.children[index];
        if (!button) return;
        button.style.left = `${x}px`;
        button.style.top = `${y}px`;
        button.style.width = button.style.height = `${size}px`;
      });
    },
    dispose() { hudMotion.dispose(); turnCue.dispose(); countdowns.human.dispose(); countdowns.computer.dispose(); document.removeEventListener('wheel', scrollHand); root.remove(); },
  };
}
