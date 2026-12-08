import React, { useEffect, useState } from "react";
import { Award, CalendarDays, LayoutGrid, Megaphone, Settings, Sparkles, Sun, Users, X } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { ORGANIZER_AREAS, areaForTab, visibleAreas } from "@/lib/organizerAreas";

const AREA_ICONS = { today: Sun, teams: Users, matches: CalendarDays, publicity: Megaphone, awards: Award, settings: Settings, fans: Sparkles };
const BOTTOM = ["today", "teams", "matches", "publicity", "awards"];

// Two-level navigation for the competition workspace: six areas, then the few sections inside the chosen area.
// On phones the areas move to a bottom bar and "All" opens the full grouped list.
export default function OrganizerAreaNav({ activeTab, tabs, onSelect, fanFeatures, onFanFeatures }) {
  const [everything, setEverything] = useState(false);
  const area = areaForTab(activeTab);
  const areas = visibleAreas(fanFeatures || area.id === "fans");
  const label = id => tabs.find(t => t.id === id)?.label || id;
  const openArea = a => onSelect(a.tabs[0]);

  useEffect(() => {
    if (!everything) return undefined;
    const close = e => e.key === "Escape" && setEverything(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [everything]);

  return (
    <>
      <nav aria-label="Workspace areas" className="mb-3 hidden gap-1 rounded-2xl border border-border bg-card p-1 md:flex">
        {areas.map(a => {
          const Icon = AREA_ICONS[a.id];
          const on = a.id === area.id;
          return <button key={a.id} type="button" aria-current={on ? "page" : undefined} onClick={() => openArea(a)} className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-3 text-sm font-bold transition-colors ${on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}><Icon className="h-4 w-4" />{a.label}</button>;
        })}
        <button type="button" onClick={() => setEverything(true)} className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-bold text-muted-foreground hover:bg-secondary hover:text-foreground"><LayoutGrid className="h-4 w-4" />All</button>
      </nav>

      <div className="mb-6 flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
        <span className="mr-1 shrink-0 font-heading text-xl md:hidden">{area.label}</span>
        {area.tabs.length > 1 && area.tabs.map(id => (
          <button key={id} type="button" aria-current={activeTab === id ? "page" : undefined} onClick={() => onSelect(id)} className={`min-h-10 shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors ${activeTab === id ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}>{label(id)}</button>
        ))}
        <button type="button" onClick={() => setEverything(true)} className="ml-auto min-h-10 shrink-0 rounded-full border border-border px-4 text-sm font-semibold text-muted-foreground md:hidden">All sections</button>
      </div>

      <nav aria-label="Workspace areas" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <div className="grid grid-cols-5">
          {BOTTOM.map(id => {
            const a = ORGANIZER_AREAS.find(x => x.id === id);
            const Icon = AREA_ICONS[id];
            const on = area.id === id;
            return <button key={id} type="button" aria-current={on ? "page" : undefined} onClick={() => openArea(a)} className={`flex min-h-14 flex-col items-center justify-center gap-1 text-[10px] font-semibold ${on ? "text-primary" : "text-muted-foreground"}`}><span className={`grid h-7 w-11 place-items-center rounded-full ${on ? "bg-primary/15" : ""}`}><Icon className="h-[18px] w-[18px]" /></span>{a.label}</button>;
          })}
        </div>
      </nav>

      {everything && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center" onClick={() => setEverything(false)}>
          <div role="dialog" aria-modal="true" aria-label="All sections" onClick={e => e.stopPropagation()} className="max-h-[88dvh] w-full max-w-2xl overflow-y-auto overscroll-contain rounded-t-3xl border border-border bg-background p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:rounded-3xl sm:p-6">
            <div className="mb-4 flex items-center justify-between"><h2 className="font-heading text-3xl">Everything</h2><button type="button" aria-label="Close" onClick={() => setEverything(false)} className="grid h-11 w-11 place-items-center rounded-full hover:bg-secondary"><X className="h-5 w-5" /></button></div>
            <div className="grid gap-3 sm:grid-cols-2">
              {ORGANIZER_AREAS.filter(a => !a.optional).map(a => {
                const Icon = AREA_ICONS[a.id];
                return (
                  <section key={a.id} className="rounded-2xl border border-border bg-card p-4">
                    <h3 className="flex items-center gap-2 font-heading text-xl"><Icon className="h-4 w-4 text-primary" />{a.label}</h3>
                    <div className="mt-2 flex flex-wrap gap-1.5">{a.tabs.map(id => <button key={id} type="button" onClick={() => { onSelect(id); setEverything(false); }} className={`min-h-9 rounded-full px-3 text-xs font-semibold ${activeTab === id ? "bg-primary text-primary-foreground" : "bg-secondary/70 text-foreground hover:bg-secondary"}`}>{label(id)}</button>)}</div>
                  </section>
                );
              })}
            </div>
            {(() => { const fans = ORGANIZER_AREAS.find(a => a.id === "fans"); return (
              <section className="mt-3 rounded-2xl border border-dashed border-border p-4">
                <div className="flex items-center gap-3"><h3 className="flex flex-1 items-center gap-2 font-heading text-xl"><Sparkles className="h-4 w-4 text-primary" />Fan features</h3><Switch aria-label="Show fan features" checked={!!fanFeatures} onCheckedChange={onFanFeatures} /></div>
                <p className="mt-1 text-xs text-muted-foreground">Fan League, predictions, fantasy, banter and fan sponsors. {fanFeatures ? "Shown in your menu." : "Hidden from your menu until you switch them on. Nothing is deleted."}</p>
                {fanFeatures && <div className="mt-2 flex flex-wrap gap-1.5">{fans.tabs.map(id => <button key={id} type="button" onClick={() => { onSelect(id); setEverything(false); }} className="min-h-9 rounded-full bg-secondary/70 px-3 text-xs font-semibold">{label(id)}</button>)}</div>}
              </section>
            ); })()}
          </div>
        </div>
      )}
    </>
  );
}
