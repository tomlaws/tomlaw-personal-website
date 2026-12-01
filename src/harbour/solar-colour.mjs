import {Color,MathUtils} from 'three';
import {DAYLIGHT} from './coastal-lighting.mjs';

const noon=new Color(DAYLIGHT.sunColour),golden=new Color('#ffd08a'),moon=new Color('#a5b9ed');
// Warm the existing key light as the sun gets lower. Keep the fill neutral,
// so sun-facing surfaces read yellow while shaded facades retain their colour.
export function solarColour(night,altitude=50,target=new Color()){
  const height=Number.isFinite(altitude)?altitude:50;
  const gold=1-MathUtils.smoothstep(height,6,36);
  const t=MathUtils.clamp(night,0,1);
  return target.copy(noon).lerp(golden,gold).lerp(moon,t*t*t);
}
