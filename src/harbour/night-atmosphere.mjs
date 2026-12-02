const smooth=(a,b,value)=>{const t=Math.min(1,Math.max(0,(value-a)/(b-a)));return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t;

// Existing fog/bloom settings with a thin night veil. No extra scene pass.
export function nightAtmosphere(night){
  const t=Math.min(1,Math.max(0,night)),haze=smooth(.35,.95,t),mist=smooth(.45,.95,t);
  return {mist,fogColour:'#314455',near:mix(70,16,haze)+mist*6,far:mix(240,65,haze)-mist*10,
    strength:mix(.12,.62,t),threshold:mix(2.2,.70,t),radius:mix(.62,.90,haze)};
}

export function harbourMood(time){
  const hour=Number(time.clock.slice(0,2));
  return time.night>.7&&hour>=4&&hour<8?'Before dawn':time.phase;
}
