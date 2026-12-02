import React from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Trophy } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";
import { publicPlayerPath } from "@/lib/publicEntityRoutes";
import CompetitionRecords from "@/pages/CompetitionRecords";

export const RECORD_SPORTS = [
  ["football", "Football", "⚽"], ["basketball", "Basketball", "🏀"], ["volleyball", "Volleyball", "🏐"], ["athletics", "Athletics", "🏃"],
  ["tennis", "Tennis", "🎾"], ["table tennis", "Table tennis", "🏓"], ["badminton", "Badminton", "🏸"], ["squash", "Squash", "🟡"],
];

function SportRecords({ sport }) {
  const { data, isLoading } = useQuery({ queryKey: ["sport-records", sport], staleTime: 300000, queryFn: async () => { const { data, error } = await supabase.rpc("skor_sport_records", { p_sport: sport }); if (error) throw error; return data; } });
  if (isLoading) return <p className="py-10 text-center text-muted-foreground">Loading records…</p>;
  const cats = (data?.categories || []).filter((c) => (c.rows || []).length);
  const champs = data?.champions || [];
  if (!cats.length && !champs.length) return <div className="rounded-2xl border border-border bg-card p-8 text-center text-muted-foreground">No {sport} records yet. They appear here as soon as games are scored on the {sport} console.</div>;
  const athletics = sport === "athletics";
  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        {cats.map((c) => (
          <section key={c.key} className={`rounded-2xl border border-border bg-card p-5 ${c.key === "best_marks" ? "md:col-span-2" : ""}`}>
            <h2 className="font-heading text-2xl">{c.label}</h2>
            <ol className="mt-3 divide-y divide-border/50">
              {c.rows.map((r, i) => {
                const name = r.profile_id ? <Link to={publicPlayerPath(r)} className="font-bold hover:text-primary">{r.name}</Link> : <span className="font-bold">{r.name}</span>;
                const value = r.value ?? r.mark ?? r.wins;
                const ctx = c.key === "best_marks" ? `${r.discipline}${r.gender ? ` (${r.gender})` : ""}` : c.key === "wins" ? `${r.matches ?? ""} played` : r.context;
                return (
                  <li key={i} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-black ${i === 0 ? "bg-primary text-black" : "bg-muted text-muted-foreground"}`}>{i + 1}</span>
                    <div className="min-w-0 flex-1"><p className="truncate">{name} <span className="text-muted-foreground">· {r.team || ""}</span></p><p className="truncate text-xs text-muted-foreground">{ctx}{r.date ? ` · ${String(r.date).slice(0, 10)}` : ""}{r.competition ? ` · ${r.competition}` : ""}</p></div>
                    {r.match_id ? <Link to={`/matches/${encodeURIComponent(r.match_id)}`} className="font-heading text-2xl tabular-nums text-primary">{value}</Link> : <span className="font-heading text-2xl tabular-nums text-primary">{value}</span>}
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>
      {champs.length > 0 && !athletics && (
        <section className="rounded-2xl border border-border bg-card p-5">
          <h2 className="flex items-center gap-2 font-heading text-2xl"><Trophy className="h-5 w-5 text-primary" />Champions</h2>
          <ul className="mt-3 divide-y divide-border/50">{champs.map((c) => <li key={c.tournament_id} className="flex items-center justify-between gap-3 py-2.5 text-sm"><span className="min-w-0 truncate">{c.competition}</span><b className="shrink-0">{c.champion}</b></li>)}</ul>
        </section>
      )}
    </div>
  );
}

/** /records: records in every sport. Football keeps its competition records; other sports read skor_sport_records. */
export default function RecordsHub() {
  const [sp, setSp] = useSearchParams();
  const sport = sp.get("sport") || "football";
  const label = RECORD_SPORTS.find((x) => x[0] === sport)?.[1] || "Football";
  usePageMeta({ title: `${label} records | SKOR Africa`, description: `Single-game highs, meet records, best marks and champions in ${label.toLowerCase()} on SKOR Africa.`, canonical: sport === "football" ? "/records" : `/records?sport=${encodeURIComponent(sport)}` });
  const scoped = sp.get("competition") || sp.get("tournament");
  return (
    <div>
      {!scoped && (
        <div className="mx-auto max-w-6xl px-4 pt-6">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {RECORD_SPORTS.map(([k, l, icon]) => (
              <button key={k} type="button" onClick={() => setSp(k === "football" ? {} : { sport: k })} className={`shrink-0 rounded-full border px-4 py-2 text-sm font-bold ${sport === k ? "border-primary bg-primary text-black" : "border-border text-muted-foreground hover:text-foreground"}`}>{icon} {l}</button>
            ))}
          </div>
        </div>
      )}
      {sport === "football" || scoped ? <CompetitionRecords /> : (
        <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
          <div><p className="text-xs font-bold uppercase tracking-[.3em] text-primary">Records Engine</p><h1 className="font-heading text-5xl uppercase">{label} records</h1></div>
          <SportRecords sport={sport} />
        </div>
      )}
    </div>
  );
}
