import React, { useState } from "react";
import { Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import KickoffGraphicGenerator from "./KickoffGraphicGenerator";

/**
 * Drop-in trigger button for any match/competition context.
 * Props:
 *   match       — Match entity record (required)
 *   competition — Competition entity record (optional, for logo/name)
 *   season      — Season entity record (optional, for season name)
 *   variant     — "default" | "ghost" | "outline" (Button variant)
 *   size        — "default" | "sm" | "lg"
 *   label       — button label override
 */
export default function KickoffGraphicButton({
  match,
  competition = null,
  season = null,
  variant = "outline",
  size = "sm",
  label = "Kickoff Graphic",
  className = "",
}) {
  const [open, setOpen] = useState(false);

  if (!match) return null;

  return (
    <>
      <Button
        variant={variant}
        size={size}
        onClick={() => setOpen(true)}
        className={`gap-1.5 ${className}`}
      >
        <Zap className="w-3.5 h-3.5" />
        {label}
      </Button>

      {open && (
        <KickoffGraphicGenerator
          match={match}
          competition={competition}
          season={season}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}