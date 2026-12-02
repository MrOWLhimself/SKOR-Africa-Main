import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { SPORT_ENGINES } from "@/data/sportEngines";

const eng = (s) => SPORT_ENGINES.find((e) => e.dbSports.includes(String(s || "").toLowerCase()));
const href = (sport, tid) => (sport === "athletics" ? `/athletics?id=${tid}` : sport === "basketball" ? `/basketball?id=${tid}` : `/tournament?id=${tid}`);

/** The sports a club plays on SKOR, with its competitions in each (skor_club_sports). Hidden for one-sport clubs with no data. */
export default function ClubSportsStrip({ clubId, accent = "#BFFE00" }) {
  const { data: rows = [] } = useQuery({ queryKey: ["club-sports", clubId], enabled: !!clubId, staleTime: 300000, queryFn: async () => { const { data, error } = await supabase.rpc("skor_club_sports", { p_club_id: clubId }); return error ? [] : data || []; } });
  if (rows.length < 2 && !(rows[0] && rows[0].sport !== "football")) return null;
  return (
    <section className="border-b border-white/10 bg-black/25">
      <div className="mx-auto max-w-7xl px-5 py-6">
        <p className="text-[11px] font-black uppercase tracking-[.2em]" style={{ color: accent }}>Sports</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {rows.map((r) => { const e = eng(r.sport); return (
            <div key={r.sport} className="rounded-2xl border border-white/10 bg-white/[.03] p-4">
              <p className="flex items-center justify-between font-heading text-xl uppercase"><span>{e?.icon || "🏆"} {e?.name || r.sport}</span><span className="text-xs font-bold text-white/40">{r.matches} matches</span></p>
              <ul className="mt-2 space-y-1 text-sm">{(r.competitions || []).slice(0, 4).map((c) => <li key={c.team_id}><Link to={href(r.sport, c.tournament_id)} className="block truncate text-white/70 hover:text-white">{c.name}</Link></li>)}</ul>
              {e && <Link to={`/sports/${e.slug}`} className="mt-2 inline-block text-[11px] font-bold" style={{ color: accent }}>{e.name} on SKOR →</Link>}
            </div>
          ); })}
        </div>
      </div>
    </section>
  );
}
