import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Check, Clock, Loader2, Share2, Star } from "lucide-react";
import { toast } from "sonner";
import { controlFanMotm, getFanMotm, origin, voteFanMotm } from "@/lib/matchday";
import { motmShares } from "@/lib/matchdayRules";
import AlertsNudge from "@/components/notifications/AlertsNudge";

const initial = (n) => String(n || "?").trim()[0]?.toUpperCase() || "?";
function closesIn(iso) {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "Voting closed";
  const m = Math.ceil(ms / 60000);
  return m >= 60 ? `Closes in ${Math.floor(m / 60)}h ${m % 60}m` : `Closes in ${m}m`;
}

/** Fan Man of the Match: vote after full time, then see the result next to the official pick. */
export default function FanMotmVote({ matchId, compact = false }) {
  const qc = useQueryClient();
  const key = ["fan-motm", matchId];
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: () => getFanMotm(matchId), enabled: !!matchId, refetchInterval: (q) => (q.state.data?.open ? 15000 : false) });
  const [picked, setPicked] = useState(null);
  const [busy, setBusy] = useState(false);
  if (isLoading || !data || !data.enabled) return null;
  const { match, open } = data;
  const voted = !!data.my_vote;
  const showResults = voted || !open || data.can_manage;
  if (!data.finished && !data.can_manage) return null;
  if (!open && !data.total_votes && !data.can_manage) return null;

  const vote = async () => {
    const id = picked || data.my_vote;
    if (!id) { toast.error("Choose a player"); return; }
    setBusy(true);
    try { const next = await voteFanMotm(matchId, id); qc.setQueryData(key, next); toast.success(voted ? "Vote changed" : "Vote counted"); setPicked(null); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const control = async (opts, ok) => { try { qc.setQueryData(key, await controlFanMotm(matchId, opts)); toast.success(ok); } catch (e) { toast.error(e.message); } };
  const share = async () => {
    const url = `${origin()}/matches/${encodeURIComponent(matchId)}?view=result&tab=fan&via=share`;
    const text = `Who was Man of the Match in ${match.home} ${match.home_score ?? ""}-${match.away_score ?? ""} ${match.away}? Vote on SKOR Africa`;
    if (navigator.share) { try { await navigator.share({ title: "Fan Man of the Match", text, url }); return; } catch { /* fall through */ } }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`, "_blank", "noopener");
  };
  const list = showResults ? motmShares(data.candidates, data.total_votes) : data.candidates;
  const sides = [["home", match.home], ["away", match.away]];

  return (
    <section className="rounded-3xl border border-[#BFFE00]/25 bg-[linear-gradient(160deg,rgba(191,254,0,.08),#0D1310_45%)] p-4 text-white sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-black"><Award className="h-5 w-5 text-[#BFFE00]" />Fan Man of the Match</h3>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-white/55">{open ? <><Clock className="h-3.5 w-3.5" />{closesIn(data.closes_at)} · {data.total_votes} vote{data.total_votes === 1 ? "" : "s"}</> : data.finished ? `Voting closed · ${data.total_votes} votes` : "Opens at full time"}</p>
        </div>
        {open && <button type="button" onClick={share} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-white/15 px-3 text-xs font-bold"><Share2 className="h-3.5 w-3.5" />Share</button>}
      </div>

      {(data.fan_winner || data.official) && (
        <div className="mb-4 grid gap-2 sm:grid-cols-2">
          {data.fan_winner && <div className="rounded-2xl border border-[#BFFE00]/40 bg-[#BFFE00]/10 p-3"><p className="text-[10px] font-black uppercase tracking-widest text-[#BFFE00]">Fans' choice</p><p className="mt-1 truncate text-base font-black">{data.fan_winner.name}</p><p className="text-xs text-white/60">{data.fan_winner.share}% of {data.total_votes} votes</p></div>}
          {data.official && <div className="rounded-2xl border border-white/10 bg-white/[.04] p-3"><p className="text-[10px] font-black uppercase tracking-widest text-white/55">Official MOTM</p><p className="mt-1 truncate text-base font-black">{data.official.name}</p><p className="text-xs text-white/50">{data.fan_winner && data.fan_winner.id === data.official.player_id ? "Fans agree" : "Chosen by match officials"}</p></div>}
        </div>
      )}

      {data.candidates.length === 0 ? <p className="text-sm text-white/55">Players appear once the lineups are in.</p> : (
        <div className={`grid gap-4 ${compact ? "" : "sm:grid-cols-2"}`}>
          {sides.map(([side, teamName]) => (
            <div key={side}>
              <p className="mb-2 truncate text-[11px] font-black uppercase tracking-widest text-white/45">{teamName}</p>
              <ul className="space-y-1.5">
                {list.filter((c) => c.side === side).map((c) => { const on = (picked || data.my_vote) === c.id; return (
                  <li key={c.id}>
                    <button type="button" disabled={!open} aria-pressed={on} onClick={() => setPicked(c.id)}
                      className={`relative flex w-full items-center gap-3 overflow-hidden rounded-xl border px-3 py-2 text-left ${on ? "border-[#BFFE00] bg-[#BFFE00]/10" : "border-white/[.07] bg-white/[.02]"} disabled:cursor-default`}>
                      {showResults && c.share != null && <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-[#BFFE00]/10" style={{ width: `${c.share}%` }} />}
                      {c.photo_url ? <img src={c.photo_url} alt="" className="relative h-8 w-8 rounded-full object-cover" loading="lazy" /> : <span className="relative grid h-8 w-8 place-items-center rounded-full bg-white/10 text-xs font-black">{c.jersey ?? initial(c.name)}</span>}
                      <span className="relative min-w-0 flex-1 truncate text-sm font-bold">{c.name}{c.goals > 0 && <span className="ml-1.5 text-[11px] font-normal text-white/50">⚽{c.goals > 1 ? ` ×${c.goals}` : ""}</span>}</span>
                      {showResults && c.share != null && <span className="relative text-xs font-black tabular-nums">{c.share}%</span>}
                      {on && <Check className="relative h-4 w-4 text-[#BFFE00]" />}
                    </button>
                  </li>); })}
              </ul>
            </div>
          ))}
        </div>
      )}

      {open && <button type="button" onClick={vote} disabled={busy || (!picked && !voted) || (voted && (!picked || picked === data.my_vote))} className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#BFFE00] text-base font-black text-black disabled:opacity-40">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Star className="h-4 w-4" />}{voted ? (picked && picked !== data.my_vote ? "Change my vote" : "Vote counted") : "Vote"}</button>}

      {voted && <AlertsNudge className="mt-3" reason="Get alerts for Fan MOTM, Team of the Week and your predictions." />}
      {data.can_manage && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3 text-xs">
          <span className="text-white/45">Organiser:</span>
          {[1, 2, 6].map((h) => <button key={h} type="button" onClick={() => control({ openHours: h }, `Fan vote open for ${h}h`)} className="min-h-8 rounded-lg border border-white/15 px-2.5 font-bold">{open ? "Extend" : "Open"} {h}h</button>)}
          {open && <button type="button" onClick={() => control({ close: true }, "Fan vote closed")} className="min-h-8 rounded-lg border border-white/15 px-2.5 font-bold">Close now</button>}
          {data.channels && Object.keys(data.channels).length > 0 && <span className="text-white/45">Votes from {Object.entries(data.channels).map(([k, v]) => `${k} ${v}`).join(", ")}</span>}
        </div>
      )}
    </section>
  );
}
