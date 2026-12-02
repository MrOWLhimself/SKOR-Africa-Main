import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { ChevronLeft, RefreshCw, Check } from "lucide-react";
import { toast } from "sonner";

const GROUP_LETTERS = ["A","B","C","D","E","F","G","H"];

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function distributeRandom(teams, numGroups) {
  const shuffled = shuffle(teams);
  const groups = Array.from({ length: numGroups }, (_, i) => ({ letter: GROUP_LETTERS[i], teams: [] }));
  shuffled.forEach((team, i) => groups[i % numGroups].teams.push(team));
  return groups;
}

function distributeSeeded(teams, pots, numGroups) {
  const groups = Array.from({ length: numGroups }, (_, i) => ({ letter: GROUP_LETTERS[i], teams: [] }));
  pots.forEach(pot => {
    const shuffledPot = shuffle(pot);
    shuffledPot.forEach((team, i) => {
      if (i < numGroups) groups[i].teams.push(team);
    });
  });
  return groups;
}

// --- Step: Seed question ---
function SeedQuestion({ onNo, onYes, onBack }) {
  return (
    <ModalShell title="RANDOM DRAW" onBack={onBack}>
      <div className="space-y-5 pt-2">
        <div className="rounded-2xl p-5" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.08)" }}>
          <p className="font-heading text-xl text-white mb-2">Set seed?</p>
          <p className="text-sm" style={{ color: "rgba(255,255,255,0.5)" }}>
            Seeding places stronger teams in different groups to ensure they don't meet until later rounds.
          </p>
        </div>
        <div className="flex gap-3">
          <button onClick={onNo} className="flex-1 py-3 rounded-xl font-bold text-sm uppercase tracking-wider"
            style={{ background: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.8)" }}>No</button>
          <button onClick={onYes} className="flex-1 py-3 rounded-xl font-bold text-sm uppercase tracking-wider"
            style={{ background: "#BFFE00", color: "#0D1117" }}>Yes</button>
        </div>
      </div>
    </ModalShell>
  );
}

// --- Step: Team selection ---
function TeamSelector({ teams, numGroups, onContinue, onBack }) {
  const [selected, setSelected] = useState(new Set());
  const toggle = (id) => setSelected(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const selectAll = () => setSelected(new Set(teams.map(t => t.id)));
  const clearAll = () => setSelected(new Set());

  const handleContinue = () => {
    if (selected.size < numGroups) {
      toast.error(`Select at least ${numGroups} teams (one per group).`);
      return;
    }
    onContinue(teams.filter(t => selected.has(t.id)));
  };

  return (
    <ModalShell title="SELECT TEAMS FOR DRAW" onBack={onBack}>
      <div className="space-y-3">
        <p className="text-sm" style={{ color: "rgba(255,255,255,0.5)" }}>Select all teams to include in the random group draw.</p>
        <div className="flex gap-2">
          <button onClick={selectAll} className="px-3 py-1.5 rounded-lg text-xs font-bold"
            style={{ background: "rgba(191,254,0,0.12)", color: "#BFFE00" }}>Select All</button>
          <button onClick={clearAll} className="px-3 py-1.5 rounded-lg text-xs font-bold"
            style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.6)" }}>Clear All</button>
        </div>
        <div className="max-h-64 overflow-y-auto space-y-1">
          {teams.map(t => (
            <button key={t.id} onClick={() => toggle(t.id)}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all"
              style={{ background: selected.has(t.id) ? "rgba(191,254,0,0.06)" : "rgba(255,255,255,0.03)", border: `1px solid ${selected.has(t.id) ? "rgba(191,254,0,0.25)" : "rgba(255,255,255,0.06)"}` }}>
              <div className="w-5 h-5 rounded flex items-center justify-center shrink-0"
                style={{ background: selected.has(t.id) ? "#BFFE00" : "rgba(255,255,255,0.08)" }}>
                {selected.has(t.id) && <Check className="w-3 h-3 text-black" />}
              </div>
              <div className="w-7 h-7 rounded-full flex items-center justify-center font-heading text-xs shrink-0"
                style={{ background: "rgba(191,254,0,0.1)", color: "#BFFE00" }}>
                {t.name?.[0]}
              </div>
              <span className="text-sm text-white flex-1 truncate">{t.name}</span>
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between pt-2" style={{ borderTop: "1px solid rgba(255,255,255,0.08)" }}>
          <span className="text-xs" style={{ color: "rgba(255,255,255,0.4)" }}>Selected: <strong className="text-white">{selected.size}</strong> of {teams.length}</span>
          <button onClick={handleContinue} className="px-6 py-2.5 rounded-xl font-bold text-sm uppercase tracking-wider"
            style={{ background: "#BFFE00", color: "#0D1117" }}>Continue</button>
        </div>
      </div>
    </ModalShell>
  );
}

// --- Step: Draw result ---
function DrawResult({ groups, onRedraw, onAccept, saving }) {
  return (
    <ModalShell title="GROUP DRAW RESULT">
      <div className="space-y-4">
        <div className="max-h-72 overflow-y-auto space-y-3">
          {groups.map(g => (
            <div key={g.letter} className="rounded-xl p-4" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.08)" }}>
              <p className="text-[10px] font-extrabold uppercase tracking-widest mb-2" style={{ color: "#BFFE00" }}>GROUP {g.letter}</p>
              {g.teams.map(t => (
                <div key={t.id} className="flex items-center gap-2 py-1.5">
                  <div className="w-2 h-2 rounded-full" style={{ background: "#BFFE00" }} />
                  <span className="text-sm text-white">{t.name}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="flex gap-3">
          <button onClick={onRedraw} className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl font-bold text-sm"
            style={{ background: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.8)" }}>
            <RefreshCw className="w-4 h-4" /> Redraw
          </button>
          <button onClick={onAccept} disabled={saving} className="flex-1 py-3 rounded-xl font-bold text-sm uppercase tracking-wider disabled:opacity-40"
            style={{ background: "#BFFE00", color: "#0D1117" }}>
            {saving ? "Saving..." : "Accept & Save Groups"}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

// --- Step: Seeded pots ---
function SeededPots({ teams, numGroups, onDraw, onBack }) {
  const potCount = Math.ceil(teams.length / numGroups);
  const [pots, setPots] = useState(() => {
    const p = Array.from({ length: potCount }, () => []);
    teams.forEach((t, i) => { const pi = i % potCount; if (p[pi]) p[pi].push(t); });
    return p;
  });
  const moveTeam = (teamId, fromPot, toPot) => {
    if (fromPot === toPot) return;
    setPots(prev => {
      const next = prev.map(p => [...p]);
      const team = next[fromPot].find(t => t.id === teamId);
      next[fromPot] = next[fromPot].filter(t => t.id !== teamId);
      next[toPot].push(team);
      return next;
    });
  };

  return (
    <ModalShell title="SEED TEAMS" onBack={onBack}>
      <div className="space-y-4">
        <p className="text-sm" style={{ color: "rgba(255,255,255,0.5)" }}>Pot 1 = strongest teams. They will be kept apart in the draw.</p>
        <div className="max-h-64 overflow-y-auto space-y-3">
          {pots.map((pot, pi) => (
            <div key={pi} className="rounded-xl p-3" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.08)" }}>
              <p className="text-[10px] font-extrabold uppercase tracking-widest mb-2" style={{ color: pi === 0 ? "#BFFE00" : "rgba(255,255,255,0.4)" }}>
                POT {pi + 1} {pi === 0 ? "(Top seeds)" : pi === 1 ? "(Second seeds)" : "(Remaining)"}
              </p>
              {pot.map(t => (
                <div key={t.id} className="flex items-center justify-between py-1.5">
                  <span className="text-sm text-white">{t.name}</span>
                  <div className="flex gap-1">
                    {pi > 0 && <button onClick={() => moveTeam(t.id, pi, pi - 1)} className="text-xs px-2 py-0.5 rounded" style={{ background: "rgba(191,254,0,0.1)", color: "#BFFE00" }}>↑</button>}
                    {pi < pots.length - 1 && <button onClick={() => moveTeam(t.id, pi, pi + 1)} className="text-xs px-2 py-0.5 rounded" style={{ background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.6)" }}>↓</button>}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
        <button onClick={() => onDraw(pots)} className="w-full py-3 rounded-xl font-bold text-sm uppercase tracking-wider"
          style={{ background: "#BFFE00", color: "#0D1117" }}>Draw Now</button>
      </div>
    </ModalShell>
  );
}

export default function RandomDrawFlow({ tournamentId, teams, numGroups, groupStage, onClose, onBack }) {
  const qc = useQueryClient();
  const [step, setStep] = useState("seed_question"); // seed_question | team_select | seeded_pots | draw_result
  const [groups, setGroups] = useState([]);
  const [saving, setSaving] = useState(false);

  const saveGroups = async (groupsToSave) => {
    setSaving(true);
    try {
      // Delete existing groups for this stage
      const existing = await skor.entities.TournamentGroup.filter({ tournament_id: tournamentId });
      await Promise.all(existing.map(g => skor.entities.TournamentGroup.delete(g.id)));
      const existingGT = await skor.entities.GroupTeam.filter({ tournament_id: tournamentId });
      await Promise.all(existingGT.map(g => skor.entities.GroupTeam.delete(g.id)));

      for (const g of groupsToSave) {
        const group = await skor.entities.TournamentGroup.create({
          tournament_id: tournamentId,
          stage_id: groupStage?.id || "",
          group_name: `Group ${g.letter}`,
          group_order: GROUP_LETTERS.indexOf(g.letter),
          draw_method: "random",
        });
        for (const team of g.teams) {
          await skor.entities.GroupTeam.create({
            group_id: group.id,
            stage_id: groupStage?.id || "",
            tournament_id: tournamentId,
            team_id: team.id,
            team_name: team.name,
          });
        }
      }
      // Auto-generate fixtures for each group
      await generateGroupFixtures(tournamentId, groupsToSave);
      qc.invalidateQueries({ queryKey: ["groups", tournamentId] });
      qc.invalidateQueries({ queryKey: ["tournament-matches-public", tournamentId] });
      toast.success("Groups saved and fixtures generated!");
      onClose();
    } catch (e) {
      toast.error("Failed to save groups");
    } finally {
      setSaving(false);
    }
  };

  if (step === "seed_question") {
    return <SeedQuestion onNo={() => setStep("team_select")} onYes={() => setStep("seeded_pots")} onBack={onBack} />;
  }

  if (step === "team_select") {
    return (
      <TeamSelector teams={teams} numGroups={numGroups} onBack={() => setStep("seed_question")}
        onContinue={(selected) => {
          setGroups(distributeRandom(selected, numGroups));
          setStep("draw_result");
        }} />
    );
  }

  if (step === "seeded_pots") {
    return (
      <SeededPots teams={teams} numGroups={numGroups} onBack={() => setStep("seed_question")}
        onDraw={(pots) => {
          setGroups(distributeSeeded(teams, pots, numGroups));
          setStep("draw_result");
        }} />
    );
  }

  if (step === "draw_result") {
    return (
      <DrawResult groups={groups}
        onRedraw={() => setGroups(g => distributeRandom(g.flatMap(gr => gr.teams), numGroups))}
        onAccept={() => saveGroups(groups)}
        saving={saving} />
    );
  }

  return null;
}

function ModalShell({ title, children, onBack }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end">
      <div className="absolute inset-0 bg-black/70" />
      <div className="relative w-full max-h-[90vh] overflow-y-auto rounded-t-3xl"
        style={{ background: "#0D1117", border: "1px solid rgba(255,255,255,0.1)" }}>
        <div className="flex items-center gap-3 px-5 py-4" style={{ borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
          {onBack && (
            <button onClick={onBack} className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/10">
              <ChevronLeft className="w-4 h-4 text-white/60" />
            </button>
          )}
          <p className="font-heading text-2xl text-white tracking-wider">{title}</p>
        </div>
        <div className="px-5 pb-8 pt-4">{children}</div>
      </div>
    </div>
  );
}

async function generateGroupFixtures(tournamentId, groups) {
  const existingMatches = await skor.entities.Match.filter({ tournament_id: tournamentId });
  const groupMatches = existingMatches.filter(m => m.stage === "group");
  await Promise.all(groupMatches.map(m => skor.entities.Match.delete(m.id)));

  for (const group of groups) {
    const ts = group.teams;
    let matchday = 1;
    for (let i = 0; i < ts.length; i++) {
      for (let j = i + 1; j < ts.length; j++) {
        await skor.entities.Match.create({
          tournament_id: tournamentId,
          home_team_name: ts[i].name,
          away_team_name: ts[j].name,
          home_team_id: ts[i].id,
          away_team_id: ts[j].id,
          round_name: `Group ${group.letter} – Matchday ${matchday}`,
          group_name: `Group ${group.letter}`,
          stage: "group",
          status: "Scheduled",
          home_score: 0, away_score: 0,
        });
        matchday++;
      }
    }
  }
}