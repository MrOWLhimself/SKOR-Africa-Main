import React, { createContext, useState, useContext, useEffect, useRef } from 'react';
import { skor } from '@/api/skorClient';
import { supabase } from '@/lib/supabase';
import {useQueryClient} from '@tanstack/react-query';
import { reportPlatformError } from '@/lib/observability';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const queryClient=useQueryClient();
  const newsletterAttempts = useRef(new Set());
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [isLoadingPublicSettings, setIsLoadingPublicSettings] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [appPublicSettings, setAppPublicSettings] = useState(null);
  const [needsRoleSelection, setNeedsRoleSelection] = useState(false);

  useEffect(() => {
    checkAppState();

    // Keep isAuthenticated/user in sync with the real Supabase session at
    // all times, not just on initial page load. Without this, a sign-out
    // (or a session expiring, or signing out in another tab) clears the
    // actual session but leaves stale "logged in" state in the UI until
    // the next full page load.
    const { data: subscription } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        queryClient.removeQueries({predicate:q=>String(q.queryKey[0]).startsWith('waug-')});
        try{for(const key of Object.keys(sessionStorage)){if(key.startsWith('waug-result-draft:'))sessionStorage.removeItem(key);}}catch{/* Storage may be unavailable. */}
        setUser(null);
        setIsAuthenticated(false);
        setNeedsRoleSelection(false);
        setAuthChecked(true);
      } else if (event === 'SIGNED_IN' || event === 'USER_UPDATED' || event === 'TOKEN_REFRESHED') {
        // Supabase may emit SIGNED_IN again when a browser tab regains focus,
        // even though the user never left the session. Re-checking auth in
        // foreground mode would toggle the global loading screen, unmount the
        // current page, and wipe unsaved form state. Once the first auth check
        // has started, every session maintenance event must stay in background.
        checkUserAuth({ background: true });
      }
    });

    return () => {
      subscription?.subscription?.unsubscribe?.();
    };
  }, []);

  const checkAppState = async () => {
    setIsLoadingPublicSettings(true);
    setAuthError(null);
    try {
      await checkUserAuth();
    } catch (error) {
      void reportPlatformError(error, { source: 'auth', code: 'AUTH_APP_STATE_FAILURE' });
      setAuthError({
        type: 'unknown',
        message: error.message || 'An unexpected error occurred'
      });
      setIsLoadingAuth(false);
    } finally {
      setIsLoadingPublicSettings(false);
    }
  };

  const checkUserAuth = async ({ background = false } = {}) => {
    try {
      if (!background) setIsLoadingAuth(true);

      const authed = await skor.auth.isAuthenticated();
      if (!authed) {
        setUser(null);
        setIsAuthenticated(false);
        setNeedsRoleSelection(false);
        if (!background) setIsLoadingAuth(false);
        setAuthChecked(true);
        return;
      }

      const currentUser = await skor.auth.me();
      if (!currentUser) {
        setUser(null);
        setIsAuthenticated(false);
        setNeedsRoleSelection(false);
        if (!background) setIsLoadingAuth(false);
        setAuthChecked(true);
        return;
      }

      const role = currentUser.role;

      if (!role || role === 'user') {
        setUser(currentUser);
        setIsAuthenticated(true);
        setNeedsRoleSelection(true);
        if (!background) setIsLoadingAuth(false);
        setAuthChecked(true);
        return;
      }

      setUser(currentUser);
      setIsAuthenticated(true);
      setNeedsRoleSelection(false);
      if (!background) setIsLoadingAuth(false);
      setAuthChecked(true);

      if (currentUser?.email) {
        const newsletterKey = `skor-newsletter:${currentUser.id}`;
        let alreadyAttempted = newsletterAttempts.current.has(newsletterKey);
        try { alreadyAttempted ||= sessionStorage.getItem(newsletterKey) === "1"; } catch {}
        if (!alreadyAttempted) {
          newsletterAttempts.current.add(newsletterKey);
          try { sessionStorage.setItem(newsletterKey, "1"); } catch {}
          void (async () => {
            try {
              const { error } = await skor.supabase.rpc("ensure_newsletter_subscription", {
                p_name: currentUser.user_metadata?.full_name || currentUser.full_name || "",
                p_source: "registered_user",
              });
              if (error) throw error;
            } catch {
              // Best-effort only. Allow one retry on the next browser session,
              // but never spam the RPC during auth refresh/focus events.
              newsletterAttempts.current.delete(newsletterKey);
              try { sessionStorage.removeItem(newsletterKey); } catch {}
            }
          })();
        }
      }
    } catch (error) {
      void reportPlatformError(error, { source: 'auth', code: 'AUTH_CHECK_FAILURE', severity: 'warning' });
      if (!background) setIsLoadingAuth(false);
      setIsAuthenticated(false);
      setAuthChecked(true);

      if (error.status === 401 || error.status === 403) {
        setAuthError({
          type: 'auth_required',
          message: 'Authentication required'
        });
      }
    }
  };

  const logout = (shouldRedirect = true) => {
    setUser(null);
    setIsAuthenticated(false);
    
    if (shouldRedirect) {
      skor.auth.logout(window.location.href);
    } else {
      skor.auth.logout();
    }
  };

  const navigateToLogin = () => {
    skor.auth.redirectToLogin(window.location.href);
  };

  return (
    <AuthContext.Provider value={{ 
      user, 
      isAuthenticated, 
      isLoadingAuth,
      isLoadingPublicSettings,
      authError,
      appPublicSettings,
      authChecked,
      needsRoleSelection,
      logout,
      navigateToLogin,
      checkUserAuth,
      checkAppState
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
