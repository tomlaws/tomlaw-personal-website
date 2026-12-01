const hongKongDay=new Intl.DateTimeFormat('en-CA',{
  timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit',
});

export const isMapOnly=search=>new URLSearchParams(search).get('mapOnly')==='1';

// Manual time is scoped to the map-only view. A missing/invalid value keeps
// the normal live clock. Accept 24-hour H or HH:MM for easy phone URL edits.
export function mapTimeDate(search,now=new Date()){
  if(!isMapOnly(search))return now;
  const value=new URLSearchParams(search).get('time')?.trim()??'';
  const match=/^([01]?\d|2[0-3])(?::([0-5]\d))?$/.exec(value);
  if(!match)return now;
  const parts=Object.fromEntries(hongKongDay.formatToParts(now).map(part=>[part.type,part.value]));
  return new Date(Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day),Number(match[1])-8,Number(match[2]??0)));
}
