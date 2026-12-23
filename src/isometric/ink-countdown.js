// The tapered ends hold less ink per pixel than the middle of the cube.
// Sample this curve once, then let the browser move the surface between ticks.
function surfacePosition(elapsed) {
  const y = elapsed < 1 / 6 ? 13 * Math.sqrt(6 * elapsed)
    : elapsed > 5 / 6 ? 51 - 13 * Math.sqrt(6 * (1 - elapsed))
      : 13 + 37.5 * (elapsed - 1 / 6);
  return `translateY(${y}px)`;
}
const drain = Array.from({ length: 31 }, (_, index) => ({ transform: surfacePosition(index / 30) }));

export function createInkCountdown(cube, durationSeconds) {
  const level = cube.querySelector('.ink-level');
  let animation;

  function cancel() {
    animation?.cancel();
    animation = undefined;
  }

  function hide() {
    cancel();
    cube.toggleAttribute('hidden', true);
  }

  return {
    update(active, remaining, reducedMotion = false) {
      if (!active) return hide();
      cube.toggleAttribute('hidden', false);
      const elapsed = Math.max(0, Math.min(1, 1 - remaining / durationSeconds));
      if (reducedMotion || typeof level.animate !== 'function') {
        cancel();
        level.style.transform = surfacePosition(elapsed);
        return;
      }
      const duration = durationSeconds * 1000;
      const time = elapsed * duration;
      if (!animation) {
        animation = level.animate(drain, { duration, easing: 'linear', fill: 'both' });
        animation.currentTime = time;
      } else if (Math.abs(animation.currentTime - time) > 750) {
        // Catch up after a suspended tab without restarting the animation.
        animation.currentTime = time;
      }
    },
    dispose: hide,
  };
}
