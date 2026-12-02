import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

export default function OAuthConsent() {
  const authorizationId = new URLSearchParams(window.location.search).get('authorization_id');
  const [details, setDetails] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!authorizationId) { setError('The connection request is missing.'); return; }
      const { data: user, error: userError } = await supabase.auth.getUser();
      if (!active) return;
      if (userError || !user.user) {
        window.location.replace(`/login?next=${encodeURIComponent(`/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}`)}`);
        return;
      }
      const { data, error: detailsError } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
      if (!active) return;
      if (detailsError || !data) { setError(detailsError?.message || 'This connection request has expired.'); return; }
      if (!('authorization_id' in data)) { window.location.replace(data.redirect_url); return; }
      setDetails(data);
    })();
    return () => { active = false; };
  }, [authorizationId]);

  const decide = async (approved) => {
    setPending(true);
    setError('');
    const { data, error: decisionError } = approved
      ? await supabase.auth.oauth.approveAuthorization(authorizationId)
      : await supabase.auth.oauth.denyAuthorization(authorizationId);
    if (decisionError || !data?.redirect_url) {
      setError(decisionError?.message || 'Could not finish the connection.');
      setPending(false);
      return;
    }
    window.location.replace(data.redirect_url);
  };

  return <main className="min-h-screen bg-[#080B10] text-white flex items-center justify-center px-5">
    <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#10151B] p-7 space-y-5">
      <div className="text-[#BFFE00] font-semibold tracking-widest">SKOR AFRICA</div>
      <h1 className="text-2xl font-semibold">Connect your account</h1>
      {error && <p role="alert" className="text-red-300">{error}</p>}
      {!details && !error && <p>Checking the connection request...</p>}
      {details && <>
        <p>{details.client?.name || 'An application'} is requesting access to your SKOR Africa account.</p>
        <p className="text-sm text-white/70">Requested permissions: {details.scope || 'Basic account access'}</p>
        <div className="flex gap-3">
          <button disabled={pending} onClick={() => decide(false)} className="rounded-lg border border-white/30 px-5 py-3">Deny</button>
          <button disabled={pending} onClick={() => decide(true)} className="rounded-lg bg-[#BFFE00] px-5 py-3 text-black font-semibold">Allow access</button>
        </div>
      </>}
    </div>
  </main>;
}
