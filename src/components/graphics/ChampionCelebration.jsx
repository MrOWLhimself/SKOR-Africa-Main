import React, { useRef, useState } from "react";
import { saveImageToDevice } from "@/lib/saveImage";
// Loaded on demand so the 170 KB document toolkit only downloads when an image is exported.
const html2canvas = async (...args) => (await import("@/lib/captureNode")).default(...args);
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";
import { toast } from "sonner";
import confetti from "canvas-confetti";

export default function ChampionCelebration({ champion, tournament, theme = "primary" }) {
  const graphicRef = useRef(null);
  const [downloaded, setDownloaded] = useState(false);

  const themeColors = {
    primary: { bg: "linear-gradient(135deg, #0A0A0A 0%, #1a1a2e 100%)", accent: "#BFFE00" },
    blue: { bg: "linear-gradient(135deg, #0A0F1E 0%, #1B2C5C 100%)", accent: "#3B82F6" },
    gold: { bg: "linear-gradient(135deg, #2C2416 0%, #4A3C2C 100%)", accent: "#FFD700" },
  };

  const color = themeColors[theme] || themeColors.primary;

  const generateGraphic = async () => {
    try {
      // Celebration animation
      confetti({
        particleCount: 100,
        spread: 70,
        origin: { y: 0.6 },
      });

      const canvas = await html2canvas(graphicRef.current, { scale: 2 });
      await saveImageToDevice(canvas, `${champion?.name}-Champion-${tournament?.name}.png`);
      setDownloaded(true);
    } catch (err) {
      toast.error("Failed to generate graphic");
    }
  };

  return (
    <div className="space-y-4">
      <div
        ref={graphicRef}
        className="aspect-[16/9] rounded-2xl overflow-hidden flex items-center justify-center relative"
        style={{ background: color.bg }}
      >
        {/* Crown and stars */}
        <div className="absolute top-8 left-1/2 transform -translate-x-1/2 text-6xl animate-bounce">
          👑
        </div>

        <div className="text-center space-y-6 z-10">
          <h1 className="text-8xl font-heading font-black" style={{ color: color.accent }}>
            CHAMPIONS
          </h1>
          <h2 className="text-5xl font-bold text-white">{champion?.name}</h2>
          <p className="text-3xl text-white">{tournament?.name}</p>
          <p className="text-2xl" style={{ color: color.accent }}>
            🏆 Victory 🏆
          </p>
        </div>

        {/* Decorative elements */}
        <div className="absolute inset-0 opacity-10 pointer-events-none">
          <div className="absolute top-0 right-0 w-40 h-40 rounded-full" style={{ background: color.accent }} />
          <div className="absolute bottom-0 left-0 w-60 h-60 rounded-full" style={{ background: color.accent }} />
        </div>
      </div>

      <Button
        onClick={generateGraphic}
        disabled={downloaded}
        className="w-full gap-2 bg-primary text-primary-foreground"
      >
        <Download className="w-4 h-4" /> {downloaded ? "Downloaded!" : "Download Graphic"}
      </Button>
    </div>
  );
}