import {nightAtmosphere} from './harbour/night-atmosphere.mjs';
const blend = (a, b, t) =>
  a.map((value, i) => Math.round(value + (b[i] - value) * t));
const rgb = (values) => values.join(", ");
const luminance = values => values.map(value => {
  const channel = value / 255;
  return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
}).reduce((sum,value,index) => sum + value * [.2126,.7152,.0722][index],0);
const contrast = (a,b) => (Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
function readable(candidate, foreground, background, minimum = 4.5) {
  for(let step=0;step<=10;step++) {
    const colour = blend(candidate,foreground,step/10);
    if(contrast(colour,background)>=minimum)return colour;
  }
  return foreground;
}

export function harbourTheme(night,altitude=50) {
  const t = Math.min(1, Math.max(0, night));
  // Keep noon blue, then introduce just a faint warm tint in the early afternoon.
  // The subdued violet belongs only to the later twilight/night palette.
  const lowSun=Math.min(1,Math.max(0,(36-(Number.isFinite(altitude)?altitude:50))/26));
  const phase=t+(1-t)*lowSun*lowSun*(3-2*lowSun)*.18;
  const stops=[[0,[207,230,247]],[.025,[243,238,230]],[.12,[245,231,211]],[.25,[242,226,207]],[.40,[220,196,180]],[.85,[84,80,96]],[1,[5,18,31]]];
  const index=stops.findIndex(stop=>stop[0]>=phase);
  const [end,endColour]=stops[Math.max(0,index)], [start,startColour]=stops[Math.max(0,index-1)];
  const u=end===start?0:(phase-start)/(end-start);
  const background=blend(startColour,endColour,u*u*(3-2*u));
  // Text must not interpolate through the same grey as a dusk background.
  const lightText = luminance(background) < .179;
  let foreground = lightText ? [227,236,240] : [23,47,57];
  if(contrast(foreground,background)<4.5)foreground=lightText?[255,255,255]:[0,0,0];
  const muted = readable(lightText?[137,164,183]:[58,83,95],foreground,background);
  const accent = readable(lightText?[115,214,219]:[12,99,111],foreground,background,3);
  return {
    "--harbour-mist": String(nightAtmosphere(t).mist),
    "--background": `rgb(${rgb(background)})`,
    "--background-rgb": rgb(background),
    "--foreground": `rgb(${rgb(foreground)})`,
    "--muted": `rgb(${rgb(muted)})`,
    "--accent": `rgb(${rgb(accent)})`,
    "--rule": `rgba(${rgb(foreground)}, .16)`,
    colorScheme: lightText ? "dark" : "light",
  };
}
