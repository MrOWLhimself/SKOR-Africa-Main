import React, { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Award, CheckCircle2, Loader2, MapPin, MessageCircle, Share2, ShieldAlert, Target } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import { fanCheckin, origin } from "@/lib/matchday";
import { attendanceBadge } from "@/lib/matchdayRules";
import { supabase } from "@/lib/supabase";
import AlertsNudge from "@/components/notifications/AlertsNudge";

/** Fan scans the QR at the venue: checks in, earns attendance, and jumps into the match fan features. */
export default function FanCheckinPage() {
  const { matchId } = useParams();
  const [params] = useSearchParams();
  const key = params.get("k");
  const { user, isLoadingAuth } = useAuth();
  const [match, setMatch] = useState(null);
  const [state, setState] = useState({ step: "side" }); // side | busy | done | error
  const ran = useRef(false);
  usePageMeta({ title: "Match check-in | SKOR Africa" });
  useEffect(() => { supabase.from("matches").select("id,home_team_name,away_team_name,match_date,match_time,venue,tournament_id").eq("id", matchId).maybeSingle().then(({ data }) => setMatch(data)); }, [matchId]);

  const go = async (side) => {
    setState({ step: "busy" });
    try { const r = await fanCheckin(matchId, key, side); setState({ step: "done", r }); navigator.vibrate?.([40, 40, 80]); }
    catch (e) { setState({ step: "error", message: e.message }); }
  };
  useEffect(() => { if (!key && !ran.current) { ran.current = true; setState({ step: "error", message: "This link is missing its check-in code. Scan the QR at the venue." }); } }, [key]);

  const home = match?.home_team_name || "Home", away = match?.away_team_name || "Away";
  const r = state.r;
  const badge = r ? attendanceBadge(r.matches_attended) : null;
  const matchUrl = `/matches/${encodeURIComponent(matchId)}`;
  const share = async () => {
    const text = `I'm at ${home} vs ${away}! Checked in on SKOR Africa.`;
    const url = `${origin()}${matchUrl}?view=result&tab=fan`;
    if (navigator.share) { try { await navigator.share({ text, url }); return; } catch { /* fall back */ } }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`, "_blank", "noopener");
  };

  return (
    <div className="grid min-h-screen place-items-center bg-[#070B08] px-4 py-10 text-white">
      <div className="w-full max-w-sm text-center">
        <p className="inline-flex items-center gap-1.5 rounded-full bg-[#BFFE00]/10 px-3 py-1 text-xs font-black text-[#BFFE00]"><MapPin className="h-3.5 w-3.5" />Match day check-in</p>
        <h1 className="mt-3 text-2xl font-black">{home} <span className="text-white/40">vs</span> {away}</h1>
        {match && <p className="mt-1 text-xs text-white/50">{[match.venue, match.match_date, match.match_time].filter(Boolean).join(" · ")}</p>}

        {state.step === "side" && (
          <div className="mt-6 space-y-3">
            <p className="text-sm text-white/65">Who are you supporting today?</p>
            {[["home", home], ["away", away]].map(([s, n]) => <button key={s} type="button" disabled={isLoadingAuth} onClick={() => go(s)} className="min-h-14 w-full rounded-2xl border border-white/15 bg-white/[.04] text-base font-black hover:border-[#BFFE00]">{n}</button>)}
            <button type="button" disabled={isLoadingAuth} onClick={() => go(null)} className="min-h-11 w-full rounded-xl text-sm font-bold text-white/55">Just here to watch</button>
            {!user && !isLoadingAuth && <p className="text-xs text-white/45"><Link to={`/login?redirect=${encodeURIComponent(`/checkin/${matchId}?k=${key}`)}`} className="font-black text-[#BFFE00]">Sign in</Link> first to keep your attendance badges.</p>}
          </div>
        )}
        {state.step === "busy" && <Loader2 className="mx-auto mt-10 h-7 w-7 animate-spin text-[#BFFE00]" />}
        {state.step === "error" && <div className="mt-8"><ShieldAlert className="mx-auto h-10 w-10 text-amber-300" /><p className="mt-3 text-sm text-white/70">{state.message}</p></div>}
        {state.step === "done" && (
          <div className="mt-6">
            <CheckCircle2 className="mx-auto h-16 w-16 text-[#BFFE00]" />
            <p className="mt-3 text-2xl font-black">You're checked in!</p>
            <p className="mt-1 text-sm text-white/60">{r.fans_here} fan{r.fans_here === 1 ? "" : "s"} checked in at this match</p>
            {badge?.label && <div className="mx-auto mt-4 max-w-xs rounded-2xl border border-[#BFFE00]/30 bg-[#BFFE00]/10 p-3"><p className="text-[10px] font-black uppercase tracking-widest text-[#BFFE00]">{r.matches_attended} match{r.matches_attended === 1 ? "" : "es"} attended</p><p className="mt-0.5 text-lg font-black">{badge.label}</p>{badge.next && <p className="text-xs text-white/55">{badge.next.left} more for “{badge.next.label}”</p>}</div>}
            {!r.signed_in && <p className="mt-3 text-xs text-white/50"><Link to={`/login?redirect=${encodeURIComponent(`/checkin/${matchId}?k=${key}`)}`} className="font-black text-[#BFFE00]">Sign in</Link> to save this to your fan profile.</p>}
            <AlertsNudge className="mt-5" reason="Get an alert when Fan Man of the Match voting opens at full time." />
            <div className="mt-6 grid gap-2">
              <Link to={`${matchUrl}?view=result&tab=fan`} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#BFFE00] font-black text-black"><MessageCircle className="h-4 w-4" />Join the match banter</Link>
              <Link to={`/predict?match=${encodeURIComponent(matchId)}`} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 text-sm font-bold"><Target className="h-4 w-4" />Predict the score</Link>
              <p className="flex items-center justify-center gap-1.5 text-xs text-white/50"><Award className="h-3.5 w-3.5" />Fan Man of the Match opens at full time</p>
              <button type="button" onClick={share} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 text-sm font-bold"><Share2 className="h-4 w-4" />Tell your friends</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
