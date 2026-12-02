const groups = ['city','hkcec','peak','boc','ifc','street','wheel','tram','neon'];
const smooth = x => { x=Math.max(0,Math.min(1,x));return x*x*(3-2*x); };

// Slow, dim-only envelopes with different periods/phases. Nine CPU scalars
// drive existing uniforms/lights; no per-pixel oscillation or extra pass.
export function nightLightFactor(elapsed, group, amount=1, motion=true) {
  if (!motion || !Number.isFinite(elapsed) || elapsed<=0 || amount<=0) return 1;
  const index=Math.max(0,groups.indexOf(group)),period=15+(index*7%11),phase=index*2.399963;
  const wave=.8*(1-Math.cos(elapsed*Math.PI*2/period+phase))/2
    +.2*(1-Math.cos(elapsed*Math.PI*2/(period*1.73)+phase*.73))/2;
  return 1-(.20+index%3*.02)*smooth((amount-.45)/.45)*smooth(elapsed/6)*wave;
}

// A monotonic wall clock shared by the page and render workers. Hidden-tab
// recovery rejoins the same phase without a continuous message stream.
export function sharedLightTime(now=performance.timeOrigin+performance.now()){
  return Math.max(0,(now-Date.UTC(2026,0,1))/1000);
}
const projectGroups=['hkcec','boc','ifc','peak'];
export function projectLightGroup(name){
  if(name==='flixhk')return 'hkcec';if(name==='wordle')return 'boc';
  let hash=0;for(const letter of String(name))hash=(Math.imul(hash,31)+letter.charCodeAt(0))>>>0;
  return projectGroups[hash%projectGroups.length];
}
export function projectLightEnvelope(elapsed,started,motion=true){
  if(!motion)return 1;
  const age=Math.max(0,elapsed-started);
  return smooth(age/.25)*(1-smooth((age-.8)/2.2));
}

export function nightLightGroup(name='') {
  const text=name.toLowerCase();
  if(text.includes('hkcec'))return 'hkcec';
  if(text.includes('peak tower'))return 'peak';
  if(text.includes('boc')||text.includes('bank of china'))return 'boc';
  if(text.includes('ifc'))return 'ifc';
  if(text.includes('wheel')||text.includes('gondola'))return 'wheel';
  if(text.includes('tram'))return 'tram';
  return 'city';
}

export function createNightLightBreathing() {
  const factors=new Map(groups.map(name=>[name,{value:1}])),bindings=[];
  let amount=0,applied=false,project=null,started=0;
  return {
    setProject(group,elapsed){project=projectGroups.includes(group)?group:null;started=elapsed;},
    bind(target,property,group='city') { bindings.push({target,property,factor:factors.get(group)??factors.get('city'),base:target[property]}); },
    restore() { for(const b of bindings)b.target[b.property]=b.base;applied=false; },
    capture(value) { amount=value;for(const b of bindings)b.base=b.target[b.property];applied=false; },
    update(elapsed,motion=true) {
      const highlight=project?projectLightEnvelope(elapsed,started,motion):0;
      if(amount<=.45&&!applied&&!highlight)return;
      for(const [name,factor] of factors)factor.value=nightLightFactor(elapsed,name,amount,motion);
      for(const b of bindings){
        const signal=b.factor===factors.get(project)?highlight:0;
        const gain=b.factor.value+(1-b.factor.value)*signal;
        const dayWindow=amount<=.45&&b.base===0&&['value','emissiveIntensity'].includes(b.property) ? .06*signal : 0;
        b.target[b.property]=b.base*gain+dayWindow;
      }
      applied=(amount>.45&&motion&&elapsed>0)||highlight>0;
    },
  };
}
