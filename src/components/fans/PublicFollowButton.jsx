import React, { useCallback, useEffect, useState } from 'react';
import { Bell, BellOff, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/AuthContext';

const TARGETS = {
  club: { table: 'club_followers', column: 'club_id' },
  player: { table: 'player_followers', column: 'player_id' },
};

export default function PublicFollowButton({ targetType, targetId, targetName, accent = '#BFFE00', initialCount = 0, onCountChange, variant }) {
  const { user, isAuthenticated, navigateToLogin } = useAuth();
  const config = TARGETS[targetType];
  const [following, setFollowing] = useState(false);
  const [followId, setFollowId] = useState(null);
  const [count, setCount] = useState(Number(initialCount || 0));
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [emailOptIn, setEmailOptIn] = useState(false);
  const [preferenceBusy, setPreferenceBusy] = useState(false);

  const publishCount = useCallback((value) => {
    const next = Math.max(0, Number(value || 0));
    setCount(next);
    onCountChange?.(next);
  }, [onCountChange]);

  const refresh = useCallback(async () => {
    if (!config || !targetId) return;
    setLoading(true);
    try {
      const { count: total, error: countError } = await supabase
        .from(config.table)
        .select('id', { count: 'exact', head: true })
        .eq(config.column, targetId);
      if (countError) throw countError;
      publishCount(total || 0);

      if (!user?.id) {
        setFollowing(false);
        setFollowId(null);
        return;
      }
      const { data, error } = await supabase
        .from(config.table)
        .select('id')
        .eq(config.column, targetId)
        .eq('user_id', user.id)
        .maybeSingle();
      if (error) throw error;
      setFollowing(Boolean(data?.id));
      setFollowId(data?.id || null);
      if (targetType === 'club' && data?.id) {
        const { data: pref } = await supabase.functions.invoke('club-fan-preferences-v7210', { body: { action: 'get', club_id: targetId } });
        setEmailOptIn(Boolean(pref?.data?.email_opt_in));
      } else if (targetType === 'club') setEmailOptIn(false);
    } catch (error) {
      console.error(`Could not load ${targetType} follow state`, error);
    } finally {
      setLoading(false);
    }
  }, [config, publishCount, targetId, targetType, user?.id]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    const sync = event => {
      const detail = event.detail || {};
      if (detail.targetType !== targetType || detail.targetId !== targetId) return;
      setFollowing(detail.following);
      setFollowId(detail.followId || null);
      publishCount(detail.count);
    };
    window.addEventListener('skor-follow-change', sync);
    return () => window.removeEventListener('skor-follow-change', sync);
  }, [publishCount, targetId, targetType]);

  const broadcast = (detail) => window.dispatchEvent(new CustomEvent('skor-follow-change', { detail: { targetType, targetId, ...detail } }));

  const toggle = async () => {
    if (!isAuthenticated || !user?.id) {
      navigateToLogin();
      return;
    }
    if (!config || !targetId || busy) return;
    setBusy(true);
    try {
      if (following && followId) {
        const { error } = await supabase.from(config.table).delete().eq('id', followId);
        if (error) throw error;
        setFollowing(false);
        setFollowId(null);
        setEmailOptIn(false);
        publishCount(count - 1);
        broadcast({ following: false, followId: null, count: count - 1 });
        toast.success(`You stopped following ${targetName}.`);
      } else {
        const payload = { [config.column]: targetId, user_id: user.id };
        if (targetType === 'player') {
          payload.created_by = user.id;
          payload.data = { player_id: targetId, user_id: user.id, player_name: targetName };
        }
        const { data, error } = await supabase.from(config.table).insert(payload).select('id').single();
        if (error) throw error;
        setFollowing(true);
        setFollowId(data.id);
        publishCount(count + 1);
        broadcast({ following: true, followId: data.id, count: count + 1 });
        toast.success(`You are now following ${targetName}.`);
      }
    } catch (error) {
      if (error?.code === '23505') await refresh();
      else toast.error(error?.message || 'The follow could not be updated.');
    } finally {
      setBusy(false);
    }
  };

  const setClubEmailPreference = async () => {
    if (targetType !== 'club' || !following || preferenceBusy) return;
    setPreferenceBusy(true);
    try {
      const next = !emailOptIn;
      const { data, error } = await supabase.functions.invoke('club-fan-preferences-v7210', { body: { action: 'set', club_id: targetId, email_opt_in: next, telegram_opt_in: true, source: 'public_club_profile' } });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error || 'Preference could not be updated.');
      setEmailOptIn(next);
      toast.success(next ? `Email updates from ${targetName} are on.` : `Email updates from ${targetName} are off.`);
    } catch (error) { toast.error(error?.message || 'Communication preference could not be updated.'); }
    finally { setPreferenceBusy(false); }
  };

  const Icon = busy || loading ? Loader2 : following ? BellOff : Bell;
  if (variant === 'athlete') return <button type="button" onClick={toggle} disabled={busy || loading} className={`ap-btn ${following ? 'ap-btn--ghost' : 'ap-btn--lime'}`} aria-pressed={following} aria-label={`${following ? 'Unfollow' : 'Follow'} ${targetName}`}>
    <Icon size={16} className={busy || loading ? 'animate-spin' : ''} aria-hidden="true" /><span>{following ? 'Following' : 'Follow'}</span><span aria-hidden="true">·</span><span className="tabular-nums">{count}</span>
  </button>;
  return <div className="flex flex-wrap items-center gap-2"><button type="button" onClick={toggle} disabled={busy || loading} className="inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-3 text-xs font-black uppercase tracking-wide transition disabled:cursor-wait disabled:opacity-60" style={{ background: following ? accent : 'rgba(0,0,0,.28)', borderColor: following ? accent : 'rgba(255,255,255,.2)', color: following ? '#061009' : '#fff' }} aria-pressed={following} aria-label={`${following ? 'Unfollow' : 'Follow'} ${targetName}`}>
    <Icon size={16} className={busy || loading ? 'animate-spin' : ''} />
    <span>{following ? 'Following' : 'Follow'}</span>
    <span className="rounded-full bg-black/15 px-2 py-0.5 tabular-nums">{count}</span>
  </button>{targetType === 'club' && following && <button type="button" onClick={setClubEmailPreference} disabled={preferenceBusy} className="min-h-11 rounded-xl border border-white/20 bg-black/25 px-4 py-3 text-xs font-black uppercase tracking-wide text-white disabled:opacity-60">{preferenceBusy ? 'Saving…' : emailOptIn ? 'Email updates: On' : 'Email updates: Off'}</button>}</div>;
}
