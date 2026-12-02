import React from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Loader2, ShieldAlert } from "lucide-react";
import { getTeamDiscipline, money } from "@/lib/discipline";

const Card = ({ type }) => <span className={`inline-block h-4 w-3 rounded-[2px] ${type === "red" ? "bg-red-500" : "bg-yellow-400"}`} aria-label={`${type} card`} />;
const STATUS = { unpaid: ["Unpaid", "bg-amber-500/15 text-amber-300"], paid: ["Paid", "bg-emerald-500/15 text-emerald-300"], waived: ["Waived", "bg-sky-500/15 text-sky-300"] };
const fmt = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");

/** Club dashboard: each team's cards, who is close to a ban, current suspensions and fines to pay. */
export default function TeamDisciplinePanel({ teamIds = [] }) {
  const { data = [], isLoading, error } = useQuery({ queryKey: ["team-discipline", teamIds.join(",")], enabled: teamIds.length > 0, queryFn: () => getTeamDiscipline(teamIds) });
  if (!teamIds.length) return <p className="rounded-2xl border border-border p-8 text-center text-sm text-muted-foreground">No competition teams yet. Cards appear here once your team plays in a competition on SKOR.</p>;
  if (isLoading) return <div className="grid place-items-center py-16"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div>;
  if (error) return <p className="rounded-2xl border border-red-500/30 p-6 text-sm text-red-300">{error.message}</p>;
  return (
    <div className="space-y-6">
      <div><p className="text-xs font-black uppercase tracking-[.2em] text-primary">Discipline</p><h2 className="font-heading text-3xl">Cards, suspensions and fines</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Every card your players receive, who is one card from a ban, who is suspended, and fines to settle with the organiser. You are notified each time a player is booked.</p></div>
      {data.length === 0 && <p className="rounded-2xl border border-border p-8 text-center text-sm text-muted-foreground">No cards yet. Keep it that way!</p>}
      {data.map((t) => {
        const unpaid = t.cards.filter((c) => c.status === "unpaid"); const owe = unpaid.reduce((s, c) => s + Number(c.amount || 0), 0);
        const atRisk = t.threshold > 0 ? t.players.filter((p) => p.yellow > 0 && t.threshold - (p.yellow % t.threshold) === 1) : [];
        return (
          <section key={t.team_id} className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-2"><div><p className="text-xs font-bold text-muted-foreground">{t.tournament}</p><h3 className="text-xl font-black">{t.team}</h3></div>
              <p className="text-xs text-muted-foreground">{t.threshold > 0 ? `Ban after ${t.threshold} yellow cards` : "Yellow cards do not lead to a ban"}{t.yellow_fee ? ` · Yellow fine ${money(t.yellow_fee, t.currency)}` : ""}{t.red_fee ? ` · Red fine ${money(t.red_fee, t.currency)}` : ""}</p></div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[["Yellow cards", t.cards.filter((c) => c.type === "yellow").length], ["Red cards", t.cards.filter((c) => c.type === "red").length], ["Suspended now", t.suspensions.length], ["Unpaid fines", owe ? money(owe, t.currency) : unpaid.length]].map(([k, v]) => (
                <div key={k} className="rounded-xl border border-border/60 bg-background/40 p-3"><p className="text-2xl font-black">{v}</p><p className="text-xs text-muted-foreground">{k}</p></div>))}
            </div>
            {t.suspensions.length > 0 && <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3"><p className="flex items-center gap-2 text-sm font-black text-red-300"><ShieldAlert className="h-4 w-4" />Suspended: do not select</p>
              <ul className="mt-1 space-y-0.5 text-sm">{t.suspensions.map((s, i) => <li key={i}><b>{s.player}</b> · {Math.max(0, (s.matches || 0) - (s.served || 0))} match{(s.matches || 0) - (s.served || 0) === 1 ? "" : "es"} left{s.reason ? ` · ${s.reason}` : ""}</li>)}</ul></div>}
            {atRisk.length > 0 && <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3"><p className="flex items-center gap-2 text-sm font-black text-amber-300"><AlertTriangle className="h-4 w-4" />One more yellow means a ban</p>
              <p className="mt-1 text-sm">{atRisk.map((p) => p.player).join(", ")}</p></div>}
            {unpaid.length > 0 && <div className="rounded-xl border border-border/60 bg-background/40 p-3 text-sm"><p className="font-black">Settle with the organiser</p><p className="mt-1 text-muted-foreground">{t.payment_note || "Pay the organiser for each unpaid card; they will mark it cleared on SKOR."}</p></div>}
            {t.players.length > 0 && <div className="overflow-x-auto"><table className="w-full min-w-[480px] text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><th className="py-2">Player</th><th>Yellow</th><th>Red</th><th>To ban</th><th>Unpaid</th></tr></thead>
              <tbody className="divide-y divide-border/50">{t.players.map((p) => (<tr key={p.player_id}><td className="py-2 font-semibold">{p.player}</td><td>{p.yellow}</td><td>{p.red}</td>
                <td>{p.red > 0 ? "Red card" : t.threshold > 0 ? `${t.threshold - (p.yellow % t.threshold)} yellow` : "—"}</td><td>{p.unpaid ? (p.unpaid_amount ? money(p.unpaid_amount, t.currency) : `${p.unpaid} card${p.unpaid === 1 ? "" : "s"}`) : "—"}</td></tr>))}</tbody></table></div>}
            {t.cards.length > 0 && <div><p className="mb-2 text-xs font-black uppercase tracking-widest text-muted-foreground">All cards</p>
              <div className="divide-y divide-border/50 rounded-xl border border-border/60">{t.cards.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm"><Card type={c.type} /><span className="min-w-0 flex-1"><b>{c.player}</b> <span className="text-muted-foreground">· {c.match}{c.minute != null ? ` · ${c.minute}'` : ""} · {fmt(c.date)}</span></span>
                  {c.amount ? <span className="text-xs font-bold">{money(c.amount, t.currency)}</span> : null}<span className={`rounded-full px-2 py-0.5 text-[11px] font-black ${STATUS[c.status]?.[1] || ""}`}>{STATUS[c.status]?.[0] || c.status}</span></div>))}</div></div>}
          </section>
        );
      })}
    </div>
  );
}
