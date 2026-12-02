// Verified 2026-12-02: https://www.thepeak.com.hk/en/the-peak-experience/the-peak-tram
// Daily, including Sundays/public holidays. The miniature has no live closure feed.
export const PEAK_TRAM_HOURS=Object.freeze({open:7*60+30,close:23*60,timeZone:'Asia/Hong_Kong'});
export function peakTramOperating(clock){
  const match=/^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(clock??'');
  if(!match)return false;
  const minutes=Number(match[1])*60+Number(match[2]);
  return minutes>=PEAK_TRAM_HOURS.open&&minutes<PEAK_TRAM_HOURS.close;
}
export function peakTramBoundaryDelay(iso){
  const now=Date.parse(iso);if(!Number.isFinite(now))return 30_000;
  const day=86400_000,local=((now+8*3600_000)%day+day)%day;
  const open=PEAK_TRAM_HOURS.open*60_000,close=PEAK_TRAM_HOURS.close*60_000;
  return local<open?open-local:local<close?close-local:day+open-local;
}
