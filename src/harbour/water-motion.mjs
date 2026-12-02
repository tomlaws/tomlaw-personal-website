// Calm crossing ripples shared by GLSL, TSL and the bounds checks. The water
// geometry stays flat; one existing reflection sample receives a tiny offset.
export const WATER_RIPPLES=Object.freeze({
  a:Object.freeze([5.1,3.7,.65]),b:Object.freeze([-3.9,6.2,-.43]),bend:.55,edge:.65,
  x:Object.freeze([.022,.009]),z:Object.freeze([-.007,.018]),light:Object.freeze([.035,.020]),
});
const tau=Math.PI*2;
export function updateWaterPhase(target,elapsed){
  const time=Number.isFinite(elapsed)?Math.max(0,elapsed):0;
  target.x=((time*WATER_RIPPLES.a[2])%tau+tau)%tau;
  target.y=((time*WATER_RIPPLES.b[2])%tau+tau)%tau;
  return target;
}
export function sampleWaterRipple(x,z,phase,{center=[0,0],halfSize=12}={},amount=1){
  const p=x-center[0],q=z-center[1],distance=Math.min(halfSize-Math.abs(p),halfSize-Math.abs(q));
  let edge=Math.max(0,Math.min(1,distance/WATER_RIPPLES.edge));edge=edge*edge*(3-2*edge)*amount;
  const a=Math.sin(p*WATER_RIPPLES.a[0]+q*WATER_RIPPLES.a[1]+phase.x);
  const b=Math.sin(p*WATER_RIPPLES.b[0]+q*WATER_RIPPLES.b[1]+phase.y+a*WATER_RIPPLES.bend);
  return {x:(a*WATER_RIPPLES.x[0]+b*WATER_RIPPLES.x[1])*edge,
    z:(a*WATER_RIPPLES.z[0]+b*WATER_RIPPLES.z[1])*edge,
    light:(a*WATER_RIPPLES.light[0]+b*WATER_RIPPLES.light[1])*edge};
}
export const waterRippleGLSL=`
vec3 harbourWaterRipple(vec2 worldXZ,vec2 phase,vec3 bounds,float amount){
  if(amount<=0.)return vec3(0.);
  vec2 p=worldXZ-bounds.xy;
  float edge=smoothstep(0.,${WATER_RIPPLES.edge},min(bounds.z-abs(p.x),bounds.z-abs(p.y)))*amount;
  float a=sin(p.x*${WATER_RIPPLES.a[0]}+p.y*${WATER_RIPPLES.a[1]}+phase.x);
  float b=sin(p.x*${WATER_RIPPLES.b[0]}+p.y*${WATER_RIPPLES.b[1]}+phase.y+a*${WATER_RIPPLES.bend});
  return vec3(a*${WATER_RIPPLES.x[0]}+b*${WATER_RIPPLES.x[1]},
    a*${WATER_RIPPLES.z[0]}+b*${WATER_RIPPLES.z[1]},
    a*${WATER_RIPPLES.light[0]}+b*${WATER_RIPPLES.light[1]})*edge;
}`;
