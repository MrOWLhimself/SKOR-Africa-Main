import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, Trash2 } from "lucide-react";

export default function PlayerCareerTimeline({ profileId, isOwner }) {
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ club_name: "", season: "", year_start: "", year_end: "", goals: 0, appearances: 0, is_current: false });
  const queryClient = useQueryClient();

  const { data: career = [] } = useQuery({
    queryKey: ["player-career", profileId],
    queryFn: () => skor.entities.PlayerCareer.filter({ player_id: profileId }, "-year_start"),
  });

  const handleAdd = async () => {
    await skor.entities.PlayerCareer.create({ ...form, player_id: profileId, year_start: Number(form.year_start), year_end: Number(form.year_end), goals: Number(form.goals), appearances: Number(form.appearances) });
    queryClient.invalidateQueries({ queryKey: ["player-career", profileId] });
    setAdding(false);
    setForm({ club_name: "", season: "", year_start: "", year_end: "", goals: 0, appearances: 0, is_current: false });
  };

  const handleDelete = async (id) => {
    await skor.entities.PlayerCareer.delete(id);
    queryClient.invalidateQueries({ queryKey: ["player-career", profileId] });
  };

  const update = (f, v) => setForm(p => ({ ...p, [f]: v }));

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-heading text-2xl text-white flex items-center gap-2">
          <span className="w-1 h-6 bg-[#BFFE00] rounded-full inline-block" /> CAREER JOURNEY
        </h2>
        {isOwner && (
          <Button size="sm" variant="ghost" onClick={() => setAdding(!adding)} className="text-[#BFFE00] hover:text-[#BFFE00]/80">
            <Plus className="w-3 h-3 mr-1" /> Add
          </Button>
        )}
      </div>

      {adding && (
        <div className="mb-4 p-4 rounded-xl bg-white/5 border border-[#BFFE00]/30 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Input placeholder="Club name" value={form.club_name} onChange={e => update("club_name", e.target.value)} className="bg-white/10 border-white/20 text-white placeholder:text-white/30" />
            <Input placeholder="Season e.g. 2024/25" value={form.season} onChange={e => update("season", e.target.value)} className="bg-white/10 border-white/20 text-white placeholder:text-white/30" />
            <Input type="number" placeholder="Year from" value={form.year_start} onChange={e => update("year_start", e.target.value)} className="bg-white/10 border-white/20 text-white placeholder:text-white/30" />
            <Input type="number" placeholder="Year to" value={form.year_end} onChange={e => update("year_end", e.target.value)} className="bg-white/10 border-white/20 text-white placeholder:text-white/30" />
            <Input type="number" placeholder="Goals" value={form.goals} onChange={e => update("goals", e.target.value)} className="bg-white/10 border-white/20 text-white placeholder:text-white/30" />
            <Input type="number" placeholder="Appearances" value={form.appearances} onChange={e => update("appearances", e.target.value)} className="bg-white/10 border-white/20 text-white placeholder:text-white/30" />
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={handleAdd} disabled={!form.club_name} className="bg-[#BFFE00] text-black font-bold">Save</Button>
            <Button size="sm" variant="ghost" onClick={() => setAdding(false)} className="text-white/50">Cancel</Button>
          </div>
        </div>
      )}

      {career.length === 0 ? (
        <p className="text-white/30 text-sm py-4">No career history yet.</p>
      ) : (
        <div className="relative">
          <div className="absolute left-4 top-0 bottom-0 w-px bg-[#BFFE00]/20" />
          <div className="space-y-4 pl-10">
            {career.map((c, i) => (
              <div key={c.id} className="relative">
                <div className="absolute -left-10 top-3 w-3 h-3 rounded-full border-2 border-[#BFFE00] bg-[#0A0A0A]" />
                {c.is_current && <div className="absolute -left-[42px] top-2 w-5 h-5 rounded-full bg-[#BFFE00]/20 animate-ping" />}
                <div className="p-4 rounded-xl bg-white/5 border border-white/10 hover:border-[#BFFE00]/20 transition-colors group">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-heading text-lg text-white">{c.club_name}</p>
                        {c.is_current && <span className="px-2 py-0.5 text-xs bg-[#BFFE00] text-black rounded-full font-bold">CURRENT</span>}
                      </div>
                      <p className="text-xs text-[#BFFE00]/70 mt-0.5">{c.season || `${c.year_start}${c.year_end ? ` — ${c.year_end}` : ""}`}</p>
                      <div className="flex gap-4 mt-2 text-xs text-white/40">
                        <span>⚽ {c.goals || 0} goals</span>
                        <span>📋 {c.appearances || 0} apps</span>
                      </div>
                    </div>
                    {isOwner && (
                      <Button size="icon" variant="ghost" className="h-7 w-7 opacity-0 group-hover:opacity-100 text-destructive" onClick={() => handleDelete(c.id)}>
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}