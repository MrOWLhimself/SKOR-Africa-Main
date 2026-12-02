import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { skor } from "@/api/skorClient";
import { Pencil, Check, X } from "lucide-react";

const SOCIALS = [
  { key: "instagram", label: "Instagram", icon: "📸", prefix: "https://instagram.com/" },
  { key: "tiktok", label: "TikTok", icon: "🎵", prefix: "https://tiktok.com/@" },
  { key: "twitter", label: "X (Twitter)", icon: "🐦", prefix: "https://x.com/" },
  { key: "facebook", label: "Facebook", icon: "📘", prefix: "https://facebook.com/" },
];

export default function PlayerSocials({ profile, isOwner, onUpdate }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    instagram: profile.instagram || "",
    tiktok: profile.tiktok || "",
    twitter: profile.twitter || "",
    facebook: profile.facebook || "",
    youtube_url: profile.youtube_url || "",
    instagram_url: profile.instagram_url || "",
  });

  const handleSave = async () => {
    await skor.entities.PlayerProfile.update(profile.id, form);
    onUpdate();
    setEditing(false);
  };

  const hasSocials = SOCIALS.some(s => profile[s.key]);

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-heading text-2xl text-white flex items-center gap-2">
          <span className="w-1 h-6 bg-[#BFFE00] rounded-full inline-block" /> SOCIAL IDENTITY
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

      {editing ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-white/5 border border-white/10">
          {SOCIALS.map(s => (
            <div key={s.key}>
              <label className="text-xs text-white/50 mb-1 block">{s.icon} {s.label}</label>
              <Input value={form[s.key]} onChange={e => setForm(p => ({ ...p, [s.key]: e.target.value }))}
                placeholder={`@handle or number`}
                className="bg-white/10 border-white/20 text-white placeholder:text-white/30 text-sm" />
            </div>
          ))}
          <div>
            <label className="text-xs text-white/50 mb-1 block">▶️ YouTube URL</label>
            <Input value={form.youtube_url} onChange={e => setForm(p => ({ ...p, youtube_url: e.target.value }))}
              placeholder="https://youtube.com/..." className="bg-white/10 border-white/20 text-white placeholder:text-white/30 text-sm" />
          </div>
        </div>
      ) : !hasSocials ? (
        <p className="text-white/30 text-sm py-2">{isOwner ? "Add your social links." : "No social links."}</p>
      ) : (
        <div className="flex flex-wrap gap-3">
          {SOCIALS.map(s => profile[s.key] && (
            <a key={s.key} href={`${s.prefix}${profile[s.key]}`} target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 border border-white/10 hover:border-[#BFFE00]/30 transition-colors text-sm text-white/70 hover:text-white">
              <span>{s.icon}</span> <span>{profile[s.key]}</span>
            </a>
          ))}
          {profile.youtube_url && (
            <a href={profile.youtube_url} target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 border border-white/10 hover:border-[#BFFE00]/30 transition-colors text-sm text-white/70 hover:text-white">
              <span>▶️</span> <span>YouTube</span>
            </a>
          )}
        </div>
      )}
    </div>
  );
}