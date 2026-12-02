// Stable pseudo-random room schedules, baked before batching. Most rooms remain
// lit overnight. Times are normalized minutes since 20:00, wrapping at midnight.
export function windowSchedule(key){
  let state=2166136261;
  for(const character of key)state=Math.imul(state^character.charCodeAt(0),16777619);
  const random=()=>{state+=0x6d2b79f5;let x=state;x=Math.imul(x^x>>>15,x|1);x^=x+Math.imul(x^x>>>7,x|61);return((x^x>>>14)>>>0)/4294967296;};
  if(random()<.75)return [1,1];
  return [1+Math.floor(random()*539),540+Math.floor(random()*180)].map(minute=>Math.round(minute/1440*65535)/65535);
}
export function windowScheduleTime(clock){
  const match=/^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(clock??'');
  if(!match)return 1; // An absent clock preserves the original all-on appearance.
  return ((Number(match[1])*60+Number(match[2])+240)%1440)/1440;
}
export function windowIsOn(schedule,time){return !schedule||time<schedule[0]||time>=schedule[1];}
