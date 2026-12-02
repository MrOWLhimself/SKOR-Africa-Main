import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Clock, Hourglass, KeyRound, Loader2, MapPin, Radio } from "lucide-react";
import { usePageMeta } from "@/hooks/usePageMeta";
import { useAuth } from "@/lib/AuthContext";
import { flCheckin, flCheckinOptions, flGet, getPosition } from "@/lib/fanLeagueEngine";
import { JoinForm, SignInToJoin } from "@/components/fanleague/FanLeagueBits";

/**
 * What the Fan League's reusable matchday QR opens. Shows the matches that are live right now; check-in is open from
 * kick-off until N minutes into the second half. The phone's location must be inside the venue area; if the organiser
 * chose "location + code", fans also enter the 4-digit code that changes every minute. Check-ins the phone can't verify
 * (no location, weak GPS) wait for the organiser's approval.
 */
export default function FanLeagueCheckin() {
  const { slug } = useParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["fl", "get", slug, user?.id || "anon"], queryFn: () => flGet(slug), staleTime: 15000 });
  const l = data?.league;
  const navigate = useNavigate();
  // Old or long links (e.g. after a rename to a short link) move to the league's current address.
  useEffect(() => { if (l?.slug && slug && l.slug !== slug) navigate(`/fan-league/${encodeURIComponent(l.slug)}/check-in${window.location.search}`, { replace: true }); }, [l?.slug, slug, navigate]);
  const { data: opts } = useQuery({ queryKey: ["fl", "checkin", l?.id, user?.id], queryFn: () => flCheckinOptions(l.id), enabled: !!l?.id, refetchInterval: 20000 });
  const [busy, setBusy] = useState(null);
  const [done, setDone] = useState(null);
  const [codes, setCodes] = useState({});
  const [err, setErr] = useState({});
  usePageMeta({ title: l ? `Check in · ${l.name}` : "Fan League check-in", description: "Scan at the venue to earn Fan League points." });

  const checkIn = async (m) => {
    if (opts?.needs_code && !/^\d{4}$/.test(codes[m.id] || "")) { setErr((x) => ({ ...x, [m.id]: "Enter the 4-digit matchday code" })); return; }
    setBusy(m.id); setErr((x) => ({ ...x, [m.id]: null }));
    try {
      const pos = await getPosition(8000);
      const r = await flCheckin(l.id, m.id, pos, codes[m.id]);
      if (r.ok === false) { setErr((x) => ({ ...x, [m.id]: `${r.error}${r.attempts_left != null && r.attempts_left < 5 ? ` (${r.attempts_left} tries left)` : ""}` })); return; }
      setDone({ ...r, match: r.match || `${m.home} vs ${m.away}`, noLocation: !pos });
      if (!r.already) { if (r.status === "approved") toast.success(`+${r.points} points`); else toast(`Sent for approval`); }
      qc.invalidateQueries({ queryKey: ["fl"] });
    } catch (e) { setErr((x) => ({ ...x, [m.id]: e.message })); } finally { setBusy(null); }
  };

  if (isLoading) return <Shell><Loader2 className="mx-auto h-6 w-6 animate-spin text-[#BFFE00]" /></Shell>;
  if (!data?.found) return <Shell><p className="text-lg font-black">Fan League not found</p></Shell>;
  const live = opts?.live || [];
  const open = live.filter((m) => m.open);

  return (
    <Shell>
      <p className="text-[10px] font-black uppercase tracking-[.2em] text-[#BFFE00]">Matchday check-in</p>
      <h1 className="mt-1 font-heading text-3xl leading-none">{l.name}</h1>
      <p className="mt-2 text-sm text-white/60">Earn <b className="text-white">{opts?.points ?? l.points?.attendance ?? 10} points</b> for each match you attend. Open from kick-off until {opts?.second_half_minutes ?? 15} minutes into the second half{opts?.needs_code ? ". You'll need the matchday code from the organiser or a match official." : "."}</p>

      <div className="mt-5 space-y-3 text-left">
        {done ? (
          done.status === "pending" ? (
            <div className="rounded-3xl border-2 border-amber-300/60 bg-amber-300/10 p-5 text-center">
              <Hourglass className="mx-auto h-12 w-12 text-amber-200" />
              <p className="mt-2 text-xl font-black">{done.already ? "Waiting for approval" : "Sent for approval"}</p>
              <p className="text-sm text-white/70">{done.match}</p>
              <p className="mt-2 text-xs text-amber-100">{done.noLocation ? "Your phone didn't share its location, so" : done.reason ? `${done.reason}, so` : "We couldn't confirm you're at the ground, so"} the organiser will confirm your check-in. Your {done.points || ""} points are added once they approve.</p>
              <Link to={`/fan-league/${l.slug}`} className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-2xl bg-white/[.08] text-sm font-black">Predict the next match</Link>
            </div>
          ) : (
          <div className="rounded-3xl border-2 border-[#BFFE00] bg-[#BFFE00]/10 p-5 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-[#BFFE00]" />
            <p className="mt-2 text-xl font-black">{done.already ? "You're already checked in" : `Checked in · +${done.points}`}</p>
            <p className="text-sm text-white/70">{done.match}</p>
            <Link to={`/fan-league/${l.slug}`} className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-2xl bg-white/[.08] text-sm font-black">Predict the next match</Link>
          </div>
          )
        ) : !user ? <SignInToJoin label="Sign in to check in" />
          : !data.me ? <JoinForm data={data} compact />
          : !opts?.enabled ? <p className="rounded-2xl bg-white/[.05] p-4 text-sm text-white/60">Check-in isn't open for this Fan League right now.</p>
          : live.length === 0 ? (
            <div className="rounded-3xl border border-white/10 bg-[#0D1310] p-5 text-center">
              <Clock className="mx-auto h-9 w-9 text-white/40" />
              <p className="mt-2 font-black">No match is live right now</p>
              <p className="mt-1 text-sm text-white/55">Check-in opens when the match kicks off. This page updates by itself.</p>
              {opts?.next && <p className="mt-3 text-xs text-white/45">Next: {opts.next.home} vs {opts.next.away}{opts.next.time ? ` · ${String(opts.next.time).slice(0, 5)}` : ""}{opts.next.venue ? ` · ${opts.next.venue}` : ""}</p>}
            </div>
          ) : (
            <>
              <p className="text-xs font-bold text-white/50">{open.length > 1 ? "Select the match you're watching" : ""}</p>
              {live.map((m) => (
                <div key={m.id} className="rounded-3xl border border-white/10 bg-[#0D1310] p-4">
                  <p className="flex items-center gap-1.5 text-[11px] font-black text-red-300"><Radio className="h-3.5 w-3.5" />LIVE{m.venue ? <span className="ml-1 font-bold text-white/45"> · {m.venue}</span> : null}</p>
                  <p className="mt-1 text-lg font-black">{m.home} {m.home_score ?? 0} – {m.away_score ?? 0} {m.away}</p>
                  {m.checked_in ? (m.checkin_status === "pending" ? <p className="mt-2 flex items-center gap-1.5 text-sm font-bold text-amber-200"><Hourglass className="h-4 w-4" />Waiting for the organiser's approval</p> : <p className="mt-2 flex items-center gap-1.5 text-sm font-bold text-[#D9FF74]"><CheckCircle2 className="h-4 w-4" />Checked in</p>)
                    : m.open ? (<>
                      {opts.needs_code && <label className="mt-3 block text-left text-xs font-bold text-white/60"><span className="flex items-center gap-1"><KeyRound className="h-3.5 w-3.5" />Matchday code</span>
                        <input inputMode="numeric" autoComplete="one-time-code" maxLength={4} value={codes[m.id] || ""} onChange={(e) => setCodes((x) => ({ ...x, [m.id]: e.target.value.replace(/\D/g, "").slice(0, 4) }))} placeholder="0000" className="mt-1 h-14 w-full rounded-2xl border border-white/15 bg-black/40 text-center font-heading text-3xl tracking-[.4em] text-white" /></label>}
                      <button type="button" disabled={busy === m.id} onClick={() => checkIn(m)} className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#BFFE00] text-sm font-black text-black disabled:opacity-50">{busy === m.id ? <><Loader2 className="h-4 w-4 animate-spin" />Checking your location…</> : `Check in · +${opts.points}`}</button>
                      {err[m.id] && <p role="alert" className="mt-2 text-sm text-red-300">{err[m.id]}</p>}
                    </>)
                    : <p className="mt-2 text-sm text-white/50">Check-in for this match has closed.</p>}
                </div>
              ))}
              <p className="flex items-start gap-1.5 text-[11px] text-white/40"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />Allow location when your phone asks. It's only used to confirm you're inside the venue and is never shown to anyone. Without it, your check-in waits for the organiser's approval.</p>
            </>
          )}
      </div>
    </Shell>
  );
}
function Shell({ children }) { return <div className="min-h-screen bg-[#070B08] px-4 py-8 text-center text-white"><div className="mx-auto w-full max-w-md">{children}</div></div>; }
