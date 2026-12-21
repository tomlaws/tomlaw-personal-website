import { PLATFORM_SIZE } from './physics.js';

// The hand has fixed ends; moving beyond either end cannot wrap around.
export function handOffset(index, selected, count) {
  return count ? index - selected : 0;
}

export function movingHandOffset(index, position, count) {
  return count ? index - position : 0;
}

export function draggedHandPosition(start, distance, spacing, count = Infinity) {
  return Math.max(0, Math.min(Math.max(0, count - 1), start - distance / Math.max(1, spacing)));
}

export function nearestHandIndex(position, count) {
  return Math.max(0, Math.min(count - 1, Math.round(position)));
}

export function createBalancedDecks(random = Math.random) {
  const cubes = Array.from({ length: 6 }, () => ({ number: 1 + Math.floor(random() * 6), fire: false }));
  let eligible = cubes.filter(cube => cube.number > 1);
  if (!eligible.length) {
    cubes[Math.floor(random() * cubes.length)].number = 2 + Math.floor(random() * 5);
    eligible = cubes.filter(cube => cube.number > 1);
  }
  eligible[Math.floor(random() * eligible.length)].fire = true;
  function shuffle() {
    const deck = cubes.map(cube => ({ ...cube }));
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  }
  return { human: shuffle(), computer: shuffle() };
}

export function createMatch({ simulation, humanColour, computerColour, onChange, onFinish, onAutomaticThrow, random = Math.random, startingRandom = random }) {
  const colours = { human: humanColour, computer: computerColour };
  const decks = createBalancedDecks(random);
  const firstPlayer = startingRandom() < .5 ? 'human' : 'computer';
  const state = { phase: 'preparing', player: firstPlayer, round: 1, remaining: 10, count: 0,
    scores: { human: 0, computer: 0 }, deadline: 0, computerAt: 0,
    humanHand: decks.human, selectedIndex: 2, shotContacted: false };
  let readyIndex = 0;
  let finished = false;
  let shotStartScore = 0;
  let settledSince = null;
  function scores() {
    const score = { human: 0, computer: 0 };
    for (const body of simulation.bodies) {
      const player = body.userData.player;
      if (!(player in score)) continue;
      if (body.userData.landed === false) continue;
      const p = body.translation();
      if (p.y >= -.15 && Math.abs(p.x) <= PLATFORM_SIZE / 2 + .35 && Math.abs(p.z) <= PLATFORM_SIZE / 2 + .35) score[player]++;
    }
    return score;
  }
  function startTurn(now) {
    state.phase = 'turn';
    state.remaining = 10;
    state.count = 0;
    state.shotContacted = false;
    state.deadline = now + 10000;
    state.computerAt = now + 1250;
    simulation.setReadyColour(colours[state.player], state.player);
    if (state.player === 'human') readyIndex = Math.min(state.selectedIndex, decks.human.length - 1);
    else {
      // Save the spreading cube for a contested board when possible; otherwise
      // use the highest available number to make a purposeful shot.
      const hand = decks.computer;
      const special = hand.findIndex(cube => cube.fire);
      readyIndex = special >= 0 && (state.scores.human >= 3 || hand.length === 1)
        ? special : hand.reduce((best, cube, index) =>
          !cube.fire && (hand[best].fire || cube.number > hand[best].number) ? index : best, 0);
    }
    const cube = decks[state.player][readyIndex];
    simulation.setReadyCube(cube.number, cube.fire);
  }
  function nextTurn(now) {
    if (state.player === firstPlayer) state.player = firstPlayer === 'human' ? 'computer' : 'human';
    else if (state.round < 6) { state.player = firstPlayer; state.round++; }
    else {
      state.phase = 'finished';
      state.scores = scores();
      finished = true;
      onChange(state);
      onFinish(state.scores);
      return;
    }
    startTurn(now);
  }
  return {
    state,
    selectCube(index) {
      if (state.phase !== 'turn' || state.player !== 'human' || !Number.isInteger(index) || index < 0 || index >= decks.human.length) return false;
      if (readyIndex === index) return true;
      readyIndex = state.selectedIndex = index;
      const cube = decks.human[index];
      simulation.setReadyCube(cube.number, cube.fire);
      onChange(state);
      return true;
    },
    submit() {
      if (state.phase !== 'turn') return false;
      // Snapshot the actual arena score before the queued projectile moves.
      shotStartScore = scores()[state.player];
      settledSince = null;
      state.count = 0;
      state.shotContacted = false;
      decks[state.player].splice(readyIndex, 1);
      if (state.player === 'human') state.selectedIndex = Math.min(readyIndex, Math.max(0, decks.human.length - 1));
      state.phase = 'settling';
      state.remaining = 0;
      return true;
    },
    tick(now) {
      if (finished) return;
      simulation.drainColourEvents();
      state.scores = scores();
      if (state.phase === 'settling') {
        state.count = state.scores[state.player] - shotStartScore;
        state.shotContacted = Boolean(simulation.shotContacted);
      }
      if (state.phase === 'preparing' && !simulation.active) startTurn(now);
      else if (state.phase === 'settling') {
        if (simulation.active) settledSince = null;
        else if (settledSince === null) settledSince = now;
        else if (now - settledSince >= 650) nextTurn(now);
      }
      else if (state.phase === 'turn') {
        state.remaining = Math.max(0, (state.deadline - now) / 1000);
        if (now >= state.deadline || (state.player === 'computer' && now >= state.computerAt)) onAutomaticThrow(state.player);
      }
      if (!finished) onChange(state);
    },
  };
}
