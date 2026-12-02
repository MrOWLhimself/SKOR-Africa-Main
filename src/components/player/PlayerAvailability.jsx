import React from "react";
import { skor } from "@/api/skorClient";

const OPTIONS = [
  { value: "Available", emoji: "🟢", label: "Available", color: "border-green-500/50 bg-green-500/10 text-green-400" },
  { value: "Looking", emoji: "🟡", label: "Looking for Opportunities", color: "border-yellow-500/50 bg-yellow-500/10 text-yellow-400" },
  { value: "Signed", emoji: "🔴", label: "Signed", color: "border-red-500/50 bg-red-500/10 text-red-400" },
  { value: "Trialing", emoji: "🔵", label: "Trialing", color: "border-blue-500/50 bg-blue-500/10 text-blue-400" },
];

export default function PlayerAvailability({ profile, isOwner, onUpdate }) {
  const current = OPTIONS.find(o => o.value === profile.availability) || OPTIONS[0];

  const handleChange = async (value) => {
    if (!isOwner) return;
    await skor.entities.PlayerProfile.update(profile.id, { availability: value });
    onUpdate();
  };

  if (!isOwner) return (
    <div className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border ${current.color}`}>
      <span>{current.emoji}</span>
      <span className="text-sm font-medium">{current.label}</span>
    </div>
  );

  return (
    <div>
      <h2 className="font-heading text-2xl text-white mb-3 flex items-center gap-2">
        <span className="w-1 h-6 bg-[#BFFE00] rounded-full inline-block" /> AVAILABILITY
      </h2>
      <div className="flex flex-wrap gap-3">
        {OPTIONS.map(o => (
          <button key={o.value} onClick={() => handleChange(o.value)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl border transition-all text-sm font-medium ${
              profile.availability === o.value ? o.color + " scale-105" : "border-white/10 bg-white/5 text-white/40 hover:bg-white/10"
            }`}>
            <span>{o.emoji}</span> {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}