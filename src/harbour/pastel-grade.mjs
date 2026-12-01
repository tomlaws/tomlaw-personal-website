// Display-space grade shared by the existing WebGL output and WebGPU graph.
// Keep clear summer colour separation with a restrained blue shadow lift.
// The surface palette supplies the pastels. No LUT or extra pass.
export const PASTEL = Object.freeze({
  saturation: .98, contrast: .96,
  lift: Object.freeze([.02, .025, .035]),
  tint: Object.freeze([.015, .01, -.005]),
});

export function pastelStrength(night) {
  const t = Math.max(0, Math.min(1, (night - .15) / .60));
  return 1 - t * t * (3 - 2 * t);
}

export const pastelGLSL = `
vec3 harbourPastel(vec3 colour) {
  float luminance = dot(colour, vec3(.2126, .7152, .0722));
  vec3 rich = mix(vec3(luminance), colour, ${PASTEL.saturation.toFixed(2)});
  return clamp(rich * ${PASTEL.contrast.toFixed(2)}
    + vec3(${PASTEL.lift.join(', ')})
    + luminance * vec3(${PASTEL.tint.join(', ')}), 0., 1.);
}`;
