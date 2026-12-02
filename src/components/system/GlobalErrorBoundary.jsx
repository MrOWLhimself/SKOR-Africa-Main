import React from 'react';
import { reportPlatformError } from '@/lib/observability';
import { hardReload, isStaleAssetError, reloadForNewBuild } from '@/lib/staleAssetRecovery';

export default class GlobalErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError(error) {
    return { failed: true, staleAsset: isStaleAssetError(error) };
  }

  componentDidCatch(error, info) {
    // Old build files after a release: reload once to load the new build instead of showing an error.
    if (isStaleAssetError(error) && reloadForNewBuild()) return;
    void reportPlatformError(error, {
      source: 'frontend',
      code: 'REACT_ERROR_BOUNDARY',
      componentStack: info?.componentStack,
    });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="min-h-screen bg-background text-foreground grid place-items-center p-6">
        <section className="w-full max-w-xl rounded-3xl border border-border bg-card p-8 text-center shadow-xl">
          <p className="text-xs font-black uppercase tracking-[0.18em] text-primary">SKOR Africa</p>
          <h1 className="mt-3 text-2xl font-black">{this.state.staleAsset ? "A website update is available." : "This page hit an unexpected error."}</h1>
          <p className="mt-3 text-sm text-muted-foreground">The failure has been recorded for the system-health team. Reloading is safe and will not submit match actions twice.</p>
          <button type="button" onClick={() => (this.state.staleAsset ? hardReload() : window.location.reload())} className="mt-6 rounded-xl bg-primary px-5 py-3 text-sm font-black text-black">Reload page</button>
        </section>
      </main>
    );
  }
}
