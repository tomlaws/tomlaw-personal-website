// Display-space grade shared by the existing WebGL output and WebGPU graph.
// Lift deep tones toward lavender and bright tones toward cream; retain colour
// separation instead of washing everything toward grey. No LUT or extra pass.
export const PASTEL = Object.freeze({
  saturation: 1.10, contrast: .90,
  lift: Object.freeze([.05, .04, .075]),
  tint: Object.freeze([.04, .035, -.015]),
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
