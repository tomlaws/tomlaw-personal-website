// One compositor-friendly firefly; the match applies its charge on arrival.
export function flySpark(root, target, origin, colour, duration) {
  if (duration <= 0 || !origin) return;
  const bounds = target.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const start = { x: Math.max(12, Math.min(window.innerWidth - 12, origin.x)),
    y: Math.max(12, Math.min(window.innerHeight - 12, origin.y)) };
  const end = { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
  const dx = end.x - start.x, dy = end.y - start.y;
  const lift = Math.min(70, Math.hypot(dx, dy) * .14);
  const firefly = document.createElement('span');
  firefly.className = 'spark-flight';
  firefly.setAttribute('aria-hidden', 'true');
  firefly.style.setProperty('--spark-flight-colour', colour);
  root.append(firefly);
  const transform = (t, scale) => {
    const x = t === 1 ? end.x : start.x + dx * t;
    const y = t === 1 ? end.y : start.y + dy * t - Math.sin(Math.PI * t) * lift;
    return `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(${scale})`;
  };
  const animation = firefly.animate([
    { offset: 0, opacity: 0, transform: transform(0, .45) },
    { offset: .15, opacity: 1, transform: transform(.15, 1) },
    { offset: .5, opacity: 1, transform: transform(.5, 1) },
    { offset: .85, opacity: 1, transform: transform(.85, .85) },
    { offset: 1, opacity: 0, transform: transform(1, .3) },
  ], { duration, easing: 'ease-in-out', fill: 'forwards' });
  animation.finished.then(() => firefly.remove()).catch(() => firefly.remove());
}
