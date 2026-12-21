import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import {
  ArrowUpRight, ChevronDown, LayoutDashboard, Trophy, Users, Newspaper, WalletCards, ServerCog,
  Search, Menu, X, Shield, Loader2, AlertTriangle,
} from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { isSuperAdmin } from "@/lib/permissionEngine";
import { ADMIN_GROUPS, ALL_PANELS, resolveAdminTab, searchAdmin } from "@/lib/adminNav";
import { useAdminOverview, inboxTotal } from "@/lib/adminOverview";
import { AdminPageHeader } from "@/components/admin/AdminUi";

// Each panel loads only when it is opened, so the control room stays light on phones.
const PANELS = {
  overview: React.lazy(() => import("@/components/admin/AdminOverview")),
  insights: React.lazy(() => import("@/components/admin/AdminCommandCenter")),
  analytics: React.lazy(() => import("@/components/admin/AdminAnalytics")),
  tournaments: React.lazy(() => import("@/components/admin/AdminTournaments")),
  competitions: React.lazy(() => import("@/components/admin/AdminCompetitions")),
  matches: React.lazy(() => import("@/components/admin/AdminMatches")),
  teams: React.lazy(() => import("@/components/admin/AdminTeams")),
  players: React.lazy(() => import("@/components/admin/AdminPlayers")),
  users: React.lazy(() => import("@/components/admin/AdminUsers")),
  verification: React.lazy(() => import("@/components/admin/AdminVerification")),
  squadHealth: React.lazy(() => import("@/components/admin/AdminSquadHealth")),
  rankingsHall: React.lazy(() => import("@/components/admin/AdminRankingsHall")),
  clubSync: React.lazy(() => import("@/components/admin/AdminClubSync")),
  newsroom: React.lazy(() => import("@/components/admin/AdminNewsroom")),
  aiReports: React.lazy(() => import("@/components/admin/AdminAIReports")),
  newsletter: React.lazy(() => import("@/components/admin/AdminNewsletter")),
  seo: React.lazy(() => import("@/components/admin/AdminSEO")),
  subdomains: React.lazy(() => import("@/pages/AdminSubdomains")),
  sponsors: React.lazy(() => import("@/components/admin/AdminSponsorsPanel")),
  monetization: React.lazy(() => import("@/components/admin/AdminMonetization")),
  subscriptions: React.lazy(() => import("@/components/admin/AdminSubscriptions")),
  payments: React.lazy(() => import("@/components/admin/AdminPayments")),
  commissions: React.lazy(() => import("@/components/admin/AdminOrganizerCommissions")),
  paystack: React.lazy(() => import("@/components/admin/AdminPaystack")),
  systems: React.lazy(() => import("@/components/admin/AdminPlatformSystemsV40")),
};

const GROUP_ICONS = { overview: LayoutDashboard, competitions: Trophy, people: Users, content: Newspaper, money: WalletCards, platform: ServerCog };

class PanelBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidUpdate(prev) { if (prev.panelId !== this.props.panelId && this.state.error) this.setState({ error: null }); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="rounded-2xl border border-amber-400/30 bg-amber-400/[.04] p-6">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 text-amber-300" />
          <div>
            <p className="font-bold">This panel hit an error</p>
            <p className="mt-1 text-sm text-muted-foreground">The rest of the control room still works. Reload to try again.</p>
            <p className="mt-2 break-all font-mono text-xs text-muted-foreground">{String(this.state.error?.message || this.state.error)}</p>
            <button type="button" onClick={() => window.location.reload()} className="mt-3 rounded-lg border border-border px-3 py-1.5 text-sm font-bold hover:border-primary/50">Reload</button>
          </div>
        </div>
      </div>
    );
  }
}

function PanelFallback() {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-28 animate-pulse rounded-2xl bg-card" />)}</div>
      <div className="flex h-64 items-center justify-center rounded-2xl bg-card text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>
    </div>
  );
}

function Badge({ n, tone = "amber" }) {
  if (!n) return null;
  return <span className={`ml-auto rounded-full px-1.5 py-0.5 text-[10px] font-black tabular-nums ${tone === "amber" ? "bg-amber-400/20 text-amber-200" : "bg-primary/20 text-primary"}`}>{n > 99 ? "99+" : n}</span>;
}

function AdminNav({ active, onPick, inbox, onClose }) {
  const [query, setQuery] = useState("");
  const [openTools, setOpenTools] = useState(() => ({ [ALL_PANELS.find((p) => p.id === active)?.group]: true }));
  const inputRef = useRef(null);
  const results = useMemo(() => searchAdmin(query), [query]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "/" && !/input|textarea|select/i.test(document.activeElement?.tagName || "")) { e.preventDefault(); inputRef.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pick = (id) => { onPick(id); setQuery(""); onClose?.(); };

  return (
    <nav aria-label="Admin sections" className="flex h-full flex-col">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setQuery("");
            if (e.key === "Enter" && results[0]) {
              if (results[0].type === "panel") pick(results[0].id); else { window.location.assign(results[0].to); }
            }
          }}
          placeholder="Search admin…"
          aria-label="Search admin sections and tools"
          className="h-10 w-full rounded-xl border border-border/60 bg-background/60 pl-9 pr-9 text-sm outline-none placeholder:text-muted-foreground focus:border-primary/50"
        />
        <kbd className="absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-border/60 px-1.5 text-[10px] text-muted-foreground lg:block">/</kbd>
      </div>

      {query ? (
        <div className="mt-3 space-y-0.5">
          {results.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted-foreground">No match for “{query}”.</p>}
          {results.map((r) => r.type === "panel" ? (
            <button key={`p-${r.id}`} type="button" onClick={() => pick(r.id)} className="flex w-full flex-col items-start rounded-lg px-3 py-2 text-left hover:bg-secondary/60">
              <span className="text-sm font-semibold">{r.label}</span>
              <span className="text-[11px] text-muted-foreground">{r.groupLabel}</span>
            </button>
          ) : (
            <Link key={`t-${r.to}`} to={r.to} onClick={onClose} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 hover:bg-secondary/60">
              <span className="flex-1"><span className="block text-sm font-semibold">{r.label}</span><span className="text-[11px] text-muted-foreground">{r.groupLabel} · opens page</span></span>
              <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" />
            </Link>
          ))}
        </div>
      ) : (
        <div className="mt-4 space-y-5 overflow-y-auto pb-6 pr-1">
          {ADMIN_GROUPS.map((g) => {
            const Icon = GROUP_ICONS[g.id] || LayoutDashboard;
            const toolCount = g.tools.reduce((s, t) => s + (t.inbox ? Number(inbox?.[t.inbox] || 0) : 0), 0);
            return (
              <div key={g.id}>
                <p className="mb-1.5 flex items-center gap-2 px-3 text-[10px] font-black uppercase tracking-[.18em] text-muted-foreground"><Icon className="h-3.5 w-3.5" />{g.label}</p>
                <ul className="space-y-0.5">
                  {g.panels.map((p) => {
                    const on = p.id === active;
                    const count = p.id === "overview" ? inboxTotal(inbox) : p.id === "teams" ? Number(inbox?.teams_pending || 0) : p.id === "verification" ? Number(inbox?.club_claims || 0) + Number(inbox?.verification_requests || 0) : 0;
                    return (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => pick(p.id)}
                          aria-current={on ? "page" : undefined}
                          className={`relative flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors ${on ? "bg-primary/10 font-bold text-foreground" : "text-muted-foreground hover:bg-secondary/50 hover:text-foreground"}`}
                        >
                          {on && <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r bg-primary" />}
                          <span className="truncate">{p.label}</span>
                          <Badge n={count} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {g.tools.length > 0 && (
                  <div className="mt-1">
                    <button type="button" onClick={() => setOpenTools((o) => ({ ...o, [g.id]: !o[g.id] }))} aria-expanded={!!openTools[g.id]} className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground">
                      <ChevronDown className={`h-3.5 w-3.5 transition-transform ${openTools[g.id] ? "" : "-rotate-90"}`} />
                      {g.tools.length} more tools
                      <Badge n={toolCount} />
                    </button>
                    {openTools[g.id] && (
                      <ul className="ml-4 space-y-0.5 border-l border-border/50 pl-2">
                        {g.tools.map((t) => (
                          <li key={t.to}>
                            <Link to={t.to} onClick={onClose} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-secondary/50 hover:text-foreground">
                              <span className="truncate">{t.label}</span>
                              <Badge n={t.inbox ? Number(inbox?.[t.inbox] || 0) : 0} />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </nav>
  );
}

export default function Admin() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [menuOpen, setMenuOpen] = useState(false);
  const active = resolveAdminTab(searchParams.get("tab"));
  const panel = ALL_PANELS.find((p) => p.id === active) || ALL_PANELS[0];
  const group = ADMIN_GROUPS.find((g) => g.id === panel.group);
  const allowed = !user || isSuperAdmin(user);
  const { data: overview } = useAdminOverview({ enabled: Boolean(user) && allowed });
  const inbox = overview?.inbox || {};
  const Panel = PANELS[active] || PANELS.overview;

  const setTab = (id) => {
    const next = new URLSearchParams(searchParams);
    if (id === "overview") next.delete("tab"); else next.set("tab", id);
    setSearchParams(next, { replace: false });
    window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
  };

  useEffect(() => { document.title = `${panel.label} · SKOR Admin`; }, [panel.label]);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => { if (e.key === "Escape") setMenuOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, [menuOpen]);

  if (user && !allowed) return <Navigate to="/dashboard" replace />;

  return (
    <div className="min-h-screen bg-background">
      {/* Phone / tablet bar */}
      <div className="sticky top-16 z-30 flex items-center gap-2 border-b border-border/60 bg-background/95 px-4 py-2.5 backdrop-blur lg:hidden">
        <button type="button" onClick={() => setMenuOpen(true)} aria-label="Open admin menu" className="flex h-10 w-10 items-center justify-center rounded-xl border border-border/60">
          <Menu className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-black uppercase tracking-[.18em] text-primary">{group?.label}</p>
          <p className="truncate text-sm font-bold">{panel.label}</p>
        </div>
        {inboxTotal(inbox) > 0 && <button type="button" onClick={() => setTab("overview")} className="rounded-full bg-amber-400/20 px-2.5 py-1 text-xs font-black text-amber-200">{inboxTotal(inbox)} waiting</button>}
      </div>

      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Admin menu">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-black/70" onClick={() => setMenuOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[86%] max-w-sm flex-col border-r border-border bg-background p-4">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-black"><Shield className="h-4 w-4" /></span><span className="font-heading text-xl">Control room</span></div>
              <button type="button" onClick={() => setMenuOpen(false)} aria-label="Close menu" className="flex h-9 w-9 items-center justify-center rounded-lg border border-border/60"><X className="h-4 w-4" /></button>
            </div>
            <div className="min-h-0 flex-1"><AdminNav active={active} onPick={setTab} inbox={inbox} onClose={() => setMenuOpen(false)} /></div>
          </div>
        </div>
      )}

      <div className="mx-auto grid max-w-[1600px] lg:grid-cols-[272px_minmax(0,1fr)]">
        <aside className="hidden border-r border-border/50 lg:block">
          <div className="sticky top-16 flex h-[calc(100dvh-4rem)] flex-col px-4 py-6">
            <div className="mb-5 flex items-center gap-3 px-1">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-black"><Shield className="h-5 w-5" /></span>
              <div className="min-w-0">
                <p className="font-heading text-xl leading-none">Control room</p>
                <p className="mt-1 truncate text-[11px] text-muted-foreground">SKOR Africa · {String(user?.role || "admin").replace(/_/g, " ")}</p>
              </div>
            </div>
            <div className="min-h-0 flex-1"><AdminNav active={active} onPick={setTab} inbox={inbox} /></div>
          </div>
        </aside>

        <main className="min-w-0 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
          <AdminPageHeader eyebrow={active === "overview" ? "SKOR control room" : group?.label} title={panel.label} description={panel.description} />
          {group && group.tools.length > 0 && active !== "overview" && (
            <div className="-mx-4 mt-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
              <span className="shrink-0 text-[10px] font-black uppercase tracking-[.18em] text-muted-foreground">Related</span>
              {group.tools.map((t) => (
                <Link key={t.to} to={t.to} className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border/60 px-3 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground">
                  {t.label}
                  {t.inbox && Number(inbox?.[t.inbox] || 0) > 0 ? <span className="rounded-full bg-amber-400/20 px-1.5 text-[10px] font-black text-amber-200">{inbox[t.inbox]}</span> : <ArrowUpRight className="h-3 w-3" />}
                </Link>
              ))}
            </div>
          )}
          <div className="mt-6">
            <PanelBoundary panelId={active}>
              <Suspense fallback={<PanelFallback />}>
                <Panel />
              </Suspense>
            </PanelBoundary>
          </div>
        </main>
      </div>
    </div>
  );
}
