import React, { useRef } from "react";
import { saveImageToDevice } from "@/lib/saveImage";
// Loaded on demand so the 170 KB document toolkit only downloads when an image is exported.
const html2canvas = async (...args) => (await import("@/lib/captureNode")).default(...args);
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";
import { toast } from "sonner";

export default function IDCardGenerator({ player, tournament, theme = "primary" }) {
  const cardRef = useRef(null);

  const themeColors = {
    primary: { bg: "#0A0A0A", accent: "#BFFE00" },
    blue: { bg: "#0A0F1E", accent: "#3B82F6" },
    purple: { bg: "#1A0A2E", accent: "#8B5CF6" },
    green: { bg: "#0A1F0F", accent: "#10B981" },
    red: { bg: "#2E0A0A", accent: "#EF4444" },
  };

  const color = themeColors[theme] || themeColors.primary;

  const generatePNG = async () => {
    try {
      const canvas = await html2canvas(cardRef.current, { scale: 2, backgroundColor: null });
      await saveImageToDevice(canvas, `${player.full_name}-ID-Card.png`);
    } catch (err) {
      toast.error("Failed to generate card");
    }
  };

  return (
    <div className="space-y-4">
      <div
        ref={cardRef}
        className="mx-auto w-80 aspect-[10/16] rounded-2xl overflow-hidden shadow-2xl"
        style={{ background: `linear-gradient(135deg, ${color.bg} 0%, ${color.bg}dd 100%)` }}
      >
        {/* Header */}
        <div className="p-6 pb-3 border-b" style={{ borderColor: color.accent }}>
          <p style={{ color: color.accent }} className="text-xs font-bold uppercase tracking-widest">
            SKÔR AFRICA
          </p>
          <p className="text-white font-heading text-lg mt-1">{tournament?.name || "Tournament"}</p>
        </div>

        {/* Photo */}
        <div className="px-6 py-4">
          {player.profile_photo ? (
            <img src={player.profile_photo} alt="" className="w-full aspect-square rounded-xl object-cover" />
          ) : (
            <div className="w-full aspect-square rounded-xl bg-secondary flex items-center justify-center text-4xl font-heading">
              {player.full_name?.charAt(0)}
            </div>
          )}
        </div>

        {/* Info */}
        <div className="px-6 pb-6 text-white space-y-3">
          <div>
            <p className="text-xs" style={{ color: "rgba(255,255,255,0.5)" }}>
              NAME
            </p>
            <p className="font-bold text-lg">{player.full_name}</p>
          </div>
          <div className="grid grid-cols-2 gap-4 text-xs">
            <div>
              <p style={{ color: "rgba(255,255,255,0.5)" }}>POSITION</p>
              <p className="font-semibold">{player.position || "—"}</p>
            </div>
            <div>
              <p style={{ color: "rgba(255,255,255,0.5)" }}>NO.</p>
              <p className="font-semibold">#{player.jersey_number || "—"}</p>
            </div>
          </div>
          <div style={{ borderTop: `1px solid ${color.accent}`, paddingTop: 8 }}>
            <p className="text-xs text-center" style={{ color: color.accent }}>
              {new Date().toLocaleDateString()}
            </p>
          </div>
        </div>
      </div>

      <Button onClick={generatePNG} className="w-full gap-2 bg-primary text-primary-foreground">
        <Download className="w-4 h-4" /> Download ID Card
      </Button>
    </div>
  );
}