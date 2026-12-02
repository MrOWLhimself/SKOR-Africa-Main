import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Pencil, Check, X } from "lucide-react";
import { skor } from "@/api/skorClient";
import { RadarChart, PolarGrid, PolarAngleAxis, Radar, ResponsiveContainer, PolarRadiusAxis } from "recharts";

const SKILLS = ["pace", "passing", "shooting", "dribbling", "strength", "defending", "vision", "stamina"];

export default function PlayerSkills({ profile, isOwner, onUpdate }) {
  const [editing, setEditing] = useState(false);
  const [skills, setSkills] = useState({
    pace: profile.pace ?? 0, passing: profile.passing ?? 0, shooting: profile.shooting ?? 0,
    dribbling: profile.dribbling ?? 0, strength: profile.strength ?? 0, defending: profile.defending ?? 0,
    vision: profile.vision ?? 0, stamina: profile.stamina ?? 0,
  });

  const chartData = SKILLS.map(s => ({
    skill: s.charAt(0).toUpperCase() + s.slice(1),
    value: profile[s] ?? 0,
  }));

  const handleSave = async () => {
    await skor.entities.PlayerProfile.update(profile.id, skills);
    onUpdate();
    setEditing(false);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-heading text-2xl text-white flex items-center gap-2">
          <span className="w-1 h-6 bg-[#BFFE00] rounded-full inline-block" /> SELF-ASSESSED SKILLS
        </h2>
        {isOwner && !editing && (
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)} className="text-white/50 hover:text-white">
            <Pencil className="w-3 h-3 mr-1" /> Edit
          </Button>
        )}
        {editing && (
          <div className="flex gap-2">
            <Button size="sm" onClick={handleSave} className="bg-[#BFFE00] text-black"><Check className="w-3 h-3" /></Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)} className="text-white/50"><X className="w-3 h-3" /></Button>
          </div>
        )}
      </div>

      <p className="mb-4 text-sm text-white/45">Player-entered skills. These do not determine verified match ratings.</p>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 bg-white/5 border border-white/10 rounded-2xl p-6">
        {/* Radar Chart */}
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart data={chartData}>
              <PolarGrid stroke="#ffffff15" />
              <PolarAngleAxis dataKey="skill" tick={{ fill: "#ffffff60", fontSize: 10, fontFamily: "DM Sans" }} />
              <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
              <Radar name="Skills" dataKey="value" stroke="#BFFE00" fill="#BFFE00" fillOpacity={0.15} strokeWidth={2} />
            </RadarChart>
          </ResponsiveContainer>
        </div>

        {/* Skill bars */}
        <div className="space-y-3">
          {SKILLS.map(skill => {
            const val = editing ? skills[skill] : (profile[skill] ?? 0);
            return (
              <div key={skill}>
                <div className="flex justify-between mb-1">
                  <span className="text-xs text-white/60 uppercase tracking-widest">{skill}</span>
                  <span className="text-xs font-bold text-[#BFFE00]">{val}</span>
                </div>
                {editing ? (
                  <input type="range" min={1} max={99} value={val}
                    onChange={e => setSkills(p => ({ ...p, [skill]: parseInt(e.target.value) }))}
                    className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
                    style={{ accentColor: "#BFFE00" }} />
                ) : (
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div className="h-full bg-[#BFFE00] rounded-full transition-all duration-700" style={{ width: `${val}%` }} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}