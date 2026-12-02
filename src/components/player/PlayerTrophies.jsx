import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2 } from "lucide-react";

const TROPHY_ICONS = {
  "Winner": "🏆", "Golden Boot": "👟", "Best Player": "⭐",
  "Best Midfielder": "💫", "Best Defender": "🛡️", "Best Goalkeeper": "🧤",
  "Player of Tournament": "🎖️", "Other": "🎗️",
};

const AWARD_TYPES = ["Winner", "Golden Boot", "Best Player", "Best Midfielder", "Best Defender", "Best Goalkeeper", "Player of Tournament", "Other"];

export default function PlayerTrophies({ profileId, isOwner }) {
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ title: "", competition: "", year: new Date().getFullYear(), award_type: "Winner" });
  const queryClient = useQueryClient();

  const { data: trophies = [] } = useQuery({
    queryKey: ["player-trophies", profileId],
    queryFn: () => skor.entities.PlayerTrophy.filter({ player_id: profileId }, "-year"),
  });

  const handleAdd = async () => {
    await skor.entities.PlayerTrophy.create({ ...form, player_id: profileId, year: Number(form.year) });
    queryClient.invalidateQueries({ queryKey: ["player-trophies", profileId] });
    setAdding(false);
    setForm({ title: "", competition: "", year: new Date().getFullYear(), award_type: "Winner" });
  };

  const handleDelete = async (id) => {
    await skor.entities.PlayerTrophy.delete(id);
    queryClient.invalidateQueries({ queryKey: ["player-trophies", profileId] });
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-heading text-2xl text-white flex items-center gap-2">
          <span className="w-1 h-6 bg-[#BFFE00] rounded-full inline-block" /> TROPHY CABINET
        </h2>
        {isOwner && (
          <Button size="sm" variant="ghost" onClick={() => setAdding(!adding)} className="text-[#BFFE00]">
            <Plus className="w-3 h-3 mr-1" /> Add
          </Button>
        )}
      </div>

      {adding && (
        <div className="mb-4 p-4 rounded-xl bg-white/5 border border-[#BFFE00]/30 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Input placeholder="Award title" value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} className="bg-white/10 border-white/20 text-white placeholder:text-white/30" />
            <Input placeholder="Competition" value={form.competition} onChange={e => setForm(p => ({ ...p, competition: e.target.value }))} className="bg-white/10 border-white/20 text-white placeholder:text-white/30" />
            <Input type="number" placeholder="Year" value={form.year} onChange={e => setForm(p => ({ ...p, year: e.target.value }))} className="bg-white/10 border-white/20 text-white placeholder:text-white/30" />
            <Select value={form.award_type} onValueChange={v => setForm(p => ({ ...p, award_type: v }))}>
              <SelectTrigger className="bg-white/10 border-white/20 text-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {AWARD_TYPES.map(a => <SelectItem key={a} value={a}>{TROPHY_ICONS[a]} {a}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={handleAdd} disabled={!form.title} className="bg-[#BFFE00] text-black font-bold">Save</Button>
            <Button size="sm" variant="ghost" onClick={() => setAdding(false)} className="text-white/50">Cancel</Button>
          </div>
        </div>
      )}

      {trophies.length === 0 ? (
        <p className="text-white/30 text-sm py-4">No trophies yet. Start winning!</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {trophies.map(t => (
            <div key={t.id} className="p-4 rounded-xl bg-white/5 border border-white/10 hover:border-[#BFFE00]/20 transition-all group text-center relative">
              <div className="text-3xl mb-2">{TROPHY_ICONS[t.award_type] || "🏆"}</div>
              <p className="text-white text-xs font-bold leading-tight">{t.title}</p>
              {t.competition && <p className="text-white/40 text-xs mt-1">{t.competition}</p>}
              {t.year && <p className="text-[#BFFE00] text-xs font-heading mt-1">{t.year}</p>}
              {isOwner && (
                <button onClick={() => handleDelete(t.id)} className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 text-destructive transition-opacity">
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}