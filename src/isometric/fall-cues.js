import { isArenaCube, isFallingAway } from './physics.js';

// Only cubes that were actually on the arena can fall off it. Keep this
// independent of scoring and knockout rewards.
export function createFallCueTracker() {
  const watched = new Map();
  return {
    update(bodies, onFall) {
      const present = new Set(bodies);
      for (const body of watched.keys()) if (!present.has(body)) watched.delete(body);
      for (const body of bodies) {
        const owner = body.userData.player;
        if (owner !== 'human' && owner !== 'computer') { watched.delete(body); continue; }
        if (!watched.has(body) && isArenaCube(body)) watched.set(body, false);
        if (watched.get(body) === false && isFallingAway(body)) {
          watched.set(body, true);
          onFall(body, owner);
        }
      }
    },
    clear() { watched.clear(); },
  };
}
