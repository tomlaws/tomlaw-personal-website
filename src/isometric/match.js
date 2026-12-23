import { isArenaCube, isFallingAway, PLATFORM_SIZE } from './physics.js';
import { SPARK_FULL_HOLD_MS, sparkArrivalOffset } from './spark-timing.js';

export const TURN_SECONDS = 15;
export const MATCH_ROUNDS = 8;
export const MATCH_INTRO_MS = 1200;
export const TURN_SETTLE_MS = 550;
export const FIRE_REWARD_MS = 950;
export const SPARK_TRANSFER_MS = 800;
export const FIRE_COLOUR_THRESHOLD = 8;
const BIG_HIT_THRESHOLD = 4;
export const MAX_HAND_TOTAL_DIFFERENCE = 4;

// The hand has fixed ends; moving beyond either end cannot wrap around.
export function handOffset(index, selected, count) {
  return count ? index - selected : 0;
}

export function movingHandOffset(index, position, count) {
  return count ? index - position : 0;
}

// Desktop cubes grow with the viewport height, so their spacing must grow too.
export function handSpacingForViewport(width, unitsPerPixel) {
  if (width <= 600) return Math.min(78, Math.max(38, (width - 55) / 6));
  const cubeGap = Math.SQRT2 * .85 / Math.max(unitsPerPixel, .0001) + 10;
  return Math.min(Math.max(78, (width - 48) / 6), Math.max(78, cubeGap));
}

export function draggedHandPosition(start, distance, spacing, count = Infinity) {
  return Math.max(0, Math.min(Math.max(0, count - 1), start - distance / Math.max(1, spacing)));
}

export function nearestHandIndex(position, count) {
  return Math.max(0, Math.min(count - 1, Math.round(position)));
}

export function createRandomHands(random = Math.random) {
  const deal = () => Array.from({ length: MATCH_ROUNDS }, () => ({ number: 1 + Math.floor(random() * 6), fire: false }));
  const total = hand => hand.reduce((sum, cube) => sum + cube.number, 0);
  let human;
  for (let attempt = 0; attempt < 64; attempt++) {
    human = deal();
    const computer = deal();
    if (Math.abs(total(human) - total(computer)) <= MAX_HAND_TOTAL_DIFFERENCE) return { human, computer };
  }
  // Bound retries even for a pathological random source, while preserving a
  // valid independently mutable hand for each player.
  const computer = human.map(cube => ({ ...cube }));
  for (let i = computer.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [computer[i], computer[j]] = [computer[j], computer[i]];
  }
  return { human, computer };
}

export function arenaOwnership(bodies) {
  const ownership = { human: 0, computer: 0 };
  for (const body of bodies) {
    const player = body.userData.player;
    if (player in ownership && isArenaCube(body)) ownership[player]++;
  }
  return ownership;
}

export function matchResult(bodies) {
  const scores = arenaOwnership(bodies);
  const difference = scores.human - scores.computer;
  return { scores, winner: difference === 0 ? null : difference > 0 ? 'human' : 'computer' };
}

function emptyFeedback() {
  return { count: 0, takeovers: 0, knockouts: 0, shotContacted: false, shotLanded: false, fullSpread: false, bigHit: false, reward: null };
}

export function upgradeFireCube(hand, now, random = Math.random) {
  const eligible = hand.map((cube, index) => ({ cube, index }))
    .filter(({ cube }) => !cube.fire && cube.number >= 2 && cube.number <= 6);
  const total = eligible.reduce((sum, { cube }) => sum + 7 - cube.number, 0);
  if (!total) return null;
  let draw = random() * total;
  let index = eligible[eligible.length - 1].index;
  for (const candidate of eligible) {
    draw -= 7 - candidate.cube.number;
    if (draw < 0) { index = candidate.index; break; }
  }
  hand[index].fire = true;
  return { index, number: hand[index].number, startedAt: now };
}

// Score plausible impact points once per computer turn. Normal cubes prefer
// direct contacts, while fire cubes can capture through the actual contact graph.
export function chooseComputerShot(bodies, hand, difficulty = 0, random = Math.random, fireProgress = 0) {
  const arena = bodies.filter(isArenaCube);
  const positions = new Map(arena.map(body => [body, body.translation()]));
  const half = PLATFORM_SIZE / 2;
  const choices = [];
  for (const body of arena) {
    const position = positions.get(body);
    const nearby = arena.filter(other => {
      const p = positions.get(other);
      return Math.hypot(p.x - position.x, p.y - position.y, p.z - position.z) < 1.65;
    });
    const direct = nearby.filter(other => other.userData.player !== 'computer').length;
    const edgeTargets = nearby.filter(other => {
      const p = positions.get(other);
      return other.userData.player === 'human' && Math.max(Math.abs(p.x), Math.abs(p.z)) > half - 1.15;
    }).length;
    const connected = new Set(nearby);
    const frontier = [...nearby];
    for (let index = 0; index < frontier.length; index++) {
      for (const neighbour of frontier[index].userData.contacts ?? []) {
        if (!positions.has(neighbour) || connected.has(neighbour)) continue;
        connected.add(neighbour);
        frontier.push(neighbour);
      }
    }
    const chained = frontier.filter(other => other.userData.player !== 'computer').length;
    const edgeRisk = Math.max(0, Math.max(Math.abs(position.x), Math.abs(position.z)) - (half - 1.15));
    hand.forEach((cube, index) => {
      const captures = Math.min(cube.number, cube.fire ? chained : direct);
      // Estimate a successful landing and the same Big Hit bonus as a real throw.
      const earnsFire = fireProgress + cube.number - captures + 1 + Number(captures >= BIG_HIT_THRESHOLD) >= FIRE_COLOUR_THRESHOLD;
      const fireReward = earnsFire && hand.some(other => other !== cube && !other.fire && other.number > 1) ? .9 : 0;
      const score = captures + fireReward - .18 * (cube.number - captures) - .35 * Number(cube.fire)
        - .7 * edgeRisk + .3 * edgeTargets;
      choices.push({ index, position, score });
    });
  }
  if (!choices.length) {
    const index = hand.reduce((best, cube, i) => cube.number < hand[best].number ? i : best, 0);
    return { index, target: { x: 0, y: .8, z: 0 } };
  }
  choices.sort((a, b) => b.score - a.score);
  const level = Math.max(0, Math.min(2, Math.floor(difficulty)));
  const pool = Math.min(choices.length, [8, 3, 1][level]);
  const choice = choices[Math.floor(random() * pool)];
  const jitter = [1.4, .75, .25][level];
  const clamp = value => Math.max(-half + .45, Math.min(half - .45, value));
  return { index: choice.index, target: { x: clamp(choice.position.x + (random() - .5) * jitter),
    y: choice.position.y + 1, z: clamp(choice.position.z + (random() - .5) * jitter) } };
}

export function createMatch({ simulation, humanColour, computerColour, onChange, onFinish, onAutomaticThrow, onTakeover = () => {},
  onKnockout = () => {}, onSparkTransfer = () => {}, sparkTransferDuration = () => 0, random = Math.random, startingRandom = random, difficulty = 0, dealHands = createRandomHands }) {
  const colours = { human: humanColour, computer: computerColour };
  const decks = dealHands(random);
  const total = hand => hand.reduce((sum, cube) => sum + cube.number, 0);
  const difference = total(decks.human) - total(decks.computer);
  const byValue = difference !== 0;
  const firstPlayer = (byValue ? difference > 0 : startingRandom() < .5) ? 'human' : 'computer';
  const state = { phase: 'preparing', player: firstPlayer, round: 1, remaining: TURN_SECONDS,
    scores: { human: 0, computer: 0 }, fireProgress: { human: 0, computer: 0 }, deadline: 0, computerAt: 0,
    humanHand: decks.human, selectedIndex: 2, ...emptyFeedback(),
    computerTarget: null, winner: null };
  let readyIndex = 0;
  let finished = false;
  let activeShots = [];
  let watchedCubes = new Map();
  let settledSince = null;
  let introUntil = 0;
  function startTurn(now) {
    state.phase = 'turn';
    state.remaining = TURN_SECONDS;
    Object.assign(state, emptyFeedback());
    state.deadline = now + TURN_SECONDS * 1000;
    state.computerAt = now + 1250;
    state.computerTarget = null;
    simulation.setReadyColour(colours[state.player], state.player);
    if (state.player === 'human') readyIndex = Math.min(state.selectedIndex, decks.human.length - 1);
    else {
      const plan = chooseComputerShot(simulation.bodies, decks.computer, difficulty, random, state.fireProgress.computer);
      readyIndex = plan.index;
      state.computerTarget = plan.target;
    }
    const cube = decks[state.player][readyIndex];
    simulation.setReadyCube(cube.number, cube.fire);
  }
  function nextTurn(now) {
    if (state.round === MATCH_ROUNDS && state.player !== firstPlayer) {
      const result = matchResult(simulation.bodies);
      state.phase = 'finished';
      state.scores = result.scores;
      state.winner = result.winner;
      finished = true;
      onChange(state);
      onFinish(result);
      return;
    }
    if (state.player === firstPlayer) state.player = firstPlayer === 'human' ? 'computer' : 'human';
    else { state.player = firstPlayer; state.round++; }
    startTurn(now);
  }
  function addSpark(player, amount, feedback, now) {
    state.fireProgress[player] += amount;
    while (state.fireProgress[player] >= FIRE_COLOUR_THRESHOLD) {
      const reward = upgradeFireCube(decks[player], now, random);
      if (!reward) break;
      state.fireProgress[player] -= FIRE_COLOUR_THRESHOLD;
      feedback.reward = reward;
    }
  }
  function updateShot(shot, conversions, now) {
    const { feedback, player, id, number } = shot;
    const thrown = simulation.bodies.find(body => body.userData.shotId === id);
    if (thrown) {
      const position = thrown.translation();
      shot.lastPosition = { x: position.x, y: position.y, z: position.z };
    }
    for (const event of conversions) {
      if (event.shotId !== id || event.player !== player) continue;
      if ((event.previousPlayer !== null && event.previousPlayer !== (player === 'human' ? 'computer' : 'human')) ||
          !event.body || shot.captured.has(event.body)) continue;
      shot.captured.add(event.body);
      feedback.count++;
      if (event.previousPlayer === (player === 'human' ? 'computer' : 'human')) {
        feedback.takeovers++;
        onTakeover(event, now);
      }
    }
    if (!feedback.fullSpread && feedback.count >= number) feedback.fullSpread = true;
    if (!feedback.bigHit && feedback.count >= BIG_HIT_THRESHOLD) feedback.bigHit = true;
    feedback.shotContacted = simulation.shotStatus(id).contacted;
  }
  function updateKnockouts(settled, now) {
    if (!watchedCubes.size) return;
    const present = new Set(simulation.bodies);
    for (const [body, owner] of watchedCubes) {
      // A momentary excursion over the edge can recover. Award only a fall
      // below the cliff lip or a cube that remains off the arena at settlement.
      // A cube captured by this shot is no longer an opposing cube. Also
      // exclude captures still in progress, which already show our colour.
      if (present.has(body) && !isFallingAway(body) && !(settled && !isArenaCube(body))) continue;
      watchedCubes.delete(body);
      const shot = activeShots.find(candidate => candidate.player !== owner);
      if (!shot || body.userData.player !== owner || body.userData.pendingWave?.player === shot.player) continue;
      shot.feedback.knockouts++;
      onKnockout(body, now);
    }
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
    submit(origin) {
      if (state.phase !== 'turn') return false;
      const ids = simulation.shotIds;
      if (ids.length !== 1) return false;
      settledSince = null;
      Object.assign(state, emptyFeedback());
      const [cube] = decks[state.player].splice(readyIndex, 1);
      activeShots = [{ id: ids[0], number: cube.number, fire: cube.fire, player: state.player, feedback: state,
        captured: new Set(), sparksCredited: false, launchOrigin: origin ? { x: origin.x, y: origin.y, z: origin.z } : null }];
      watchedCubes = new Map(simulation.bodies.filter(body =>
        (body.userData.player === 'human' || body.userData.player === 'computer') && isArenaCube(body) &&
        activeShots.some(shot => shot.player !== body.userData.player)).map(body => [body, body.userData.player]));
      if (state.player === 'human') state.selectedIndex = Math.min(readyIndex, Math.max(0, decks.human.length - 1));
      state.phase = 'settling';
      state.remaining = 0;
      return true;
    },
    tick(now) {
      if (finished) return;
      let sparkEvent;
      const conversions = simulation.drainColourEvents();
      state.scores = arenaOwnership(simulation.bodies);
      const settled = (state.phase === 'preparing' || state.phase === 'settling') && simulation.arenaSettled;
      if (state.phase === 'settling') {
        for (const shot of activeShots) updateShot(shot, conversions, now);
        updateKnockouts(settled, now);
      }
      if (state.phase === 'preparing' && settled) {
        state.phase = 'intro';
        introUntil = now + MATCH_INTRO_MS;
      } else if (state.phase === 'intro' && now >= introUntil) startTurn(now);
      else if (state.phase === 'settling') {
        if (!settled) settledSince = null;
        else if (settledSince === null) {
          settledSince = now;
          for (const shot of activeShots) {
            shot.feedback.shotLanded = simulation.shotStatus(shot.id).landed;
            if (!shot.sparksCredited && !shot.sparkTransfer) {
              // The visible number counts completed colourings, and is cleared
              // by the physics engine at rest (even if the cube fell away).
              // Derive the remainder from the throw budget so it survives removal.
              const unused = Math.max(0, shot.number - shot.captured.size);
              const bonuses = [];
              if (shot.feedback.bigHit) bonuses.push('big-hit');
              if (shot.feedback.shotLanded) bonuses.push('landing');
              const amount = unused + bonuses.length;
              const duration = amount ? Math.max(0, sparkTransferDuration()) : 0;
              const progress = state.fireProgress[shot.player];
              const canWrap = decks[shot.player].some(cube => !cube.fire && cube.number > 1);
              shot.sparkTransfer = { amount, startedAt: now, duration, progress, canWrap, credited: 0, unlockAt: null };
              if (duration > 0) sparkEvent = { player: shot.player, unused, bonuses, duration,
                progress, canWrap, origin: shot.lastPosition ?? shot.launchOrigin };
            }
          }
        }
        for (const shot of activeShots) {
          const transfer = shot.sparkTransfer;
          if (shot.sparksCredited || !transfer) continue;
          if (!transfer.duration) {
            addSpark(shot.player, transfer.amount, shot.feedback, now);
            shot.sparksCredited = true;
            continue;
          }
          while (transfer.credited < transfer.amount) {
            if (transfer.unlockAt !== null) {
              if (now < transfer.unlockAt) break;
              addSpark(shot.player, 0, shot.feedback, now);
              transfer.unlockAt = null;
            }
            const arrival = transfer.startedAt + transfer.duration +
              sparkArrivalOffset(transfer.credited, transfer.progress, transfer.canWrap, FIRE_COLOUR_THRESHOLD);
            if (now < arrival) break;
            state.fireProgress[shot.player]++;
            transfer.credited++;
            if (transfer.canWrap && state.fireProgress[shot.player] === FIRE_COLOUR_THRESHOLD)
              transfer.unlockAt = arrival + SPARK_FULL_HOLD_MS;
          }
          if (transfer.credited === transfer.amount && transfer.unlockAt !== null && now >= transfer.unlockAt) {
            addSpark(shot.player, 0, shot.feedback, now);
            transfer.unlockAt = null;
          }
          if (transfer.credited === transfer.amount && transfer.unlockAt === null) shot.sparksCredited = true;
        }
        if (settled && settledSince !== null && now - settledSince >= TURN_SETTLE_MS &&
            activeShots.every(shot => shot.sparksCredited && (!shot.feedback.reward || now - shot.feedback.reward.startedAt >= FIRE_REWARD_MS))) nextTurn(now);
      }
      else if (state.phase === 'turn') {
        state.remaining = Math.max(0, (state.deadline - now) / 1000);
        if (now >= state.deadline || (state.player === 'computer' && now >= state.computerAt)) onAutomaticThrow(state.player);
      }
      if (!finished) onChange(state);
      // The landing badge must be visible before the UI measures the launch points.
      if (sparkEvent) onSparkTransfer(sparkEvent);
    },
  };
}
