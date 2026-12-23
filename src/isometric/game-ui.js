import { FIRE_COLOUR_THRESHOLD, MATCH_INTRO_MS, MATCH_ROUNDS, TURN_SECONDS } from './match.js';
import { createScoreOdometer } from './score-odometer.js';
import { createTurnCue } from './turn-cue.js';
import { createCountdownBorder } from './countdown-border.js';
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
  root.querySelectorAll('.fall-cue, .spark-flight').forEach(cue => cue.remove());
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

export function createGameUI({ onStart, onRestart, onSelectCube = () => {},
  onHandDragStart = () => true, onHandDragMove = () => {}, onHandDragEnd = () => {} }) {
  const root = document.createElement('div');
  root.className = 'game-ui';
  root.innerHTML = `
    <section class="match-bar" id="match-bar" hidden aria-label="Arena ownership">
      <div class="player-group"><div class="player-card" id="human-card"><span class="player-dot" id="human-dot"></span><span class="player-name">YOU<small id="human-hex"></small></span><strong id="human-score">0</strong><span class="screen-reader-only" id="human-time" role="timer"></span><svg class="countdown-border" id="human-countdown" aria-hidden="true" hidden><rect width="100%" height="100%" rx="16" pathLength="100" /></svg></div><div class="fire-progress" id="human-fire-progress" role="progressbar" aria-label="Your progress to a fire cube" aria-valuemin="0" aria-valuemax="${FIRE_COLOUR_THRESHOLD}" aria-valuenow="0"><div class="fire-progress-pips" id="human-fire-pips" aria-hidden="true">${'<i></i>'.repeat(FIRE_COLOUR_THRESHOLD)}</div></div></div>
      <div class="turn-status"><small class="round-label">ROUND</small><strong id="round-number">1</strong></div>
      <div class="player-group opponent"><div class="player-card opponent" id="computer-card"><strong id="computer-score">0</strong><span class="player-name">COMPUTER<small id="computer-hex"></small></span><span class="player-dot" id="computer-dot"></span><span class="screen-reader-only" id="computer-time" role="timer"></span><svg class="countdown-border" id="computer-countdown" aria-hidden="true" hidden><rect width="100%" height="100%" rx="16" pathLength="100" /></svg></div><div class="fire-progress" id="computer-fire-progress" role="progressbar" aria-label="Computer progress to a fire cube" aria-valuemin="0" aria-valuemax="${FIRE_COLOUR_THRESHOLD}" aria-valuenow="0"><div class="fire-progress-pips" id="computer-fire-pips" aria-hidden="true">${'<i></i>'.repeat(FIRE_COLOUR_THRESHOLD)}</div></div></div>
    </section>
    <div class="turn-cue" id="match-start" role="status" style="--turn-cue-duration:${MATCH_INTRO_MS}ms" hidden>${cueTitle('START')}</div>
    <div class="turn-cue" id="turn-cue" role="status" aria-live="polite" hidden>${cueTitle('YOUR TURN')}</div>
    <div class="shot-feedback" id="shot-feedback" aria-live="polite">
      <div class="gain" id="gain"></div>
      <div class="shot-bonuses"><span class="shot-bonus takeover-bonus" id="takeover-bonus" hidden><span aria-hidden="true">✦</span> TAKEOVER! <b hidden></b></span><span class="shot-bonus knockout-bonus" id="knockout-bonus" hidden><span aria-hidden="true">↘</span> KNOCKOUT! <b hidden></b></span><span class="shot-bonus big-hit-bonus" id="big-hit-bonus" hidden><span aria-hidden="true">✶</span> BIG HIT!</span><span class="shot-bonus spread-bonus" id="full-spread-bonus" hidden><span aria-hidden="true">✦</span> FULL SPREAD!</span><span class="shot-bonus landing-bonus" id="landing-bonus" hidden><span aria-hidden="true">◆</span> LANDED! <b>+1</b></span></div>
      <span class="shot-bonus fire-unlocked" id="fire-unlocked-bonus" hidden><span aria-hidden="true">✧</span> CUBE IGNITED!</span>
    </div>
    <div class="reward-ember" id="reward-ember" aria-hidden="true" hidden></div>
    <svg class="aim-guide" id="aim-guide" hidden aria-hidden="true"><path id="aim-path-halo" /><path id="aim-path" /><circle id="aim-end" r="3" /><g id="aim-impact" hidden><path id="aim-impact-halo" /><path id="aim-impact-ring" /><circle id="aim-impact-centre" r="3" /></g></svg>
    <div class="cube-hand" id="cube-hand" role="listbox" aria-label="Choose a cube to throw" hidden></div>
    <div class="game-overlay" id="setup-overlay"><div class="setup-card"><p class="eyebrow">InkClash</p><h1>Pick your colour<span>.</span></h1><p class="colour-count"><strong>${VALID_COLOUR_COUNT.toLocaleString('en-US')}</strong> valid hex colours available</p><div class="picker-layout"><div class="wheel-wrap"><canvas id="colour-wheel" width="220" height="220" aria-label="Colour wheel; use the hex field for keyboard entry"></canvas><span id="wheel-marker"></span></div><div class="picker-controls"><label for="colour-value">YOUR COLOUR</label><div class="hex-control"><input id="colour-value" value="#55D8CA" spellcheck="false" maxlength="7" aria-label="Colour hex code"></div><label for="colour-brightness">BRIGHTNESS</label><input type="range" min="45" max="100" value="100" id="colour-brightness" aria-label="Colour brightness"></div></div><p id="colour-error" class="colour-error" role="alert" hidden>Choose a brighter colour so it’s distinct from the black cubes.</p><button id="start-game" type="button">LET’S PLAY <span>↗</span></button></div></div>
    <div class="game-overlay" id="result-overlay" hidden><div class="setup-card result-card" role="dialog" aria-modal="true" aria-labelledby="result-title"><h1 id="result-title"></h1><p class="result-detail" id="result-detail"></p><div class="result-scores" aria-label="Final arena ownership"><div class="result-score"><span class="result-player"><i id="result-human-dot"></i>YOU</span><strong id="result-human-score"></strong><small>CUBES</small></div><span class="result-divider" aria-hidden="true">/</span><div class="result-score"><span class="result-player"><i id="result-computer-dot"></i>COMPUTER</span><strong id="result-computer-score"></strong><small>CUBES</small></div></div><button type="button" id="play-again">PLAY AGAIN <span>↗</span></button></div></div>`;
  document.body.append(root);
  const get = id => root.querySelector(`#${id}`);
  const hudMotion = createHudMotion(get('match-bar'));
  const turnCue = createTurnCue(get('turn-cue'));
  const scoreOdometers = { human: createScoreOdometer(get('human-score')), computer: createScoreOdometer(get('computer-score')) };
  const roundOdometer = createScoreOdometer(get('round-number'), 1);
  const countdownBorders = { human: createCountdownBorder(get('human-countdown'), TURN_SECONDS), computer: createCountdownBorder(get('computer-countdown'), TURN_SECONDS) };
  const wheel = get('colour-wheel');
  const ctx = wheel.getContext('2d');
  const marker = get('wheel-marker');
  const hex = get('colour-value');
  const brightness = get('colour-brightness');
  const minimumSaturation = .3;
  let playerColours = { human: '#ffffff', computer: '#ffffff' };
  const previousGain = new Map();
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
      const rgb = hsv(angle, radius, brightness.value / 100), i = (y * 220 + x) * 4;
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
    selected = '#' + hsv(hue, saturation, brightness.value / 100).map(n => n.toString(16).padStart(2, '0')).join('');
    get('colour-error').hidden = true;
    updateColour();
  }
  function updateColour() {
    hex.value = selected.toUpperCase();
    root.style.setProperty('--your-colour', selected);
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
    paintWheel(); updateColour(); return true;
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
  brightness.addEventListener('input', () => { saturation = Math.max(minimumSaturation, saturation); paintWheel(); selected = '#' + hsv(hue, saturation, brightness.value / 100).map(n => n.toString(16).padStart(2, '0')).join(''); get('colour-error').hidden = true; updateColour(); });
  get('start-game').addEventListener('click', () => {
    if (!fromHex(hex.value)) return;
    const rgb = [1, 3, 5].map(i => parseInt(selected.slice(i, i + 2), 16));
    const tooDark = isTooDarkRGB(...rgb);
    if (tooDark) get('colour-error').textContent = 'Choose a brighter colour so it’s distinct from the black cubes.';
    get('colour-error').hidden = !tooDark;
    if (!tooDark) onStart(selected);
  });
  get('play-again').addEventListener('click', onRestart);
  fromHex(selected);
  function updateBonus(id, visible, replay = false) {
    const badge = get(id);
    if (badge.hidden === !visible && !(visible && replay)) return;
    const repeated = !badge.hidden && visible;
    badge.hidden = !visible;
    if (visible && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      badge.getAnimations().forEach(animation => animation.cancel());
      if (repeated) {
        badge.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.12)', offset: .45 },
          { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
        return;
      }
      badge.animate([{ transform: 'translateY(9px) scale(.75)', opacity: 0 },
        { transform: 'translateY(-2px) scale(1.06)', opacity: 1, offset: .7 },
        { transform: 'translateY(0) scale(1)', opacity: 1 }], { duration: 260, easing: 'ease-out' });
    }
  }
  function renderFeedback(prefix, player, shot, active) {
    const feedback = get(`${prefix}shot-feedback`);
    const gain = get(`${prefix}gain`);
    const gainText = active && (shot.shotContacted || shot.count > 0) ? formatScoreChange(shot.count) : '';
    const gainKey = `${player}:${gainText}`;
    const colour = playerColours[player];
    if (gainKey !== previousGain.get(prefix)) {
      previousGain.set(prefix, gainKey);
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
    for (const [name, count] of [['takeover', shot.takeovers], ['knockout', shot.knockouts]]) {
      const id = `${prefix}${name}-bonus`;
      const multiplier = get(id).querySelector('b');
      const text = count > 1 ? `×${count}` : '';
      const changed = multiplier.textContent !== text;
      if (changed) multiplier.textContent = text;
      multiplier.hidden = !text;
      updateBonus(id, active && count > 0, changed);
    }
    updateBonus(`${prefix}big-hit-bonus`, active && Boolean(shot.bigHit));
    updateBonus(`${prefix}full-spread-bonus`, active && Boolean(shot.fullSpread));
    updateBonus(`${prefix}landing-bonus`, active && Boolean(shot.shotLanded));
  }
  return {
    flySpark(player, origin, duration, amount, progress, canWrap) {
      flySpark(root, get(`${player}-fire-progress`), origin, playerColours[player], duration, amount, progress, canWrap);
    },
    showFallCue(x, y, colour) {
      const cue = document.createElement('span');
      cue.className = 'fall-cue';
      cue.setAttribute('aria-hidden', 'true');
      cue.textContent = 'OOPS!';
      cue.style.left = `${Math.max(42, Math.min(window.innerWidth - 42, x))}px`;
      cue.style.top = `${Math.max(90, Math.min(window.innerHeight - 32, y))}px`;
      cue.style.setProperty('--fall-colour', colour);
      const existing = root.querySelectorAll('.fall-cue');
      if (existing.length >= 8) existing[0].remove();
      root.append(cue);
      cue.addEventListener('animationend', () => cue.remove(), { once: true });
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
      get('human-dot').style.background = human;
      get('computer-dot').style.background = computer;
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
      get('human-card').classList.toggle('active', humanTurn);
      get('computer-card').classList.toggle('active', phase === 'turn' && player === 'computer');
      roundOdometer.update(Math.min(round, MATCH_ROUNDS), reducedMotion);
      scoreOdometers.human.update(scores.human, reducedMotion);
      scoreOdometers.computer.update(scores.computer, reducedMotion);
      for (const side of ['human', 'computer']) {
        const active = phase === 'turn' && player === side;
        countdownBorders[side].update(active, remaining, reducedMotion);
        get(`${side}-time`).textContent = active ? `${side === 'human' ? 'Your' : 'Computer'} turn: ${Math.ceil(remaining)} seconds remaining` : '';
      }
      for (const side of ['human', 'computer']) {
        const value = Math.min(FIRE_COLOUR_THRESHOLD, fireProgress[side]);
        get(`${side}-fire-progress`).setAttribute('aria-valuenow', value);
        Array.from(get(`${side}-fire-pips`).children).forEach((pip, index) => pip.classList.toggle('filled', index < value));
      }
      const settling = phase === 'settling';
      renderFeedback('', player, state, settling);
      updateBonus('fire-unlocked-bonus', settling && Boolean(reward));
      if (reward) get('reward-ember').style.setProperty('--ember-colour', playerColours[player]);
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
      const background = winner ? playerColours[winner] : '#15151a';
      const light = usesDarkInk(background);
      const card = get('result-overlay').querySelector('.result-card');
      card.classList.toggle('draw', !winner);
      card.style.setProperty('--result-colour', background);
      card.style.setProperty('--result-ink', light ? '#111111' : '#ffffff');
      card.style.setProperty('--result-muted', light ? 'rgba(0,0,0,.67)' : 'rgba(255,255,255,.78)');
      card.style.setProperty('--result-wash', light ? 'rgba(0,0,0,.1)' : 'rgba(255,255,255,.12)');
      card.style.setProperty('--result-border', light ? 'rgba(0,0,0,.2)' : 'rgba(255,255,255,.28)');
      card.style.setProperty('--result-button', light ? '#111111' : '#ffffff');
      card.style.setProperty('--result-button-text', light ? '#ffffff' : '#111111');
      get('result-title').textContent = title;
      get('result-detail').textContent = !winner ? 'Evenly matched, cube for cube.' : winner === 'human' ? 'The arena is yours.' : 'The computer claimed the arena.';
      get('result-human-score').textContent = scores.human;
      get('result-computer-score').textContent = scores.computer;
      get('result-human-dot').style.background = playerColours.human;
      get('result-computer-dot').style.background = playerColours.computer;
      get('result-overlay').hidden = false;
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
    dispose() { hudMotion.dispose(); turnCue.dispose(); countdownBorders.human.dispose(); countdownBorders.computer.dispose(); document.removeEventListener('wheel', scrollHand); root.remove(); },
  };
}
