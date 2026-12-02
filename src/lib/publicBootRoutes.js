// These read-only public routes can render while account verification runs.
// Administrative paths stay gated by the existing authentication workflow.
export function canRenderBeforeAuth(pathname = '/') {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/' || ['/tournament','/player','/players','/matches','/match-centre','/live','/discover','/about','/contact','/how-it-works','/privacy-policy','/terms-and-conditions'].includes(path)) return true;
  if (/\/(admin|manage|settings|operators|imports)(\/|$)/i.test(path)) return false;
  return /^\/(waug|waug2026|fasu|babcock)(\/|$)/.test(path)
    || /^\/competition\/[^/]+$/.test(path)
    || /^\/competition\/waug-2026(\/|$)/.test(path)
    || /^\/(matches|match|clubs|club|blog)\/[^/]+$/.test(path);
}
