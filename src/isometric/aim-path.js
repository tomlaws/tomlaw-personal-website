// Clip every part of the screen-space trajectory against the ready cube's
// bounding circle, including curves that later cross back over the launcher.
export function clipAimPaths(points, radius) {
  if (points.length < 2) return [];
  const centre = points[0];
  const radiusSquared = Math.max(0, radius) ** 2;
  const paths = [];
  let current = null;
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1], to = points[i];
    const dx = to.x - from.x, dy = to.y - from.y;
    const x = from.x - centre.x, y = from.y - centre.y;
    const a = dx * dx + dy * dy;
    if (a < 1e-8) continue;
    const b = 2 * (x * dx + y * dy);
    const c = x * x + y * y - radiusSquared;
    const discriminant = b * b - 4 * a * c;
    const cuts = [0, 1];
    if (discriminant > 0) {
      const root = Math.sqrt(discriminant);
      for (const t of [(-b - root) / (2 * a), (-b + root) / (2 * a)]) {
        if (t > 0 && t < 1) cuts.push(t);
      }
    }
    cuts.sort((left, right) => left - right);
    const at = t => ({ x: from.x + dx * t, y: from.y + dy * t });
    for (let j = 1; j < cuts.length; j++) {
      const start = cuts[j - 1], end = cuts[j], middle = at((start + end) / 2);
      const outside = (middle.x - centre.x) ** 2 + (middle.y - centre.y) ** 2 >= radiusSquared;
      if (!outside) { current = null; continue; }
      const first = at(start), last = at(end);
      if (!current || Math.hypot(current.at(-1).x - first.x, current.at(-1).y - first.y) > .01) {
        current = [first];
        paths.push(current);
      }
      current.push(last);
    }
  }
  return paths;
}
