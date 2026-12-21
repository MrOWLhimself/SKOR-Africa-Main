import React from "react";
import { Link } from "react-router-dom";
import {
  Activity, AlertTriangle, ArrowUpRight, CalendarDays, CheckCircle2, Eye, Newspaper, RefreshCw,
  Shield, Trophy, UserPlus, Users, Radio, History,
} from "lucide-react";
import { useAdminOverview, inboxTotal, trendPct } from "@/lib/adminOverview";
import { AdminStat, AdminCard, AdminEmpty } from "@/components/admin/AdminUi";

const INBOX = [
  { key: "teams_pending", label: "Team registrations", to: "/admin?tab=teams" },
  { key: "player_verification", label: "Player ID checks", to: "/admin/player-verification" },
  { key: "player_claims", label: "Player profile claims", to: "/admin/player-claims" },
  { key: "player_movements", label: "Transfers & loans", to: "/admin/player-movement-verification" },
  { key: "club_claims", label: "Club claims", to: "/admin?tab=verification" },
  { key: "verification_requests", label: "Verification requests", to: "/admin?tab=verification" },
  { key: "club_records", label: "Club external records", to: "/admin/club-verification" },
  { key: "results_under_review", label: "Results under review", to: "/admin/integrity-operations" },
  { key: "data_corrections", label: "Data corrections", to: "/admin/data-repair" },
  { key: "news_flagged", label: "Flagged stories", to: "/admin/newsroom" },
  { key: "competition_leads", label: "Competition leads", to: "/admin/competition-leads" },
  { key: "applications", label: "Applications", to: "/admin/applications" },
  { key: "print_orders", label: "Print orders", to: "/admin/print-orders" },
];

const QUICK = [
  { label: "Create competition", to: "/admin/competition-registry", icon: Trophy },
  { label: "Write a story", to: "/admin/newsroom", icon: Newspaper },
  { label: "Open match desk", to: "/admin/match-desk", icon: Radio },
  { label: "System health", to: "/admin/system-health", icon: Activity },
];

const n = (v) => Number(v || 0);

function fixtureWhen(m) {
  const d = m.match_date ? new Date(`${m.match_date}T00:00:00`) : null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = d ? Math.round((d - today) / 864e5) : null;
  const day = diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : d ? d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) : "TBC";
  return `${day}${m.match_time ? ` · ${String(m.match_time).slice(0, 5)}` : ""}`;
}

function ago(ts) {
  const s = Math.max(0, (Date.now() - new Date(ts).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export default function AdminOverview() {
  const { data, isLoading, error, refetch, isFetching, dataUpdatedAt } = useAdminOverview();
  const t = data?.totals || {};
  const inbox = data?.inbox || {};
  const waiting = INBOX.filter((i) => n(inbox[i.key]) > 0);
  const total = inboxTotal(inbox);

  if (error) {
    return (
      <AdminCard>
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3"><AlertTriangle className="h-5 w-5 text-amber-300" /><div><p className="font-bold">Could not load the overview</p><p className="text-sm text-muted-foreground">{error.message || "Check your connection and try again."}</p></div></div>
          <button type="button" onClick={() => refetch()} className="rounded-xl border border-border px-4 py-2 text-sm font-bold hover:border-primary/50">Try again</button>
        </div>
      </AdminCard>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${n(t.matches_live) > 0 ? "animate-pulse bg-red-400" : "bg-primary"}`} />
          {n(t.matches_live) > 0 ? `${n(t.matches_live)} match${n(t.matches_live) === 1 ? "" : "es"} live now` : "No matches live right now"}
          {dataUpdatedAt ? <span className="hidden sm:inline">· updated {ago(dataUpdatedAt)}</span> : null}
        </span>
        <button type="button" onClick={() => refetch()} disabled={isFetching} className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 px-2.5 py-1.5 font-semibold hover:border-primary/40 disabled:opacity-60">
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <AdminStat label="Views, last 7 days" value={n(t.views_7d)} trend={trendPct(t.views_7d, t.views_prev7d)} hint={`${n(t.visitors_7d).toLocaleString()} visitors`} icon={Eye} href="/admin?tab=analytics" loading={isLoading} />
        <AdminStat label="Matches this week" value={n(t.matches_today) + n(t.matches_next7)} hint={`${n(t.matches_today)} today`} icon={CalendarDays} tone={n(t.matches_live) ? "live" : "default"} href="/admin?tab=matches" loading={isLoading} />
        <AdminStat label="Waiting for review" value={total} hint={total ? `${waiting.length} queue${waiting.length === 1 ? "" : "s"}` : "All clear"} icon={total ? AlertTriangle : CheckCircle2} tone={total ? "alert" : "default"} loading={isLoading} />
        <AdminStat label="New accounts" value={n(t.users_new7)} hint={`${n(t.users).toLocaleString()} total`} icon={UserPlus} href="/admin?tab=users" loading={isLoading} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
        <AdminCard title="Review inbox" subtitle="Everything waiting for an admin decision" padded={false}>
          {isLoading ? (
            <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-secondary" />)}</div>
          ) : waiting.length === 0 ? (
            <AdminEmpty icon={CheckCircle2} text="Nothing is waiting. Every queue is clear." />
          ) : (
            <ul className="divide-y divide-border/50">
              {waiting.map((item) => (
                <li key={item.key}>
                  <Link to={item.to} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-secondary/40">
                    <span className="flex h-8 min-w-8 items-center justify-center rounded-lg bg-amber-400/15 px-2 font-heading text-base tabular-nums text-amber-200">{n(inbox[item.key])}</span>
                    <span className="flex-1 text-sm font-semibold">{item.label}</span>
                    <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </AdminCard>

        <AdminCard title="Coming up" subtitle="Next fixtures on SKOR" padded={false} action={<Link to="/admin?tab=matches" className="text-xs font-bold text-primary">All matches</Link>}>
          {isLoading ? (
            <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-secondary" />)}</div>
          ) : (data?.upcoming || []).length === 0 ? (
            <AdminEmpty icon={CalendarDays} text="No fixtures scheduled." />
          ) : (
            <ul className="divide-y divide-border/50">
              {data.upcoming.map((m) => (
                <li key={m.id}>
                  <Link to={`/match-centre/${m.id}`} className="block px-4 py-3 hover:bg-secondary/40">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-primary">{fixtureWhen(m)}</p>
                    <p className="mt-0.5 truncate text-sm font-semibold">{m.home_team_name || "TBC"} <span className="text-muted-foreground">v</span> {m.away_team_name || "TBC"}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </AdminCard>
      </div>

      <div>
        <h2 className="mb-3 text-[10px] font-black uppercase tracking-[.2em] text-muted-foreground">Platform</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
          <AdminStat label="Competitions" value={n(t.competitions)} hint={`${n(t.tournaments)} tournaments`} icon={Trophy} href="/admin?tab=competitions" loading={isLoading} />
          <AdminStat label="Live tournaments" value={n(t.tournaments_live)} hint={`${n(t.tournaments_open)} open for entry`} icon={Activity} href="/admin?tab=tournaments" loading={isLoading} />
          <AdminStat label="Matches played" value={n(t.matches_completed)} hint={`${n(t.goals).toLocaleString()} goals recorded`} icon={CheckCircle2} href="/admin?tab=matches" loading={isLoading} />
          <AdminStat label="Teams" value={n(t.teams)} hint={`${n(t.clubs)} clubs · ${n(t.clubs_claimed)} claimed`} icon={Shield} href="/admin?tab=teams" loading={isLoading} />
          <AdminStat label="Player profiles" value={n(t.player_profiles)} hint={`${n(t.tournament_players).toLocaleString()} registrations`} icon={Users} href="/admin?tab=players" loading={isLoading} />
          <AdminStat label="Stories" value={n(t.news_published)} hint={`${n(t.news_7d)} this week · ${n(t.news_drafts)} drafts`} icon={Newspaper} href="/admin?tab=newsroom" loading={isLoading} />
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_1.25fr]">
        <AdminCard title="Quick actions">
          <div className="grid grid-cols-2 gap-2">
            {QUICK.map(({ label, to, icon: Icon }) => (
              <Link key={to} to={to} className="flex items-center gap-2.5 rounded-xl border border-border/60 bg-background/40 px-3 py-3 text-sm font-semibold transition-colors hover:border-primary/40 hover:text-primary">
                <Icon className="h-4 w-4 shrink-0 text-primary" /> <span className="truncate">{label}</span>
              </Link>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-xl bg-secondary/50 p-3"><p className="font-heading text-xl tabular-nums">{n(t.followers).toLocaleString()}</p><p className="text-muted-foreground">Followers</p></div>
            <div className="rounded-xl bg-secondary/50 p-3"><p className="font-heading text-xl tabular-nums">{n(t.newsletter).toLocaleString()}</p><p className="text-muted-foreground">Subscribers</p></div>
            <div className="rounded-xl bg-secondary/50 p-3"><p className="font-heading text-xl tabular-nums">{n(t.views_today).toLocaleString()}</p><p className="text-muted-foreground">Views today</p></div>
          </div>
        </AdminCard>

        <AdminCard title="Recent changes" subtitle="Latest entries in the audit log" padded={false}>
          {(data?.recent_audit || []).length === 0 ? (
            <AdminEmpty icon={History} text={isLoading ? "Loading…" : "No audit entries yet."} />
          ) : (
            <ul className="divide-y divide-border/50">
              {data.recent_audit.map((a) => (
                <li key={a.id} className="flex items-start gap-3 px-4 py-3">
                  <History className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold first-letter:uppercase">{String(a.action_type || "change").replace(/_/g, " ").toLowerCase()}</p>
                    <p className="line-clamp-2 text-xs text-muted-foreground">{a.summary || a.entity_type}</p>
                  </div>
                  <span className="shrink-0 text-[11px] text-muted-foreground">{ago(a.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </AdminCard>
      </div>
    </div>
  );
}
