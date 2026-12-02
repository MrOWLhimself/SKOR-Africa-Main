import React from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { SPORT_ENGINES } from "@/data/sportEngines";

export const EMBED_VIEWS = [["live", "Live now"], ["results", "Latest results"], ["upcoming", "Upcoming"], ["leaders", "Leaders"], ["table", "Table"]];
const SITE = "https://skor.africa";

const LEADER_COLS = {
  basketball: [["ppg", "PPG"], ["rpg", "RPG"], ["apg", "APG"]], "basketball-3x3": [["ppg", "PPG"], ["games", "G"]],
  volleyball: [["points", "Pts"], ["kills", "Kills"], ["aces", "Aces"]], "beach-volleyball": [["points", "Pts"], ["aces", "Aces"]],
  tennis: [["wins", "W"], ["matches", "P"]], "table-tennis": [["wins", "W"], ["matches", "P"]], badminton: [["wins", "W"], ["matches", "P"]], squash: [["wins", "W"], ["matches", "P"]],
};

/** /embed/sport?sport=basketball&view=live|results|upcoming|leaders|table&tournament=&theme=dark|light&limit=6&accent=BFFE00
 *  Keyless public widget for partner websites. Framing is allowed for /embed/ in .htaccess. */
export default function SportEmbed() {
  const [sp] = useSearchParams();
  const engine = SPORT_ENGINES.find((s) => s.slug === (sp.get("sport") || "football")) || SPORT_ENGINES[0];
  const view = EMBED_VIEWS.some(([k]) => k === sp.get("view")) ? sp.get("view") : "results";
  const tournament = sp.get("tournament") || "";
  const limit = Math.min(20, Math.max(1, Number(sp.get("limit")) || 6));
  const light = sp.get("theme") === "light";
  const accent = /^[0-9a-f]{6}$/i.test(sp.get("accent") || "") ? `#${sp.get("accent")}` : light ? "#3a7d00" : "#BFFE00";
  const title = sp.get("title") || `${engine.name} · ${EMBED_VIEWS.find(([k]) => k === view)[1]}`;

  const { data: ov, isLoading: l1 } = useQuery({ queryKey: ["embed-ov", engine.slug], enabled: ["live", "results", "upcoming"].includes(view), refetchInterval: view === "live" ? 20000 : 120000,
    queryFn: async () => { const { data, error } = await supabase.rpc("skor_sport_overview", { p_sports: engine.dbSports }); if (error) throw error; return data; } });
  const { data: leaders = [], isLoading: l2 } = useQuery({ queryKey: ["embed-leaders", engine.slug, limit], enabled: view === "leaders", staleTime: 300000,
    queryFn: async () => { const { data, error } = await supabase.rpc("skor_sport_leaders", { p_sport: engine.dbSports[0], p_limit: limit }); if (error) throw error; return data || []; } });
  const { data: table = [], isLoading: l3 } = useQuery({ queryKey: ["embed-table", tournament], enabled: view === "table" && !!tournament, refetchInterval: 120000,
    queryFn: async () => { const { data, error } = await supabase.from("standings").select("team_id,team_name,played,won,drawn,lost,goal_difference,points,rank_position,group_name,stage_id").eq("tournament_id", tournament).is("stage_id", null).order("rank_position", { ascending: true, nullsFirst: false }).order("points", { ascending: false }).limit(40); if (error) throw error; return data || []; } });
  const loading = l1 || l2 || l3;

  const c = light ? { bg: "#ffffff", card: "#f6f8f6", text: "#0b100d", sub: "rgba(11,16,13,.55)", line: "rgba(11,16,13,.1)" } : { bg: "#0b100d", card: "#101612", text: "#ffffff", sub: "rgba(255,255,255,.5)", line: "rgba(255,255,255,.1)" };
  const link = (path) => `${SITE}${path}`;
  const rows = view === "live" ? ov?.live : view === "upcoming" ? ov?.upcoming : view === "results" ? ov?.results : null;
  const empty = (t) => <p style={{ color: c.sub }} className="p-6 text-center text-sm">{t}</p>;

  let body;
  if (loading) body = empty("Loading…");
  else if (view === "table") {
    if (!tournament) body = empty("Add a tournament id to show a table.");
    else if (!table.length) body = empty("No table yet.");
    else {
      const groups = [...new Set(table.map((r) => r.group_name || ""))];
      body = groups.map((g) => (
        <div key={g || "all"}>
          {g && <p style={{ color: accent }} className="px-4 pt-3 text-[11px] font-black uppercase tracking-widest">{g}</p>}
          <table className="w-full text-sm"><thead><tr style={{ color: c.sub }} className="text-[10px] uppercase"><th className="px-3 py-2 text-left">#</th><th className="py-2 text-left">Team</th><th className="py-2 text-right">P</th><th className="py-2 text-right">W</th><th className="py-2 text-right">L</th><th className="px-3 py-2 text-right">Pts</th></tr></thead>
            <tbody>{table.filter((r) => (r.group_name || "") === g).slice(0, limit * 3).map((r, i) => <tr key={r.team_id || i} style={{ borderTop: `1px solid ${c.line}` }}><td style={{ color: c.sub }} className="px-3 py-2">{r.rank_position || i + 1}</td><td className="py-2 font-bold">{r.team_name}</td><td className="py-2 text-right tabular-nums">{r.played ?? 0}</td><td className="py-2 text-right tabular-nums">{r.won ?? 0}</td><td className="py-2 text-right tabular-nums">{r.lost ?? 0}</td><td style={{ color: accent }} className="px-3 py-2 text-right font-black tabular-nums">{r.points ?? 0}</td></tr>)}</tbody></table>
        </div>
      ));
    }
  } else if (view === "leaders") {
    const cols = LEADER_COLS[engine.slug];
    if (!leaders.length) body = empty("No leaders yet.");
    else if (engine.slug === "athletics") body = <ul>{leaders.map((r, i) => <li key={i} style={{ borderTop: i ? `1px solid ${c.line}` : 0 }} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"><span className="min-w-0 truncate"><b>{r.name}</b> <span style={{ color: c.sub }}>· {r.discipline}{r.gender ? ` (${r.gender})` : ""}</span></span><b style={{ color: accent }} className="tabular-nums">{r.mark}</b></li>)}</ul>;
    else body = <table className="w-full text-sm"><thead><tr style={{ color: c.sub }} className="text-[10px] uppercase"><th className="px-3 py-2 text-left">#</th><th className="py-2 text-left">Player</th>{(cols || []).map(([, l]) => <th key={l} className="px-2 py-2 text-right">{l}</th>)}</tr></thead>
      <tbody>{leaders.map((r, i) => <tr key={i} style={{ borderTop: `1px solid ${c.line}` }}><td style={{ color: c.sub }} className="px-3 py-2">{i + 1}</td><td className="py-2"><b>{r.name}</b><span style={{ color: c.sub }} className="block text-[11px]">{r.team || ""}</span></td>{(cols || []).map(([k], j) => <td key={k} style={j === 0 ? { color: accent } : undefined} className={`px-2 py-2 text-right tabular-nums ${j === 0 ? "font-black" : ""}`}>{r[k] ?? 0}</td>)}</tr>)}</tbody></table>;
  } else if (!rows?.length) body = empty(view === "live" ? "No live games right now." : view === "upcoming" ? "No upcoming games." : "No results yet.");
  else body = <ul>{rows.slice(0, limit).map((m, i) => (
    <li key={m.id} style={{ borderTop: i ? `1px solid ${c.line}` : 0 }}>
      <a href={link(`/matches/${encodeURIComponent(m.id)}`)} target="_blank" rel="noopener noreferrer" className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 py-3 text-sm">
        <span className="truncate text-right font-bold">{m.home_team_name}</span>
        <span style={{ color: view === "upcoming" ? c.sub : accent }} className="min-w-[64px] text-center font-black tabular-nums">{view === "upcoming" ? `${m.match_date || ""}${m.match_time ? ` ${String(m.match_time).slice(0, 5)}` : ""}` : `${m.home_score ?? 0} – ${m.away_score ?? 0}`}</span>
        <span className="truncate font-bold">{m.away_team_name}</span>
      </a>
      {view === "live" && <p style={{ color: accent }} className="-mt-2 pb-2 text-center text-[10px] font-black uppercase">● {m.status}</p>}
    </li>
  ))}</ul>;

  return (
    <div style={{ background: c.bg, color: c.text, minHeight: "100vh" }} className="p-2 font-sans">
      <div style={{ background: c.card, border: `1px solid ${c.line}` }} className="overflow-hidden rounded-2xl">
        <header style={{ borderBottom: `1px solid ${c.line}` }} className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0"><p style={{ color: accent }} className="text-[10px] font-black uppercase tracking-[.15em]">{engine.icon} SKOR {engine.name}</p><h1 className="truncate text-sm font-black">{title}</h1></div>
          {view === "live" && <span style={{ background: accent, color: "#000" }} className="rounded-full px-2 py-0.5 text-[10px] font-black">LIVE</span>}
        </header>
        {body}
        <a href={link(`/sports/${engine.slug}`)} target="_blank" rel="noopener noreferrer" style={{ borderTop: `1px solid ${c.line}`, color: c.sub }} className="block px-4 py-2 text-right text-[10px]">Powered by <b style={{ color: c.text }}>SKOR Africa</b></a>
      </div>
    </div>
  );
}
