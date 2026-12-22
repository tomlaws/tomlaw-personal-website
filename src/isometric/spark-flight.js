import { sparkArrivalOffset } from './spark-timing.js';

// Each firefly lands as its corresponding point is credited.
export function flySpark(root, target, origin, colour, duration, amount = 1, progress = 0, canWrap = true) {
  const count = Number.isFinite(amount) ? Math.max(0, Math.floor(amount)) : 0;
  if (duration <= 0 || !origin || !count) return;
  const bounds = target.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const start = { x: Math.max(12, Math.min(window.innerWidth - 12, origin.x)),
    y: Math.max(12, Math.min(window.innerHeight - 12, origin.y)) };
  const slots = Array.from(target.querySelectorAll('.fire-progress-pips i'));
  for (let index = 0; index < count; index++) {
    const position = Math.max(0, Math.floor(progress)) + index;
    const slotIndex = slots.length ? (canWrap ? position % slots.length : Math.min(position, slots.length - 1)) : 0;
    const slotBounds = slots[slotIndex]?.getBoundingClientRect() ?? bounds;
    const end = { x: slotBounds.left + slotBounds.width / 2, y: slotBounds.top + slotBounds.height / 2 };
    const dx = end.x - start.x, dy = end.y - start.y;
    const lift = Math.min(70, Math.hypot(dx, dy) * .14);
    const distance = Math.hypot(dx, dy) || 1;
    const firefly = document.createElement('span');
    firefly.className = 'spark-flight';
    firefly.setAttribute('aria-hidden', 'true');
    firefly.style.setProperty('--spark-flight-colour', colour);
    root.append(firefly);
    const spread = (index - (count - 1) / 2) * 15;
    const transform = (t, scale) => {
      const arc = t === 1 ? 0 : Math.sin(Math.PI * t);
      const x = start.x + dx * t - dy / distance * spread * arc;
      const y = start.y + dy * t - lift * arc + dx / distance * spread * arc;
      return `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(${scale})`;
    };
    const animation = firefly.animate([
      { offset: 0, opacity: 0, transform: transform(0, .45) },
      { offset: .15, opacity: 1, transform: transform(.15, 1) },
      { offset: .5, opacity: 1, transform: transform(.5, 1) },
      { offset: .85, opacity: 1, transform: transform(.85, .85) },
      { offset: 1, opacity: 0, transform: transform(1, .3) },
    ], { duration, delay: sparkArrivalOffset(index, progress, canWrap, slots.length || 8),
      easing: 'ease-in-out', fill: 'both' });
    animation.finished.then(() => firefly.remove()).catch(() => firefly.remove());
  }
}
