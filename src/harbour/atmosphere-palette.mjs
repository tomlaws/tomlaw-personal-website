import {Color,MathUtils} from 'three';
import {harbourTheme} from '../harbour-theme.mjs';

// Share the displayed sky's warm hue across fill, environment and water.
// Only clock/slider changes update these colours.
export function skyTint(night,altitude){
  const theme=harbourTheme(night,altitude);
  const [red,,blue]=theme['--background-rgb'].split(',').map(Number);
  return {colour:new Color(theme['--background']),warmth:MathUtils.smoothstep(red-blue,6,32)};
}

export function harmoniseWaterSky(sky,night,altitude){
  const {colour,warmth}=skyTint(night,altitude);
  if(warmth===0)return sky;
  // Keep the existing sun lobe/direction and all reflected objects. Tint the
  // broad sky response, avoiding a concentrated sunset spot on the water.
  for(const [key,amount]of [['zenith',.30],['horizon',.60],['ground',.25],['cloudColor',.40]]){
    sky[key]=new Color(sky[key]).lerp(colour,warmth*amount);
  }
  return sky;
}

// A luminance-normalized sky colour tempers the old blue radiance at dusk.
// Apply it in the existing environment blend, retaining the PMREM roughness
// levels, reflected detail and luminance rather than repainting the facades.
export function environmentBalance(night,altitude){
  const {colour,warmth}=skyTint(night,altitude);
  const luminance=colour.r*.2126+colour.g*.7152+colour.b*.0722;
  return {colour:colour.multiplyScalar(1/Math.max(luminance,.001)),blend:warmth*.42};
}

// Ease in only after the approved warm dusk has passed. Dimming the water
// body separately leaves the captured ferry/window light contrast intact.
export function nightWaterGain(night){
  return MathUtils.lerp(1,.75,MathUtils.smoothstep(night,.65,1));
}
