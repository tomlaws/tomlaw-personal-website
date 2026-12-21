// In the fixed isometric view, screen-right points along +X/-Z and
// screen-down points along +X/+Z. Correct the vertical foreshortening.
export function throwFromDrag(start, end, viewportSize) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 12) return null;
  const fraction = distance / Math.max(1, viewportSize);
  const seconds = Math.max(.08, (end.time - start.time) / 1000);
  const strength = Math.min(8, 2 + 7 * fraction + 1.3 * fraction / seconds);
  const vertical = dy * Math.sqrt(3);
  const length = Math.hypot(dx, vertical) * Math.sqrt(2);
  return { x: strength * (dx + vertical) / length, z: strength * (-dx + vertical) / length };
}
