import { useEffect, useRef } from 'react';

export default function usePullToRefresh(onRefresh) {
  const touchStartY = useRef(0);
  const scrolled = useRef(false);

  useEffect(() => {
    const handleTouchStart = (e) => {
      const element = document.querySelector('main') || window;
      const scrollPos = element.scrollTop || window.scrollY;
      touchStartY.current = e.touches[0].clientY;
      scrolled.current = scrollPos > 0;
    };

    const handleTouchMove = (e) => {
      const element = document.querySelector('main') || window;
      const scrollPos = element.scrollTop || window.scrollY;

      // Only trigger pull-to-refresh if at the top of the page
      if (scrollPos === 0 && !scrolled.current) {
        const touchY = e.touches[0].clientY;
        const distance = touchY - touchStartY.current;

        if (distance > 60) {
          onRefresh();
        }
      }
    };

    const handleTouchEnd = () => {
      scrolled.current = false;
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
    };
  }, [onRefresh]);
}