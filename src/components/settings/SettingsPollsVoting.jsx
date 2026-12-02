import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { SectionHeader } from "./SettingsSection";
import { BarChart2, Eye, EyeOff, Plus, Trash2, Users2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

const parseJson = (value, fallback = []) => {
  if (Array.isArray(value)) return value;
  if (!value) return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
};

function CheckRow({ label, checked, onChange }) {
  return (
    <label className="flex items-center gap-3 cursor-pointer py-1.5">
      <div onClick={onChange} className="w-5 h-5 rounded flex items-center justify-center shrink-0 transition-all"
        style={{ background: checked ? "#BFFE00" : "rgba(255,255,255,0.06)", border: checked ? "none" : "1px solid rgba(255,255,255,0.2)" }}>
        {checked && <span style={{ color: "#0D1117", fontSize: 12, fontWeight: 900 }}>✓</span>}
      </div>
      <span className="text-sm text-foreground">{label}</span>
    </label>
  );
}

function PollModal({ onClose, onSave, tournamentId, players = [] }) {
  const [type, setType] = useState(null);
  const [question, setQuestion] = useState("");
  const [alternatives, setAlternatives] = useState([{ id: "1", text: "" }, { id: "2", text: "" }]);
  const [flags, setFlags] = useState({ is_visible: true, show_results: true, voting_open: true, allow_multiple: false });
  const [playerMode, setPlayerMode] = useState("all_players");
  const [selectedPlayerIds, setSelectedPlayerIds] = useState([]);
  const [showPlayerPicker, setShowPlayerPicker] = useState(false);
  const [saving, setSaving] = useState(false);

  const toggle = (key) => setFlags((f) => ({ ...f, [key]: !f[key] }));
  const addAlt = () => setAlternatives((a) => [...a, { id: String(Date.now()), text: "" }]);
  const removeAlt = (id) => setAlternatives((a) => a.filter((x) => x.id !== id));
  const updateAlt = (id, text) => setAlternatives((a) => a.map((x) => x.id === id ? { ...x, text } : x));

  const handleSave = async () => {
    if (!question.trim()) return toast.error("Add a question");
    const pollAlternatives = type === "poll"
      ? alternatives.filter((a) => a.text.trim()).map((a) => ({ id: a.id, text: a.text.trim() }))
      : (playerMode === "select_players" ? players.filter((p) => selectedPlayerIds.includes(p.id)) : players)
        .map((p) => ({ id: p.id, player_id: p.id, text: p.display_name, player_name: p.display_name }));

    if (pollAlternatives.length < 2) return toast.error(type === "poll" ? "Add at least two options" : "At least two players are required");

    setSaving(true);
    try {
      await onSave({
        tournament_id: tournamentId,
        poll_type: type,
        question: question.trim(),
        alternatives: pollAlternatives,
        is_visible: flags.is_visible,
        show_results: flags.show_results,
        voting_open: flags.voting_open,
        allow_multiple: type === "poll" ? flags.allow_multiple : false,
        player_selection: type === "voting" ? playerMode : null,
        selected_player_ids: type === "voting" && playerMode === "select_players" ? selectedPlayerIds : [],
        votes_count: 0,
      });
      onClose();
    } catch (error) {
      toast.error(error?.message || "Could not create poll");
    } finally {
      setSaving(false);
    }
  };

  if (!type) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center px-4" onClick={onClose}>
        <div className="absolute inset-0 bg-black/70" />
        <div className="relative bg-card rounded-3xl border border-border w-full max-w-sm p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-between mb-5"><h3 className="font-heading text-2xl">Create New</h3><button onClick={onClose}>✕</button></div>
          <div className="grid grid-cols-2 gap-3">
            <button onClick={() => setType("poll")} className="flex flex-col items-center gap-3 p-5 rounded-2xl border-2 border-white/10 bg-white/[0.04] hover:border-primary/60"><BarChart2 className="w-8 h-8 text-primary" /><div><p className="font-bold text-sm">Poll</p><p className="text-xs text-muted-foreground mt-1">Vote on options</p></div></button>
            <button onClick={() => setType("voting")} className="flex flex-col items-center gap-3 p-5 rounded-2xl border-2 border-white/10 bg-white/[0.04] hover:border-primary/60"><Users2 className="w-8 h-8 text-primary" /><div><p className="font-bold text-sm">Voting</p><p className="text-xs text-muted-foreground mt-1">Vote for players</p></div></button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/70" />
      <div className="relative bg-card rounded-3xl border border-border w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-border/50 sticky top-0 bg-card z-10"><h3 className="font-heading text-xl">{type === "poll" ? "New Poll" : "New Player Voting"}</h3><button onClick={onClose}>✕</button></div>
        <div className="px-5 py-4 space-y-4">
          <div><label className="text-xs text-muted-foreground mb-1 block">Question *</label><Input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Who was the best player this week?" className="bg-secondary border-border" /></div>

          {type === "poll" && <div><label className="text-xs text-muted-foreground mb-2 block">Alternatives</label><div className="space-y-2">{alternatives.map((a, i) => <div key={a.id} className="flex gap-2"><Input value={a.text} onChange={(e) => updateAlt(a.id, e.target.value)} placeholder={`Option ${i + 1}`} className="bg-secondary border-border flex-1" />{alternatives.length > 2 && <button onClick={() => removeAlt(a.id)}><X className="w-4 h-4" /></button>}</div>)}</div><button onClick={addAlt} className="mt-2 text-xs text-primary flex items-center gap-1"><Plus className="w-3 h-3" /> Add option</button></div>}

          {type === "voting" && <div><label className="text-xs text-muted-foreground mb-2 block">Players</label><div className="space-y-1.5">{[
            ["all_players", "All players in tournament"], ["players_list", "Registered players list"], ["select_players", "Select players manually"]
          ].map(([value, label]) => <label key={value} className="flex items-center gap-3 cursor-pointer py-1"><input type="radio" checked={playerMode === value} onChange={() => setPlayerMode(value)} /><span className="text-sm">{label}</span></label>)}</div>{playerMode === "select_players" && <div className="mt-3"><button onClick={() => setShowPlayerPicker((v) => !v)} className="w-full py-2 rounded-xl text-xs font-bold border border-dashed border-primary/30 bg-primary/10 text-primary">{selectedPlayerIds.length ? `${selectedPlayerIds.length} players selected` : "Pick Players"}</button>{showPlayerPicker && <div className="mt-2 bg-secondary rounded-xl p-3 max-h-48 overflow-y-auto space-y-1">{players.map((p) => <label key={p.id} className="flex items-center gap-2 cursor-pointer py-1"><input type="checkbox" checked={selectedPlayerIds.includes(p.id)} onChange={() => setSelectedPlayerIds((ids) => ids.includes(p.id) ? ids.filter((id) => id !== p.id) : [...ids, p.id])} /><span className="text-sm">{p.display_name}</span></label>)}</div>}</div>}</div>}

          <div className="rounded-xl px-4 py-2 bg-white/[0.04] border border-white/[0.06]"><CheckRow label="Visible to fans" checked={flags.is_visible} onChange={() => toggle("is_visible")} /><CheckRow label="Show results to fans" checked={flags.show_results} onChange={() => toggle("show_results")} /><CheckRow label="Voting open" checked={flags.voting_open} onChange={() => toggle("voting_open")} />{type === "poll" && <CheckRow label="Allow more than one choice" checked={flags.allow_multiple} onChange={() => toggle("allow_multiple")} />}</div>
          <div className="flex gap-2"><Button variant="outline" className="flex-1" onClick={onClose}>Cancel</Button><Button className="flex-1 bg-primary text-primary-foreground" onClick={handleSave} disabled={saving}>{saving ? "Saving..." : "Publish"}</Button></div>
        </div>
      </div>
    </div>
  );
}

function PollResultsModal({ poll, onClose }) {
  const alternatives = parseJson(poll?.alternatives, []);
  const { data: votes = [], isLoading } = useQuery({
    queryKey: ["poll-results", poll?.id],
    enabled: Boolean(poll?.id),
    queryFn: () => skor.entities.PollVote.filter({ poll_id: poll.id }, "-created_date", 10000),
  });

  const results = useMemo(() => {
    const counts = Object.fromEntries(alternatives.map((a) => [String(a.id), 0]));
    votes.forEach((vote) => {
      const selected = parseJson(vote.selected_ids, []);
      const ids = Array.isArray(selected) ? selected : [selected];
      ids.filter(Boolean).forEach((id) => { const key = String(id); counts[key] = (counts[key] || 0) + 1; });
    });
    const totalSelections = Object.values(counts).reduce((sum, n) => sum + Number(n || 0), 0);
    return alternatives.map((a) => ({ ...a, count: counts[String(a.id)] || 0, pct: totalSelections ? Math.round(((counts[String(a.id)] || 0) / totalSelections) * 100) : 0 }));
  }, [alternatives, votes]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/70" />
      <div className="relative bg-card rounded-3xl border border-border w-full max-w-lg p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4 mb-5"><div><p className="text-xs text-primary font-bold uppercase tracking-wider">Live Results</p><h3 className="font-heading text-2xl mt-1">{poll.question}</h3><p className="text-xs text-muted-foreground mt-1">{votes.length} voter{votes.length === 1 ? "" : "s"}</p></div><button onClick={onClose}>✕</button></div>
        {isLoading ? <p className="text-sm text-muted-foreground py-6 text-center">Loading votes...</p> : <div className="space-y-3">{results.map((item) => <div key={item.id} className="rounded-xl bg-secondary p-3"><div className="flex items-center justify-between gap-3 text-sm"><span className="font-semibold">{item.text || item.player_name || "Option"}</span><span className="text-primary font-bold">{item.count} · {item.pct}%</span></div><div className="h-2 bg-black/20 rounded-full mt-2 overflow-hidden"><div className="h-full bg-primary rounded-full" style={{ width: `${item.pct}%` }} /></div></div>)}</div>}
      </div>
    </div>
  );
}

export default function SettingsPollsVoting({ tournamentId, players = [] }) {
  const qc = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [resultsPoll, setResultsPoll] = useState(null);
  const { data: polls = [] } = useQuery({ queryKey: ["polls", tournamentId], queryFn: () => skor.entities.TournamentPoll.filter({ tournament_id: tournamentId }, "-created_date"), enabled: !!tournamentId });

  const createPoll = useMutation({ mutationFn: (data) => skor.entities.TournamentPoll.create(data), onSuccess: () => { qc.invalidateQueries({ queryKey: ["polls", tournamentId] }); toast.success("Poll created"); } });
  const deletePoll = useMutation({ mutationFn: (id) => skor.entities.TournamentPoll.delete(id), onSuccess: () => qc.invalidateQueries({ queryKey: ["polls", tournamentId] }) });
  const updatePoll = useMutation({ mutationFn: ({ id, data }) => skor.entities.TournamentPoll.update(id, data), onSuccess: () => qc.invalidateQueries({ queryKey: ["polls", tournamentId] }) });

  return (
    <div>
      <SectionHeader label="Polls & Voting" />
      <div className="space-y-3 mb-4">
        {!polls.length && <p className="text-sm text-muted-foreground text-center py-6">No polls or voting yet. Create your first one.</p>}
        {polls.map((poll) => <div key={poll.id} className="rounded-2xl px-4 py-3" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.07)" }}>
          <div className="flex items-center gap-3">
            <span className="text-lg">{poll.poll_type === "voting" ? "🗳️" : "📊"}</span>
            <div className="flex-1 min-w-0"><p className="text-sm font-semibold text-white truncate">{poll.question}</p><p className="text-xs text-muted-foreground">{poll.poll_type === "voting" ? "Player Voting" : "Poll"} · {poll.voting_open ? "Open" : "Closed"} · {poll.votes_count || 0} votes</p></div>
            <button onClick={() => updatePoll.mutate({ id: poll.id, data: { is_visible: !poll.is_visible } })} className="p-1.5 text-muted-foreground">{poll.is_visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}</button>
            <button onClick={() => deletePoll.mutate(poll.id)} className="p-1.5 text-muted-foreground hover:text-destructive"><Trash2 className="w-4 h-4" /></button>
          </div>
          <div className="flex gap-2 mt-3">
            <Button size="sm" variant="outline" className="flex-1" onClick={() => setResultsPoll(poll)}><BarChart2 className="w-3.5 h-3.5 mr-1" /> View Votes</Button>
            <Button size="sm" variant="outline" className="flex-1" onClick={() => updatePoll.mutate({ id: poll.id, data: { voting_open: !poll.voting_open } })}>{poll.voting_open ? "Close Voting" : "Reopen Voting"}</Button>
          </div>
        </div>)}
      </div>
      <button onClick={() => setShowModal(true)} className="w-full flex items-center justify-center gap-2 py-4 rounded-2xl font-bold text-sm uppercase tracking-wider" style={{ background: "rgba(191,254,0,0.06)", border: "1px dashed rgba(191,254,0,0.25)", color: "#BFFE00" }}><Plus className="w-5 h-5" /> Create Poll or Voting</button>
      {showModal && <PollModal onClose={() => setShowModal(false)} onSave={createPoll.mutateAsync} tournamentId={tournamentId} players={players} />}
      {resultsPoll && <PollResultsModal poll={resultsPoll} onClose={() => setResultsPoll(null)} />}
    </div>
  );
}
