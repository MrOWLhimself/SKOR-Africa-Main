import React, { useState, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Camera, Heart, Send, Pin, Trash2, ImageIcon, Video } from "lucide-react";
import { toast } from "sonner";
import { isSuperAdmin } from "@/lib/permissionEngine";
import useCanManageTournament from "@/hooks/useCanManageTournament";

const STICKERS = ["🔥","⚽","🏆","💪","😂","👏","😭","🎯","💥","🤩","😤","🥳","🙌","❤️","😱","🤣","👊","🫡","🏅","🎉"];

export default function TVMedia({ tournamentId, user, readOnly = false }) {
  const [tab, setTab] = useState("COMMENTS");
  return (
    <div>
      <div className="flex gap-2 mb-6">
        {["COMMENTS", "PHOTOS"].map(t => (
          <button key={t} onClick={() => setTab(t)}
            className="text-xs font-extrabold uppercase tracking-widest px-4 py-2 rounded-full transition-all"
            style={{
              background: tab === t ? "#BFFE00" : "rgba(255,255,255,0.06)",
              color: tab === t ? "#0D1117" : "rgba(255,255,255,0.5)",
            }}>
            {t}
          </button>
        ))}
      </div>
      {tab === "COMMENTS" && <CommentsSection tournamentId={tournamentId} user={user} readOnly={readOnly} />}
      {tab === "PHOTOS" && <PhotosSection tournamentId={tournamentId} user={user} readOnly={readOnly} />}
    </div>
  );
}

function GuestCommentComposer() {
  return (
    <div className="mb-6 rounded-2xl p-4 text-center" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.08)" }}>
      <p className="mb-3 text-sm text-white">Sign in to join the live match conversation.</p>
      <a href={`/login?redirect=${encodeURIComponent(window.location.href)}`} className="inline-flex rounded-lg px-4 py-2 text-sm font-bold" style={{ background: "#BFFE00", color: "#0D1117" }}>
        Sign in to comment
      </a>
    </div>
  );
}

function CommentsSection({ tournamentId, user, readOnly = false }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [showStickers, setShowStickers] = useState(false);
  const canManage = useCanManageTournament(tournamentId);
  const isOrganizer = !readOnly && (canManage || isSuperAdmin(user));

  const { data: posts = [] } = useQuery({
    queryKey: ["fan-posts", tournamentId],
    queryFn: () => skor.entities.FanPost.filter({ tournament_id: tournamentId, is_approved: true }, "-created_date", 50),
    refetchInterval: 8000,
  });

  useEffect(() => {
    const unsub = skor.entities.FanPost.subscribe((event) => {
      if (event.data?.tournament_id === tournamentId) {
        qc.invalidateQueries(["fan-posts", tournamentId]);
      }
    });
    return unsub;
  }, [tournamentId, qc]);

  const postMutation = useMutation({
    mutationFn: () => skor.entities.FanPost.create({
      tournament_id: tournamentId,
      user_id: user?.id || "anon",
      user_name: user?.full_name || "Fan",
      content: text,
      post_type: "text",
      is_approved: true,
      likes_count: 0,
    }),
    onSuccess: () => { qc.invalidateQueries(["fan-posts", tournamentId]); setText(""); toast.success("Posted!"); },
  });

  const likeMutation = useMutation({
    mutationFn: (post) => {
      const liked = post.liked_by ? post.liked_by.split(",") : [];
      const uid = user?.id || "anon";
      const already = liked.includes(uid);
      return skor.entities.FanPost.update(post.id, {
        likes_count: already ? Math.max(0, post.likes_count - 1) : (post.likes_count || 0) + 1,
        liked_by: already ? liked.filter(x => x !== uid).join(",") : [...liked, uid].join(","),
      });
    },
    onSuccess: () => qc.invalidateQueries(["fan-posts", tournamentId]),
  });

  const modMutation = useMutation({
    mutationFn: ({ id, data }) => skor.entities.FanPost.update(id, data),
    onSuccess: () => qc.invalidateQueries(["fan-posts", tournamentId]),
  });

  const pinned = posts.filter(p => p.is_pinned);
  const regular = posts.filter(p => !p.is_pinned);

  return (
    <div>
      <p className="font-heading text-base text-white mb-4">
        💬 LIVE COMMENTS ({posts.length})
      </p>

      {/* Compose is disabled on the public tournament page. Posting belongs in authenticated community/admin flows. */}
      {!readOnly && (user ? (
        <div className="flex items-center gap-3 mb-6 p-3 rounded-2xl" style={{ background: "#161B22", border: "1px solid rgba(255,255,255,0.08)" }}>
          <div className="w-8 h-8 rounded-full flex items-center justify-center font-heading text-sm shrink-0"
            style={{ background: "rgba(191,254,0,0.12)", color: "#BFFE00" }}>
            {user?.full_name?.[0] || "Y"}
          </div>
          <input value={text} onChange={e => setText(e.target.value)}
            placeholder="What's happening at the ground?"
            onKeyDown={e => e.key === "Enter" && text.trim() && postMutation.mutate()}
            className="flex-1 bg-transparent text-sm placeholder:text-white/30 focus:outline-none text-white" />
          <button onClick={() => setShowStickers(s => !s)} className="text-lg leading-none">😄</button>
          <button onClick={() => { postMutation.mutate(); setShowStickers(false); }} disabled={!text.trim() || postMutation.isPending}
            className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 disabled:opacity-40"
            style={{ background: "#BFFE00" }}>
            <Send className="w-3.5 h-3.5" style={{ color: "#0D1117" }} />
          </button>
        </div>
      ) : (
        <GuestCommentComposer />
      ))}

      {!readOnly && showStickers && (
        <div className="flex flex-wrap gap-2 mb-3 p-3 rounded-xl" style={{ background: "#161B22" }}>
          {STICKERS.map(s => (
            <button key={s} onClick={() => { setText(t => t + s); setShowStickers(false); }}
              className="text-xl hover:scale-125 transition-transform">{s}</button>
          ))}
        </div>
      )}
      {/* Posts */}
      <div className="space-y-3">
        {pinned.map(post => <CommentBubble key={post.id} post={post} user={user} isOrganizer={isOrganizer} onLike={likeMutation} onMod={modMutation} readOnly={readOnly} pinned />)}
        {regular.length === 0 && pinned.length === 0 && (
          <p className="text-center py-8 text-sm" style={{ color: "rgba(255,255,255,0.3)" }}>Be the first to post!</p>
        )}
        {regular.map(post => <CommentBubble key={post.id} post={post} user={user} isOrganizer={isOrganizer} onLike={likeMutation} onMod={modMutation} readOnly={readOnly} />)}
      </div>
    </div>
  );
}

function CommentBubble({ post, user, isOrganizer, onLike, onMod, readOnly = false, pinned }) {
  const liked = (post.liked_by || "").split(",").includes(user?.id || "anon");
  const timeAgo = post.created_date ? (() => {
    const diff = Date.now() - new Date(post.created_date).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins}m ago`;
    return `${Math.floor(mins / 60)}h ago`;
  })() : "";

  return (
    <div className="rounded-xl p-3" style={{
      background: pinned ? "rgba(191,254,0,0.04)" : "#161B22",
      border: `1px solid ${pinned ? "rgba(191,254,0,0.15)" : "rgba(255,255,255,0.06)"}`,
    }}>
      {pinned && <p className="text-[10px] font-extrabold text-yellow-400 mb-2 uppercase tracking-wider">📌 PINNED BY ORGANIZER</p>}
      <div className="flex items-center gap-2 mb-2">
        <div className="w-7 h-7 rounded-full flex items-center justify-center font-heading text-sm shrink-0"
          style={{ background: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.6)" }}>
          {post.user_name?.[0] || "F"}
        </div>
        <span className="text-sm font-semibold text-white">{post.user_name}</span>
        <span className="text-xs ml-auto" style={{ color: "rgba(255,255,255,0.3)" }}>{timeAgo}</span>
      </div>
      <p className="text-sm leading-relaxed mb-2" style={{ color: "rgba(255,255,255,0.8)" }}>{post.content}</p>
      {post.media_url && (
        post.post_type === "video"
          ? <video src={post.media_url} controls className="w-full rounded-xl max-h-48 object-cover mb-2" />
          : <img src={post.media_url} alt="" className="w-full rounded-xl max-h-48 object-cover mb-2" />
      )}
      <div className="flex items-center gap-4">
        <button onClick={() => !readOnly && onLike.mutate(post)} disabled={readOnly}
          className={`flex items-center gap-1 text-xs transition-colors ${liked ? "text-red-400" : ""}`}
          style={{ color: liked ? "#E53935" : "rgba(255,255,255,0.4)" }}>
          <Heart className={`w-3.5 h-3.5 ${liked ? "fill-current" : ""}`} />
          {post.likes_count || 0}
        </button>
        {isOrganizer && (
          <>
            <button onClick={() => onMod.mutate({ id: post.id, data: { is_pinned: !post.is_pinned } })}
              className="text-xs" style={{ color: "rgba(255,255,255,0.3)" }}>
              <Pin className="w-3.5 h-3.5" />
            </button>
            <button onClick={() => onMod.mutate({ id: post.id, data: { is_approved: false } })}
              className="text-xs ml-auto" style={{ color: "rgba(229,57,53,0.6)" }}>
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function PhotosSection({ tournamentId, user, readOnly = false }) {
  const qc = useQueryClient();
  const photoRef = useRef();
  const videoRef = useRef();
  const [uploading, setUploading] = useState(false);

  const { data: media = [] } = useQuery({
    queryKey: ["fan-photos", tournamentId],
    queryFn: () => skor.entities.FanPost.filter({ tournament_id: tournamentId, is_approved: true }, "-created_date", 100),
    select: d => d.filter(p => p.media_url && (p.post_type === "photo" || p.post_type === "video")),
  });

  const uploadMedia = async (e, type) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!user) { skor.auth.redirectToLogin(); return; }
    if (type === "video" && file.size > 50 * 1024 * 1024) {
      toast.error("Video must be under 50MB");
      return;
    }
    setUploading(true);
    const { file_url } = await skor.integrations.Core.UploadFile({ file });
    await skor.entities.FanPost.create({
      tournament_id: tournamentId, user_id: user.id, user_name: user.full_name || "Fan",
      content: "", post_type: type, media_url: file_url, is_approved: true, likes_count: 0,
    });
    qc.invalidateQueries({ queryKey: ["fan-photos", tournamentId] });
    setUploading(false);
    toast.success(`${type === "video" ? "Video" : "Photo"} uploaded!`);
    e.target.value = "";
  };

  const photos = media.filter(p => p.post_type === "photo");
  const videos = media.filter(p => p.post_type === "video");

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <p className="font-heading text-base text-white">📷 MEDIA ({media.length})</p>
        {!readOnly && (
          <>
            <div className="flex gap-2">
              <button onClick={() => user ? photoRef.current?.click() : skor.auth.redirectToLogin()}
                className="flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-full"
                style={{ background: "#BFFE00", color: "#0D1117" }}>
                <Camera className="w-3.5 h-3.5" />
                {uploading ? "..." : "Photo"}
              </button>
              <button onClick={() => user ? videoRef.current?.click() : skor.auth.redirectToLogin()}
                className="flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-full"
                style={{ background: "rgba(191,254,0,0.12)", color: "#BFFE00", border: "1px solid rgba(191,254,0,0.25)" }}>
                <Video className="w-3.5 h-3.5" />
                Video
              </button>
            </div>
            <input ref={photoRef} type="file" accept="image/*" className="hidden" onChange={e => uploadMedia(e, "photo")} />
            <input ref={videoRef} type="file" accept="video/*" className="hidden" onChange={e => uploadMedia(e, "video")} />
          </>
        )}
      </div>

      {media.length === 0 ? (
        <div className="text-center py-16" style={{ color: "rgba(255,255,255,0.3)" }}>
          <ImageIcon className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p className="font-heading text-xl mb-1">NO MEDIA YET</p>
          <p className="text-sm">Be the first to upload a photo or video!</p>
        </div>
      ) : (
        <div className="space-y-4">
          {videos.length > 0 && (
            <div className="space-y-3">
              <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "rgba(255,255,255,0.4)" }}>VIDEOS</p>
              {videos.map(v => (
                <div key={v.id} className="rounded-xl overflow-hidden" style={{ background: "#161B22" }}>
                  <video src={v.media_url} controls playsInline className="w-full max-h-64 object-contain" />
                  <div className="px-3 py-2">
                    <p className="text-xs font-semibold text-white">{v.user_name}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
          {photos.length > 0 && (
            <div className="columns-2 gap-2 space-y-2">
              {photos.map(photo => (
                <div key={photo.id} className="break-inside-avoid rounded-xl overflow-hidden relative">
                  <img src={photo.media_url} alt="" className="w-full" style={{ display: "block" }} />
                  <div className="absolute bottom-0 left-0 right-0 p-2"
                    style={{ background: "linear-gradient(transparent, rgba(0,0,0,0.7))" }}>
                    <p className="text-xs text-white font-semibold">{photo.user_name}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
