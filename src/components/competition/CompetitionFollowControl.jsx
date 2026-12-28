import TelegramAccountLink from "@/components/notifications/TelegramAccountLink";
import PushAlertsButton from "@/components/notifications/PushAlertsButton";
import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { supabase } from "@/lib/supabase";
import { Bell, BellRing, ChevronDown, Loader2, Mail, Radio, Smartphone, X } from "lucide-react";
import { toast } from "sonner";
import { enablePush, getPushState } from "@/lib/webPush";
import { trackCustomEvent } from "@/components/analytics/AnalyticsTracker";

import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";

const AC = "#BFFE00";

export default function CompetitionFollowControl({ competitionId, tournamentId, user, compact = false, label = "Follow" }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const { data: followers = [], isLoading } = useQuery({
    queryKey: ["competition-follow-control", competitionId, user?.id],
    queryFn: () => skor.entities.TournamentFollower.filter({ competition_id: competitionId, user_id: user.id }, "", 1),
    enabled: !!competitionId && !!user?.id,
  });
  const { data: followerCounts = [] } = useQuery({
    queryKey: ["competition-follow-count", competitionId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_public_tournament_follower_count", {
        p_competition_id: competitionId,
        p_tournament_id: null,
        p_game_id: null,
      });
      if (error) throw error;
      return data || [];
    },
    enabled: !!competitionId,
  });
  const followerCount = Number(followerCounts?.[0]?.follower_count || 0);
  const mine = useMemo(() => user ? followers.find((f) => String(f.user_id || "") === String(user.id || "") || (user.email && [f.follower_email, f.user_email].some((v) => String(v || "").toLowerCase() === user.email.toLowerCase()))) : null, [followers, user]);
  const [localPrefs, setLocalPrefs] = useState(null);
  const prefs = localPrefs || {
    notify_live: mine?.notify_live !== false,
    notify_goals: mine?.notify_goals !== false,
    notify_halftime: mine?.notify_halftime !== false,
    notify_fulltime: mine?.notify_fulltime !== false,
    notify_in_app: mine?.notify_in_app !== false,
    notify_push: mine?.notify_push !== false,
    notify_email: mine?.notify_email === true,
    notify_telegram: mine?.notify_telegram === true,
  };

  const refresh = () => qc.invalidateQueries({ queryKey: ["competition-follow-control", competitionId] });
  const follow = useMutation({
    mutationFn: async () => {
      if (!user) {
        const next = encodeURIComponent(window.location.pathname + window.location.search);
        window.location.href = `/login?next=${next}`;
        return null;
      }
      if (mine) return mine;
      return skor.entities.TournamentFollower.create({
        competition_id: competitionId,
        tournament_id: tournamentId || null,
        user_id: user.id,
        follower_email: user.email || "",
        follower_name: user.full_name || user.display_name || user.email || "Fan",
        user_email: user.email || "",
        user_name: user.full_name || user.display_name || user.email || "Fan",
        ...prefs,
      });
    },
    onSuccess: (record) => { if (record) { trackCustomEvent("competition_follow", { entity_type: "competition", entity_id: competitionId, tournament_id: tournamentId || null }); getPushState().then((st) => {
          if (st.supported && !st.subscribed && st.permission !== "denied") toast.success("Competition followed", { description: "Get goals and results on your lock screen?", duration: 10000, action: { label: "Turn on", onClick: () => enablePush(user?.id).then(() => toast.success("Phone alerts are on."), (e) => toast.error(e?.message || "Phone alerts could not be turned on.")) } });
          else toast.success("Competition followed");
        }, () => toast.success("Competition followed")); setOpen(true); refresh(); } },
    onError: (error) => toast.error(error?.message || "Could not follow competition"),
  });
  const unfollow = useMutation({
    mutationFn: () => mine ? skor.entities.TournamentFollower.delete(mine.id) : Promise.resolve(),
    onSuccess: () => { trackCustomEvent("competition_unfollow", { entity_type: "competition", entity_id: competitionId, tournament_id: tournamentId || null }); toast.success("Competition unfollowed"); setOpen(false); setLocalPrefs(null); refresh(); },
    onError: (error) => toast.error(error?.message || "Could not unfollow competition"),
  });
  const savePref = async (key, value) => {
    const next = { ...prefs, [key]: value };
    setLocalPrefs(next);
    if (!mine) return;
    try { await skor.entities.TournamentFollower.update(mine.id, { [key]: value }); trackCustomEvent("follow_preference_change", { entity_type: "competition", entity_id: competitionId, preference: key, enabled: value }); refresh(); }
    catch (error) { setLocalPrefs(prefs); toast.error(error?.message || "Could not update notification preference"); }
  };
  const busy = follow.isPending || unfollow.isPending;
  if (isLoading && !compact) return <div className="h-11 w-28 rounded-xl bg-white/[0.05] animate-pulse" />;

  return <div className="relative inline-flex">
    <button onClick={() => mine ? setOpen((v) => !v) : follow.mutate()} disabled={busy}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-bold transition ${compact ? "h-9 px-3 text-xs" : "h-11 px-4 text-sm"}`}
      style={{ background: mine ? "rgba(191,254,0,.12)" : "rgba(255,255,255,.07)", border: `1px solid ${mine ? "rgba(191,254,0,.5)" : "rgba(255,255,255,.12)"}`, color: mine ? AC : "rgba(255,255,255,.78)" }}>
      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : mine ? <BellRing className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
      {mine ? "Following" : label}
      {followerCount > 0 && <span className="text-[10px] opacity-55">{followerCount}</span>}
      {mine && <ChevronDown className={`w-3.5 h-3.5 transition ${open ? "rotate-180" : ""}`} />}
    </button>
    {mine && <Dialog open={open} onOpenChange={setOpen}><DialogContent showCloseButton={false} className="max-w-sm rounded-2xl border-white/10 bg-[#111820] p-4 text-left text-white">
      <div className="flex items-start justify-between gap-3 mb-4"><div><DialogTitle className="font-heading text-lg text-white">Following</DialogTitle><DialogDescription className="text-xs text-white/55 mt-1">Choose match moments and delivery channels.</DialogDescription></div><button onClick={() => setOpen(false)} className="w-7 h-7 rounded-full bg-white/5 flex items-center justify-center"><X className="w-3.5 h-3.5 text-white/50" /></button></div>
      <div className="space-y-1.5">
        {[['notify_live','Match start',Radio],['notify_goals','Goals',Bell],['notify_halftime','Half time',Smartphone],['notify_fulltime','Full time',TrophyIcon]].map(([key,text,Icon]) => <Preference key={key} label={text} Icon={Icon} value={prefs[key]} onChange={(v) => savePref(key,v)} />)}
      </div>
      <div className="h-px bg-white/[0.07] my-3" />
      <p className="text-[9px] uppercase tracking-[.13em] font-black text-white/30 mb-2">Channels</p>
      <Preference label="In-app notifications" Icon={Bell} value={prefs.notify_in_app} onChange={(v)=>savePref('notify_in_app',v)} />
      <Preference label="Web push" Icon={Smartphone} value={prefs.notify_push} onChange={(v)=>savePref('notify_push',v)} />{prefs.notify_push&&<PushAlertsButton className="mt-2 w-full"/>}
      <Preference label="Email" Icon={Mail} value={prefs.notify_email} onChange={(v)=>savePref('notify_email',v)} />
      <Preference label="Telegram" Icon={Radio} value={prefs.notify_telegram} onChange={(v)=>savePref('notify_telegram',v)} />
      <p className="mt-2 text-xs leading-5 text-white/55">Email uses your verified account address. Telegram requires a connected account.</p><TelegramAccountLink/>
      <button onClick={() => unfollow.mutate()} disabled={busy} className="mt-4 w-full h-9 rounded-xl border border-red-400/20 bg-red-400/[0.06] text-red-300 text-[10px] font-black uppercase tracking-wider">Unfollow competition</button>
    </DialogContent></Dialog>}
  </div>;
}

function TrophyIcon(props){ return <BellRing {...props} />; }
function Preference({ label, Icon, value, onChange }) {
  return <button role="switch" aria-checked={value} aria-label={label} onClick={() => onChange(!value)} className="min-h-11 w-full flex items-center gap-3 rounded-xl px-2.5 py-2 hover:bg-white/[0.035] text-left">
    <div className="w-7 h-7 rounded-lg bg-white/[0.05] flex items-center justify-center"><Icon className="w-3.5 h-3.5 text-white/55" /></div>
    <span className="flex-1 text-xs text-white/70">{label}</span>
    <span className="w-9 h-5 rounded-full relative transition" style={{ background: value ? AC : "rgba(255,255,255,.12)" }}><span className="absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all" style={{ left: value ? 18 : 2 }} /></span>
  </button>;
}
