import React from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Check, Loader2, X } from "lucide-react";
import { skor } from "@/api/skorClient";

// Shown when the organiser taps Full Time: quick checks that catch the mistakes we see most often
// (score not matching the goals, goals without assists, no Man of the Match, half-time pressed early,
// goals or cards with no player). Nothing is blocked: the organiser can fix or end the match anyway.
const PUBLISHED = new Set(["approved", "confirmed", "verified", "published"]);
const GOALS = ["goal", "penalty_goal", "penalty"];

export function buildChecks(match, events, halfMinutes = 45) {
  const ok = events.filter((e) => !e.status || PUBLISHED.has(String(e.status).toLowerCase()));
  const home = String(match.home_team_id), away = String(match.away_team_id);
  const count = (team) => ok.filter((e) => (GOALS.includes(e.event_type) && String(e.team_id) === team) || (e.event_type === "own_goal" && String(e.team_id) !== team && [home, away].includes(String(e.team_id)))).length;
  const hg = count(home), ag = count(away);
  const hs = Number(match.home_score ?? 0), as = Number(match.away_score ?? 0);
  const goals = ok.filter((e) => e.event_type === "goal");
  const assists = ok.filter((e) => e.event_type === "assist");
  const noAssist = goals.filter((g) => !assists.some((a) => String(a.team_id) === String(g.team_id) && Math.abs(Number(a.minute || 0) - Number(g.minute || 0)) <= 1 && (!a.related_player_name || a.related_player_name === g.player_name)));
  const ht = ok.find((e) => e.event_type === "half_time");
  const htEarly = ht && Number(ht.minute) < Math.max(1, halfMinutes - 5);
  const unknown = ok.filter((e) => [...GOALS, "own_goal", "yellow_card", "red_card"].includes(e.event_type) && (!e.player_name || /^unknown$/i.test(String(e.player_name).trim())));
  return [
    { key: "score", level: hg === hs && ag === as ? "ok" : "bad", title: hg === hs && ag === as ? `Goals add up to the score (${hs}-${as})` : `The score is ${hs}-${as} but the recorded goals make ${hg}-${ag}`, hint: hg === hs && ag === as ? null : "Add the missing goal or remove the extra one in the timeline." },
    { key: "assists", level: noAssist.length ? "warn" : "ok", title: noAssist.length ? `${noAssist.length} goal${noAssist.length > 1 ? "s have" : " has"} no assist recorded` : "Every goal has an assist (or none was needed)", hint: noAssist.length ? `${noAssist.slice(0, 4).map((g) => `${g.player_name || "Goal"} ${g.minute ?? ""}'`).join(" · ")}. Add them with "Assist" if there was one.` : null },
    { key: "motm", level: match.man_of_match_name ? "ok" : "warn", title: match.man_of_match_name ? `Man of the Match: ${match.man_of_match_name}` : "Man of the Match not chosen", hint: match.man_of_match_name ? null : "Choose one in Statistics after full time." },
    ...(htEarly ? [{ key: "ht", level: "warn", title: `Half-time was pressed at ${ht.minute}'`, hint: `A half is ${halfMinutes} minutes. If that was a mistake, the event minutes after it may be shifted.` }] : []),
    ...(unknown.length ? [{ key: "unknown", level: "bad", title: `${unknown.length} goal or card event${unknown.length > 1 ? "s have" : " has"} no player`, hint: unknown.slice(0, 4).map((e) => `${e.event_type.replace("_", " ")} ${e.minute ?? ""}'`).join(" · ") }] : []),
  ];
}

export default function FullTimeChecklist({ match, halfMinutes, busy, onConfirm, onClose }) {
  const { data: events, isLoading } = useQuery({
    queryKey: ["match-events", match.id],
    queryFn: async () => (await skor.entities.MatchEvent.filter({ match_id: match.id }, "minute", 300)) ?? [],
    staleTime: 0,
  });
  const checks = events ? buildChecks(match, events, halfMinutes) : [];
  const problems = checks.filter((c) => c.level !== "ok").length;
  const Icon = ({ level }) => level === "ok" ? <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#BFFE00] text-black"><Check className="h-3.5 w-3.5" /></span>
    : level === "warn" ? <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-amber-400 text-black"><AlertTriangle className="h-3.5 w-3.5" /></span>
    : <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-red-500 text-white"><X className="h-3.5 w-3.5" /></span>;
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/65 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="ft-check-title" onClick={onClose}>
      <div className="w-full max-w-md rounded-3xl border border-[#BFFE00]/30 bg-[#101812] p-4 text-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <p className="text-[10px] font-black uppercase tracking-[.18em] text-[#BFFE00]">Before you end the match</p>
        <h3 id="ft-check-title" className="mt-1 text-lg font-black">{match.home_team_name} {match.home_score ?? 0}-{match.away_score ?? 0} {match.away_team_name}</h3>
        {isLoading ? <Loader2 className="mx-auto my-6 h-6 w-6 animate-spin text-[#BFFE00]" /> : (
          <div className="mt-2 divide-y divide-white/[.06]">
            {checks.map((c) => (
              <div key={c.key} className="flex gap-3 py-2.5">
                <Icon level={c.level} />
                <div className="min-w-0 text-sm"><p className="font-bold">{c.title}</p>{c.hint && <p className="mt-0.5 text-xs text-white/55">{c.hint}</p>}</div>
              </div>
            ))}
          </div>
        )}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} className="min-h-12 rounded-xl bg-white/[.08] text-sm font-black">Go back and fix</button>
          <button type="button" onClick={onConfirm} disabled={busy || isLoading} className="min-h-12 rounded-xl bg-[#BFFE00] text-sm font-black text-black disabled:opacity-50">{busy ? "Ending…" : problems ? "End match anyway" : "End match"}</button>
        </div>
      </div>
    </div>
  );
}
