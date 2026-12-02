import { useEffect, useState } from 'react';
import { getNetworkState, subscribeNetworkState } from '@/lib/networkState';

export default function NetworkStatusBanner() {
  const [state, setState] = useState(() => getNetworkState());
  const [restored, setRestored] = useState(false);

  useEffect(() => subscribeNetworkState((next) => {
    setState((previous) => {
      if (!previous.online && next.online) {
        setRestored(true);
        window.setTimeout(() => setRestored(false), 3500);
      }
      return next;
    });
  }), []);

  if (state.offline) {
    return <div role="status" aria-live="polite" className="fixed left-1/2 top-3 z-[9999] -translate-x-1/2 rounded-full border border-white/15 bg-black/90 px-4 py-2 text-xs font-semibold text-white shadow-xl backdrop-blur">Offline mode · showing saved data where available</div>;
  }
  if (restored) {
    return <div role="status" aria-live="polite" className="fixed left-1/2 top-3 z-[9999] -translate-x-1/2 rounded-full border border-white/15 bg-black/90 px-4 py-2 text-xs font-semibold text-white shadow-xl backdrop-blur">Connection restored · refreshing live data</div>;
  }
  return null;
}
