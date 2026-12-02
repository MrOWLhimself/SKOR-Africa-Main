import React, { useState, useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { skor } from "@/api/skorClient";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Heart, MessageCircle, Share2, Upload, Video } from "lucide-react";
import { toast } from "sonner";
import { compressImage, generateVideoThumbnail } from "@/lib/mediaUtils";

export default function FanFeedRealtime({ tournamentId, matchId }) {
  const qc = useQueryClient(); // used by mutations to invalidate fan-posts cache
  const [newPostContent, setNewPostContent] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [photoUrl, setPhotoUrl] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [videoThumbUrl, setVideoThumbUrl] = useState("");
  const [posts, setPosts] = useState([]);

  // Real-time subscription instead of polling
  useEffect(() => {
    if (!matchId) return;
    // Initial load
    skor.entities.FanPost.filter({ match_id: matchId, status: "approved" }, "-created_date", 50)
      .then(setPosts);
    // Subscribe to changes
    const unsubscribe = skor.entities.FanPost.subscribe((event) => {
      if (event.data?.match_id !== matchId) return;
      setPosts((prev) => {
        if (event.type === "create") {
          if (event.data.status !== "approved") return prev;
          return [event.data, ...prev];
        }
        if (event.type === "update") {
          return prev.map((p) => p.id === event.id ? event.data : p);
        }
        if (event.type === "delete") {
          return prev.filter((p) => p.id !== event.id);
        }
        return prev;
      });
    });
    return unsubscribe;
  }, [matchId]);

  const createPostMutation = useMutation({
    mutationFn: (data) => skor.entities.FanPost.create(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["fan-posts"] });
      setNewPostContent("");
      setPhotoUrl("");
      setVideoUrl("");
      setVideoThumbUrl("");
      toast.success("Post created!");
    },
  });

  const likeMutation = useMutation({
    mutationFn: ({ postId, currentLikes }) =>
      skor.entities.FanPost.update(postId, { likes_count: currentLikes + 1 }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fan-posts"] }),
  });

  const handleUploadPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const compressed = await compressImage(file, 1200, 0.82);
      const { file_url } = await skor.integrations.Core.UploadFile({ file: compressed });
      setPhotoUrl(file_url);
    } catch {
      toast.error("Upload failed");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleUploadVideo = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingVideo(true);
    try {
      const [{ file_url }, thumbFile] = await Promise.all([
        skor.integrations.Core.UploadFile({ file }),
        generateVideoThumbnail(file, 640).catch(() => null),
      ]);
      setVideoUrl(file_url);
      if (thumbFile) {
        const { file_url: thumbUrl } = await skor.integrations.Core.UploadFile({ file: thumbFile });
        setVideoThumbUrl(thumbUrl);
      }
    } catch {
      toast.error("Video upload failed");
    } finally {
      setUploadingVideo(false);
    }
  };

  const handleCreatePost = async () => {
    if (!newPostContent.trim()) {
      toast.error("Write something!");
      return;
    }
    createPostMutation.mutate({
      tournament_id: tournamentId,
      match_id: matchId,
      user_id: "fan-user",
      user_name: `Fan ${Math.random().toString(36).slice(2, 7)}`,
      content: newPostContent,
      photo_url: photoUrl || null,
      video_url: videoUrl || null,
      video_thumbnail_url: videoThumbUrl || null,
      status: "approved", // Auto-approve for now
    });
  };

  return (
    <div className="space-y-6">
      {/* Create post */}
      <div className="bg-card border border-border/50 p-4 rounded-xl">
        <Textarea
          placeholder="What's happening in the match? 👀"
          value={newPostContent}
          onChange={(e) => setNewPostContent(e.target.value)}
          className="bg-secondary mb-3 h-20"
        />
        <div className="flex gap-2">
          <label className="flex items-center gap-2 text-sm cursor-pointer px-3 py-1.5 rounded-lg hover:bg-secondary transition-colors">
            <Upload className="w-4 h-4" />
            {uploadingPhoto ? "Uploading..." : "Photo"}
            <input type="file" accept="image/*" onChange={handleUploadPhoto} className="hidden" />
          </label>
          <label className="flex items-center gap-2 text-sm cursor-pointer px-3 py-1.5 rounded-lg hover:bg-secondary transition-colors">
            <Video className="w-4 h-4" />
            {uploadingVideo ? "Uploading..." : "Video"}
            <input type="file" accept="video/*" onChange={handleUploadVideo} className="hidden" />
          </label>
          {photoUrl && <img src={photoUrl} alt="preview" className="w-12 h-12 rounded-lg object-cover" />}
          {videoThumbUrl && <img src={videoThumbUrl} alt="video preview" className="w-12 h-12 rounded-lg object-cover" />}
          <Button onClick={handleCreatePost} disabled={createPostMutation.isPending} className="ml-auto bg-primary text-primary-foreground">
            Post
          </Button>
        </div>
      </div>

      {/* Feed */}
      <div className="space-y-4">
        {posts.map((post) => (
          <div key={post.id} className="bg-card border border-border/50 p-4 rounded-xl">
            <div className="flex items-start justify-between mb-2">
              <div>
                <p className="font-semibold text-sm">{post.user_name}</p>
                <p className="text-xs text-muted-foreground">{new Date(post.created_date).toLocaleTimeString()}</p>
              </div>
              {post.is_pinned && <span className="text-xs bg-primary/20 text-primary px-2 py-1 rounded">📌 Pinned</span>}
            </div>
            <p className="text-sm mb-2">{post.content}</p>
            {post.photo_url && <img src={post.photo_url} alt="" className="w-full rounded-lg mb-3 max-h-64 object-cover" loading="lazy" />}
            {post.video_url && (
              <video
                src={post.video_url}
                poster={post.video_thumbnail_url || undefined}
                controls
                playsInline
                preload="none"
                className="w-full rounded-lg mb-3 max-h-64 object-cover"
              />
            )}
            <div className="flex gap-3 text-xs text-muted-foreground">
              <button onClick={() => likeMutation.mutate({ postId: post.id, currentLikes: post.likes_count })} className="flex items-center gap-1 hover:text-primary">
                <Heart className="w-4 h-4" /> {post.likes_count}
              </button>
              <button className="flex items-center gap-1 hover:text-primary">
                <MessageCircle className="w-4 h-4" /> Reply
              </button>
              <button className="flex items-center gap-1 hover:text-primary">
                <Share2 className="w-4 h-4" /> Share
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}