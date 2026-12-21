import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { getInstallPrompt, isStandaloneApp, onInstallAvailability, promptInstall } from "@/lib/installPrompt";

/**
 * "Get the app" button. Opens the browser's install dialog straight away where the browser
 * allows it (Android Chrome, desktop Chrome/Edge); otherwise opens /app with the steps.
 * Renders nothing inside the installed app.
 */
export default function InstallAppButton({ className = "", label = "Get the app", compact = false }) {
  const navigate = useNavigate();
  const [, force] = useState(0);
  useEffect(() => onInstallAvailability(() => force((n) => n + 1)), []);
  if (isStandaloneApp()) return null;

  const click = async () => {
    if (getInstallPrompt()) {
      const outcome = await promptInstall();
      if (outcome === "accepted") { toast.success("SKOR is installed. Open it from your Home Screen."); return; }
      if (outcome === "dismissed") return;
    }
    navigate("/app");
  };

  return (
    <button type="button" onClick={click} aria-label={compact ? label : undefined} className={className || "inline-flex min-h-10 items-center gap-2 rounded-xl border border-primary/40 bg-primary/10 px-3 text-sm font-bold text-primary hover:bg-primary/20"}>
      <Download className="h-4 w-4 shrink-0" />{!compact && <span>{label}</span>}
    </button>
  );
}
