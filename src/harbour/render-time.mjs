import {harbourTime} from '../hong-kong-time.mjs';
import {mapTimeDate} from './map-mode.mjs';

export function renderTime(search=globalThis.location?.search??'',now=new Date()){
  return harbourTime(mapTimeDate(search,now));
}
