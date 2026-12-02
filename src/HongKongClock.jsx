import React, { useEffect, useState } from 'react';
import { harbourTime } from './hong-kong-time.mjs';
import {harbourMood} from './harbour/night-atmosphere.mjs';

// A ticking clock should reconcile only its own text, not the repository list.
export function HongKongClock() {
  const [now, setNow] = useState(() => harbourTime());
  useEffect(() => {
    const update = () => { if (!document.hidden) setNow(harbourTime()); };
    const timer = setInterval(update, 1000);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return <div className="hk-clock">
    <span className="live-dot" data-harbour-pulse="street" aria-hidden="true" />
    <span>HONG KONG</span>
    <span className="hk-phase"><span aria-hidden="true">· </span>{harbourMood(now)}</span>
    <time dateTime={now.iso}>{now.clock}<small>HKT</small></time>
  </div>;
}
