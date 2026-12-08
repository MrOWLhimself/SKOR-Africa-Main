import { useEffect, useState } from 'react';
import { getNetworkState, subscribeNetworkState } from '@/lib/networkState';

export default function NetworkStatusBanner() {
  const [state, setState] = useState(() => getNetworkState());
  const [restored, setRestored] = useState(false);
  const [slow, setSlow] = useState(false);

  // 2G or data-saver: tell people once that pages may load slowly, instead of letting it look broken.
  useEffect(() => {
    const c = typeof navigator !== 'undefined' ? navigator.connection : null;
    if (!c) return undefined;
    let timer;
    const check = () => {
      const isSlow = c.saveData || ['slow-2g', '2g'].includes(c.effectiveType);
      setSlow(isSlow);
      clearTimeout(timer);
      if (isSlow) timer = setTimeout(() => setSlow(false), 6000);
    };
    check();
    c.addEventListener?.('change', check);
    return () => { clearTimeout(timer); c.removeEventListener?.('change', check); };
  }, []);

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
  if (slow) {
    return <div role="status" aria-live="polite" className="fixed left-1/2 top-3 z-[9999] -translate-x-1/2 rounded-full border border-white/15 bg-black/90 px-4 py-2 text-xs font-semibold text-white shadow-xl backdrop-blur">Slow connection · pages may take a little longer</div>;
  }
  return null;
}
