// Orient the marker to the actual surface hit, including the sides of cubes.
export function impactMarker(surface, projectileCentre, project) {
  const { point, normal } = surface;
  const length = Math.hypot(normal.x, normal.y, normal.z) || 1;
  const n = { x: normal.x / length, y: normal.y / length, z: normal.z / length };
  const reference = Math.abs(n.y) < .9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
  const tangent = { x: n.y * reference.z - n.z * reference.y,
    y: n.z * reference.x - n.x * reference.z, z: n.x * reference.y - n.y * reference.x };
  const tangentLength = Math.hypot(tangent.x, tangent.y, tangent.z) || 1;
  tangent.x /= tangentLength; tangent.y /= tangentLength; tangent.z /= tangentLength;
  const bitangent = { x: n.y * tangent.z - n.z * tangent.y,
    y: n.z * tangent.x - n.x * tangent.z, z: n.x * tangent.y - n.y * tangent.x };
  // Rapier's contact witness can be an arbitrary corner of a flat face.
  // Project the cube centre onto that face instead, so the marker identifies
  // the throw's actual destination rather than a corner of the collider.
  const distance = (projectileCentre.x - point.x) * n.x + (projectileCentre.y - point.y) * n.y + (projectileCentre.z - point.z) * n.z;
  const position = { x: projectileCentre.x - n.x * distance + n.x * .015,
    y: projectileCentre.y - n.y * distance + n.y * .015, z: projectileCentre.z - n.z * distance + n.z * .015 };
  const centre = project(position);
  const impact = project(projectileCentre);
  const ring = Array.from({ length: 24 }, (_, index) => {
    const angle = index * Math.PI * 2 / 24;
    const a = Math.cos(angle) * .52, b = Math.sin(angle) * .52;
    return project({ x: position.x + tangent.x * a + bitangent.x * b,
      y: position.y + tangent.y * a + bitangent.y * b, z: position.z + tangent.z * a + bitangent.z * b });
  });
  return { centre, impact, ring };
}
