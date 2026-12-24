import React from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Award, Building2, ClipboardCheck, Flame, IdCard, Loader2, Newspaper, Plus, Share2, Shield, Flag, Zap } from "lucide-react";
import { skor } from "@/api/skorClient";
import { useAuth } from "@/lib/AuthContext";
import { useQuery } from "@tanstack/react-query";
import { useWorkspaces } from "@/components/workspace/WorkspaceSwitcher";
import { getMyAccessContexts } from "@/lib/authorizationService";
import CertificateNudge from "@/components/certificates/CertificateNudge";
import OfficialBanner from "@/components/referees/OfficialBanner";

/**
 * /dashboard is the signed-in front door. It no longer has its own copy of the organiser,
 * club and player screens: it opens the one workspace someone uses, or lists them all (last used first)
 * when there are several. Add ?choose=1 to always show the list.
 */
export default function Dashboard() {
  const { user, isLoadingAuth } = useAuth();
  const [params] = useSearchParams();
  const { home, items, isLoading } = useWorkspaces();
  const choose = params.has("choose") || params.has("classic");
  // Match-day staff roles (e.g. assistant, statistician) used to live on a separate /operations page.
  const { data: access } = useQuery({ queryKey: ["my-access-contexts"], queryFn: getMyAccessContexts, enabled: !!user, staleTime: 60_000 });
  const assignments = (access?.matches || []).slice(0, 12);

  if (isLoadingAuth || (user && isLoading)) return <Centered><Loader2 className="h-6 w-6 animate-spin text-primary" /><span>Opening your workspace…</span></Centered>;
  if (!user) {
    return <Centered><p>Sign in to open your SKOR workspace.</p><button type="button" onClick={() => skor.auth.redirectToLogin(window.location.href)} className="min-h-11 rounded-xl bg-primary px-5 font-bold text-primary-foreground">Sign in</button></Centered>;
  }

  const role = String(user.role || "").toLowerCase();
  const extra = [];
  if (role === "referee") extra.push({ key: "referee", label: "Referee", sub: "Appointments and match reports", to: "/referee-dashboard", icon: Flag });
  if (role === "coach") extra.push({ key: "coach", label: "Coach", sub: "Squad, availability and reports", to: "/coach", icon: ClipboardCheck });
  if (home.newsroom) extra.push({ key: "newsroom", label: "Newsroom", sub: "Write and publish stories", to: "/admin?tab=newsroom", icon: Newspaper });
  const all = [...items, ...extra];

  // With one workspace, open it. With two or more (e.g. a fan who is also a player and moderates a
  // competition), always show the list: jumping to the last-used one hid the others. The last-used
  // workspace is listed first and marked.
  const pref = home.preferred;
  const preferredKey = pref ? (pref.workspace_type === "club" ? `club:${pref.workspace_id}` : pref.workspace_type) : null;
  if (!choose && all.length === 1) return <Navigate to={all[0].to} replace />;
  all.sort((a, b) => (b.key === preferredKey) - (a.key === preferredKey));

  const first = (user.full_name || user.email || "").split(/[\s@]/)[0];
  const describe = (it) => it.sub && it.key.startsWith("club:") ? `Club · ${String(it.sub).replaceAll("_", " ")}` : it.key === "organizer" ? "Competitions you run or moderate: fixtures, match day and results" : it.key === "player" ? "Your player profile, stats and SKOR ID" : it.sub;
  const remember = (it) => {
    const [type, id] = it.key.split(":");
    if (["organizer", "player", "club"].includes(type)) import("@/lib/clubPlatformService").then(({ clubPlatformService }) => clubPlatformService.setWorkspace(type, id || null)).catch(() => {});
  };

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-6 sm:px-6">
      <div className="space-y-3"><CertificateNudge /><OfficialBanner /></div>
      <header>
        <p className="text-xs font-black uppercase tracking-[.2em] text-primary">Your SKOR</p>
        <h1 className="mt-1 font-heading text-4xl sm:text-5xl">{first ? `Welcome, ${first}` : "Welcome"}</h1>
        <p className="mt-2 text-muted-foreground">{all.length ? "Choose where you want to work." : "Pick what you want to do first. You can add more later from this page."}</p>
      </header>

      {!!all.length && (
        <section aria-label="Your workspaces" className="grid gap-3 sm:grid-cols-2">
          {all.map((it) => {
            const Icon = it.icon || Shield;
            return (
              <Link key={it.key} to={it.to} onClick={() => remember(it)} className="group flex min-h-24 items-center gap-4 rounded-2xl border border-border bg-card p-5 transition hover:border-primary/50">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="h-6 w-6" /></span>
                <span className="min-w-0 flex-1"><span className="flex items-center gap-2"><span className="truncate font-heading text-2xl">{it.label}</span>{it.key === preferredKey && all.length > 1 && <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-primary">Last used</span>}</span><span className="block text-sm text-muted-foreground">{describe(it)}</span></span>
                <ArrowRight className="h-5 w-5 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary" />
              </Link>
            );
          })}
        </section>
      )}

      {!!assignments.length && (
        <section>
          <h2 className="mb-3 font-heading text-2xl">Your match assignments</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {assignments.map((a) => (
              <Link key={a.id} to={`/matches/${encodeURIComponent(a.match_id)}`} className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 hover:border-primary/50">
                <span className="min-w-0"><span className="block truncate font-semibold capitalize">{String(a.role || "Match staff").replaceAll("_", " ")}</span><span className="block text-xs capitalize text-muted-foreground">{String(a.status || "assigned").replaceAll("_", " ")}</span></span>
                <ArrowRight className="h-4 w-4 shrink-0 text-primary" />
              </Link>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-3 font-heading text-2xl">Start something</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Start to="/create/competition" icon={Plus} title="Create a competition" text="League, cup or tournament in any sport" primary />
          <Start to="/match/create" icon={Zap} title="Run a single match" text="A friendly or one-off fixture" />
          {!home.player && <Start to="/player-hub" icon={IdCard} title="Claim my player profile" text="Find your stats and own your record" />}
          {!(home.clubs || []).length && <Start to="/club-manager-dashboard" icon={Building2} title="Set up my club" text="Squad, fixtures and club page" />}
        </div>
      </section>

      <section>
        <h2 className="mb-3 font-heading text-xl">Also for you</h2>
        <div className="flex flex-wrap gap-2">
          {[["/fan", Flame, "My SKOR (fan)"], ["/my-cards", Share2, "My share cards"], ["/certificates", Award, "Certificates"], ["/profile", Shield, "Account"]].map(([to, Icon, label]) => (
            <Link key={to} to={to} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold hover:border-primary/50"><Icon className="h-4 w-4 text-primary" />{label}</Link>
          ))}
        </div>
      </section>
    </div>
  );
}

function Start({ to, icon: Icon, title, text, primary }) {
  return (
    <Link to={to} className={`flex min-h-32 flex-col justify-between rounded-2xl border p-4 transition ${primary ? "border-primary/40 bg-primary/10 hover:bg-primary/15" : "border-border bg-card hover:border-primary/50"}`}>
      <Icon className="h-5 w-5 text-primary" />
      <span><span className="block font-bold">{title}</span><span className="block text-xs text-muted-foreground">{text}</span></span>
    </Link>
  );
}

function Centered({ children }) {
  return <div className="flex min-h-[60dvh] flex-col items-center justify-center gap-4 px-4 text-center text-muted-foreground">{children}</div>;
}
