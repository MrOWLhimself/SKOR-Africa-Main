import OrganizerTeamActions from "@/components/tournament/OrganizerTeamActions";
import { manageOrganizerTeam } from "@/lib/organizerTeamManagement";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { SectionHeader, SettingsCard, SettingsRow, EditButton, BottomSheet } from "./SettingsSection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Users, User, LayoutGrid, ListOrdered, MapPin,
  Star, Trophy, Plus, Trash2, Check, Briefcase, FileBarChart, Share2
} from "lucide-react";
import { toast } from "sonner";
import StagesModal from "@/components/groupstage/StagesModal";
import GroupsModal from "@/components/groupstage/GroupsModal";
import KnockoutBracketModal from "@/components/groupstage/KnockoutBracketModal";
import RegisterTeamDialog from "@/components/tournament/RegisterTeamDialog";

const STATUS_STYLES = {
  Confirmed: "bg-green-500/20 text-green-400 border-green-500/30",
  Pending: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
  Paid: "bg-blue-500/20 text-blue-400 border-blue-500/30",
  Partial: "bg-orange-500/20 text-orange-400 border-orange-500/30",
};

export default function SettingsTournamentSetup({ tournamentId, teams, players, tournament: tournamentObj }) {
  const [activeSheet, setActiveSheet] = useState(null);
  const [activeModal, setActiveModal] = useState(null); // "stages" | "groups" | "knockout"
  const [deleteTeamId, setDeleteTeamId] = useState(null);
  const [showAddTeam, setShowAddTeam] = useState(false);
  const qc = useQueryClient();

  const { data: tournamentPlayers = [] } = useQuery({
    queryKey: ["tp-settings", tournamentId],
    queryFn: () => skor.entities.TournamentPlayer.filter({ tournament_id: tournamentId }),
    enabled: !!tournamentId,
  });

  const updateTeam = useMutation({
    mutationFn: ({ id, data }) => manageOrganizerTeam(tournamentId, id, "update", data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["tournament-teams", tournamentId] }); },
  });

  const deleteTeam = useMutation({
    mutationFn: (id) => manageOrganizerTeam(tournamentId, id, "delete"),
    onSuccess: () => { qc.invalidateQueries(); toast.success("Team removed"); },
  });

  return (
    <div>
      <SectionHeader label="Tournament Setup" />
      <SettingsCard>
        <SettingsRow icon={Users} label={`Teams (${teams.length})`} subtitle="Manage registered teams" action={<EditButton onClick={() => setActiveSheet("teams")} />} />
        <SettingsRow icon={User} label={`Players (${tournamentPlayers.length})`} subtitle="All registered players" action={<EditButton onClick={() => setActiveSheet("players")} />} />
        <SettingsRow icon={LayoutGrid} label="Groups" subtitle="Set team groups and distribution" action={<EditButton onClick={() => setActiveModal("groups")} />} />
        <SettingsRow icon={ListOrdered} label="Stages" subtitle="Configure tournament stages and format" action={<EditButton onClick={() => setActiveModal("stages")} />} />
        <SettingsRow icon={Trophy} label="Knockout Bracket" subtitle="Generate knockout/bracket matches" action={<EditButton onClick={() => setActiveModal("knockout")} />} />
        <SettingsRow icon={Briefcase} label="Coaches / Technical Staff" subtitle="Assign coaches, managers, medical and media staff" action={<EditButton onClick={() => { window.location.href = `/coaches?tournament=${tournamentId}`; }} />} />
        <SettingsRow icon={MapPin} label="Venues / Places" subtitle="Add match venues and locations" action={<EditButton onClick={() => setActiveSheet("venues")} />} />
        <SettingsRow icon={Star} label="Rating Criterion" subtitle="Set standings tiebreaker order" action={<EditButton onClick={() => setActiveSheet("rating")} />} />
        <SettingsRow icon={FileBarChart} label="Season Review" subtitle="Generate and publish the end-of-season review" action={<EditButton onClick={() => { window.location.href = `/season-review?tournament=${tournamentId}`; }} />} />
        <SettingsRow icon={Share2} label="Share Centre" subtitle="Create fixture, result, table and award graphics" action={<EditButton onClick={() => { window.location.href = `/share-centre?tournament=${tournamentId}`; }} />} />
      </SettingsCard>

      {/* Teams Sheet */}
      <BottomSheet open={activeSheet === "teams"} onClose={() => setActiveSheet(null)} title={`Teams (${teams.length})`}>
        <div className="space-y-2">
          {teams.length === 0 && <p className="text-sm text-muted-foreground text-center py-4">No teams registered yet</p>}
          {teams.map(team => (
            <div key={team.id} className="flex items-center gap-3 bg-secondary rounded-xl px-3 py-2.5">
              <div className="flex-1">
                <p className="text-sm font-medium">{team.name}</p>
                {team.captain_name && <p className="text-xs text-muted-foreground">{team.captain_name}</p>}
              </div>
              <Badge className={`text-[10px] border ${STATUS_STYLES[team.registration_status] || STATUS_STYLES.Pending}`}>
                {team.registration_status || "Pending"}
              </Badge>
              <div className="flex flex-wrap gap-1">
                <button onClick={() => updateTeam.mutate({ id: team.id, data: { registration_status: "Confirmed" } })}
                  className="text-green-400 hover:text-green-300"><Check className="w-4 h-4" /></button>
                <OrganizerTeamActions team={team} tournamentId={tournamentId} />
              </div>
            </div>
          ))}
          <Button variant="outline" className="w-full border-border gap-2 mt-2" onClick={() => setShowAddTeam(true)}>
            <Plus className="w-4 h-4" /> Add Team
          </Button>
        </div>
      </BottomSheet>

      <RegisterTeamDialog
        open={showAddTeam}
        onClose={() => {
          setShowAddTeam(false);
          qc.invalidateQueries({ queryKey: ["tournament-teams", tournamentId] });
          qc.invalidateQueries({ queryKey: ["season-teams"] });
        }}
        tournament={tournamentObj}
        organizerMode
      />

      {/* Players Sheet */}
      <BottomSheet open={activeSheet === "players"} onClose={() => setActiveSheet(null)} title={`Players (${tournamentPlayers.length})`}>
        <PlayersList players={tournamentPlayers} teams={teams} tournamentId={tournamentId} />
      </BottomSheet>

      {/* Full-screen modals for groups/stages/knockout */}
      {activeModal === "stages" && <StagesModal tournamentId={tournamentId} onClose={() => setActiveModal(null)} />}
      {activeModal === "groups" && <GroupsModal tournamentId={tournamentId} teams={teams} onClose={() => setActiveModal(null)} />}
      {activeModal === "knockout" && <KnockoutBracketModal tournamentId={tournamentId} onClose={() => setActiveModal(null)} />}

      {/* Venues Sheet */}
      <BottomSheet open={activeSheet === "venues"} onClose={() => setActiveSheet(null)} title="Venues">
        <ManagedSimpleList entity="TournamentVenue" tournamentId={tournamentId} label="venue" fields={["name", "address"]} />
      </BottomSheet>

      {/* Rating Sheet */}
      <BottomSheet open={activeSheet === "rating"} onClose={() => setActiveSheet(null)} title="Rating Criterion">
        <RatingCriterion tournament={tournamentObj} />
      </BottomSheet>

      {/* Delete Team Confirmation */}
      {deleteTeamId && (
        <AlertDialog open={!!deleteTeamId} onOpenChange={() => setDeleteTeamId(null)}>
          <AlertDialogContent>
            <AlertDialogTitle>Delete Team?</AlertDialogTitle>
            <AlertDialogDescription>
              This will remove the team from the tournament. This action cannot be undone.
            </AlertDialogDescription>
            <div className="flex gap-2">
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  deleteTeam.mutate(deleteTeamId);
                  setDeleteTeamId(null);
                }}
                disabled={deleteTeam.isPending}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {deleteTeam.isPending ? "Deleting..." : "Delete"}
              </AlertDialogAction>
            </div>
          </AlertDialogContent>
        </AlertDialog>
      )}
      </div>
      );
      }

function PlayersList({ players, teams, tournamentId }) {
  const [search, setSearch] = useState("");
  const [selectedTeamId, setSelectedTeamId] = useState("all");
  const filtered = players.filter(p =>
    (selectedTeamId === "all" || p.team_id === selectedTeamId) &&
    p.display_name?.toLowerCase().includes(search.toLowerCase())
  );
  return (
    <div>
      <select value={selectedTeamId} onChange={e => setSelectedTeamId(e.target.value)}
        className="w-full bg-green-600/20 text-green-400 border border-green-600/30 rounded-xl px-3 py-2 text-sm mb-3 focus:outline-none">
        <option value="all">All Teams</option>
        {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      <div className="flex gap-2 mb-3">
        <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Player name" className="bg-secondary border-border flex-1" />
        <Button size="sm" className="bg-primary text-primary-foreground" onClick={() => window.location.assign(`/tournament/register?id=${tournamentId}`)}><Plus className="w-4 h-4" /></Button>
      </div>
      <p className="text-xs text-muted-foreground mb-2">Total: {filtered.length}</p>
      <div className="space-y-1 max-h-64 overflow-y-auto">
        {filtered.map(p => (
          <div key={p.id} className="flex items-center gap-3 bg-secondary rounded-xl px-3 py-2">
            <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center text-xs font-heading text-primary">
              {p.display_name?.[0] || "P"}
            </div>
            <span className="text-sm">{p.display_name}</span>
            {p.jersey_number && <span className="text-xs text-muted-foreground ml-auto">#{p.jersey_number}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

function GroupsSettings({ teams }) {
  const [numGroups, setNumGroups] = useState(2);
  return (
    <div className="space-y-5">
      <div>
        <div className="flex justify-between text-sm mb-2">
          <span>Number of groups</span>
          <span className="font-bold text-primary">{numGroups}</span>
        </div>
        <input type="range" min={1} max={8} value={numGroups} onChange={e => setNumGroups(+e.target.value)}
          className="w-full accent-primary" />
      </div>
      <div className="space-y-2">
        {["Set Teams Groups Randomly", "Set team groups manually", "Group name (rename groups)"].map(opt => (
          <button key={opt} className="w-full text-left bg-secondary rounded-xl px-4 py-3 text-sm hover:bg-secondary/70 transition-colors">{opt}</button>
        ))}
      </div>
      <Button className="w-full bg-primary text-primary-foreground">Save Groups</Button>
    </div>
  );
}

function RatingCriterion({ tournament }) {
  const [criteria, setCriteria] = useState(tournament?.ranking_criteria || ["Points", "Goal Difference", "Goals Scored", "Head to Head", "Away Goals"]);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try { await skor.entities.Tournament.update(tournament.id, { ranking_criteria: criteria }); toast.success("Ranking criteria saved"); }
    catch (error) { toast.error(error.message || "Could not save criteria"); }
    finally { setSaving(false); }
  };
  return (
    <div>
      <p className="text-xs text-muted-foreground mb-3">Drag to reorder standings tiebreakers</p>
      <div className="space-y-2 mb-4">
        {criteria.map((c, i) => (
          <div key={c} className="flex items-center gap-3 bg-secondary rounded-xl px-4 py-2.5">
            <span className="text-xs font-bold text-primary w-5">{i + 1}</span>
            <span className="text-sm flex-1">{c}</span>
            <div className="flex flex-wrap gap-1">
              {i > 0 && <button onClick={() => { const a = [...criteria]; [a[i-1],a[i]]=[a[i],a[i-1]]; setCriteria(a); }} className="text-muted-foreground hover:text-foreground">↑</button>}
              {i < criteria.length-1 && <button onClick={() => { const a = [...criteria]; [a[i],a[i+1]]=[a[i+1],a[i]]; setCriteria(a); }} className="text-muted-foreground hover:text-foreground">↓</button>}
            </div>
          </div>
        ))}
      </div>
      <Button onClick={save} disabled={saving} className="w-full bg-primary text-primary-foreground">{saving ? "Saving..." : "Save Criteria"}</Button>
    </div>
  );
}

function RegistrationSettings({ teams }) {
  const [closed, setClosed] = useState(false);
  const [regInfo, setRegInfo] = useState("");
  const [fullTeam, setFullTeam] = useState(true);
  const [playerOnly, setPlayerOnly] = useState(false);
  const [maxPlayers, setMaxPlayers] = useState(20);
  return (
    <div className="space-y-5">
      <div>
        <p className="text-[10px] font-extrabold uppercase tracking-widest text-primary mb-3">Settings</p>
        <div className="bg-secondary rounded-xl px-4 py-3 flex items-start justify-between gap-3 mb-3">
          <div>
            <p className="text-sm font-medium">Closed for registration</p>
            <p className="text-xs text-muted-foreground mt-0.5">Only administrators can add teams manually</p>
          </div>
          <button onClick={() => setClosed(!closed)} className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors shrink-0 ${closed ? "bg-primary" : "bg-muted"}`}>
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${closed ? "translate-x-6" : "translate-x-1"}`} />
          </button>
        </div>
        <textarea value={regInfo} onChange={e => setRegInfo(e.target.value)} rows={3}
          className="w-full bg-secondary border border-border rounded-xl p-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none resize-none"
          placeholder="Registration information shown to teams..." />
        <div className="mt-3 space-y-2">
          <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={fullTeam} onChange={e => setFullTeam(e.target.checked)} className="accent-primary" /><span className="text-sm">Complete team registration</span></label>
          <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={playerOnly} onChange={e => setPlayerOnly(e.target.checked)} className="accent-primary" /><span className="text-sm">Allow registration only for players</span></label>
        </div>
        <div className="mt-3">
          <div className="flex justify-between text-sm mb-1"><span>Player limit per team</span><span className="text-primary font-bold">{maxPlayers}</span></div>
          <input type="range" min={5} max={50} value={maxPlayers} onChange={e => setMaxPlayers(+e.target.value)} className="w-full accent-primary" />
        </div>
      </div>
      <div>
        <p className="text-[10px] font-extrabold uppercase tracking-widest text-primary mb-3">Registrations</p>
        <div className="space-y-2">
          {teams.map(t => (
            <div key={t.id} className="flex items-center gap-3 bg-secondary rounded-xl px-3 py-2.5">
              <span className="text-sm flex-1">{t.name}</span>
              <Badge className={`text-[10px] border ${
                t.registration_status === "Confirmed" ? "bg-green-500/20 text-green-400 border-green-500/30" :
                t.registration_status === "Paid" ? "bg-blue-500/20 text-blue-400 border-blue-500/30" :
                "bg-yellow-500/20 text-yellow-400 border-yellow-500/30"
              }`}>{t.registration_status || "Pending"}</Badge>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function PlayersRanking({ tournament }) {
  const [categories, setCategories] = useState(tournament?.ranking_categories || [
    { name: "Scorers", visible: true },
    { name: "Assists", visible: true },
    { name: "Penalties", visible: true },
    { name: "GoalKeeper", visible: true },
    { name: "Best Players", visible: true },
  ]);
  const [newName, setNewName] = useState("");
  const [saving, setSaving] = useState(false);
  const save = async (next = categories) => {
    setSaving(true);
    try { await skor.entities.Tournament.update(tournament.id, { ranking_categories: next }); toast.success("Player ranking settings saved"); }
    catch (error) { toast.error(error.message || "Could not save ranking settings"); }
    finally { setSaving(false); }
  };
  const add = () => { const name = newName.trim(); if (!name) return; const next = [...categories, { name, visible: true }]; setCategories(next); setNewName(""); save(next); };
  return (
    <div>
      <div className="space-y-2 mb-4">
        {categories.map((cat, i) => (
          <div key={cat.name} className="flex items-center gap-3 bg-secondary rounded-xl px-4 py-2.5">
            <span className="text-sm flex-1">{cat.name}</span>
            <span className={`text-xs ${cat.visible ? "text-green-400" : "text-muted-foreground"}`}>{cat.visible ? "Visible" : "Hidden"}</span>
            <button onClick={() => setCategories(c => c.map((x, j) => j === i ? { ...x, visible: !x.visible } : x))}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${cat.visible ? "bg-primary" : "bg-muted"}`}>
              <span className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${cat.visible ? "translate-x-5" : "translate-x-1"}`} />
            </button>
          </div>
        ))}
      </div>
      <div className="flex gap-2"><Input value={newName} onChange={e => setNewName(e.target.value)} placeholder="New category" className="bg-secondary" /><Button variant="outline" onClick={add}><Plus className="w-4 h-4" /> Add</Button></div>
      <Button disabled={saving} onClick={() => save()} className="w-full mt-2 bg-primary text-primary-foreground">{saving ? "Saving..." : "Save categories"}</Button>
    </div>
  );
}

function ManagedSimpleList({ entity, tournamentId, label, fields }) {
  const qc = useQueryClient();
  const key = [entity, tournamentId];
  const { data: items = [] } = useQuery({ queryKey: key, queryFn: () => skor.entities[entity].filter({ tournament_id: tournamentId }), enabled: !!tournamentId });
  const [form, setForm] = useState(Object.fromEntries(fields.map(f => [f, ""])));
  const create = useMutation({
    mutationFn: () => skor.entities[entity].create({ tournament_id: tournamentId, ...form }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: key }); setForm(Object.fromEntries(fields.map(f => [f, ""]))); toast.success(`${label} added`); },
    onError: error => toast.error(error.message || `Could not add ${label}`),
  });
  const remove = useMutation({ mutationFn: id => skor.entities[entity].delete(id), onSuccess: () => qc.invalidateQueries({ queryKey: key }) });
  return <div className="space-y-3">
    {items.map(item => <div key={item.id} className="flex items-center gap-2 bg-secondary rounded-xl p-3"><div className="flex-1"><p className="text-sm font-medium">{item.name}</p><p className="text-xs text-muted-foreground">{item.email || item.phone || item.address}</p></div><Button size="sm" variant="ghost" onClick={() => remove.mutate(item.id)}><Trash2 className="w-4 h-4" /></Button></div>)}
    {fields.map(field => <Input key={field} value={form[field]} onChange={e => setForm(f => ({ ...f, [field]: e.target.value }))} placeholder={field.replaceAll("_", " ")} className="bg-secondary" />)}
    <Button onClick={() => form.name?.trim() && create.mutate()} disabled={create.isPending || !form.name?.trim()} className="w-full"><Plus className="w-4 h-4 mr-2" />Add {label}</Button>
  </div>;
}

function ManagedPolls({ tournamentId }) {
  const qc = useQueryClient();
  const key = ["tournament-polls", tournamentId];
  const { data: polls = [] } = useQuery({ queryKey: key, queryFn: () => skor.entities.TournamentPoll.filter({ tournament_id: tournamentId }), enabled: !!tournamentId });
  const [question, setQuestion] = useState(""); const [options, setOptions] = useState("Yes,No");
  const create = useMutation({ mutationFn: () => skor.entities.TournamentPoll.create({ tournament_id: tournamentId, title: question, question, options: options.split(",").map(x => x.trim()).filter(Boolean), status: "active", is_active: true }), onSuccess: () => { qc.invalidateQueries({ queryKey: key }); setQuestion(""); toast.success("Poll created"); }, onError: e => toast.error(e.message) });
  return <div className="space-y-3">{polls.map(p => <div key={p.id} className="bg-secondary rounded-xl p-3 text-sm">{p.question || p.title}</div>)}<Input value={question} onChange={e => setQuestion(e.target.value)} placeholder="Poll question" className="bg-secondary" /><Input value={options} onChange={e => setOptions(e.target.value)} placeholder="Options separated by commas" className="bg-secondary" /><Button onClick={() => create.mutate()} disabled={!question.trim() || create.isPending} className="w-full"><Plus className="w-4 h-4 mr-2" />Create Poll</Button></div>;
}

function TournamentResult({ teams, players = [], tournament, onSaved }) {
  const [highlight, setHighlight] = useState(3);
  const [winner, setWinner] = useState("");
  const [runnerup, setRunnerup] = useState("");
  const [third, setThird] = useState("");
  const [topScorerName, setTopScorerName] = useState(tournament?.top_scorer_name || "");
  const [topScorerGoals, setTopScorerGoals] = useState(tournament?.top_scorer_goals || "");
  const [saving, setSaving] = useState(false);
  const declareResult = async () => {
    const champion = teams.find(t => t.id === winner);
    if (!champion) { toast.error("Select the winning team"); return; }
    setSaving(true);
    try {
      const runner = teams.find(t => t.id === runnerup);
      const thirdTeam = teams.find(t => t.id === third);
      await skor.functions.invoke("closeFootballTournament", {
        tournament_id: tournament.id,
        champion_team_id: champion.id,
        runner_up_team_id: runner?.id || null,
        third_place_team_id: thirdTeam?.id || null,
        top_scorer_name: topScorerName.trim() || null,
        top_scorer_goals: topScorerGoals,
        end_date: tournament?.end_date || new Date().toISOString().slice(0, 10),
      });
      toast.success("Tournament closed, archived and published to Hall of Fame");
      onSaved?.();
    } catch (error) {
      toast.error(`Tournament was not closed: ${error.message || "database error"}`);
    } finally { setSaving(false); }
  };
  return (
    <div className="space-y-4">
      <div>
        <div className="flex justify-between text-sm mb-1"><span>Highlight first N positions</span><span className="text-primary font-bold">{highlight}</span></div>
        <input type="range" min={1} max={8} value={highlight} onChange={e => setHighlight(+e.target.value)} className="w-full accent-primary" />
      </div>
      {[["Winner 🥇", winner, setWinner], ["Runner-up 🥈", runnerup, setRunnerup], ["3rd Place 🥉", third, setThird]].map(([label, val, set]) => (
        <div key={label}>
          <label className="text-xs text-muted-foreground">{label}</label>
          <select value={val} onChange={e => set(e.target.value)}
            className="w-full mt-1 bg-secondary border border-border rounded-xl px-3 py-2 text-sm text-foreground focus:outline-none">
            <option value="">Select team</option>
            {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
      ))}
      <div>
        <label className="text-xs text-muted-foreground">Top Scorer</label>
        <Input list="tournament-player-names" value={topScorerName} onChange={e => setTopScorerName(e.target.value)} placeholder="Type or select player name" className="mt-1 bg-secondary" />
        <datalist id="tournament-player-names">{players.map(p => <option key={p.id} value={p.display_name} />)}</datalist>
      </div>
      <div>
        <label className="text-xs text-muted-foreground">Top Scorer Goals</label>
        <Input type="number" min="0" value={topScorerGoals} onChange={e => setTopScorerGoals(e.target.value)} className="mt-1 bg-secondary" />
      </div>
      <Button onClick={declareResult} disabled={saving} className="w-full bg-primary text-primary-foreground">{saving ? "Saving..." : "Declare Result & Close Tournament"}</Button>
    </div>
  );
}
