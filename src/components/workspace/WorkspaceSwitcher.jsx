import React from "react";
import { Link, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Building2, IdCard, Trophy } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { clubPlatformService } from "@/lib/clubPlatformService";

/** Workspaces the signed-in user can open: organiser, each club they run, player. */
export function useWorkspaces() {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["workspace-home-v727", user?.id],
    queryFn: () => clubPlatformService.workspaceHome(),
    enabled: !!user?.id,
    staleTime: 60_000,
  });
  const home = q.data || {};
  const items = [];
  if (home.organizer || home.admin) items.push({ key: "organizer", label: "Organizer", to: "/organizer-hub", icon: Trophy });
  for (const c of home.clubs || []) items.push({ key: `club:${c.id}`, clubId: c.id, label: c.name, sub: c.role, to: `/club-manager-dashboard?club=${encodeURIComponent(c.id)}`, icon: Building2 });
  if (home.player) items.push({ key: "player", label: "Player", to: "/player-hub", icon: IdCard });
  return { ...q, home, items };
}

const remember = (item) => {
  const [type, id] = item.key.split(":");
  clubPlatformService.setWorkspace(type, id || null).catch(() => {});
};

/** Segmented switch shown at the top of each dashboard when the user has more than one workspace. */
export default function WorkspaceSwitcher({ className = "" }) {
  const { items } = useWorkspaces();
  const { pathname, search } = useLocation();
  if (items.length < 2) return null;
  const currentClub = new URLSearchParams(search).get("club");
  const isActive = (it) => it.key === "organizer" ? pathname.startsWith("/organizer")
    : it.key === "player" ? pathname.startsWith("/player-hub")
    : pathname.startsWith("/club-manager-dashboard") && (currentClub ? currentClub === it.clubId : items.find((x) => x.clubId)?.key === it.key);
  return (
    <nav aria-label="Switch workspace" className={`mb-4 ${className}`}>
      <p className="mb-1.5 text-[10px] font-black uppercase tracking-[.18em] text-muted-foreground">Switch dashboard</p>
      <div className="flex gap-1.5 overflow-x-auto rounded-2xl border border-border bg-card p-1 [scrollbar-width:none]">
        {items.map((it) => {
          const active = isActive(it);
          const Icon = it.icon;
          return (
            <Link key={it.key} to={it.to} onClick={() => remember(it)} aria-current={active ? "page" : undefined}
              className={`inline-flex min-h-11 max-w-[16rem] shrink-0 items-center gap-2 rounded-xl px-3.5 text-sm font-bold transition ${active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-white/5 hover:text-foreground"}`}>
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{it.label}</span>
              {it.sub && it.key.startsWith("club:") && <span className={`hidden text-[10px] font-semibold uppercase sm:inline ${active ? "opacity-70" : "opacity-60"}`}>{it.sub}</span>}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
