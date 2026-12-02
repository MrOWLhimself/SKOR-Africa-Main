import React, { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MapPin, Plus } from "lucide-react";
import { toast } from "sonner";
import { addVenue, searchVenues } from "@/lib/venues";

/**
 * Venue text box with suggestions from the shared places list. Choosing a suggestion fills the place's exact name,
 * which links the match to the place. A name that is not a place yet can be saved as a new place.
 */
export default function VenueInput({ value, onChange, className = "", placeholder = "Venue", inputClassName = "" }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const box = useRef(null);
  const q = String(value || "").trim();
  const { data: rows = [] } = useQuery({ queryKey: ["venue-suggest", q], queryFn: () => searchVenues(q, 8), enabled: open && q.length >= 2, staleTime: 60000 });
  useEffect(() => {
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close); return () => document.removeEventListener("mousedown", close);
  }, []);
  const exact = rows.some((r) => r.name.toLowerCase() === q.toLowerCase());
  const saveNew = async () => {
    setSaving(true);
    try { const r = await addVenue({ name: q }); onChange(r.name); toast.success(r.existing ? `Linked to ${r.name}` : `${r.name} added to places`); setOpen(false); }
    catch (e) { toast.error(e.message); } finally { setSaving(false); }
  };
  return (
    <div ref={box} className={`relative ${className}`}>
      <input value={value || ""} onChange={(e) => { onChange(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} placeholder={placeholder} aria-label="Venue" autoComplete="off"
        className={inputClassName || "flex h-10 w-full rounded-md border border-input bg-secondary px-3 py-2 text-sm"} />
      {open && q.length >= 2 && (rows.length > 0 || !exact) && (
        <div className="absolute z-50 mt-1 w-full min-w-[220px] overflow-hidden rounded-xl border border-border bg-card shadow-xl">
          {rows.map((r) => (
            <button key={r.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange(r.name); setOpen(false); }}
              className="flex w-full items-start gap-2 px-3 py-2 text-left text-sm hover:bg-secondary">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span className="min-w-0"><span className="block truncate font-bold">{r.name}</span><span className="block truncate text-xs text-muted-foreground">{[r.city, r.state].filter(Boolean).join(", ") || "Place"}{r.matches ? ` · ${r.matches} matches` : ""}</span></span>
            </button>))}
          {!exact && q.length >= 4 && (
            <button type="button" disabled={saving} onMouseDown={(e) => e.preventDefault()} onClick={saveNew} className="flex w-full items-center gap-2 border-t border-border px-3 py-2 text-left text-sm text-primary hover:bg-secondary disabled:opacity-60">
              <Plus className="h-4 w-4" />Save "{q}" as a new place
            </button>)}
        </div>
      )}
    </div>
  );
}
