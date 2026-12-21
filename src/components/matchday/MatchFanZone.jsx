import React, { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Send, Image as ImageIcon, Trash2, Smile } from "lucide-react";
import { toast } from "sonner";
import { isSuperAdmin } from "@/lib/permissionEngine";

const STICKERS = ["🔥","⚽","🏆","💪","😂","👏","😭","🎯","💥","🤩","😤","🥳","🙌","❤️","😱","🤣","👊","🫡","🏅","🎉"];

export default function MatchFanZone({ match, user, tournamentId }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [uploading, setUploading] = useState(false);
  const [mediaFile, setMediaFile] = useState(null);
  const [mediaPreview, setMediaPreview] = useState(null);
  const [showStickers, setShowStickers] = useState(false);

  const { data: comments = [] } = useQuery({
    queryKey: ["match-comments", match?.id],
    queryFn: () => skor.entities.MatchComment.filter({ match_id: match.id }, "-created_date", 100),
    enabled: !!match?.id,
    refetchInterval: match?.status === "Live" ? 10000 : 30000,
  });

  // Real-time subscription
  useEffect(() => {
    if (!match?.id) return;
    const unsub = skor.entities.MatchComment.subscribe((event) => {
      if (event.data?.match_id === match.id) {
        qc.invalidateQueries({ queryKey: ["match-comments", match.id] });
      }
    });
    return unsub;
  }, [match?.id]);

  const submitComment = useMutation({
    mutationFn: async () => {
      let mediaUrl = null;
      if (mediaFile) {
        setUploading(true);
        const result = await skor.integrations.Core.UploadFile({ file: mediaFile });
        mediaUrl = result.file_url;
        setUploading(false);
      }
      await skor.entities.MatchComment.create({
        match_id: match.id,
        tournament_id: tournamentId,
        user_id: user?.id,
        user_name: user?.full_name || user?.email || "Fan",
        content: text.trim(),
        media_url: mediaUrl,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["match-comments", match.id] });
      setText("");
      setMediaFile(null);
      setMediaPreview(null);
    },
    onError: () => {
      setUploading(false);
      toast.error("Failed to post comment");
    },
  });

  const deleteComment = useMutation({
    mutationFn: (id) => skor.entities.MatchComment.delete(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["match-comments", match.id] }),
  });

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setMediaFile(file);
    setMediaPreview(URL.createObjectURL(file));
  };

  if (!user) {
    return (
      <div className="text-center py-16 space-y-3">
        <p className="text-3xl">💬</p>
        <p className="font-heading text-xl text-white">Fan Zone</p>
        <p className="text-sm" style={{ color: "rgba(255,255,255,0.4)" }}>Sign in to drop comments and share media.</p>
        <button onClick={() => skor.auth.redirectToLogin(window.location.href)}
          className="px-6 py-2 rounded-full font-bold text-sm"
          style={{ background: "#BFFE00", color: "#0D1117" }}>
          Sign In
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Comment input */}
      <div className="rounded-2xl p-4 space-y-3" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.07)" }}>
        <textarea
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder="Share your thoughts on this match…"
          className="w-full bg-transparent text-sm text-white placeholder:text-white/30 resize-none focus:outline-none"
          rows={3}
        />
        {mediaPreview && (
          <div className="relative">
            <img src={mediaPreview} alt="preview" className="w-full max-h-40 object-cover rounded-lg" />
            <button onClick={() => { setMediaFile(null); setMediaPreview(null); }}
              className="absolute top-2 right-2 w-6 h-6 rounded-full flex items-center justify-center"
              style={{ background: "rgba(0,0,0,0.7)" }}>
              <span className="text-white text-xs">✕</span>
            </button>
          </div>
        )}
        {showStickers && (
          <div className="flex flex-wrap gap-2 pt-1 pb-1">
            {STICKERS.map(s => (
              <button key={s} onClick={() => { setText(t => t + s); setShowStickers(false); }}
                className="text-xl hover:scale-125 transition-transform">{s}</button>
            ))}
          </div>
        )}
        <div className="flex items-center gap-2">
          <label className="cursor-pointer w-8 h-8 rounded-lg flex items-center justify-center"
            style={{ background: "rgba(255,255,255,0.06)" }}>
            <ImageIcon className="w-4 h-4" style={{ color: "rgba(255,255,255,0.4)" }} />
            <input type="file" accept="image/*,video/*" className="hidden" onChange={handleFileChange} />
          </label>
          <button onClick={() => setShowStickers(s => !s)}
            className="w-8 h-8 rounded-lg flex items-center justify-center"
            style={{ background: "rgba(255,255,255,0.06)" }}>
            <Smile className="w-4 h-4" style={{ color: showStickers ? "#BFFE00" : "rgba(255,255,255,0.4)" }} />
          </button>
          <button
            onClick={() => { submitComment.mutate(); setShowStickers(false); }}
            disabled={(!text.trim() && !mediaFile) || submitComment.isPending || uploading}
            className="ml-auto flex items-center gap-2 px-4 py-2 rounded-xl font-bold text-sm"
            style={{ background: "#BFFE00", color: "#0D1117", opacity: (!text.trim() && !mediaFile) ? 0.4 : 1 }}>
            <Send className="w-4 h-4" />
            {uploading ? "Uploading..." : submitComment.isPending ? "Posting..." : "Post"}
          </button>
        </div>
      </div>

      {/* Comments feed */}
      <div className="space-y-3">
        {comments.length === 0 && (
          <p className="text-center text-sm py-8" style={{ color: "rgba(255,255,255,0.3)" }}>
            Be the first to comment!
          </p>
        )}
        {comments.map(c => (
          <div key={c.id} className="rounded-2xl p-4 space-y-2"
            style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.06)" }}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs"
                  style={{ background: "rgba(191,254,0,0.15)", color: "#BFFE00" }}>
                  {(c.user_name || "?")[0].toUpperCase()}
                </div>
                <span className="text-sm font-semibold text-white">{c.user_name}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px]" style={{ color: "rgba(255,255,255,0.3)" }}>
                  {c.created_date ? new Date(c.created_date).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : ""}
                </span>
                {(user?.id === c.user_id || isSuperAdmin(user)) && (
                  <button onClick={() => deleteComment.mutate(c.id)}
                    className="w-6 h-6 flex items-center justify-center opacity-40 hover:opacity-100 transition-opacity">
                    <Trash2 className="w-3.5 h-3.5 text-destructive" />
                  </button>
                )}
              </div>
            </div>
            {c.content && <p className="text-sm" style={{ color: "rgba(255,255,255,0.8)" }}>{c.content}</p>}
            {c.media_url && (
              <img src={c.media_url} alt="fan media" className="w-full max-h-64 object-cover rounded-xl" />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}