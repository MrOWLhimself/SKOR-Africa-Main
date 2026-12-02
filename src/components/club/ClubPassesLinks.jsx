import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, IdCard } from "lucide-react";
import { supabase } from "@/lib/supabase";

/**
 * Club / coach entry point to "Player passes & competition cards" for each competition the club's teams play in.
 * entries: club competition entries ({ tournament_id, team_id, team_name }).
 */
export default function ClubPassesLinks({ entries = [] }) {
  const rows = entries.filter((e) => e.tournament_id && e.team_id);
  const ids = [...new Set(rows.map((r) => r.tournament_id))].sort();
  const { data: names = {} } = useQuery({
    queryKey: ["club-pass-tournaments", ids.join(",")], enabled: ids.length > 0, staleTime: 600000,
    queryFn: async () => { const { data } = await supabase.from("tournaments").select("id,name,status").in("id", ids); return Object.fromEntries((data || []).map((t) => [t.id, t])); },
  });
  const active = rows.filter((r) => !["completed", "archived", "cancelled"].includes(String(names[r.tournament_id]?.status || "").toLowerCase()));
  const seen = new Set();
  const list = active.filter((r) => { const k = `${r.tournament_id}:${r.team_id}`; if (seen.has(k)) return false; seen.add(k); return true; });
  if (!list.length) return null;
  return (
    <section className="rounded-2xl border border-border/50 bg-card p-4">
      <h2 className="flex items-center gap-2 text-sm font-black"><IdCard className="h-4 w-4 text-primary" />Player passes &amp; competition cards</h2>
      <p className="mt-1 text-xs text-muted-foreground">Download each player's competition card (photo, QR, competition colours) or all of them in one ZIP, and print gate passes.</p>
      <div className="mt-3 divide-y divide-border/50">
        {list.map((r) => (
          <Link key={`${r.tournament_id}:${r.team_id}`} to={`/passes?tournament=${encodeURIComponent(r.tournament_id)}&team=${encodeURIComponent(r.team_id)}`} className="flex min-h-12 items-center gap-2 py-2 text-sm">
            <span className="min-w-0 flex-1"><span className="block truncate font-bold">{names[r.tournament_id]?.name || "Competition"}</span>{r.team_name && <span className="block truncate text-xs text-muted-foreground">{r.team_name}</span>}</span>
            <span className="shrink-0 text-xs font-black text-primary">Open</span><ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </Link>
        ))}
      </div>
    </section>
  );
}
