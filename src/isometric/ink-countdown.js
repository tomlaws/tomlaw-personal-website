// The arc is normalised to 100 units. Its tip and the bead both start at noon.
export function createInkCountdown(dial, durationSeconds) {
  const ink = dial.querySelector('.dial-ink');
  const arc = dial.querySelector('.dial-arc');
  const bead = dial.querySelector('.dial-bead');
  const duration = durationSeconds * 1000;
  const animations = [];

  function cancel() {
    for (const animation of animations) animation.cancel();
    animations.length = 0;
  }

  function hide() {
    cancel();
    dial.toggleAttribute('hidden', true);
  }

  return {
    update(active, remaining, reducedMotion = false) {
      if (!active) return hide();
      const fraction = Math.max(0, Math.min(1, remaining / durationSeconds));
      dial.toggleAttribute('hidden', false);
      ink.toggleAttribute('hidden', fraction === 0);
      if (reducedMotion || !arc.animate || !bead.animate) {
        cancel();
        arc.style.strokeDashoffset = String(100 * (1 - fraction));
        bead.style.transform = `rotate(${360 * fraction}deg)`;
        return;
      }

      const time = duration * (1 - fraction);
      if (!animations.length) {
        const timing = { duration, easing: 'linear', fill: 'both' };
        animations.push(
          arc.animate([{ strokeDashoffset: '0' }, { strokeDashoffset: '100' }], timing),
          bead.animate([{ transform: 'rotate(360deg)' }, { transform: 'rotate(0deg)' }], timing),
        );
      } else if (Math.abs(animations[0].currentTime - time) <= 750) {
        return;
      }
      // Seek both parts together after a suspended tab or a late turn update.
      for (const animation of animations) animation.currentTime = time;
    },
    dispose: hide,
  };
}
