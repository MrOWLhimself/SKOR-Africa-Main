import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Share2, UserPlus, CreditCard, Upload } from "lucide-react";
import { skor } from "@/api/skorClient";

const AVAILABILITY_CONFIG = {
  Available: { color: "bg-green-500", label: "Available" },
  Looking: { color: "bg-yellow-500", label: "Looking for Opportunities" },
  Signed: { color: "bg-red-500", label: "Signed" },
  Trialing: { color: "bg-blue-500", label: "Trialing" },
};

export default function PlayerHero({ profile, playerStats, isOwner, onEdit, onShowCard, onProfileUpdate }) {
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const avail = AVAILABILITY_CONFIG[profile.availability] || AVAILABILITY_CONFIG.Available;

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !isOwner) return;
    setUploadingPhoto(true);
    try {
      const response = await skor.integrations.Core.UploadFile({ file });
      const photoUrl = response?.file_url || response?.data?.file_url;
      if (!photoUrl) throw new Error("No URL returned from upload");
      await skor.entities.PlayerProfile.update(profile.id, { photo_url: photoUrl });
      onProfileUpdate?.();
    } catch (error) {
      console.error("Photo upload failed:", error);
      alert("Failed to upload photo. Please try again.");
    }
    setUploadingPhoto(false);
  };

  const handleCoverUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !isOwner) return;
    setUploadingCover(true);
    try {
      const response = await skor.integrations.Core.UploadFile({ file });
      const coverUrl = response?.file_url || response?.data?.file_url;
      if (!coverUrl) throw new Error("No URL returned from upload");
      await skor.entities.PlayerProfile.update(profile.id, { cover_url: coverUrl });
      onProfileUpdate?.();
    } catch (error) {
      console.error("Cover upload failed:", error);
      alert("Failed to upload cover. Please try again.");
    }
    setUploadingCover(false);
  };

  const handleShare = () => {
    const url = `${window.location.origin}/player?id=${profile.id}`;
    if (navigator.share) {
      navigator.share({ title: profile.full_name, text: `Check out ${profile.full_name}'s athlete profile on Skôr Africa`, url });
    } else {
      navigator.clipboard.writeText(url);
    }
  };

  const overall = playerStats?.rating == null ? '0.0' : Number(playerStats.rating).toFixed(1);


  return (
    <div className="relative">
      {/* Cover */}
       <div className="h-52 sm:h-72 w-full overflow-hidden relative group">
         {profile.cover_url ? (
           <img src={profile.cover_url} alt="cover" className="w-full h-full object-cover" />
         ) : (
           <div className="w-full h-full bg-gradient-to-br from-[#0A0A0A] via-[#111] to-[#1a1a1a]">
             <div className="absolute inset-0 opacity-10" style={{
               backgroundImage: `repeating-linear-gradient(45deg, #BFFE00 0, #BFFE00 1px, transparent 0, transparent 50%)`,
               backgroundSize: "30px 30px"
             }} />
           </div>
         )}
         <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0A] via-transparent to-transparent" />
         {isOwner && (
           <label className="absolute top-4 right-4 cursor-pointer opacity-0 group-hover:opacity-100 transition-opacity">
             <div className="bg-black/70 hover:bg-black/90 p-2 rounded-lg flex items-center gap-2">
               <Upload className="w-4 h-4 text-[#BFFE00]" />
               <span className="text-xs text-white">{uploadingCover ? "Uploading..." : "Cover"}</span>
             </div>
             <input type="file" className="hidden" accept="image/*" onChange={handleCoverUpload} disabled={uploadingCover} />
           </label>
         )}
       </div>

      {/* Profile section */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6">
        <div className="relative -mt-16 sm:-mt-20 flex flex-col sm:flex-row gap-6 items-start sm:items-end">
          {/* Avatar */}
          <div className="relative group">
            <div className="w-28 h-28 sm:w-36 sm:h-36 rounded-2xl border-4 border-[#BFFE00] overflow-hidden bg-[#111] shadow-xl shadow-[#BFFE00]/10">
              {profile.photo_url ? (
                <img src={profile.photo_url} alt={profile.full_name} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center font-heading text-5xl text-[#BFFE00]">
                  {profile.full_name?.charAt(0)?.toUpperCase() || "?"}
                </div>
              )}
            </div>
            {isOwner && (
              <label className="absolute inset-0 rounded-2xl cursor-pointer opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center bg-black/70 backdrop-blur-sm">
                <div className="text-center">
                  <Upload className="w-6 h-6 text-[#BFFE00] mx-auto mb-1" />
                  <span className="text-xs text-white block">{uploadingPhoto ? "Uploading..." : "Upload Photo"}</span>
                </div>
                <input type="file" className="hidden" accept="image/*" onChange={handlePhotoUpload} disabled={uploadingPhoto} />
              </label>
            )}
            {/* Overall rating badge */}
            <div className="absolute -bottom-2 -right-2 bg-[#BFFE00] text-black font-heading text-lg w-12 h-10 rounded-lg flex items-center justify-center shadow-lg">
              <span title="Match rating, 0.0 until a rating is recorded">{overall}</span>
            </div>
          </div>

          {/* Identity */}
          <div className="flex-1 pb-2">
            <div className="flex items-center gap-2 mb-1">
              <div className={`w-2 h-2 rounded-full ${avail.color}`} />
              <span className="text-xs text-white/50">{avail.label}</span>
            </div>
            <h1 className="font-heading text-3xl sm:text-5xl text-white tracking-wide leading-none">
              {profile.full_name?.toUpperCase()}
            </h1>
            {profile.nickname && (
              <p className="text-[#BFFE00] font-heading text-lg mt-1">"{profile.nickname}"</p>
            )}
            <div className="flex flex-wrap items-center gap-3 mt-2">
              {profile.primary_position && (
                <span className="px-3 py-1 rounded-lg bg-[#BFFE00] text-black text-xs font-bold tracking-widest">
                  {profile.primary_position}
                </span>
              )}
              {profile.secondary_position && (
                <span className="px-3 py-1 rounded-lg bg-white/10 text-white/70 text-xs font-bold tracking-widest border border-white/20">
                  {profile.secondary_position}
                </span>
              )}
              {profile.current_team && (
                <span className="text-white/60 text-sm">{profile.nationality_flag} {profile.current_team}</span>
              )}
            </div>

            {/* Quick stats row */}
              <div className="flex flex-wrap gap-4 mt-3">
                {[
                  profile.nationality && `${profile.nationality}`,
                  profile.age && `Age ${profile.age}`,
                  profile.height && `${profile.height}`,
                  profile.weight && `${profile.weight}`,
                  profile.preferred_foot && `${profile.preferred_foot} Foot`,
                  profile.jersey_number && `#${profile.jersey_number}`,
                ].filter(Boolean).map((item, i) => (
                  <span key={i} className="text-xs text-white/50">{item}</span>
                ))}
              </div>
          </div>

          {/* Action buttons */}
          <div className="flex gap-2 pb-2 flex-wrap">
            {isOwner && onShowCard && (
              <Button onClick={onShowCard} size="sm" className="bg-[#BFFE00] text-black hover:bg-[#BFFE00]/90 gap-1 text-xs font-bold shadow-lg shadow-[#BFFE00]/20">
                <CreditCard className="w-3 h-3" /> My Card
              </Button>
            )}
            <Button onClick={handleShare} size="sm" variant="outline" className="border-white/20 text-white hover:bg-white/10 gap-1 text-xs">
              <Share2 className="w-3 h-3" /> Share
            </Button>
            {!isOwner && (
              <>
                <Button size="sm" onClick={() => window.location.assign(`/scout-dashboard?player=${profile.id}`)} className="bg-[#BFFE00] text-black hover:bg-[#BFFE00]/90 text-xs font-bold">
                  <UserPlus className="w-3 h-3" /> Scout
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Bio */}
        {profile.bio && (
          <p className="mt-5 text-white/60 text-sm max-w-2xl leading-relaxed">{profile.bio}</p>
        )}
      </div>
    </div>
  );
}
