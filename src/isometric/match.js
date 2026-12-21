import { PLATFORM_SIZE } from './physics.js';

export function createMatch({ simulation, humanColour, computerColour, onChange, onFinish, onAutomaticThrow }) {
  const colours = { human: humanColour, computer: computerColour };
  const state = { phase: 'preparing', player: 'human', round: 1, remaining: 10, count: 0,
    scores: { human: 0, computer: 0 }, deadline: 0, computerAt: 0 };
  let finished = false;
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
    state.deadline = now + 10000;
    state.computerAt = now + 1250;
    simulation.setReadyColour(colours[state.player], state.player);
  }
  function nextTurn(now) {
    if (state.player === 'human') state.player = 'computer';
    else if (state.round < 6) { state.player = 'human'; state.round++; }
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
    submit() {
      if (state.phase !== 'turn') return false;
      state.phase = 'settling';
      state.remaining = 0;
      return true;
    },
    tick(now) {
      if (finished) return;
      for (const event of simulation.drainColourEvents()) if (state.phase === 'settling' && event.player === state.player) state.count++;
      state.scores = scores();
      if (state.phase === 'preparing' && !simulation.active) startTurn(now);
      else if (state.phase === 'settling' && !simulation.active) nextTurn(now);
      else if (state.phase === 'turn') {
        state.remaining = Math.max(0, (state.deadline - now) / 1000);
        if (now >= state.deadline || (state.player === 'computer' && now >= state.computerAt)) onAutomaticThrow(state.player);
      }
      if (!finished) onChange(state);
    },
  };
}
