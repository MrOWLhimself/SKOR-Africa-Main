import { useEffect, useMemo, useState } from 'react';

const numberOrZero = value => Number.isFinite(Number(value)) ? Number(value) : 0;

export function getMatchClockSeconds(match, now = Date.now()) {
  const base = Math.max(0, numberOrZero(match?.match_minute) * 60 + numberOrZero(match?.match_clock_second));
  if (!match?.match_clock_running || !match?.match_clock_anchor_at) return base;
  const anchor = new Date(match.match_clock_anchor_at).getTime();
  if (!Number.isFinite(anchor)) return base;
  return base + Math.max(0, Math.floor((now - anchor) / 1000));
}

export default function usePersistentMatchClock(match) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    setNow(Date.now());
    if (!match?.match_clock_running || !match?.match_clock_anchor_at) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [match?.id, match?.match_clock_running, match?.match_clock_anchor_at]);

  return useMemo(() => {
    const totalSeconds = getMatchClockSeconds(match, now);
    return {
      totalSeconds,
      minute: Math.floor(totalSeconds / 60),
      second: totalSeconds % 60,
      running: Boolean(match?.match_clock_running),
    };
  }, [match, now]);
}

