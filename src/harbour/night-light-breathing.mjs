const groups = ['city','hkcec','peak','boc','ifc','street','wheel','tram','neon'];
const smooth = x => { x=Math.max(0,Math.min(1,x));return x*x*(3-2*x); };

// Small, dim-only envelopes with different periods/phases. Nine CPU scalars
// drive existing uniforms/lights; no per-pixel oscillation or extra pass.
export function nightLightFactor(elapsed, group, amount=1, motion=true) {
  if (!motion || !Number.isFinite(elapsed) || elapsed<=0 || amount<=0) return 1;
  const index=Math.max(0,groups.indexOf(group)),period=13+(index*7%13),phase=index*2.399963;
  const wave=.8*(1-Math.cos(elapsed*Math.PI*2/period+phase))/2
    +.2*(1-Math.cos(elapsed*Math.PI*2/(period*1.73)+phase*.73))/2;
  return 1-(.12+index%3*.02)*smooth((amount-.45)/.45)*smooth(elapsed/5)*wave;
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
  let amount=0,applied=false;
  return {
    bind(target,property,group='city') { bindings.push({target,property,factor:factors.get(group)??factors.get('city'),base:target[property]}); },
    restore() { for(const b of bindings)b.target[b.property]=b.base;applied=false; },
    capture(value) { amount=value;for(const b of bindings)b.base=b.target[b.property];applied=false; },
    update(elapsed,motion=true) {
      if(amount<=.45&&!applied)return;
      for(const [name,factor] of factors)factor.value=nightLightFactor(elapsed,name,amount,motion);
      for(const b of bindings)b.target[b.property]=b.base*b.factor.value;
      applied=amount>.45&&motion&&elapsed>0;
    },
  };
}
