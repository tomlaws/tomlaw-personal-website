import {nightLightFactor,sharedLightTime,projectLightEnvelope} from './harbour/night-light-breathing.mjs';
export {projectLightGroup} from './harbour/night-light-breathing.mjs';

// Update only tiny decorative elements, never inherited page styles or text.
// The city's workers read the same monotonic phase without frame messages.
export function createPageAtmosphere({root=document,night=()=>0}={}){
  const preference=matchMedia('(prefers-reduced-motion: reduce)');
  const dots=[...root.querySelectorAll('[data-harbour-pulse]')];
  let project=null,group=null,started=0,disposed=false;
  function opacity(node,value){const text=value.toFixed(3);if(node.style.opacity===''||Number(node.style.opacity)!==Number(text))node.style.opacity=text;}
  function sync(){
    if(disposed||document.hidden)return;
    const time=sharedLightTime(),amount=night(),motion=!preference.matches;
    for(const dot of dots)opacity(dot,nightLightFactor(time,dot.dataset.harbourPulse,amount,motion));
    if(project){
      const pulse=projectLightEnvelope(time,started,motion);
      opacity(project,(.22+.65*pulse)*nightLightFactor(time,group,amount,motion));
    }
  }
  const timer=setInterval(sync,250);
  document.addEventListener('visibilitychange',sync);preference.addEventListener('change',sync);sync();
  return {
    setProject(card,nextGroup){
      if(project)project.style.opacity='';
      project=card?.querySelector('.project-light')??null;group=nextGroup;started=sharedLightTime();sync();
    },
    sync,
    dispose(){
      if(disposed)return;disposed=true;clearInterval(timer);
      document.removeEventListener('visibilitychange',sync);preference.removeEventListener('change',sync);
      for(const dot of dots)dot.style.opacity='';if(project)project.style.opacity='';
    },
  };
}
