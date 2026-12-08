import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, ChevronRight, LayoutGrid, ListOrdered, Loader2, Settings2, Trophy, UserPlus, Users } from "lucide-react";
import { skor } from "@/api/skorClient";
import { Switch } from "@/components/ui/switch";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { MOVE_NOTE, STAGE_INFO, moveTournamentStage, playerRegistrationSummary, setPlayerRegistrationForAll, stageState } from "@/lib/tournamentStage";

const StagesModal = React.lazy(() => import("@/components/groupstage/StagesModal"));
const GroupsModal = React.lazy(() => import("@/components/groupstage/GroupsModal"));
const KnockoutBracketModal = React.lazy(() => import("@/components/groupstage/KnockoutBracketModal"));

function Row({ icon: Icon, title, detail, inline = false, children }) {
  return (
    <div className="flex min-h-16 flex-wrap items-center gap-x-3 gap-y-2 border-t border-white/[.06] py-3 first:border-t-0">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/[.05] text-primary"><Icon className="h-4 w-4" /></span>
      <span className="min-w-0 flex-1"><span className="block text-sm font-bold">{title}</span><span className="block text-xs text-muted-foreground">{detail}</span></span>
      <span className={inline ? "flex shrink-0 items-center gap-2" : "flex w-full flex-wrap gap-2 pl-12 sm:w-auto sm:justify-end sm:pl-0"}>{children}</span>
    </div>
  );
}

const pill = "inline-flex min-h-9 items-center rounded-full border border-white/10 px-3 text-xs font-bold hover:border-primary/60 hover:text-primary disabled:opacity-50";

// The organiser's control panel for one tournament: its stage (Draft, Open, Live, Completed) and the switches that
// used to be spread across Settings (team registration, player registration, groups, stages, knockout).
export default function TournamentControlCard({ tournament, teams = [], onOpenTab, compact = false }) {
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState("");
  const [modal, setModal] = useState(null);
  if (!tournament?.id) return null;

  const { current, index, next, stages } = stageState(tournament.status);
  const teamRegOpen = tournament.registration_open !== false && current !== "Completed";
  const players = playerRegistrationSummary(teams, tournament);
  const refresh = () => {
    ["tournament", "organizer-selected-tournament", "tournament-public", "organizer-tournaments", "tournament-dashboard", "td-teams"].forEach(key => qc.invalidateQueries({ queryKey: [key] }));
    qc.invalidateQueries({ queryKey: ["comp-dash-teams"] });
    qc.invalidateQueries({ queryKey: ["tournament-teams", tournament.id] });
    qc.invalidateQueries({ queryKey: ["linked-season"] });
  };

  const run = async (key, job, done) => {
    setBusy(key);
    try { await job(); refresh(); if (done) toast.success(done); }
    catch (error) { toast.error(error?.message || "That didn't save. Check your connection and try again."); }
    finally { setBusy(""); }
  };

  const advance = () => run("stage", async () => {
    if (next === "Completed") {
      const result = await skor.functions.invoke("validateTournamentClosure", { tournament_id: tournament.id }).catch(() => null);
      const data = result?.data || result;
      if (data && (data.valid === false || data.can_close === false)) throw new Error("Some matches or results are still open. Open Settings → Close & archive to see what's left.");
    }
    await moveTournamentStage(skor, tournament, next);
  }, `Moved to ${next}.`).finally(() => setConfirming(false));

  const toggleTeamRegistration = value => run("team-reg", async () => {
    const updates = { registration_open: value };
    await skor.functions.invoke("adminUpdateTournament", { tournament_id: tournament.id, updates })
      .catch(() => skor.entities.Tournament.update(tournament.id, updates));
  }, value ? "Team registration is open." : "Team registration is closed.");

  const setPlayers = open => run(open ? "players-open" : "players-lock", async () => {
    if (!teams.length) throw new Error("No teams yet.");
    await setPlayerRegistrationForAll(skor, teams, open);
  }, open ? `Player registration opened for ${teams.length} teams.` : `Player registration locked for ${teams.length} teams.`);

  return (
    <section aria-labelledby="tournament-control" className="overflow-hidden rounded-3xl border border-primary/20 bg-[radial-gradient(120%_140%_at_0%_0%,rgba(191,254,0,.10),transparent_55%)] bg-card">
      <div className="p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[.18em] text-primary">Tournament stage</p>
            <h2 id="tournament-control" className="mt-1 font-heading text-2xl leading-none">{current} · {STAGE_INFO[current].short}</h2>
            <p className="mt-1 max-w-xl text-sm text-muted-foreground">{STAGE_INFO[current].detail}</p>
          </div>
          {next && <button type="button" disabled={!!busy} onClick={() => setConfirming(true)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-black text-primary-foreground disabled:opacity-60">{busy === "stage" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Move to {next}<ChevronRight className="h-4 w-4" /></button>}
        </div>
        <ol className="mt-4 grid grid-cols-4 gap-1.5" aria-label="Stages">
          {stages.map((stage, i) => (
            <li key={stage} aria-current={i === index ? "step" : undefined}>
              <span className={`block h-1.5 rounded-full ${i < index ? "bg-primary/60" : i === index ? "bg-primary" : "bg-white/10"}`} />
              <span className={`mt-1.5 flex items-center gap-1 text-[11px] font-bold ${i === index ? "text-primary" : i < index ? "text-foreground/70" : "text-muted-foreground"}`}>{i < index && <Check className="h-3 w-3" />}{stage}</span>
            </li>
          ))}
        </ol>
      </div>

      {!compact && <div className="border-t border-white/[.06] bg-black/10 px-4 sm:px-5">
        <Row inline icon={UserPlus} title="Team registration" detail={teamRegOpen ? "Open. New teams can register." : "Closed. No new teams can register."}>
          {busy === "team-reg" && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          <Switch aria-label="Team registration open" checked={teamRegOpen} disabled={!!busy || current === "Completed"} onCheckedChange={toggleTeamRegistration} />
        </Row>
        <Row icon={Users} title="Player registration" detail={teams.length ? `Open for ${players.open} of ${players.total} teams` : "Add teams first"}>
          <button type="button" className={pill} disabled={!!busy || !teams.length || players.open === players.total} onClick={() => setPlayers(true)}>{busy === "players-open" ? "Opening…" : "Open for all"}</button>
          <button type="button" className={pill} disabled={!!busy || !players.open} onClick={() => setPlayers(false)}>{busy === "players-lock" ? "Locking…" : "Lock all"}</button>
        </Row>
        <Row icon={Trophy} title="Format and knockout" detail="Groups, stages and the knockout bracket">
          <button type="button" className={pill} onClick={() => setModal("groups")}><LayoutGrid className="mr-1.5 h-3.5 w-3.5" />Groups</button>
          <button type="button" className={pill} onClick={() => setModal("stages")}><ListOrdered className="mr-1.5 h-3.5 w-3.5" />Stages</button>
          <button type="button" className={`${pill} border-primary/40 text-primary`} onClick={() => setModal("knockout")}><Trophy className="mr-1.5 h-3.5 w-3.5" />Knockout</button>
        </Row>
        <Row icon={Settings2} title="Everything else" detail="Dates, rules, points, payments, documents">
          {onOpenTab && <button type="button" className={pill} onClick={() => onOpenTab("fixtures")}>Fixtures</button>}
          <Link to={`/settings?tournament=${encodeURIComponent(tournament.id)}`} className={pill}>Settings</Link>
        </Row>
      </div>}

      <AlertDialog open={confirming} onOpenChange={open => !busy && setConfirming(open)}>
        <AlertDialogContent>
          <AlertDialogTitle>Move {tournament.name || "this tournament"} to {next}?</AlertDialogTitle>
          <AlertDialogDescription>{MOVE_NOTE[next]}</AlertDialogDescription>
          <div className="flex justify-end gap-2">
            <AlertDialogCancel disabled={!!busy}>Not yet</AlertDialogCancel>
            <AlertDialogAction disabled={!!busy} onClick={event => { event.preventDefault(); advance(); }}>{busy === "stage" ? "Saving…" : `Move to ${next}`}</AlertDialogAction>
          </div>
        </AlertDialogContent>
      </AlertDialog>

      {modal && <React.Suspense fallback={<div className="fixed inset-0 z-50 grid place-items-center bg-black/60"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>}>
        {modal === "stages" && <StagesModal tournamentId={tournament.id} onClose={() => { setModal(null); refresh(); }} />}
        {modal === "groups" && <GroupsModal tournamentId={tournament.id} teams={teams} onClose={() => { setModal(null); refresh(); }} />}
        {modal === "knockout" && <KnockoutBracketModal tournamentId={tournament.id} onClose={() => { setModal(null); refresh(); }} />}
      </React.Suspense>}
    </section>
  );
}
