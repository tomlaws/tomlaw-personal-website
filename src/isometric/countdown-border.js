// Animate the remaining turn time without rendering a new frame in JavaScript.
export function createCountdownBorder(outline, durationSeconds) {
  const stroke = outline.querySelector('rect');
  let active = false;
  let reduced = false;
  let animation;
  let animationDuration = 0;

  function cancel() {
    animation?.cancel();
    animation = undefined;
  }

  return {
    update(isActive, remaining, reducedMotion = false) {
      if (!isActive) {
        if (active) cancel();
        active = false;
        outline.toggleAttribute('hidden', true);
        return;
      }
      outline.toggleAttribute('hidden', false);
      const seconds = Math.max(0, Math.min(durationSeconds, remaining));
      const offset = 100 * (1 - seconds / durationSeconds);
      // Correct for browsers that suspend animations while a tab is hidden.
      const drifted = animation && Number.isFinite(animation.currentTime) &&
        Math.abs(animationDuration - animation.currentTime - seconds * 1000) > 750;
      if (reducedMotion || typeof stroke.animate !== 'function') {
        if (animation) cancel();
        stroke.style.strokeDashoffset = String(offset);
      } else if (!active || reduced !== reducedMotion || drifted) {
        cancel();
        stroke.style.strokeDashoffset = String(offset);
        if (seconds > 0) {
          animationDuration = seconds * 1000;
          animation = stroke.animate([
            { strokeDashoffset: offset }, { strokeDashoffset: 100 },
          ], { duration: animationDuration, easing: 'linear', fill: 'forwards' });
        }
      }
      reduced = reducedMotion;
      active = true;
    },
    dispose() { cancel(); outline.toggleAttribute('hidden', true); active = false; },
  };
}
