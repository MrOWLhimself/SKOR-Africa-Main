import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Crown, Heart, Loader2, Minus, Shield, Trophy, UserRound, Search } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { revenueControl } from "@/lib/revenueControl";
import { usePageMeta } from "@/hooks/usePageMeta";

const money = (minor) => `₦${(Number(minor || 0) / 100).toLocaleString("en-NG", { maximumFractionDigits: 0 })}`;

// What stays free for everyone, and what each paid plan adds. Match data, results and the basic player record are
// always free: they are what brings people to SKOR.
const ROLES = [
  {
    key: "fans", label: "Fans", icon: Heart, plan: "fan_plus",
    pitch: "Follow every match for free. SKOR+ removes adverts and puts a supporter badge on your profile.",
    free: ["Live scores, results, tables and stats", "Follow teams, players and competitions", "Phone alerts for goals and results", "Predictions, fantasy and Fan Man of the Match", "Share cards for any result"],
    paid: ["Everything in Free", "No adverts anywhere on SKOR", "Gold SKOR+ supporter badge on My SKOR", "Helps fund grassroots match coverage"],
  },
  {
    key: "players", label: "Players", icon: UserRound, plan: "athlete_pro",
    pitch: "Your match record is free forever. Athlete Pro helps you stand out to clubs, academies and scouts.",
    free: ["Public player page with every match", "Claim your profile", "ID verification (gold verified badge)", "Player CV to print or save as PDF", "Player share cards"],
    paid: ["Everything in Free", "Purple PRO badge on your player page", "ID verification reviewed first", "No adverts anywhere on SKOR"],
  },
  {
    key: "clubs", label: "Clubs", icon: Shield, link: "/club-pricing", linkLabel: "See club plans",
    pitch: "Run your squad for free. Club Pro adds your newsroom, analysis, fan CRM and sponsor reports.",
    free: ["Squad management", "Enter competitions", "Transfers and registrations", "Public club page"],
    paid: ["Club Pro from ₦75,000 / month", "Club newsroom and growth tools", "Match analysis and advanced stats", "Fan CRM, newsletter and Telegram", "Sponsor reporting and premium club page"],
  },
  {
    key: "organisers", label: "Organisers", icon: Trophy, link: "/pricing", linkLabel: "See organiser plans", audience: "organizer",
    pitch: "Create competitions, run the live desk and publish results for free. Plans add official documents and scale.",
    free: ["Create competitions and single matches", "Fixtures, live match desk and results", "Tables, stats and public competition pages", "Team registration and lineups"],
    paid: ["Starter from ₦15,000 / month", "Official score sheets and player cards", "Accreditation and bulk printing (Pro)", "Official reports and player intelligence (Pro)", "Unlimited competitions and admins (Elite)"],
  },
  {
    key: "scouts", label: "Scouts", icon: Search, link: "/pricing", linkLabel: "See Pro and Elite",
    pitch: "Search every public player for free. Pro and Elite add the professional scouting tools.",
    free: ["Search public players", "Verified badges and match records", "Player CVs"],
    paid: ["Included in organiser Pro and Elite", "Advanced discovery filters", "Side-by-side player comparison", "Scouting reports and eligibility records"],
  },
];

export default function Plans() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const role = ROLES.find((r) => r.key === params.get("for")) || ROLES[0];
  const [cycle, setCycle] = useState("monthly");
  const [busy, setBusy] = useState("");
  usePageMeta({ title: "Free and Premium plans | SKOR Africa", description: "What is free on SKOR Africa for fans, players, clubs, organisers and scouts, and what each paid plan adds.", url: "https://skor.africa/plans" });

  const { data, isLoading } = useQuery({ queryKey: ["revenue-public-config", "all", user?.id], queryFn: () => revenueControl.config(true), staleTime: 60_000 });
  const plans = data?.plans || [];
  const mine = new Set((data?.subscriptions || []).map((s) => s.plan_code));
  const checkoutOpen = data?.settings?.revenue_system_enabled === "true" && data?.settings?.subscription_checkout_enabled === "true";

  // Back from Paystack: confirm the payment once, then refresh what this person has.
  useEffect(() => {
    const ref = params.get("reference") || params.get("trxref");
    if (!ref || !user) return;
    setBusy("verify");
    revenueControl.verify(ref).then((r) => {
      toast.success(r?.plan_code === "fan_plus" ? "Welcome to SKOR+." : r?.plan_code === "athlete_pro" ? "You are now Athlete Pro." : "Your plan is active.");
      qc.invalidateQueries({ queryKey: ["revenue-public-config"] });
      qc.invalidateQueries({ queryKey: ["my-plans"] });
      qc.invalidateQueries({ queryKey: ["revenue-entitlement"] });
    }).catch((e) => toast.error(e.message)).finally(() => {
      setBusy("");
      const next = new URLSearchParams(params); next.delete("reference"); next.delete("trxref");
      setParams(next, { replace: true });
    });
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  async function checkout(code) {
    if (!user) { window.location.href = `/login?next=${encodeURIComponent(`/plans?for=${role.key}`)}`; return; }
    setBusy(code);
    try {
      const r = await revenueControl.subscribe(code, cycle, `${window.location.origin}/plans?for=${role.key}`);
      window.location.href = r.authorization_url;
    } catch (e) { toast.error(e.message); setBusy(""); }
  }

  const plan = role.plan ? plans.find((p) => p.code === role.plan) : null;
  const organiserPlans = role.audience ? plans.filter((p) => (p.audience || "organizer") === role.audience) : [];

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_50%_0%,rgba(191,254,0,.10),transparent_30%)] bg-background px-4 pb-28 pt-10">
      <div className="mx-auto max-w-5xl">
        <header className="text-center">
          <p className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-4 py-1.5 text-[11px] font-black uppercase tracking-[.18em] text-primary"><Crown className="h-3.5 w-3.5" />Free and Premium</p>
          <h1 className="mt-5 font-heading text-5xl leading-none sm:text-7xl">SKOR is free to use.</h1>
          <p className="mx-auto mt-4 max-w-xl text-muted-foreground">Results, tables, player records and live scores are free for everyone, always. Paid plans add tools, presentation and no adverts.</p>
        </header>

        <nav className="mt-8 flex gap-2 overflow-x-auto pb-1 sm:justify-center" aria-label="Who are you">
          {ROLES.map((r) => { const Icon = r.icon; const on = r.key === role.key; return (
            <button key={r.key} type="button" onClick={() => setParams({ for: r.key }, { replace: true })} aria-pressed={on}
              className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-bold ${on ? "border-primary bg-primary text-black" : "border-border text-muted-foreground hover:text-foreground"}`}>
              <Icon className="h-4 w-4" />{r.label}
            </button>); })}
        </nav>

        <p className="mx-auto mt-6 max-w-2xl text-center text-sm text-muted-foreground">{role.pitch}</p>

        {(plan || organiserPlans.length > 0) && (
          <div className="mt-5 flex justify-center"><div className="inline-flex rounded-xl border border-border bg-card p-1">
            {["monthly", "annual"].map((c) => <button key={c} type="button" onClick={() => setCycle(c)} className={`min-h-9 rounded-lg px-4 text-sm font-bold capitalize ${cycle === c ? "bg-primary text-black" : "text-muted-foreground"}`}>{c}{c === "annual" ? " · 2 months free" : ""}</button>)}
          </div></div>
        )}

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <article className="rounded-3xl border border-border bg-card p-6">
            <p className="text-xs font-black uppercase tracking-[.18em] text-muted-foreground">Free</p>
            <p className="mt-2 text-4xl font-black">₦0</p>
            <p className="text-sm text-muted-foreground">for everyone, no card needed</p>
            <ul className="mt-6 space-y-3">{role.free.map((f) => <li key={f} className="flex gap-2 text-sm"><Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />{f}</li>)}</ul>
            {!user && <Link to="/login" className="mt-7 inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-border font-bold">Create a free account</Link>}
          </article>

          <article className="relative overflow-hidden rounded-3xl border border-primary/60 bg-card p-6 shadow-[0_0_60px_rgba(191,254,0,.08)]">
            <span className="absolute right-5 top-5 rounded-full bg-primary px-3 py-1 text-[10px] font-black uppercase tracking-wider text-black">Premium</span>
            <p className="text-xs font-black uppercase tracking-[.18em] text-primary">{plan?.name || (role.key === "clubs" ? "Club Pro" : role.key === "scouts" ? "Pro and Elite" : "Organiser plans")}</p>
            {isLoading && role.plan ? <Loader2 className="mt-4 h-6 w-6 animate-spin text-primary" /> : plan ? (
              <><p className="mt-2 text-4xl font-black">{money(cycle === "annual" ? plan.annual_price_minor : plan.monthly_price_minor)}</p><p className="text-sm text-muted-foreground">per {cycle === "annual" ? "year" : "month"}</p></>
            ) : organiserPlans.length ? (
              <><p className="mt-2 text-4xl font-black">from {money(Math.min(...organiserPlans.map((p) => cycle === "annual" ? p.annual_price_minor : p.monthly_price_minor)))}</p><p className="text-sm text-muted-foreground">per {cycle === "annual" ? "year" : "month"}</p></>
            ) : <p className="mt-2 text-sm text-muted-foreground">Paid tools for teams that need more.</p>}
            <ul className="mt-6 space-y-3">{role.paid.map((f, i) => <li key={f} className={`flex gap-2 text-sm ${i === 0 && role.plan ? "text-muted-foreground" : ""}`}>{i === 0 && role.plan ? <Minus className="mt-0.5 h-4 w-4 shrink-0" /> : <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />}{f}</li>)}</ul>
            {plan ? (
              mine.has(plan.code)
                ? <p className="mt-7 flex min-h-11 items-center justify-center rounded-xl border border-primary/40 text-sm font-black text-primary">Your current plan{(data?.subscriptions || []).find((s) => s.plan_code === plan.code)?.expires_at ? ` · renews by ${new Date(data.subscriptions.find((s) => s.plan_code === plan.code).expires_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : ""}</p>
                : <button type="button" disabled={!checkoutOpen || !!busy} onClick={() => checkout(plan.code)} className="mt-7 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary font-black text-black disabled:opacity-40">{busy === plan.code || busy === "verify" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{busy === "verify" ? "Confirming payment" : checkoutOpen ? `Get ${plan.name}` : "Checkout opens soon"}</button>
            ) : role.link ? <Link to={role.link} className="mt-7 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary font-black text-black">{role.linkLabel}</Link> : null}
            {plan && <p className="mt-3 text-center text-[11px] text-muted-foreground">Paid securely with Paystack. No automatic renewal: pay again when you want to continue.</p>}
          </article>
        </div>

        <section className="mt-10 rounded-3xl border border-border bg-card p-6 text-sm text-muted-foreground">
          <h2 className="font-black text-foreground">Our promise</h2>
          <p className="mt-2 leading-6">Match results, standings, the official record of every player and live scores will never sit behind a paywall. Competition sponsors' slots stay visible on all plans; SKOR+ and Athlete Pro remove SKOR's own advert slots.</p>
        </section>
      </div>
    </div>
  );
}
