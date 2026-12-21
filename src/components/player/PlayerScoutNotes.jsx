import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Lock, Plus, Check, X } from "lucide-react";
import { ADMIN_EMAIL } from "@/lib/constants";
import { isSuperAdmin } from "@/lib/permissionEngine";

export default function PlayerScoutNotes({ profileId, user }) {
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ strengths: "", weaknesses: "", playing_style: "", coach_comments: "", recommended_role: "", rating: 7 });
  const queryClient = useQueryClient();

  const isScout = isSuperAdmin(user) || user?.email === ADMIN_EMAIL;

  const { data: notes = [] } = useQuery({
    queryKey: ["scout-notes", profileId],
    queryFn: () => skor.entities.ScoutNote.filter({ player_id: profileId }),
    enabled: !!isScout,
  });

  if (!isScout) return null;

  const myNote = notes.find(n => n.scout_email === user?.email);

  const handleSave = async () => {
    const data = { ...form, player_id: profileId, scout_email: user.email, rating: Number(form.rating) };
    if (myNote) await skor.entities.ScoutNote.update(myNote.id, data);
    else await skor.entities.ScoutNote.create(data);
    queryClient.invalidateQueries({ queryKey: ["scout-notes", profileId] });
    setAdding(false);
  };

  const update = (f, v) => setForm(p => ({ ...p, [f]: v }));

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-heading text-2xl text-white flex items-center gap-2">
          <Lock className="w-4 h-4 text-[#BFFE00]" />
          <span className="w-1 h-6 bg-[#BFFE00] rounded-full inline-block" /> SCOUT NOTES
          <span className="text-xs bg-[#BFFE00]/20 text-[#BFFE00] px-2 py-0.5 rounded-full">Private</span>
        </h2>
        <Button size="sm" variant="ghost" onClick={() => { setAdding(!adding); if (myNote) setForm(myNote); }} className="text-[#BFFE00]">
          <Plus className="w-3 h-3 mr-1" /> {myNote ? "Edit My Note" : "Add Note"}
        </Button>
      </div>

      {adding && (
        <div className="mb-4 p-4 rounded-xl bg-[#BFFE00]/5 border border-[#BFFE00]/20 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[#BFFE00]/70 mb-1 block">Strengths</label>
              <Textarea value={form.strengths} onChange={e => update("strengths", e.target.value)} className="bg-white/5 border-white/20 text-white text-sm resize-none h-20" />
            </div>
            <div>
              <label className="text-xs text-[#BFFE00]/70 mb-1 block">Weaknesses</label>
              <Textarea value={form.weaknesses} onChange={e => update("weaknesses", e.target.value)} className="bg-white/5 border-white/20 text-white text-sm resize-none h-20" />
            </div>
            <div>
              <label className="text-xs text-[#BFFE00]/70 mb-1 block">Playing Style</label>
              <Input value={form.playing_style} onChange={e => update("playing_style", e.target.value)} className="bg-white/5 border-white/20 text-white text-sm" />
            </div>
            <div>
              <label className="text-xs text-[#BFFE00]/70 mb-1 block">Recommended Role</label>
              <Input value={form.recommended_role} onChange={e => update("recommended_role", e.target.value)} className="bg-white/5 border-white/20 text-white text-sm" />
            </div>
            <div>
              <label className="text-xs text-[#BFFE00]/70 mb-1 block">Coach Comments</label>
              <Textarea value={form.coach_comments} onChange={e => update("coach_comments", e.target.value)} className="bg-white/5 border-white/20 text-white text-sm resize-none h-20" />
            </div>
            <div>
              <label className="text-xs text-[#BFFE00]/70 mb-1 block">Rating (1-10): {form.rating}</label>
              <input type="range" min={1} max={10} value={form.rating} onChange={e => update("rating", e.target.value)}
                className="w-full mt-3" style={{ accentColor: "#BFFE00" }} />
            </div>
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={handleSave} className="bg-[#BFFE00] text-black font-bold"><Check className="w-3 h-3 mr-1" /> Save Note</Button>
            <Button size="sm" variant="ghost" onClick={() => setAdding(false)} className="text-white/50"><X className="w-3 h-3" /></Button>
          </div>
        </div>
      )}

      {notes.length === 0 ? (
        <p className="text-white/30 text-sm">No scout notes yet.</p>
      ) : (
        <div className="space-y-4">
          {notes.map(n => (
            <div key={n.id} className="p-4 rounded-xl bg-[#BFFE00]/5 border border-[#BFFE00]/20">
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs text-[#BFFE00]/70">Scout: {n.scout_email}</p>
                {n.rating && <span className="px-3 py-1 bg-[#BFFE00] text-black font-heading text-sm rounded-lg">{n.rating}/10</span>}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                {n.strengths && <div><p className="text-xs text-green-400 mb-1">STRENGTHS</p><p className="text-white/70">{n.strengths}</p></div>}
                {n.weaknesses && <div><p className="text-xs text-red-400 mb-1">WEAKNESSES</p><p className="text-white/70">{n.weaknesses}</p></div>}
                {n.playing_style && <div><p className="text-xs text-[#BFFE00]/70 mb-1">PLAYING STYLE</p><p className="text-white/70">{n.playing_style}</p></div>}
                {n.recommended_role && <div><p className="text-xs text-[#BFFE00]/70 mb-1">RECOMMENDED ROLE</p><p className="text-white/70">{n.recommended_role}</p></div>}
                {n.coach_comments && <div className="col-span-2"><p className="text-xs text-white/50 mb-1">COMMENTS</p><p className="text-white/70">{n.coach_comments}</p></div>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}