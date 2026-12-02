import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Loader2, MapPin, Printer, Repeat, ScanLine, ShieldAlert, ShieldCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { attendanceReport, setFanMotmEnabled } from "@/lib/matchday";
import { supabase } from "@/lib/supabase";

const n = (v) => Number(v || 0).toLocaleString();

/** Organiser match day: player passes, gate results, fan check-ins and Fan Man of the Match per match. */
export default function OrganizerMatchdayPanel({ tournamentId }) {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["attendance", tournamentId], queryFn: () => attendanceReport(tournamentId), enabled: !!tournamentId, refetchInterval: 60000 });
  const { data: t } = useQuery({ queryKey: ["tournament-fan-motm", tournamentId], queryFn: async () => (await supabase.from("tournaments").select("fan_motm_enabled").eq("id", tournamentId).maybeSingle()).data, enabled: !!tournamentId });
  const [busy, setBusy] = useState(false);
  if (!tournamentId) return <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">Choose a season with a tournament.</p>;
  if (isLoading) return <Loader2 className="mx-auto my-10 h-6 w-6 animate-spin text-primary" />;
  if (error) return <p className="rounded-xl border border-border p-6 text-sm text-muted-foreground">{error.message}</p>;
  const motmOn = t?.fan_motm_enabled !== false;
  const toggle = async () => { setBusy(true); try { await setFanMotmEnabled(tournamentId, !motmOn); qc.invalidateQueries({ queryKey: ["tournament-fan-motm", tournamentId] }); toast.success(motmOn ? "Fan MOTM turned off" : "Fan MOTM turned on"); } catch (e) { toast.error(e.message); } finally { setBusy(false); } };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-2xl"><h2 className="font-heading text-2xl">Match day</h2><p className="text-sm text-muted-foreground">Every registered player has a personal pass with a QR. Officials scan it at the gate and SKOR checks the registration, the suspensions and the lineup. Fans scan the match QR at the venue to check in. Fan Man of the Match opens at full time for 2 hours.</p></div>
        <div className="flex flex-wrap gap-2">
          <Link to={`/passes?tournament=${encodeURIComponent(tournamentId)}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-black text-primary-foreground"><Printer className="h-4 w-4" />Player passes &amp; competition cards</Link>
          <button type="button" disabled={busy} onClick={toggle} aria-pressed={motmOn} className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-black ${motmOn ? "border border-primary text-primary" : "border border-border text-muted-foreground"}`}><Award className="h-4 w-4" />Fan MOTM {motmOn ? "on" : "off"}</button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[["Fan check-ins", data.fans_total, MapPin], ["Different fans", data.unique_fans, Users], ["Came back again", data.returning_fans, Repeat], ["Players cleared", data.players_entered, ShieldCheck], ["Players turned away", data.players_denied, ShieldAlert], ["Fan MOTM votes", data.fan_motm_votes, Award]].map(([l, v, Icon]) => (
          <div key={l} className="rounded-2xl border border-border bg-card p-4"><Icon className="h-4 w-4 text-primary" /><p className="mt-2 text-2xl font-black tabular-nums">{n(v)}</p><p className="text-xs text-muted-foreground">{l}</p></div>
        ))}
      </div>
      <section className="rounded-2xl border border-border bg-card">
        <p className="border-b border-border p-4 text-sm font-black">Matches</p>
        {!data.matches?.length ? <p className="p-4 text-sm text-muted-foreground">No recent or upcoming matches.</p> : (
          <ul className="divide-y divide-border">{data.matches.map((m) => (
            <li key={m.id} className="grid gap-2 p-4 sm:grid-cols-[1.4fr_1fr_auto] sm:items-center">
              <div className="min-w-0"><p className="truncate text-sm font-bold">{m.home} vs {m.away}</p><p className="text-xs text-muted-foreground">{[m.date, m.time, m.status].filter(Boolean).join(" · ")}</p></div>
              <p className="text-xs text-muted-foreground"><b className="text-foreground">{m.fans}</b> fans · <b className="text-foreground">{m.players_entered}</b> players in{m.players_denied ? <> · <b className="text-red-500">{m.players_denied}</b> turned away</> : null}{m.motm_votes ? <> · Fan MOTM <b className="text-foreground">{m.fan_motm}</b> ({m.motm_votes}){m.official_motm ? ` · official ${m.official_motm}` : ""}</> : null}</p>
              <Link to={`/gate?match=${encodeURIComponent(m.id)}`} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-border px-3 text-xs font-black"><ScanLine className="h-4 w-4" />Open gate</Link>
            </li>))}
          </ul>
        )}
      </section>
    </div>
  );
}
