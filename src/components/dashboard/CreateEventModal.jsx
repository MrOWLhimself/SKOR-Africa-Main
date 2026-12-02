import { normalizeCompetitionWhatsApp } from "@/lib/competitionContact";
/**
 * CreateEventModal — Single entry point for ALL event creation on Skôr Africa.
 *
 * Replaces and absorbs:
 *   - CreateEventModal.jsx (old thin shell)
 *   - CreateTournamentModal.jsx (separate file)
 *   - CreateCompetitionModal.jsx (separate file in competition/)
 *
 * Competition flow now includes Organisation step INLINE.
 * This is now the only organizer entry point for Competition, Tournament and Single Match creation.
 */

import React, { useEffect, useMemo, useState } from "react";
import { AfricaCountrySelect, AfricaRegionFields, CurrencySummary } from "@/components/africa/AfricaInputs";
import { getAfricaCountries, countryByCode, applyCountryConfig } from "@/lib/africaLocale";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { skor } from "@/api/skorClient";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ensureUnifiedMatchForSingleEvent } from "@/lib/singleMatchBridge";
import { useSportEngineCatalog, attachSportEngine } from "@/hooks/useSportEngineCatalog";
import {
  SPORT_ICONS, generateSlug, formatCurrency,
} from "@/lib/constants";
import {
  ArrowLeft, ArrowRight, Check, Trophy, Layers, Zap, AlertCircle, ChevronRight,
} from "lucide-react";

// ─── helpers ──────────────────────────────────────────────────────────────────

const slugify = (v = "") =>
  v.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

function rand() {
  return Math.random().toString(36).slice(2, 6);
}

function getDefaultStagesForFormat(format = "League") {
  const f = String(format || "").toLowerCase();
  if (f.includes("league") && f.includes("knockout")) {
    return [
      { name: "League Phase", slug: "league-phase", stage_type: "league", format: "League", order_index: 0, is_active: true, fixtures_generated: false, home_away: false },
      { name: "Knockout", slug: "knockout", stage_type: "knockout", format: "Knockout", order_index: 1, is_active: false, fixtures_generated: false, home_away: false },
      { name: "Final", slug: "final", stage_type: "final", format: "Knockout", order_index: 2, is_active: false, fixtures_generated: false, home_away: false },
    ];
  }
  if ((f.includes("group") || f.includes("round robin")) && f.includes("knockout")) {
    return [
      { name: "Group Stage", slug: "group-stage", stage_type: "group", format: "Round Robin", order_index: 0, groups_count: 2, teams_per_group: 4, qualifiers_per_group: 2, is_active: true, fixtures_generated: false, home_away: false },
      { name: "Quarter Final", slug: "quarter-final", stage_type: "knockout", format: "Knockout", order_index: 1, is_active: false, fixtures_generated: false, home_away: false },
      { name: "Semi Final", slug: "semi-final", stage_type: "knockout", format: "Knockout", order_index: 2, is_active: false, fixtures_generated: false, home_away: false },
      { name: "Final", slug: "final", stage_type: "final", format: "Knockout", order_index: 3, is_active: false, fixtures_generated: false, home_away: false },
    ];
  }
  if (f.includes("knockout")) {
    return [
      { name: "Round of 16", slug: "round-of-16", stage_type: "knockout", format: "Knockout", order_index: 0, is_active: true, fixtures_generated: false, home_away: false },
      { name: "Quarter Final", slug: "quarter-final", stage_type: "knockout", format: "Knockout", order_index: 1, is_active: false, fixtures_generated: false, home_away: false },
      { name: "Semi Final", slug: "semi-final", stage_type: "knockout", format: "Knockout", order_index: 2, is_active: false, fixtures_generated: false, home_away: false },
      { name: "Final", slug: "final", stage_type: "final", format: "Knockout", order_index: 3, is_active: false, fixtures_generated: false, home_away: false },
    ];
  }
  return [{ name: "League Phase", slug: "league-phase", stage_type: "league", format: "Round Robin", order_index: 0, is_active: true, fixtures_generated: false, home_away: false }];
}

const SPORT_FORMATS = {
  football: ["League", "Group + Knockout", "League + Knockout", "Knockout", "Round Robin", "Round Robin + Knockout"], futsal: ["League", "Group + Knockout", "League + Knockout", "Knockout", "Round Robin", "Round Robin + Knockout"],
  basketball: ["League", "Round Robin", "Conference + Playoffs", "Knockout"], volleyball: ["Pool + Knockout", "Round Robin", "Knockout"],
  handball: ["League", "Round Robin", "Group + Knockout", "Knockout"], athletics: ["Heats + Finals", "Timed Final", "Qualifying + Finals"],
  swimming: ["Heats + Finals", "Timed Final"], tennis: ["Single Elimination", "Round Robin + Knockout", "Team Tie"],
  badminton: ["Single Elimination", "Round Robin + Knockout", "Team Tie"], boxing: ["Weight-Class Bracket", "Round Robin"], wrestling: ["Weight-Class Bracket", "Pool + Knockout"],
};
function formatsForSport(sport) {
  if (!sport) return [];
  const raw = sport.supported_formats || sport.format_options || sport.competition_formats;
  if (Array.isArray(raw) && raw.length) return raw;
  if (typeof raw === "string") { try { const x = JSON.parse(raw); if (Array.isArray(x) && x.length) return x; } catch (error) { console.warn('[SKOR recovery] src/components/dashboard/CreateEventModal.jsx', error); } }
  const key = String(sport.slug || sport.name || "").toLowerCase();
  const match = Object.keys(SPORT_FORMATS).find(k => key.includes(k));
  const primary = sport.competition_format && !["generic", "standard"].includes(String(sport.competition_format).toLowerCase()) ? [sport.competition_format] : [];
  return [...new Set([...primary, ...(SPORT_FORMATS[match] || ["League", "Round Robin", "Knockout"])])];
}


function StepBar({ total, current }) {
  return (
    <div className="flex gap-2 pt-1">
      {Array.from({ length: total }).map((_, i) => (
        <div key={i} className={`h-1 flex-1 rounded-full ${i <= current ? "bg-primary" : "bg-muted"}`} />
      ))}
    </div>
  );
}

function ErrorBox({ msg }) {
  if (!msg) return null;
  return (
    <div className="flex items-start gap-3 p-3 mb-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-sm">
      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
      <p>{msg}</p>
    </div>
  );
}

function NavRow({ onBack, onNext, onFinish, backLabel = "Back", nextLabel = "Next", finishLabel, canNext, creating }) {
  return (
    <div className="flex items-center justify-between pt-3 border-t border-border mt-2">
      <Button variant="ghost" onClick={onBack} className="gap-1">
        <ArrowLeft className="w-4 h-4" /> {backLabel}
      </Button>
      {onFinish ? (
        <Button onClick={onFinish} disabled={creating || !canNext}
          className="bg-primary text-primary-foreground gap-1 min-w-[130px]">
          {creating
            ? <><div className="w-4 h-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />Creating...</>
            : <><Check className="w-4 h-4" />{finishLabel || "Create"}</>}
        </Button>
      ) : (
        <Button onClick={onNext} disabled={!canNext}
          className="bg-primary text-primary-foreground gap-1">
          Next <ArrowRight className="w-4 h-4" />
        </Button>
      )}
    </div>
  );
}

// ─── TYPE SELECTOR ────────────────────────────────────────────────────────────

const TYPES = [
  {
    id: "competition",
    icon: <Layers className="w-8 h-8" />,
    label: "Competition",
    badge: "RECOMMENDED",
    desc: "Recurring football ecosystem",
    detail: "Seasons · Hall of Fame · Rankings · Club history",
    examples: "Ijebu Premier League · TASUED SUG Cup · Campus League",
  },
  {
    id: "tournament",
    icon: <Trophy className="w-8 h-8" />,
    label: "Tournament",
    badge: "QUICK SETUP",
    desc: "One-time event, fast setup",
    detail: "Teams · Fixtures · Results — done in minutes",
    examples: "Easter Cup · Ramadan Tournament · Community 5-a-side",
  },
  {
    id: "single_match",
    icon: <Zap className="w-8 h-8" />,
    label: "Single Match",
    badge: "EVENT",
    desc: "One-off football event",
    detail: "Live score · Fan engagement · Lineups · Stats",
    examples: "Charity match · Celebrity game · Campus derby",
  },
];

function TypeSelector({ onSelect }) {
  return (
    <div className="space-y-3 py-2">
      <p className="text-sm text-muted-foreground">What do you want to create?</p>
      {TYPES.map(t => (
        <button key={t.id} onClick={() => onSelect(t.id)}
          className="w-full p-5 rounded-2xl border-2 border-border hover:border-primary hover:bg-primary/5 transition-all text-left group">
          <div className="flex items-start gap-4">
            <div className="text-primary mt-0.5 shrink-0 group-hover:scale-110 transition-transform">
              {t.icon}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className="font-heading text-xl">{t.label}</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border border-border bg-muted text-muted-foreground uppercase tracking-wider">
                  {t.badge}
                </span>
              </div>
              <p className="text-sm font-semibold">{t.desc}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{t.detail}</p>
              <p className="text-xs text-muted-foreground opacity-60 mt-1">e.g. {t.examples}</p>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0 mt-1 group-hover:text-primary transition-colors" />
          </div>
        </button>
      ))}
    </div>
  );
}

// ─── COMPETITION FLOW ─────────────────────────────────────────────────────────
// Steps: 0=Org, 1=Sport, 2=Identity, 3=Season, 4=Review
// Organisation is OPTIONAL — user can skip and create competition without one

const COMP_STEPS = ["Organisation", "Sport", "Competition", "First Season", "Review"];

const ORG_TYPES = [
  "Private Organizer", "Football Association", "School / University",
  "Sports Club", "Government Body", "NGO / Foundation", "Corporate", "Community Group",
];

function CompetitionFlow({ user, onSuccess, onBack }) {
  const [step, setStep] = useState(0);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);
  const [skipOrg, setSkipOrg] = useState(false);
  const [organizations, setOrganizations] = useState([]);
  const [selectedOrgId, setSelectedOrgId] = useState("");
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: sportCatalog = [] } = useSportEngineCatalog();
  const [countries, setCountries] = useState([]);
  React.useEffect(() => { getAfricaCountries().then(setCountries).catch(() => {}); }, []);

  const [orgForm, setOrgForm] = useState({
    name: "", organization_type: "Private Organizer", country: "", country_code: "", currency_code: "", timezone: "", locale: "", admin_region_1: "", admin_region_2: "",
    location_city: "", location_state: "",
  });
  const [compForm, setCompForm] = useState({
    sport: "", name: "", description: "",
    accent_color: "#BFFE00",
    founded_year: new Date().getFullYear(),
    is_public: true,
  });
  const [seasonForm, setSeasonForm] = useState({
    year: new Date().getFullYear(),
    name: `Season ${new Date().getFullYear()}`,
    tournament_type: "League",
    max_teams: 16, registration_fee: 0,
    skipSeason: false,
  });

  const setOrg = (k, v) => setOrgForm(p => ({ ...p, [k]: v }));
  const setComp = (k, v) => setCompForm(p => ({ ...p, [k]: v }));
  const setSeason = (k, v) => setSeasonForm(p => ({ ...p, [k]: v }));
  const selectedSport = sportCatalog.find(s => s.name === compForm.sport);
  const sportFormats = useMemo(() => formatsForSport(selectedSport), [selectedSport]);
  const selectExistingOrganization = (org, announce = false) => {
    setSelectedOrgId(org?.id || ""); setSkipOrg(false); if (!org) return;
    setOrgForm(p => ({ ...p, name: org.name || "", organization_type: org.type || org.organization_type || "Private Organizer", country: org.country || "", country_code: org.country_code || "", currency_code: org.currency_code || "", timezone: org.timezone || "", locale: org.locale || "", admin_region_1: org.admin_region_1 || org.state || "", admin_region_2: org.admin_region_2 || "", location_city: org.city || org.location_city || "", location_state: org.state || org.location_state || "" }));
    if (announce) toast.success(`${org.name} selected`);
  };
  useEffect(() => { if (!user?.id) return; skor.entities.Organization.filter({ created_by: user.id }, "-created_at", 100).then(rows => { const list = rows || []; setOrganizations(list); if (list[0]) selectExistingOrganization(list[0]); }).catch(() => {}); }, [user?.id]);

  const canNext = () => {
    if (step === 0) return skipOrg || !!orgForm.name.trim();
    if (step === 1) return !!compForm.sport;
    if (step === 2) return !!compForm.name.trim();
    if (step === 3) return seasonForm.skipSeason || !!seasonForm.name.trim();
    return true;
  };

  const handleCreate = async () => {
    // Guard: user must be authenticated
    if (!user?.email) {
      setError("You must be signed in to create a competition.");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const organizerWhatsApp = normalizeCompetitionWhatsApp(compForm.organizer_whatsapp);
      // 1. Create Organisation (if not skipped)
      let orgId = !skipOrg ? selectedOrgId || null : null;
      if (!orgId && !skipOrg && orgForm.name.trim()) {
        const org = await skor.entities.Organization.create({
          name: orgForm.name.trim(),
          type: orgForm.organization_type,
          city: orgForm.location_city || null,
          state: orgForm.location_state || null,
          country: orgForm.country || null,
          country_code: orgForm.country_code || null,
          currency_code: orgForm.currency_code || null,
          timezone: orgForm.timezone || null,
          locale: orgForm.locale || null,
          admin_region_1: orgForm.admin_region_1 || orgForm.location_state || null,
          admin_region_2: orgForm.admin_region_2 || null,
          slug: `${slugify(orgForm.name)}-${rand()}`,
        });
        if (!org?.id) throw new Error("Failed to create organisation — please try again.");
        orgId = org.id;
      }

      // 2. Create Competition
      const comp = await skor.entities.Competition.create({
        name: compForm.name.trim(),
        organizer_whatsapp: organizerWhatsApp,
        slug: `${slugify(compForm.name)}-${rand()}`,
        description: compForm.description || "",
        sport: compForm.sport,
        platform_sport_id: selectedSport?.id || null,
        accent_color: compForm.accent_color,
        founded_year: Number(compForm.founded_year) || new Date().getFullYear(),
        is_public: true,
        total_seasons: 0,
        organization_id: orgId,
        country_code: orgForm.country_code || null,
        currency_code: orgForm.currency_code || null,
        timezone: orgForm.timezone || null,
        locale: orgForm.locale || null,
        admin_region_1: orgForm.admin_region_1 || null,
        admin_region_2: orgForm.admin_region_2 || null,
        location_city: orgForm.location_city || null,
        location_state: orgForm.location_state || null,
        created_by: user.id,
      });
      if (!comp?.id) throw new Error("Failed to create competition — please try again.");
      if (selectedSport?.slug) {
        await attachSportEngine("competition", comp.id, selectedSport.slug);
      }

      // 3. Create Season + backing Tournament (unless skipped)
      let seasonId = null;
      if (!seasonForm.skipSeason) {
        // Sport-engine activation guard requires the tournament binding to exist
        // before an Open/Active status is written. Create Draft first, attach the
        // canonical engine, then activate.
        const tournament = await skor.entities.Tournament.create({
          name: `${compForm.name} — ${seasonForm.name}`,
          slug: `${slugify(compForm.name)}-${seasonForm.year}-${rand()}`,
          sport: compForm.sport,
          platform_sport_id: selectedSport?.id || null,
          tournament_type: seasonForm.tournament_type,
          status: "Draft",
          is_public: true,
          max_teams: Number(seasonForm.max_teams) || 16,
          registration_fee: Number(seasonForm.registration_fee) || 0,
          competition_id: comp.id,
          organization_id: orgId,
          country_code: orgForm.country_code || null,
          currency_code: orgForm.currency_code || null,
          timezone: orgForm.timezone || null,
          locale: orgForm.locale || null,
          admin_region_1: orgForm.admin_region_1 || null,
          admin_region_2: orgForm.admin_region_2 || null,
          location_city: orgForm.location_city || null,
          location_state: orgForm.location_state || null,
          created_by: user.id,
        });
        if (!tournament?.id) throw new Error("Failed to create tournament — please try again.");
        if (!selectedSport?.slug) throw new Error("A valid sport engine is required before tournament activation.");
        await attachSportEngine("tournament", tournament.id, selectedSport.slug);
        await skor.entities.Tournament.update(tournament.id, { status: "Open" });
        const season = await skor.entities.Season.create({
          competition_id: comp.id,
          tournament_id: tournament?.id || null,
          organization_id: orgId,
          year: Number(seasonForm.year),
          name: seasonForm.name,
          tournament_type: seasonForm.tournament_type,
          status: "Open",
          max_teams: Number(seasonForm.max_teams) || 16,
          registration_fee: Number(seasonForm.registration_fee) || 0,
          created_by: user.id,
        });
        seasonId = season?.id || null;

        if (seasonId && skor.entities.CompetitionStage?.create) {
          const defaultStages = getDefaultStagesForFormat(seasonForm.tournament_type);
          for (const stage of defaultStages) {
            await skor.entities.CompetitionStage.create({
              ...stage,
              competition_id: comp.id,
              season_id: seasonId,
              tournament_id: tournament?.id || null,
              organization_id: orgId,
              status: "Open",
              created_by: user.id,
            });
          }
        }

        await skor.entities.Competition.update(comp.id, {
          current_season_id: seasonId,
          total_seasons: 1,
        });
      }

      qc.invalidateQueries({ queryKey: ["my-tournaments"] });
      qc.invalidateQueries({ queryKey: ["my-competitions"] });
      qc.invalidateQueries({ queryKey: ["fb-comps"] });
      qc.invalidateQueries({ queryKey: ["cfb-competitions"] });
      toast.success(`${compForm.name} created successfully!`);
      onSuccess();
      // Navigate to competition dashboard
      navigate(`/organizer/competition?id=${comp.id}`);
    } catch (e) {
      console.error("CompetitionFlow create error:", e);
      setError(e?.message || "Something went wrong. Please try again.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <div className="flex items-center gap-2 mb-1">
          <button onClick={step === 0 ? onBack : () => setStep(s => s - 1)}
            className="text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="w-4 h-4" />
          </button>
          <DialogTitle className="font-heading text-2xl">
            New Competition — {COMP_STEPS[step]}
          </DialogTitle>
        </div>
        <StepBar total={COMP_STEPS.length} current={step} />
      </DialogHeader>

      <div className="py-4 space-y-4 max-h-[60vh] overflow-y-auto pr-1">
        <ErrorBox msg={error} />

        {/* Step 0: Organisation */}
        {step === 0 && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              An organisation is the permanent owner behind multiple competitions — a football association, school, or club.
              This is optional for individual organisers.
            </p>
            {organizations.length > 0 && <div className="rounded-xl border border-primary/25 bg-primary/5 p-4"><Label>Your organisation</Label><Select value={selectedOrgId || "new"} onValueChange={v => { if (v === "new") { setSelectedOrgId(""); setOrgForm(p => ({...p,name:""})); } else selectExistingOrganization(organizations.find(o => o.id === v), true); }}><SelectTrigger className="mt-2 bg-background"><SelectValue /></SelectTrigger><SelectContent>{organizations.map(o => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}<SelectItem value="new">+ Create a new organisation</SelectItem></SelectContent></Select><p className="mt-2 text-xs text-muted-foreground">Your most recent organisation is selected automatically.</p></div>}
            <label className="flex items-center gap-3 p-3 rounded-xl bg-secondary cursor-pointer">
              <input type="checkbox" checked={skipOrg} onChange={e => setSkipOrg(e.target.checked)}
                className="w-4 h-4 rounded" />
              <div>
                <p className="font-medium text-sm">Skip — I'm an individual organiser</p>
                <p className="text-xs text-muted-foreground">You can add an organisation later from Competition settings</p>
              </div>
            </label>
            {!skipOrg && !selectedOrgId && (
              <div className="space-y-3">
                <div>
                  <Label>Organisation Name *</Label>
                  <Input value={orgForm.name} onChange={e => setOrg("name", e.target.value)}
                    placeholder="e.g. Ijebu Football Association" className="bg-secondary" autoFocus />
                </div>
                <div>
                  <Label>Organisation Type</Label>
                  <Select value={orgForm.organization_type} onValueChange={v => setOrg("organization_type", v)}>
                    <SelectTrigger className="bg-secondary"><SelectValue /></SelectTrigger>
                    <SelectContent>{ORG_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <AfricaCountrySelect required value={orgForm.country_code} onChange={(code,c)=>setOrgForm(applyCountryConfig({...orgForm,country_code:code},c))} />
                <AfricaRegionFields country={countryByCode(countries,orgForm.country_code)} level1={orgForm.admin_region_1} level2={orgForm.admin_region_2} onLevel1={v=>setOrgForm(f=>({...f,admin_region_1:v,location_state:v}))} onLevel2={v=>setOrgForm(f=>({...f,admin_region_2:v}))} />
                <div><Label>City</Label><Input value={orgForm.location_city} onChange={e => setOrg("location_city", e.target.value)} placeholder="City" className="bg-secondary" /></div>
                <CurrencySummary country={countryByCode(countries,orgForm.country_code)} currencyCode={orgForm.currency_code} />
              </div>
            )}
          </div>
        )}

        {/* Step 1: Sport */}
        {step === 1 && (
          <div>
            <p className="text-sm text-muted-foreground mb-3">What sport does this competition cover?</p>
            <div className="grid grid-cols-3 gap-3">
              {sportCatalog.map(sport => (
                <button key={sport.slug} onClick={() => { setComp("sport", sport.name); setStep(2); }}
                  className={`p-4 rounded-xl border text-center transition-all ${compForm.sport === sport.name ? "border-primary bg-primary/10" : "border-border hover:border-primary/30"}`}>
                  <span className="text-2xl block mb-1">{SPORT_ICONS[sport.name] || "🏆"}</span>
                  <span className="text-xs font-medium block">{sport.name}</span>
                  <span className={`text-[9px] mt-1 inline-block ${sport.engine_status === "ready" ? "text-primary" : "text-muted-foreground"}`}>
                    {sport.engine_status === "ready" ? `Engine ${sport.engine_version || ""}` : sport.engine_status?.replaceAll("_", " ")}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Step 2: Competition Identity */}
        {step === 2 && (
          <div className="space-y-4">
            <div>
              <Label>Organiser WhatsApp number *</Label>
              <Input type="tel" required value={compForm.organizer_whatsapp || ""} onChange={e => setComp("organizer_whatsapp", e.target.value)} placeholder="+2348012345678" />
              <p className="text-xs text-muted-foreground">Include the country code. Used to contact you about this competition.</p>
              <Label>Competition Name *</Label>
              <Input value={compForm.name} onChange={e => setComp("name", e.target.value)}
                placeholder="e.g. Ijebu Premier League" className="bg-secondary" autoFocus />
              <p className="text-xs text-muted-foreground mt-1">
                This is the permanent brand name. Seasons will be yearly editions of this competition.
              </p>
            </div>
            <div>
              <Label>Description (optional)</Label>
              <Textarea value={compForm.description} onChange={e => setComp("description", e.target.value)}
                placeholder="Brief description..." className="bg-secondary h-20" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Founded Year</Label>
                <Input type="number" value={compForm.founded_year}
                  onChange={e => setComp("founded_year", parseInt(e.target.value) || new Date().getFullYear())}
                  className="bg-secondary" />
              </div>
              <div>
                <Label>Theme Colour</Label>
                <Input type="color" value={compForm.accent_color}
                  onChange={e => setComp("accent_color", e.target.value)}
                  className="bg-secondary h-9 p-1" />
              </div>
            </div>
          </div>
        )}

        {/* Step 3: First Season */}
        {step === 3 && (
          <div className="space-y-4">
            <label className="flex items-center gap-3 p-3 rounded-xl bg-secondary cursor-pointer">
              <input type="checkbox" checked={seasonForm.skipSeason} onChange={e => setSeason("skipSeason", e.target.checked)}
                className="w-4 h-4 rounded" />
              <div>
                <p className="font-medium text-sm">Skip — I'll create the first season later</p>
                <p className="text-xs text-muted-foreground">You can add seasons from the Competition Dashboard</p>
              </div>
            </label>
            {!seasonForm.skipSeason && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Year</Label>
                    <Input type="number" value={seasonForm.year}
                      onChange={e => { const y = parseInt(e.target.value) || new Date().getFullYear(); setSeason("year", y); setSeason("name", `Season ${y}`); }}
                      className="bg-secondary" />
                  </div>
                  <div>
                    <Label>Season Name</Label>
                    <Input value={seasonForm.name} onChange={e => setSeason("name", e.target.value)}
                      className="bg-secondary" />
                  </div>
                </div>
                <div>
                  <Label>{selectedSport?.name || "Sport"} engine format</Label>
                  <p className="mb-2 text-xs text-muted-foreground">Only formats supported by this sport are shown.</p>
                  <div className="grid grid-cols-2 gap-2 mt-1">
                    {sportFormats.map(f => (
                      <button key={f} onClick={() => setSeason("tournament_type", f)}
                        className={`p-3 rounded-xl border text-left text-sm transition-all ${seasonForm.tournament_type === f ? "border-primary bg-primary/10 font-semibold" : "border-border hover:border-primary/30"}`}>
                        {f}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Max Teams</Label>
                    <Input type="number" value={seasonForm.max_teams}
                      onChange={e => setSeason("max_teams", parseInt(e.target.value) || 16)} className="bg-secondary" />
                  </div>
                  <div>
                    <Label>Registration Fee ({orgForm.currency_code || "currency"})</Label>
                    <Input type="number" value={seasonForm.registration_fee}
                      onChange={e => setSeason("registration_fee", parseInt(e.target.value) || 0)} className="bg-secondary" />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Step 4: Review */}
        {step === 4 && (
          <div className="space-y-3 text-sm">
            <div className="p-4 rounded-xl bg-secondary/50 space-y-2">
              {!skipOrg && orgForm.name && (
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground shrink-0">Organisation</span>
                  <span className="font-medium text-right">{orgForm.name} ({orgForm.organization_type})</span>
                </div>
              )}
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground shrink-0">Sport</span>
                <span>{SPORT_ICONS[compForm.sport]} {compForm.sport}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground shrink-0">Competition</span>
                <span className="font-medium text-right">{compForm.name}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-muted-foreground shrink-0">Founded</span>
                <span>{compForm.founded_year}</span>
              </div>
              {!seasonForm.skipSeason && (
                <div className="flex justify-between gap-4">
                  <span className="text-muted-foreground shrink-0">First Season</span>
                  <span>{seasonForm.name} · {seasonForm.tournament_type} · {seasonForm.max_teams} teams</span>
                </div>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              After creating, you'll be taken to the Competition Dashboard where you can manage teams, fixtures, standings and Hall of Fame.
            </p>
          </div>
        )}
      </div>

      <NavRow
        onBack={step === 0 ? onBack : () => { setError(null); setStep(s => s - 1); }}
        backLabel={step === 0 ? "Back" : "Previous"}
        onNext={step < COMP_STEPS.length - 1 ? () => { setError(null); setStep(s => s + 1); } : undefined}
        onFinish={step === COMP_STEPS.length - 1 ? handleCreate : undefined}
        finishLabel="Create Competition"
        canNext={canNext()}
        creating={creating}
      />
    </>
  );
}

// ─── TOURNAMENT FLOW ──────────────────────────────────────────────────────────
// Steps: 0=Sport, 1=Format, 2=Details, 3=Review

const TOUR_STEPS = ["Sport", "Format", "Details", "Review"];
const FORMAT_DESC = {
  "League": "League table format.",
  "Group + Knockout": "Group stage followed by knockout rounds.",
  "League + Knockout": "League phase followed by knockout rounds.",
  "Knockout": "Single elimination.",
  "Round Robin": "Every team plays against every other team.",
  "Round Robin + Knockout": "Round robin phase followed by knockout rounds.",
};

function TournamentFlow({ user, onSuccess, onBack }) {
  const [step, setStep] = useState(0);
  const [countries, setCountries] = useState([]);
  React.useEffect(() => { getAfricaCountries().then(setCountries).catch(() => {}); }, []);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: sportCatalog = [] } = useSportEngineCatalog();
  const [form, setForm] = useState({
    sport: "", tournament_type: "", name: "", country: "", country_code: "", currency_code: "", timezone: "", locale: "", admin_region_1: "", admin_region_2: "",
    location_city: "", location_state: "",
    max_teams: 16, registration_fee: 0,
    start_date: "", end_date: "",
  });
  const update = (k, v) => setForm(p => ({ ...p, [k]: v }));
  const selectedSport = sportCatalog.find(s => s.name === form.sport);
  const sportFormats = useMemo(() => formatsForSport(selectedSport), [selectedSport]);
  const isAthletics = form.sport === "Athletics";

  const canNext = () => {
    if (step === 0) return !!form.sport;
    if (step === 1) return !!form.tournament_type;
    if (step === 2) return !!form.name.trim() && !!form.location_city && !!form.location_state;
    return true;
  };

  const handleCreate = async () => {
    if (!user?.email) { setError("You must be signed in."); return; }
    setCreating(true); setError(null);
    try {
      // Create in Draft so the backend activation guard does not run before
      // the tournament has its own sport-engine binding. The sequence is:
      // Draft -> attach engine -> Open.
      // `country` remains a UI label only; persist canonical country_code/location fields.
      const canonicalForm = Object.fromEntries(Object.entries(form).filter(([key]) => key !== "country"));
      const t = await skor.entities.Tournament.create({
        ...canonicalForm,
        platform_sport_id: selectedSport?.id || null,
        slug: `${generateSlug(form.name)}-${rand()}`,
        status: "Draft", is_public: true,
        organizer_name: user?.full_name || "",
        created_by: user.id,
        max_teams: Number(form.max_teams) || 16,
        registration_fee: Number(form.registration_fee) || 0,
      });
      if (!t?.id) throw new Error("Failed to create tournament — please try again.");
      if (!selectedSport?.slug) throw new Error("A valid sport engine is required before tournament activation.");
      await attachSportEngine("tournament", t.id, selectedSport.slug);
      await skor.entities.Tournament.update(t.id, { status: "Open" });
      qc.invalidateQueries({ queryKey: ["my-tournaments"] });
      toast.success(`${form.name} created!`);
      onSuccess();
      navigate(isAthletics ? `/athletics/manage?id=${t.id}` : form.sport === "Basketball" ? `/basketball/manage?id=${t.id}` : form.sport === "Football" || form.sport === "Futsal" || form.sport === "Handball" ? `/settings?id=${t.id}` : `/sport-engine/manage?id=${t.id}`);
    } catch (e) {
      setError(e?.message || "Something went wrong.");
    } finally { setCreating(false); }
  };

  return (
    <>
      <DialogHeader>
        <div className="flex items-center gap-2 mb-1">
          <button onClick={step === 0 ? onBack : () => setStep(s => s - 1)}
            className="text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="w-4 h-4" />
          </button>
          <DialogTitle className="font-heading text-2xl">
            New Tournament — {TOUR_STEPS[step]}
          </DialogTitle>
        </div>
        <StepBar total={TOUR_STEPS.length} current={step} />
      </DialogHeader>

      <div className="py-4 max-h-[60vh] overflow-y-auto pr-1">
        <ErrorBox msg={error} />

        {step === 0 && (
          <div className="grid grid-cols-3 gap-3">
            {sportCatalog.map(sport => (
              <button key={sport.slug} onClick={() => { update("sport", sport.name); setStep(1); }}
                className={`p-4 rounded-xl border text-center transition-all ${form.sport === sport.name ? "border-primary bg-primary/10" : "border-border hover:border-primary/30"}`}>
                <span className="text-2xl block mb-1">{SPORT_ICONS[sport.name] || "🏆"}</span>
                <span className="text-xs font-medium block">{sport.name}</span>
                <span className={`text-[9px] mt-1 inline-block ${sport.engine_status === "ready" ? "text-primary" : "text-muted-foreground"}`}>
                  {sport.engine_status === "ready" ? `Engine ${sport.engine_version || ""}` : sport.engine_status?.replaceAll("_", " ")}
                </span>
              </button>
            ))}
          </div>
        )}

        {step === 1 && (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">Formats supplied for the {selectedSport?.name} engine.</p>
              {sportFormats.map(fmt => (
                <button key={fmt} onClick={() => update("tournament_type", fmt)}
                  className={`w-full p-4 rounded-xl border text-left transition-all ${form.tournament_type === fmt ? "border-primary bg-primary/10" : "border-border hover:border-primary/30"}`}>
                  <p className="font-heading text-lg">{fmt}</p>
                  {FORMAT_DESC[fmt] && <p className="text-xs text-muted-foreground mt-0.5">{FORMAT_DESC[fmt]}</p>}
                </button>
              ))}
            </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div>
              <Label>Tournament Name *</Label>
              <Input value={form.name} onChange={e => update("name", e.target.value)}
                placeholder="e.g. Easter Cup 2026" className="bg-secondary" autoFocus />
            </div>
            <AfricaCountrySelect required value={form.country_code} onChange={(code,c)=>setForm(applyCountryConfig({...form,country_code:code},c))} />
            <AfricaRegionFields country={countryByCode(countries,form.country_code)} level1={form.admin_region_1} level2={form.admin_region_2} onLevel1={v=>setForm(f=>({...f,admin_region_1:v,location_state:v}))} onLevel2={v=>setForm(f=>({...f,admin_region_2:v}))} />
            <div><Label>City *</Label><Input value={form.location_city} onChange={e=>update("location_city",e.target.value)} placeholder="City" className="bg-secondary"/></div>
            <CurrencySummary country={countryByCode(countries,form.country_code)} currencyCode={form.currency_code} />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Max Teams</Label>
                <Input type="number" value={form.max_teams}
                  onChange={e => update("max_teams", parseInt(e.target.value) || 16)} className="bg-secondary" />
              </div>
              <div>
                <Label>Registration Fee ({form.currency_code || "currency"})</Label>
                <Input type="number" value={form.registration_fee}
                  onChange={e => update("registration_fee", parseInt(e.target.value) || 0)} className="bg-secondary" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Start Date</Label>
                <Input type="date" value={form.start_date} onChange={e => update("start_date", e.target.value)} className="bg-secondary" />
              </div>
              <div>
                <Label>End Date</Label>
                <Input type="date" value={form.end_date} onChange={e => update("end_date", e.target.value)} className="bg-secondary" />
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="p-4 rounded-xl bg-secondary/50 space-y-2 text-sm">
            {[
              ["Sport", `${SPORT_ICONS[form.sport]} ${form.sport}`],
              !isAthletics && ["Format", form.tournament_type],
              ["Name", form.name],
              ["Location", [form.location_city, form.admin_region_1, form.country].filter(Boolean).join(", ")],
              ["Max Teams", form.max_teams],
              ["Reg Fee", formatCurrency(form.registration_fee, form.currency_code, form.locale || "en")],
              form.start_date && ["Dates", `${form.start_date} → ${form.end_date || "TBD"}`],
            ].filter(Boolean).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4">
                <span className="text-muted-foreground shrink-0">{k}</span>
                <span className="font-medium text-right">{v}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <NavRow
        onBack={step === 0 ? onBack : () => { setError(null); setStep(s => s - 1); }}
        backLabel={step === 0 ? "Back" : "Previous"}
        onNext={step < TOUR_STEPS.length - 1 ? () => { setError(null); setStep(s => s + 1); } : undefined}
        onFinish={step === TOUR_STEPS.length - 1 ? handleCreate : undefined}
        finishLabel="Create Tournament"
        canNext={canNext()}
        creating={creating}
      />
    </>
  );
}

// ─── SINGLE MATCH FLOW ────────────────────────────────────────────────────────

const MATCH_STEPS = ["Match Type", "Teams & Time", "Publish"];
const MATCH_TYPES = [
  { id: "friendly", label: "Friendly", emoji: "⚽", desc: "Casual match" },
  { id: "rivalry_match", label: "Rivalry", emoji: "🔥", desc: "Historic rivals" },
  { id: "derby", label: "Derby", emoji: "⚡", desc: "Local derby" },
  { id: "charity_match", label: "Charity", emoji: "❤️", desc: "For a cause" },
  { id: "exhibition", label: "Exhibition", emoji: "🎪", desc: "Showcase game" },
  { id: "all_star_match", label: "All-Star", emoji: "⭐", desc: "Best players" },
  { id: "super_cup", label: "Super Cup", emoji: "🏆", desc: "Champions v Cup" },
  { id: "creator_match", label: "Creator", emoji: "🎬", desc: "Influencer game" },
  { id: "alumni_match", label: "Alumni", emoji: "🎓", desc: "Reunion game" },
  { id: "finals_only", label: "Final", emoji: "🥇", desc: "Single final" },
];

function SingleMatchFlow({ user, onSuccess, onBack }) {
  const [step, setStep] = useState(0);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);
  const navigate = useNavigate();
  const [form, setForm] = useState({
    event_type: "", sport: "Football",
    home_team_name: "", away_team_name: "",
    home_team_color: "#E53935", away_team_color: "#1565C0",
    event_name: "", venue_name: "", venue_city: "", country: "", country_code: "", currency_code: "", timezone: "", locale: "", admin_region_1: "", admin_region_2: "",
    kickoff_datetime: "", description: "",
    allow_fan_comments: true, predict_score_enabled: true,
    mvp_voting_enabled: true, is_public: true,
  });
  const update = (k, v) => setForm(p => ({ ...p, [k]: v }));

  const canNext = () => {
    if (step === 0) return !!form.event_type;
    if (step === 1) return !!form.home_team_name && !!form.away_team_name && !!form.kickoff_datetime;
    return true;
  };

  const handleCreate = async () => {
    if (!user?.email) { setError("You must be signed in."); return; }
    setCreating(true); setError(null);
    try {
      const name = form.event_name || `${form.home_team_name} vs ${form.away_team_name}`;
      const ev = await skor.entities.SingleMatchEvent.create({
        ...form, event_name: name,
        event_slug: `${slugify(name)}-${rand()}`,
        status: "upcoming", total_views: 0, follower_count: 0,
        source_type: "single_match",
        organizer_email: user.email,
        organizer_id: user.id || "",
        created_by: user.id,
      });
      if (!ev?.id) throw new Error("Failed to create match event — please try again.");
      await ensureUnifiedMatchForSingleEvent(ev, user);
      toast.success(`${name} published!`);
      onSuccess();
      navigate(`/match/manage?id=${ev.id}&created=1`);
    } catch (e) {
      setError(e?.message || "Something went wrong.");
    } finally { setCreating(false); }
  };

  return (
    <>
      <DialogHeader>
        <div className="flex items-center gap-2 mb-1">
          <button onClick={step === 0 ? onBack : () => setStep(s => s - 1)}
            className="text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="w-4 h-4" />
          </button>
          <DialogTitle className="font-heading text-2xl">
            Single Match — {MATCH_STEPS[step]}
          </DialogTitle>
        </div>
        <StepBar total={MATCH_STEPS.length} current={step} />
      </DialogHeader>

      <div className="py-4 max-h-[60vh] overflow-y-auto pr-1">
        <ErrorBox msg={error} />

        {step === 0 && (
          <div className="grid grid-cols-2 gap-2">
            {MATCH_TYPES.map(mt => (
              <button key={mt.id} onClick={() => { update("event_type", mt.id); setStep(1); }}
                className={`p-3 rounded-xl border text-left transition-all ${form.event_type === mt.id ? "border-primary bg-primary/10" : "border-border hover:border-primary/30"}`}>
                <span className="text-xl block mb-1">{mt.emoji}</span>
                <p className="text-sm font-bold">{mt.label}</p>
                <p className="text-xs text-muted-foreground">{mt.desc}</p>
              </button>
            ))}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Home Team *</Label>
                <Input value={form.home_team_name} onChange={e => update("home_team_name", e.target.value)}
                  placeholder="Team name" className="bg-secondary" autoFocus />
              </div>
              <div>
                <Label>Away Team *</Label>
                <Input value={form.away_team_name} onChange={e => update("away_team_name", e.target.value)}
                  placeholder="Team name" className="bg-secondary" />
              </div>
            </div>
            <div>
              <Label>Kickoff Date & Time *</Label>
              <Input type="datetime-local" value={form.kickoff_datetime}
                onChange={e => update("kickoff_datetime", e.target.value)} className="bg-secondary" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Venue</Label>
                <Input value={form.venue_name} onChange={e => update("venue_name", e.target.value)}
                  placeholder="Ground name" className="bg-secondary" />
              </div>
              <div>
                <Label>City</Label>
                <Input value={form.venue_city} onChange={e => update("venue_city", e.target.value)}
                  placeholder="City" className="bg-secondary" />
              </div>
            </div>
            <div>
              <Label>Event Name (optional)</Label>
              <Input value={form.event_name} onChange={e => update("event_name", e.target.value)}
                placeholder={`${form.home_team_name || "Home"} vs ${form.away_team_name || "Away"}`}
                className="bg-secondary" />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3 text-sm">
            <div className="p-4 rounded-xl bg-secondary/50 space-y-2">
              {[
                ["Type", MATCH_TYPES.find(t => t.id === form.event_type)?.label],
                ["Home", form.home_team_name],
                ["Away", form.away_team_name],
                ["Kickoff", form.kickoff_datetime ? new Date(form.kickoff_datetime).toLocaleString("en-NG") : "—"],
                form.venue_name && ["Venue", `${form.venue_name}${form.venue_city ? `, ${form.venue_city}` : ""}`],
              ].filter(Boolean).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4">
                  <span className="text-muted-foreground shrink-0">{k}</span>
                  <span className="font-medium text-right">{v}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <NavRow
        onBack={step === 0 ? onBack : () => { setError(null); setStep(s => s - 1); }}
        backLabel={step === 0 ? "Back" : "Previous"}
        onNext={step < MATCH_STEPS.length - 1 ? () => { setError(null); setStep(s => s + 1); } : undefined}
        onFinish={step === MATCH_STEPS.length - 1 ? handleCreate : undefined}
        finishLabel="Publish Match"
        canNext={canNext()}
        creating={creating}
      />
    </>
  );
}

// ─── ROOT ─────────────────────────────────────────────────────────────────────

export default function CreateEventModal({ open, onClose, user }) {
  const [view, setView] = useState("select");

  const reset = () => setView("select");
  const handleClose = () => { reset(); onClose(); };
  const handleSuccess = () => { reset(); onClose(); };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-lg bg-card border-border max-h-[92vh] overflow-y-auto">

        {view === "select" && (
          <>
            <DialogHeader>
              <DialogTitle className="font-heading text-2xl">Create Event</DialogTitle>
              <p className="text-sm text-muted-foreground">Choose what you want to set up on Skôr Africa.</p>
            </DialogHeader>
            <TypeSelector onSelect={setView} />
          </>
        )}

        {view === "competition" && (
          <CompetitionFlow user={user} onSuccess={handleSuccess} onBack={reset} />
        )}

        {view === "tournament" && (
          <TournamentFlow user={user} onSuccess={handleSuccess} onBack={reset} />
        )}

        {view === "single_match" && (
          <SingleMatchFlow user={user} onSuccess={handleSuccess} onBack={reset} />
        )}

      </DialogContent>
    </Dialog>
  );
}
