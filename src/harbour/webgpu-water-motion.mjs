import {sin,smoothstep,min,vec3} from 'three/tsl';
import {WATER_RIPPLES as w} from './water-motion.mjs';

// Called inside the existing reflection fragment graph; no normal texture,
// displaced geometry, extra sample, light or offscreen capture.
export function waterRippleNode(worldXZ,phase,bounds,amount){
  const p=worldXZ.sub(bounds.xy);
  const edge=smoothstep(0,w.edge,min(bounds.z.sub(p.x.abs()),bounds.z.sub(p.y.abs()))).mul(amount);
  const a=sin(p.x.mul(w.a[0]).add(p.y.mul(w.a[1])).add(phase.x)).toVar('seaRippleA');
  const b=sin(p.x.mul(w.b[0]).add(p.y.mul(w.b[1])).add(phase.y).add(a.mul(w.bend))).toVar('seaRippleB');
  return vec3(a.mul(w.x[0]).add(b.mul(w.x[1])),a.mul(w.z[0]).add(b.mul(w.z[1])),a.mul(w.light[0]).add(b.mul(w.light[1]))).mul(edge);
}
