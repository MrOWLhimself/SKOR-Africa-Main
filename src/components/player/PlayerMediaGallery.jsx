import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, Upload, ExternalLink } from "lucide-react";

const MEDIA_TYPES = ["image", "video", "youtube", "tiktok", "instagram"];

// Turns a pasted share link into something that can actually be embedded
// inline, instead of just linking out. Covers the two platforms with a
// straightforward public embed format; everything else (Facebook,
// Pixieset, Instagram, TikTok) still gets the "open externally" card
// below, since those need each platform's own SDK to embed properly.
function getEmbeddableIframeSrc(url) {
  if (!url) return null;
  const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{6,})/);
  if (yt) return `https://www.youtube.com/embed/${yt[1]}`;
  const drive = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (drive) return `https://drive.google.com/file/d/${drive[1]}/preview`;
  return null;
}

export default function PlayerMediaGallery({ profileId, isOwner }) {
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ media_type: "image", url: "", caption: "" });
  const [uploading, setUploading] = useState(false);
  const queryClient = useQueryClient();

  const { data: media = [] } = useQuery({
    queryKey: ["player-media", profileId],
    queryFn: () => skor.entities.PlayerMedia.filter({ player_id: profileId }, "-created_date"),
  });

  const handleAdd = async () => {
    await skor.entities.PlayerMedia.create({ ...form, player_id: profileId });
    queryClient.invalidateQueries({ queryKey: ["player-media", profileId] });
    setAdding(false);
    setForm({ media_type: "image", url: "", caption: "" });
  };

  const handleUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setUploading(true);
    const { file_url } = await skor.integrations.Core.UploadFile({ file });
    setForm(p => ({ ...p, url: file_url, media_type: file.type.startsWith("video") ? "video" : "image" }));
    setUploading(false);
  };

  const handleDelete = async (id) => {
    await skor.entities.PlayerMedia.delete(id);
    queryClient.invalidateQueries({ queryKey: ["player-media", profileId] });
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-heading text-2xl text-white flex items-center gap-2">
          <span className="w-1 h-6 bg-[#BFFE00] rounded-full inline-block" /> HIGHLIGHTS & MEDIA
        </h2>
        {isOwner && (
          <Button size="sm" variant="ghost" onClick={() => setAdding(!adding)} className="text-[#BFFE00]">
            <Plus className="w-3 h-3 mr-1" /> Add
          </Button>
        )}
      </div>

      {adding && (
        <div className="mb-4 p-4 rounded-xl bg-white/5 border border-[#BFFE00]/30 space-y-3">
          <Select value={form.media_type} onValueChange={v => setForm(p => ({ ...p, media_type: v }))}>
            <SelectTrigger className="bg-white/10 border-white/20 text-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MEDIA_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
            </SelectContent>
          </Select>

          {(form.media_type === "image" || form.media_type === "video") ? (
            <div className="flex gap-3">
              <Input placeholder="Or paste URL" value={form.url} onChange={e => setForm(p => ({ ...p, url: e.target.value }))} className="bg-white/10 border-white/20 text-white placeholder:text-white/30 flex-1" />
              <label className="cursor-pointer">
                <Button size="sm" asChild variant="outline" className="border-white/20 text-white" disabled={uploading}>
                  <span><Upload className="w-3 h-3 mr-1" />{uploading ? "Uploading..." : "Upload"}</span>
                </Button>
                <input type="file" className="hidden" accept={form.media_type === "image" ? "image/*" : "video/*"} onChange={handleUpload} />
              </label>
            </div>
          ) : (
            <Input placeholder={`Paste ${form.media_type} URL`} value={form.url} onChange={e => setForm(p => ({ ...p, url: e.target.value }))} className="bg-white/10 border-white/20 text-white placeholder:text-white/30" />
          )}

          <Input placeholder="Caption (optional)" value={form.caption} onChange={e => setForm(p => ({ ...p, caption: e.target.value }))} className="bg-white/10 border-white/20 text-white placeholder:text-white/30" />
          <div className="flex gap-2">
            <Button size="sm" onClick={handleAdd} disabled={!form.url} className="bg-[#BFFE00] text-black font-bold">Save</Button>
            <Button size="sm" variant="ghost" onClick={() => setAdding(false)} className="text-white/50">Cancel</Button>
          </div>
        </div>
      )}

      {media.length === 0 ? (
        <p className="text-white/30 text-sm py-4">No media yet.</p>
      ) : (
        <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-none">
          {media.map(m => (
            <div key={m.id} className="relative flex-shrink-0 group">
              {m.media_type === "image" ? (
                <div className="w-48 h-36 rounded-xl overflow-hidden bg-white/5 border border-white/10">
                  <img src={m.url} alt={m.caption || ""} className="w-full h-full object-cover" />
                </div>
              ) : getEmbeddableIframeSrc(m.url) ? (
                <div className="w-48 h-36 rounded-xl overflow-hidden bg-white/5 border border-white/10">
                  <iframe src={getEmbeddableIframeSrc(m.url)} className="w-full h-full" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen title={m.caption || m.media_type} />
                </div>
              ) : m.media_type === "video" ? (
                <div className="w-48 h-36 rounded-xl overflow-hidden bg-white/5 border border-white/10">
                  <video src={m.url} className="w-full h-full object-cover" controls />
                </div>
              ) : (
                <a href={m.url} target="_blank" rel="noopener noreferrer"
                  className="w-48 h-36 rounded-xl bg-white/5 border border-white/10 flex flex-col items-center justify-center gap-2 hover:border-[#BFFE00]/30 transition-colors">
                  <ExternalLink className="w-6 h-6 text-[#BFFE00]" />
                  <span className="text-xs text-white/60 capitalize">{m.media_type}</span>
                  {m.caption && <span className="text-xs text-white/40 px-2 text-center line-clamp-2">{m.caption}</span>}
                </a>
              )}
              {m.caption && m.media_type === "image" && (
                <p className="text-xs text-white/40 mt-1 text-center w-48 truncate">{m.caption}</p>
              )}
              {isOwner && (
                <button onClick={() => handleDelete(m.id)}
                  className="absolute top-2 right-2 bg-black/70 p-1 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity text-destructive">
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