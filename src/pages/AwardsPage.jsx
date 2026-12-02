import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Award, Check, Clock, Crown, Loader2, Shield, Star, Trophy } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import { getAwards, managePotm, origin, votePotm } from "@/lib/engagement";
import { renderAwardCard } from "@/lib/shareCards";
import { ShareImageButton, SponsorStrip } from "@/components/engagement/EngagementBits";
import AlertsNudge from "@/components/notifications/AlertsNudge";

const AWARDS = [
  ["golden_boot", "Golden Boot", Trophy], ["playmaker", "Playmaker", Star], ["golden_glove", "Golden Glove", Shield],
  ["best_player", "Player of the Season", Crown], ["most_motm", "Most Man of the Match", Award],
];
const Avatar = ({ p, size = "h-12 w-12" }) => p?.photo_url ? <img src={p.photo_url} alt="" className={`${size} shrink-0 rounded-full object-cover`} /> : <span className={`${size} grid shrink-0 place-items-center rounded-full bg-[#BFFE00] text-sm font-black text-black`}>{p?.jersey ?? String(p?.name || "?")[0]}</span>;

export default function AwardsPage() {
  const { tournamentId } = useParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  const key = ["awards", tournamentId];
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => getAwards(tournamentId), enabled: !!tournamentId, refetchInterval: 60000 });
  const [busy, setBusy] = useState(false);
  usePageMeta(data?.tournament ? { title: `Awards · ${data.tournament.name} | SKOR Africa`, description: `Golden Boot, Player of the Month and season awards for ${data.tournament.name}.` } : {});
  if (isLoading) return <div className="grid min-h-screen place-items-center bg-[#070B08]"><Loader2 className="h-6 w-6 animate-spin text-[#BFFE00]" /></div>;
  if (error || !data) return <div className="min-h-screen bg-[#070B08] px-4 py-16 text-center text-white">{error?.message || "Not found"}</div>;
  const t = data.tournament, potm = data.potm;
  const vote = async (id) => { setBusy(true); try { qc.setQueryData(key, await votePotm(potm.id, id)); toast.success("Vote counted"); } catch (e) { toast.error(e.message); } finally { setBusy(false); } };
  const manage = async (action) => { setBusy(true); try { qc.setQueryData(key, await managePotm(tournamentId, action)); toast.success(action === "open" ? "Player of the Month vote opened" : "Player of the Month published"); } catch (e) { toast.error(e.message); } finally { setBusy(false); } };
  const card = (award, p, line) => () => renderAwardCard({ competition: t.name, award, name: p?.name, team: p?.team, line });

  return (
    <div className="min-h-screen bg-[#070B08] pb-28 text-white">
      <div className="mx-auto max-w-3xl px-4 py-5 sm:px-6">
        <Link to={t.slug ? `/competition/${t.slug}` : "/"} className="mb-4 inline-flex min-h-10 items-center gap-1.5 text-sm text-white/60"><ArrowLeft className="h-4 w-4" />{t.name}</Link>
        <section className="mb-5 rounded-[2rem] border border-white/10 bg-[linear-gradient(135deg,#2B230B,#0D1310)] p-5 sm:p-6">
          <p className="inline-flex items-center gap-2 rounded-full bg-black/25 px-3 py-1 text-xs font-black text-amber-200"><Trophy className="h-4 w-4" />Awards</p>
          <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">{t.name}</h1>
          <p className="mt-1 text-sm text-white/60">Live from match records. Player of the Month is voted by fans.</p>
          <SponsorStrip tournamentId={t.id} feature="awards" className="mt-4" />
        </section>

        {potm && (
          <section className="mb-5 rounded-3xl border border-amber-300/30 bg-amber-300/[.05] p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-lg font-black"><Star className="h-5 w-5 text-amber-300" />Player of the Month · {potm.label}</h2>
              {potm.open ? <span className="flex items-center gap-1 text-xs text-white/60"><Clock className="h-3.5 w-3.5" />Voting open · {potm.total_votes} votes</span> : <span className="text-xs text-white/60">{potm.total_votes} votes</span>}
            </div>
            {potm.status === "published" && potm.winner ? (
              <div className="flex flex-wrap items-center gap-4">
                <Avatar p={potm.winner} size="h-16 w-16" />
                <div className="min-w-0 flex-1"><p className="text-[11px] font-black uppercase tracking-widest text-amber-200">Winner</p><p className="truncate text-xl font-black">{potm.winner.name}</p><p className="truncate text-sm text-white/60">{potm.winner.team}</p></div>
                <ShareImageButton render={card(`Player of the Month · ${potm.label}`, potm.winner)} title={`${potm.winner.name} is Player of the Month`} url={`${origin()}/awards/${t.id}`} filename="player-of-the-month.png" />
              </div>
            ) : (
              <ul className="space-y-2">{(potm.nominees || []).map((n) => { const mine = potm.my_vote === n.id; return (
                <li key={n.id}><button type="button" disabled={!potm.open || busy} onClick={() => vote(n.id)} aria-pressed={mine} className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left ${mine ? "border-amber-300 bg-amber-300/10" : "border-white/10 bg-white/[.03]"} disabled:cursor-default`}>
                  <Avatar p={n} size="h-10 w-10" />
                  <span className="min-w-0 flex-1"><span className="block truncate font-black">{n.name}</span><span className="block truncate text-xs text-white/55">{n.team} · {n.detail?.apps} apps · {n.detail?.goals} goals · {n.detail?.assists} assists{n.detail?.motm ? ` · ${n.detail.motm} MOTM` : ""}</span></span>
                  {n.votes != null && <span className="text-sm font-black tabular-nums">{n.votes}</span>}{mine && <Check className="h-4 w-4 text-amber-300" />}
                </button></li>); })}</ul>
            )}
            {potm.my_vote && <AlertsNudge className="mt-3" reason="Get an alert when the Player of the Month is announced." />}
          </section>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          {AWARDS.map(([k, label, Icon]) => { const rows = data.season?.[k] || []; const top = rows[0]; return (
            <section key={k} className="rounded-3xl border border-white/10 bg-[#0D1310] p-4">
              <p className="mb-3 flex items-center gap-2 text-sm font-black"><Icon className="h-4 w-4 text-[#BFFE00]" />{label}</p>
              {!top ? <p className="text-sm text-white/45">Not enough match records yet.</p> : (
                <>
                  <div className="flex items-center gap-3"><Avatar p={top.player} /><div className="min-w-0 flex-1"><p className="truncate font-black">{top.player?.name}</p><p className="truncate text-xs text-white/55">{top.player?.team} · {top.label}</p></div></div>
                  {rows.slice(1).map((r, i) => <p key={i} className="mt-2 truncate text-xs text-white/55">{i + 2}. {r.player?.name} · {r.label}</p>)}
                  <ShareImageButton className="mt-3 w-full" render={card(label, top.player, top.label)} title={`${top.player?.name}: ${label}`} url={`${origin()}/awards/${t.id}`} filename={`${k}.png`} />
                </>
              )}
            </section>); })}
          <section className="rounded-3xl border border-white/10 bg-[#0D1310] p-4">
            <p className="mb-3 flex items-center gap-2 text-sm font-black"><Shield className="h-4 w-4 text-[#BFFE00]" />Fair Play</p>
            {(data.season?.fair_play || []).length === 0 ? <p className="text-sm text-white/45">Not enough match records yet.</p> : data.season.fair_play.map((r, i) => <p key={r.team_id} className={`truncate text-sm ${i === 0 ? "font-black" : "text-white/55"}`}>{i + 1}. {r.team} · {r.label}</p>)}
          </section>
        </div>

        {data.past_winners?.length > 0 && (
          <section className="mt-5 rounded-3xl border border-white/10 bg-[#0D1310] p-4">
            <p className="mb-2 text-sm font-black">Past Players of the Month</p>
            {data.past_winners.map((w) => <p key={w.label} className="text-sm text-white/70">{w.label}: <b className="text-white">{w.player?.name}</b> · {w.player?.team}</p>)}
          </section>
        )}

        {user && (
          <details className="mt-5 rounded-2xl border border-white/10 p-4 text-sm">
            <summary className="cursor-pointer font-black">Organiser: Player of the Month</summary>
            <p className="mt-2 text-white/60">Opens automatically on the 1st of each month for the month before (top 5 by match records, 3-day fan vote, then published). You can also do it by hand.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => manage("open")} className="min-h-10 rounded-xl border border-white/15 px-3 text-xs font-bold">Open last month's vote</button>
              <button type="button" disabled={busy} onClick={() => manage("publish")} className="min-h-10 rounded-xl bg-amber-300 px-3 text-xs font-black text-black">Publish winner now</button>
            </div>
          </details>
        )}
      </div>
    </div>
  );
}
