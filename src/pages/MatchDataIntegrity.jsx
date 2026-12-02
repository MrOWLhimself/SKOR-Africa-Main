import React from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Database, ExternalLink, ShieldAlert } from "lucide-react";
import { skor } from "@/api/skorClient";

export default function MatchDataIntegrity() {
  const { data: issues = [], isLoading } = useQuery({
    queryKey: ["organizer-match-integrity-v2"],
    queryFn: async () => { const { data, error } = await skor.supabase.from("match_integrity_issues").select("*").eq("status", "open").order("detected_at", { ascending: false }).limit(500); if (error) throw error; return data || []; },
  });
  const matchIds = [...new Set(issues.map((row) => row.match_id))];
  const { data: matches = [] } = useQuery({
    queryKey: ["organizer-integrity-matches-v2", matchIds.join(",")],
    queryFn: async () => { if (!matchIds.length) return []; const { data } = await skor.supabase.from("matches").select("id,tournament_id,home_team_name,away_team_name,status,match_date").in("id", matchIds); return data || []; },
    enabled: matchIds.length > 0,
  });
  const map = Object.fromEntries(matches.map((row) => [row.id, row]));
  const blocking = issues.filter((row) => row.severity === "blocking").length;
  return <main className="min-h-screen bg-[#090C0F] text-white px-4 py-10"><div className="max-w-6xl mx-auto"><p className="text-xs uppercase tracking-[0.25em] text-primary">Competition operations</p><h1 className="font-heading text-5xl mt-2">Match data integrity</h1><p className="mt-2 max-w-2xl text-sm text-white/45">Internal data-quality checks for scores, appearances, player ratings and competition totals. These checks never block Full Time publication.</p><div className="grid gap-3 mt-8 sm:grid-cols-3"><Card icon={Database} label="Open issues" value={issues.length}/><Card icon={ShieldAlert} label="High-priority issues" value={blocking}/><Card icon={CheckCircle2} label="Status" value={blocking ? "Review" : "Clear"}/></div><section className="mt-6 rounded-3xl border border-white/10 bg-white/[0.03] overflow-hidden">{isLoading ? <div className="p-8 text-white/40">Checking match records...</div> : issues.length === 0 ? <div className="p-10 text-center"><CheckCircle2 className="mx-auto h-8 w-8 text-primary"/><h2 className="font-heading text-2xl mt-3">No open match-data issue</h2><p className="text-sm text-white/40 mt-1">Scores, events and player records currently balance.</p></div> : <div className="divide-y divide-white/10">{issues.map((issue)=>{const match=map[issue.match_id]||{};return <div key={issue.id} className="flex gap-4 p-4"><AlertTriangle className={`h-5 w-5 shrink-0 ${issue.severity==="blocking"?"text-red-400":"text-amber-300"}`}/><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="font-medium">{issue.title}</p><span className={`rounded-full px-2 py-0.5 text-[9px] uppercase ${issue.severity==="blocking"?"bg-red-400/15 text-red-300":"bg-amber-400/15 text-amber-200"}`}>{issue.severity}</span></div><p className="mt-1 text-xs text-white/40">{match.home_team_name || "Match"} vs {match.away_team_name || issue.match_id} · {match.match_date || ""}</p></div><a className="flex items-center gap-1 text-xs text-primary" href={`/matches/${issue.match_id}`}><span className="hidden sm:inline">Correct match</span><ExternalLink className="h-4 w-4"/></a></div>})}</div>}</section></div></main>;
}
function Card({ icon: Icon, label, value }) { return <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5"><Icon className="h-5 w-5 text-primary"/><p className="font-heading text-3xl mt-4">{value}</p><p className="text-xs text-white/35">{label}</p></div> }
