// Build each reel from the actual values crossed, including carries and borrows.
export function scoreReels(previous, next) {
  const places = Math.max(String(previous).length, String(next).length);
  const direction = Math.sign(next - previous);
  return Array.from({ length: places }, (_, index) => {
    const place = places - index - 1;
    const divisor = 10 ** place;
    const from = Math.floor(previous / divisor), to = Math.floor(next / divisor);
    const digits = [];
    for (let value = from; ; value += direction) {
      digits.push(place > 0 && value === 0 ? '\u00a0' : String(value % 10));
      if (value === to) break;
    }
    return digits;
  });
}

export function createScoreOdometer(element, initialValue = 0) {
  let current = initialValue;
  let revision = 0;
  element.setAttribute('aria-label', String(initialValue));
  return {
    update(value, reducedMotion = false) {
      if (value === current) return;
      const previous = current;
      current = value;
      const currentRevision = ++revision;
      element.setAttribute('aria-label', String(value));
      if (reducedMotion || typeof element.animate !== 'function') {
        element.textContent = String(value);
        return;
      }
      const fragment = document.createDocumentFragment();
      const reels = scoreReels(previous, value);
      const animations = [];
      for (const digits of reels) {
        const window = document.createElement('span');
        window.className = 'score-wheel';
        window.setAttribute('aria-hidden', 'true');
        const reel = document.createElement('span');
        reel.className = 'score-reel';
        const ordered = value < previous ? [...digits].reverse() : digits;
        for (const digit of ordered) {
          const character = document.createElement('span');
          character.className = 'score-digit';
          character.textContent = digit;
          reel.append(character);
        }
        window.append(reel);
        fragment.append(window);
        if (digits.length > 1) {
          const distance = `translateY(-${digits.length - 1}em)`;
          const animation = reel.animate([
            { transform: value < previous ? distance : 'translateY(0)' },
            { transform: value < previous ? 'translateY(0)' : distance },
          ], { duration: 420, easing: 'cubic-bezier(.2,.75,.25,1)', fill: 'forwards' });
          animations.push(animation.finished.catch(() => {}));
        }
      }
      element.replaceChildren(fragment);
      Promise.all(animations).then(() => {
        if (revision === currentRevision) element.textContent = String(value);
      });
    },
  };
}
