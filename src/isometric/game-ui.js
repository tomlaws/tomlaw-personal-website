export function createGameUI({ onStart, onRestart }) {
  const root = document.createElement('div');
  root.className = 'game-ui';
  root.innerHTML = `
    <header class="game-header"><div class="game-brand"><span class="brand-mark">◈</span><span>CUBE<span class="brand-accent"> / </span>DUEL<small>AN ISOMETRIC GAME</small></span></div><div class="round-label" id="round-label">READY TO PLAY</div></header>
    <section class="match-bar" id="match-bar" hidden aria-label="Match score">
      <div class="player-card" id="human-card"><span class="player-dot" id="human-dot"></span><span class="player-name">YOU<small id="human-hex"></small></span><strong id="human-score">0</strong></div>
      <div class="turn-status"><span id="turn-label">YOUR TURN</span><strong id="timer">10<span>s</span></strong><small id="turn-hint">DRAG &amp; RELEASE</small></div>
      <div class="player-card opponent" id="computer-card"><strong id="computer-score">0</strong><span class="player-name">COMPUTER<small id="computer-hex"></small></span><span class="player-dot" id="computer-dot"></span></div>
    </section>
    <div class="gain" id="gain" aria-live="polite"></div>
    <div class="aim-guide" id="aim-guide" hidden aria-hidden="true"></div>
    <div class="game-overlay" id="setup-overlay"><div class="setup-card"><p class="eyebrow">A LITTLE GAME OF COLOUR</p><h1>Pick your colour<span>.</span></h1><p class="setup-description">Drag to aim and release to throw. Claim cubes and own the arena after six rounds.</p><div class="picker-layout"><div class="wheel-wrap"><canvas id="colour-wheel" width="220" height="220" aria-label="Colour wheel; use the colour input or hex field for keyboard entry"></canvas><span id="wheel-marker"></span></div><div class="picker-controls"><label for="colour-value">YOUR COLOUR</label><div class="hex-control"><input id="colour-native" type="color" value="#55d8ca" aria-label="Choose your colour"><input id="colour-value" value="#55D8CA" spellcheck="false" maxlength="7" aria-label="Colour hex code"></div><label for="colour-brightness">BRIGHTNESS</label><input type="range" min="45" max="100" value="100" id="colour-brightness" aria-label="Colour brightness"><p>Your opponent gets a contrasting colour.</p></div></div><p id="colour-error" class="colour-error" role="alert" hidden>Choose a brighter colour so it’s distinct from the black cubes.</p><button id="start-game" type="button">LET’S PLAY <span>↗</span></button><p class="setup-footnote">6 ROUNDS <span>·</span> 10 SECONDS PER TURN</p></div></div>
    <div class="game-overlay" id="result-overlay" hidden><div class="setup-card result-card"><p class="eyebrow">MATCH COMPLETE</p><h1 id="result-title"></h1><p class="setup-description" id="result-detail"></p><button type="button" id="play-again">PLAY AGAIN <span>↗</span></button></div></div>`;
  document.body.append(root);
  const get = id => root.querySelector(`#${id}`);
  const wheel = get('colour-wheel');
  const ctx = wheel.getContext('2d');
  const marker = get('wheel-marker');
  const native = get('colour-native');
  const hex = get('colour-value');
  const brightness = get('colour-brightness');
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
      const dx = x + .5 - 110, dy = y + .5 - 110, radius = Math.hypot(dx, dy) / 108;
      if (radius > 1) continue;
      const angle = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
      const rgb = hsv(angle, radius, brightness.value / 100), i = (y * 220 + x) * 4;
      image.data[i] = rgb[0]; image.data[i + 1] = rgb[1]; image.data[i + 2] = rgb[2]; image.data[i + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
  }
  function chooseFromWheel(event) {
    const rect = wheel.getBoundingClientRect();
    const dx = (event.clientX - rect.left) / rect.width * 220 - 110;
    const dy = (event.clientY - rect.top) / rect.height * 220 - 110;
    hue = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
    saturation = Math.min(1, Math.hypot(dx, dy) / 108);
    selected = '#' + hsv(hue, saturation, brightness.value / 100).map(n => n.toString(16).padStart(2, '0')).join('');
    updateColour();
  }
  function updateColour() {
    native.value = selected;
    hex.value = selected.toUpperCase();
    root.style.setProperty('--your-colour', selected);
    const channels = [1, 3, 5].map(i => parseInt(selected.slice(i, i + 2), 16) / 255)
      .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
    const luminance = .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2];
    root.style.setProperty('--button-text', luminance > .179 ? '#102025' : '#ffffff');
    const angle = hue * Math.PI / 180;
    marker.style.left = `${50 + Math.cos(angle) * saturation * 49}%`;
    marker.style.top = `${50 + Math.sin(angle) * saturation * 49}%`;
  }
  function fromHex(value) {
    if (!/^#[0-9a-f]{6}$/i.test(value)) return false;
    selected = value.toLowerCase();
    const rgb = [1, 3, 5].map(i => parseInt(selected.slice(i, i + 2), 16) / 255);
    const max = Math.max(...rgb), min = Math.min(...rgb), delta = max - min;
    saturation = max ? delta / max : 0;
    hue = delta ? (max === rgb[0] ? (rgb[1] - rgb[2]) / delta : max === rgb[1] ? 2 + (rgb[2] - rgb[0]) / delta : 4 + (rgb[0] - rgb[1]) / delta) * 60 : 0;
    hue = (hue + 360) % 360;
    brightness.value = Math.max(45, Math.round(max * 100));
    paintWheel(); updateColour(); return true;
  }
  wheel.addEventListener('pointerdown', event => { wheel.setPointerCapture(event.pointerId); chooseFromWheel(event); });
  wheel.addEventListener('pointermove', event => { if (wheel.hasPointerCapture(event.pointerId)) chooseFromWheel(event); });
  native.addEventListener('input', () => fromHex(native.value));
  hex.addEventListener('change', () => { if (!fromHex(hex.value)) updateColour(); });
  brightness.addEventListener('input', () => { paintWheel(); selected = '#' + hsv(hue, saturation, brightness.value / 100).map(n => n.toString(16).padStart(2, '0')).join(''); updateColour(); });
  get('start-game').addEventListener('click', () => {
    if (!fromHex(hex.value)) { hex.setCustomValidity('Enter a six-digit hex colour.'); hex.reportValidity(); hex.setCustomValidity(''); return; }
    const rgb = [1, 3, 5].map(i => parseInt(selected.slice(i, i + 2), 16));
    const tooDark = Math.max(...rgb) < 90 || Math.hypot(...rgb.map(c => c - 48)) < 70;
    get('colour-error').hidden = !tooDark;
    if (!tooDark) onStart(selected);
  });
  get('play-again').addEventListener('click', onRestart);
  paintWheel(); fromHex(selected);
  return {
    showAim(x1, y1, x2, y2, colour = 'var(--your-colour)') {
      const line = get('aim-guide');
      const dx = x2 - x1, dy = y2 - y1;
      line.style.setProperty('--aim-colour', colour);
      line.hidden = Math.hypot(dx, dy) < 12;
      line.style.left = `${x1}px`;
      line.style.top = `${y1}px`;
      line.style.width = `${Math.hypot(dx, dy)}px`;
      line.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
    },
    hideAim() { get('aim-guide').hidden = true; },
    start(human, computer) {
      get('setup-overlay').hidden = true;
      get('match-bar').hidden = false;
      get('human-dot').style.background = human;
      get('computer-dot').style.background = computer;
      get('human-hex').textContent = human.toUpperCase();
      get('computer-hex').textContent = computer.toUpperCase();
      root.style.setProperty('--computer-colour', computer);
    },
    update({ phase, player, round, remaining, scores, count }) {
      get('round-label').textContent = phase === 'preparing' ? 'PREPARING ARENA' : `ROUND ${Math.min(round, 6)} / 6`;
      get('human-card').classList.toggle('active', player === 'human' && phase === 'turn');
      get('computer-card').classList.toggle('active', player === 'computer' && phase === 'turn');
      root.querySelector('.turn-status').classList.toggle('computer-turn', player === 'computer' && phase === 'turn');
      get('human-score').textContent = scores.human;
      get('computer-score').textContent = scores.computer;
      get('turn-label').textContent = phase === 'preparing' ? 'GET READY' : phase === 'settling' ? 'CUBES SETTLING' : player === 'human' ? 'YOUR TURN' : 'COMPUTER TURN';
      get('timer').innerHTML = phase === 'turn' ? `${Math.ceil(remaining)}<span>s</span>` : '—';
      get('turn-hint').textContent = phase === 'turn' ? player === 'human' ? 'DRAG & RELEASE' : 'CHOOSING A SHOT' : 'PLEASE WAIT';
      const gain = get('gain');
      gain.textContent = count > 0 ? `+${count}` : '';
      gain.style.color = player === 'computer' ? 'var(--computer-colour)' : 'var(--your-colour)';
    },
    finish(scores) {
      const title = scores.human === scores.computer ? 'It’s a draw.' : scores.human > scores.computer ? 'You win.' : 'Computer wins.';
      get('result-title').textContent = title;
      get('result-detail').textContent = `You claimed ${scores.human} cubes. The computer claimed ${scores.computer}.`;
      get('result-overlay').hidden = false;
    },
    dispose() { root.remove(); },
  };
}
