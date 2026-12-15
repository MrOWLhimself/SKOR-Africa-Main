import React from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

const VERIFIED = new Set(["", "approved", "confirmed", "verified", "published"]);

/** Limited-substitution formats: "Subs used 3/5" per team, from the official events. */
export default function SubsUsedBar({ match, rules, teamName }) {
  const max = Number(match.football_rule_snapshot?.max_substitutions ?? rules?.max_subs) || 0;
  const { data: used = {} } = useQuery({
    queryKey: ["match-desk-subs-used", match.id], enabled: max > 0, refetchInterval: 30000,
    queryFn: async () => {
      const { data, error } = await supabase.from("match_events").select("team_id,status,metadata").eq("match_id", match.id).in("event_type", ["substitution", "sub_on"]);
      if (error) throw error;
      const out = {};
      for (const e of data || []) {
        if (!VERIFIED.has(String(e.status || "").toLowerCase())) continue;
        if ((e.metadata?.substitution_protocol || "normal") !== "normal") continue;
        out[e.team_id] = (out[e.team_id] || 0) + 1;
      }
      return out;
    },
  });
  if (!max) return null;
  return (
    <div className="mx-auto mt-3 flex max-w-[1500px] flex-wrap gap-2 px-4 text-xs">
      {[match.home_team_id, match.away_team_id].map((id) => {
        const n = used[id] || 0;
        return (
          <span key={id} className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-3 font-bold ${n >= max ? "border-rose-400/40 text-rose-200" : "border-white/10 text-white/70"}`}>
            <span className="max-w-[10rem] truncate">{teamName(id)}</span><span className="tabular-nums">Subs {n}/{max} used</span>
          </span>
        );
      })}
    </div>
  );
}
