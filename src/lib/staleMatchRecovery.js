let installed = false;

export function installStaleMatchRecovery() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('skor:stale-match-id', () => {
    // Clear React Query/local component state by reloading the current route.
    // The route then resolves the canonical fixture list from Supabase.
    window.setTimeout(() => window.location.reload(), 80);
  });
}
