import { installPromptListeners } from '@/lib/installPrompt';
installPromptListeners();
import { installStaleMatchRecovery } from '@/lib/staleMatchRecovery';
import { installStaleAssetRecovery } from '@/lib/staleAssetRecovery';
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import GlobalErrorBoundary from '@/components/system/GlobalErrorBoundary.jsx'
import NetworkStatusBanner from '@/components/system/NetworkStatusBanner.jsx'
import { installGlobalObservability } from '@/lib/observability'
import '@/index.css'
import { registerSkorPWA } from '@/lib/pwaManager'
import { toast } from 'sonner'
import { installFriendlyToasts } from '@/lib/friendlyError'

installStaleAssetRecovery();
installFriendlyToasts(toast);
installStaleMatchRecovery();
installGlobalObservability()
registerSkorPWA()

ReactDOM.createRoot(document.getElementById('root')).render(
  <GlobalErrorBoundary>
    <NetworkStatusBanner />
    <App />
  </GlobalErrorBoundary>
)
