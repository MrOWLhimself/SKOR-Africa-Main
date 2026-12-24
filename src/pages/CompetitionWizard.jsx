import { normalizeCompetitionWhatsApp, COMPETITION_WHATSAPP_ERROR } from "@/lib/competitionContact";
import { isValidMobile } from "@/lib/phone";
import React, { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, CircleDot, GitBranch, Layers3, ListOrdered, ShieldCheck, Trophy } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/AuthContext";
import FootballFormatPicker from "@/components/competition/FootballFormatPicker";
import { mergeFormat, formatLabel, saveCompetitionFormat } from "@/lib/footballFormats";

const formatOptions = [
  { key: "league", name: "League", desc: "One table. Teams play through a league schedule.", icon: ListOrdered },
  { key: "round_robin", name: "Round robin", desc: "Every participant meets the others once or more.", icon: CircleDot },
  { key: "knockout", name: "Knockout", desc: "Lose and exit. SKOR builds the elimination stage.", icon: GitBranch },
  { key: "group_knockout", name: "Groups + knockout", desc: "Group tables first, then qualified teams enter knockout rounds.", icon: Layers3 },
  { key: "league_knockout", name: "League + knockout", desc: "League phase first, then a championship knockout.", icon: Trophy },
  { key: "league_playoff", name: "League + playoff", desc: "League standings feed a final playoff stage.", icon: ShieldCheck },
];

// One-tap templates: format plus the match rules organisers most often get wrong (match length, points, cards).
const TEMPLATES = [
  { key: "university", icon: "🎓", name: "University games", desc: "Faculty / department groups, then knockout. 2 × 30 min.",
    form: { format: "group_knockout", groupCount: "4", qualifyPerGroup: "2", legs: "1", thirdPlace: true },
    rules: { players: 11, half_minutes: 30, periods: 2, win: 3, draw: 1, loss: 0, yellow_ban_after: 2, reset_yellows_before_ko: true, ko_draw: "penalties" } },
  { key: "interhostel", fmt: "8s", icon: "🏠", name: "Inter-hostel 8-a-side", desc: "7 players + keeper. Groups, then knockout. 2 × 25 min.",
    form: { format: "group_knockout", groupCount: "2", qualifyPerGroup: "2", legs: "1", thirdPlace: false },
    rules: { players: 8, half_minutes: 25, periods: 2, win: 3, draw: 1, loss: 0, yellow_ban_after: 2, reset_yellows_before_ko: true, ko_draw: "penalties" } },
  { key: "fiveaside", fmt: "5s", icon: "⚡", name: "5-a-side tournament", desc: "4 players + keeper. Short games. 2 × 15 min.",
    form: { format: "group_knockout", groupCount: "2", qualifyPerGroup: "2", legs: "1", thirdPlace: false },
    rules: { players: 5, half_minutes: 15, periods: 2, win: 3, draw: 1, loss: 0, yellow_ban_after: 2, reset_yellows_before_ko: true, ko_draw: "penalties" } },
  { key: "community", icon: "🏘️", name: "Community league", desc: "Everyone plays everyone. 2 × 45 min.",
    form: { format: "league", legs: "1", thirdPlace: false },
    rules: { players: 11, half_minutes: 45, periods: 2, win: 3, draw: 1, loss: 0, yellow_ban_after: 5, reset_yellows_before_ko: false, ko_draw: "penalties" } },
  { key: "cup", icon: "🏆", name: "Knockout cup", desc: "One-off ties, penalties if level. 2 × 45 min.",
    form: { format: "knockout", thirdPlace: false },
    rules: { players: 11, half_minutes: 45, periods: 2, win: 3, draw: 1, loss: 0, yellow_ban_after: 2, reset_yellows_before_ko: false, ko_draw: "penalties" } },
  { key: "schools", icon: "🏫", name: "Schools tournament", desc: "Short matches, groups then knockout. 2 × 20 min.",
    form: { format: "group_knockout", groupCount: "2", qualifyPerGroup: "2", legs: "1", thirdPlace: true },
    rules: { players: 11, half_minutes: 20, periods: 2, win: 3, draw: 1, loss: 0, yellow_ban_after: 2, reset_yellows_before_ko: true, ko_draw: "penalties" } },
];
const DEFAULT_RULES = { players: 11, half_minutes: 45, periods: 2, win: 3, draw: 1, loss: 0, yellow_ban_after: 2, reset_yellows_before_ko: false, ko_draw: "penalties" };

const Field = ({ label, children }) => <label className="block text-xs font-bold">{label}{children}</label>;

export default function CompetitionWizard() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();
  const institutionSlug = searchParams.get("institution") || "";
  const { user } = useAuth();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({
    name: "", sport: "", rule: "", format: "league", max: "", start: "", end: "", city: "", state: "",
    description: "", organizer: "", ownerOfficeId: "", ownerUnitId: "", representation: "department",
    groupCount: "2", qualifyPerGroup: "2", legs: "1", playoffTeams: "4", thirdPlace: false,
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [template, setTemplate] = useState("");
  const [matchRules, setMatchRules] = useState(DEFAULT_RULES);
  const [fmt, setFmt] = useState({ code: "11s", overrides: {} });
  // Choosing a football format fills in the match rules (players, timing).
  const chooseFormat = (next) => {
    setFmt(next);
    const r = mergeFormat(next.code, next.overrides);
    setMatchRules((m) => ({ ...m, players: r.players_on_field, ...(next.code !== fmt.code && r.period_minutes ? { half_minutes: r.period_minutes, periods: r.periods || 2 } : {}) }));
  };
  const pickTemplate = (t) => {
    setTemplate(t.key); setForm((f) => ({ ...f, ...t.form }));
    const code = t.fmt || (Number(t.rules.players) === 11 ? "11s" : fmt.code);
    setFmt({ code, overrides: {} });
    setMatchRules({ ...t.rules, players: mergeFormat(code, {}).players_on_field });
  };

  const { data: institution } = useQuery({
    queryKey: ["competition-institution-context", institutionSlug], enabled: !!institutionSlug,
    queryFn: async () => {
      const { data: profile, error } = await supabase.from("institution_profiles").select("id,slug,public_slug,sport_organizations(name)").or(`slug.eq.${institutionSlug},public_slug.eq.${institutionSlug}`).eq("status", "active").single();
      if (error) throw error;
      const [{ data: session }, { data: offices }, { data: units }, capabilities] = await Promise.all([
        supabase.from("academic_sessions").select("id,name,session_code").eq("institution_id", profile.id).eq("is_current", true).maybeSingle(),
        supabase.from("institution_offices").select("id,title,unit_id,scope_type").eq("institution_id", profile.id).eq("status", "active"),
        supabase.from("institution_units").select("id,name,unit_type").eq("institution_id", profile.id).eq("status", "active").order("name"),
        supabase.rpc("institution_user_capabilities", { p_institution_id: profile.id }),
      ]);
      const allowed = new Set((capabilities.data || []).filter((c) => c.permissions?.some((p) => ["competition.manage", "competition.scope.manage", "*"].includes(p))).map((c) => c.office_id));
      return { profile, session, units: units || [], offices: (offices || []).filter((o) => allowed.has(o.id)) };
    },
  });
  const { data: sports = [] } = useQuery({ queryKey: ["wizard-sports"], queryFn: async () => { const { data, error } = await supabase.rpc("get_sport_engine_catalog"); if (error) throw error; return data || []; } });
  const selected = useMemo(() => sports.find((s) => s.id === form.sport), [sports, form.sport]);
  const isFootball = ["football", "soccer"].includes(String(selected?.name || selected?.slug || "").trim().toLowerCase());
  const fmtRules = mergeFormat(fmt.code, fmt.overrides);
  const { data: rules = [] } = useQuery({
    queryKey: ["wizard-rules", form.sport], enabled: !!form.sport,
    queryFn: async () => { const { data, error } = await supabase.from("sport_rule_profiles").select("*").eq("platform_sport_id", form.sport).eq("status", "active").order("profile_type"); if (error) throw error; return data || []; },
  });

  const needsGroups = form.format === "group_knockout";
  const needsPlayoff = ["league_knockout", "league_playoff"].includes(form.format);
  const whatsappOk = isValidMobile(form.organizer_whatsapp);
  const step1Missing = [!form.name && "competition name", !form.sport && "sport", !whatsappOk && "a valid organiser WhatsApp number"].filter(Boolean);
  const canContinue = step === 1 ? step1Missing.length === 0 : step === 2 ? !!form.format : true;
  const [msgIsError, setMsgIsError] = useState(false);

  const create = async () => {
    setBusy(true); setMsg(""); setMsgIsError(false);
    try {
      const organizerWhatsApp = normalizeCompetitionWhatsApp(form.organizer_whatsapp);
      if (!user) throw new Error("Sign in first");
      if (!form.name || !form.sport) throw new Error("Competition name and sport are required");
      if (form.start && form.end && form.end < form.start) throw new Error("End date must be on or after the start date");
      if (institutionSlug && (!institution?.session?.id || !form.ownerOfficeId)) throw new Error("Choose an authorised Institution office before creating this competition");
      const defaultRule = rules.find((r) => r.slug === "platform-default") || rules[0];
      const { data: s, error } = await supabase.from("competition_wizard_sessions").insert({
        user_id: user.id, name: form.name, platform_sport_id: form.sport, rule_profile_id: form.rule || defaultRule?.id || null,
        competition_format: form.format || defaultRule?.competition_format || "league", participant_mode: defaultRule?.participant_mode || "team",
        max_participants: form.max ? Number(form.max) : null, start_date: form.start || null, end_date: form.end || null,
        location_city: form.city || null, location_state: form.state || null,
        configuration: {
          description: form.description, organizer_whatsapp: organizerWhatsApp, organizer_name: form.organizer, institution_id: institution?.profile?.id || null,
          academic_session_id: institution?.session?.id || null, owner_office_id: form.ownerOfficeId || null, owner_unit_id: form.ownerUnitId || null,
          representation_type: form.representation, group_count: Number(form.groupCount || 2), qualify_per_group: Number(form.qualifyPerGroup || 2),
          legs: Number(form.legs || 1), playoff_teams: Number(form.playoffTeams || 4), third_place_match: !!form.thirdPlace,
        },
      }).select("id").single();
      if (error) throw error;
      const { data, error: fin } = await supabase.rpc(institutionSlug ? "finalize_institution_competition_wizard" : "finalize_competition_wizard", { p_session_id: s.id });
      if (fin) throw fin;
      if (!data?.competition_id || !data?.tournament_id || !data?.season_id) throw new Error("Competition setup did not return a complete competition, season and tournament link");
      // Persist the organizer's simple setup as the canonical automation recipe.
      // Fixture generation and stage progression read this instead of asking the organizer twice.
      const automationRecipe = {
        format: form.format,
        group_count: Number(form.groupCount || 2),
        qualify_per_group: Number(form.qualifyPerGroup || 2),
        legs: Number(form.legs || 1),
        playoff_teams: Number(form.playoffTeams || 4),
        third_place_match: !!form.thirdPlace,
        auto_progression: true,
        preserve_stage_history: true,
        source: "competition_wizard_v74_6_10",
      };
      const { error: recipeError } = await supabase.from("tournaments").update({ qualification_rules: { ...automationRecipe, template: template || null } }).eq("id", data.tournament_id);
      if (recipeError) throw recipeError;
      // Match rules from the wizard (match length, points, cards). Falls back to a direct update of the tournament.
      const { error: rulesError } = await supabase.rpc("skor_apply_competition_template", { p_tournament: data.tournament_id, p_rules: matchRules });
      if (rulesError) {
        await supabase.from("tournaments").update({ players_on_field: Number(matchRules.players) === 11 ? null : Number(matchRules.players), period_duration_minutes: Number(matchRules.half_minutes), regulation_periods: Number(matchRules.periods), victory_points: Number(matchRules.win), draw_points: Number(matchRules.draw), defeat_points: Number(matchRules.loss) }).eq("id", data.tournament_id);
      }
      if (isFootball) {
        try {
          await saveCompetitionFormat(data.tournament_id, fmt.code, fmt.overrides);
          if (fmtRules.halftime_minutes != null) await supabase.from("tournaments").update({ halftime_interval_minutes: Number(fmtRules.halftime_minutes) }).eq("id", data.tournament_id);
        } catch (e) { console.warn("[SKOR] could not save football format", e); }
      }
      qc.invalidateQueries();
      setMsg("Competition created. Opening your workspace…");
      setTimeout(() => nav(`/organizer/competition?id=${data.competition_id}&welcome=1`), 500);
    } catch (e) {
      const text = e.message || String(e);
      setMsg(text); setMsgIsError(true);
      // Details live on step 1: take the organiser back to the field that needs fixing.
      if (text === COMPETITION_WHATSAPP_ERROR || /name and sport|end date/i.test(text)) setStep(1);
    } finally { setBusy(false); }
  };

  const steps = ["Details", "Format", "Setup"];
  return <div className="min-h-screen bg-background">
    <header className="border-b border-border"><div className="max-w-5xl mx-auto p-5 sm:p-7">
      <button onClick={() => nav("/dashboard")} className="text-sm text-muted-foreground flex gap-2 items-center"><ArrowLeft size={15}/> Dashboard</button>
      <p className="text-primary text-[11px] font-black tracking-[.18em] mt-5">CREATE COMPETITION</p>
      <h1 className="text-3xl sm:text-4xl font-black">Set it up once. SKOR handles the structure.</h1>
      <p className="text-sm text-muted-foreground mt-2">Three short steps. Advanced engine settings stay in the background unless you need them later.</p>
      <div className="mt-6 grid grid-cols-3 gap-2">{steps.map((name, i) => { const n=i+1, active=n===step, done=n<step; return <div key={name} className={`rounded-xl border p-3 ${active?"border-primary bg-primary/[.06]":"border-border"}`}><div className="flex items-center gap-2"><span className={`grid h-6 w-6 place-items-center rounded-full text-xs font-black ${done||active?"bg-primary text-primary-foreground":"bg-muted text-muted-foreground"}`}>{done?<Check size={14}/>:n}</span><span className="text-sm font-black">{name}</span></div></div>})}</div>
    </div></header>

    <main className="max-w-5xl mx-auto p-5 sm:p-7">
      <section className="rounded-2xl border border-border bg-card p-5 sm:p-7">
        {step===1 && <div className="space-y-5">
          <div><h2 className="text-2xl font-black">Competition details</h2><p className="text-sm text-muted-foreground">Give SKOR the identity and basic calendar. You can change these later.</p></div>
          {institutionSlug && <div className="rounded-xl border border-primary/20 bg-primary/[.04] p-4 space-y-3"><div><p className="text-[10px] font-black uppercase tracking-widest text-primary">Institution competition</p><p className="font-black">{institution?.profile?.sport_organizations?.name || institutionSlug.toUpperCase()}</p><p className="text-xs text-muted-foreground">{institution?.session?.name || "No current academic session"}</p></div><select className="w-full rounded-xl border border-border bg-background p-3" value={form.ownerOfficeId} onChange={(e)=>{const office=institution?.offices?.find((x)=>x.id===e.target.value);setForm({...form,ownerOfficeId:e.target.value,ownerUnitId:office?.unit_id||""})}}><option value="">Select authorised owner office</option>{institution?.offices?.map((o)=><option key={o.id} value={o.id}>{o.title}</option>)}</select></div>}
          <div className="grid sm:grid-cols-2 gap-4"><Field label="Competition name"><input className="mt-1 w-full rounded-xl border border-border bg-background p-3" value={form.name} onChange={(e)=>setForm({...form,name:e.target.value})} placeholder="e.g. Ijebu Premier League"/></Field><Field label="Sport"><select className="mt-1 w-full rounded-xl border border-border bg-background p-3" value={form.sport} onChange={(e)=>setForm({...form,sport:e.target.value,rule:""})}><option value="">Select sport</option>{sports.filter((s)=>s.is_competition_sport!==false).map((s)=><option key={s.id} value={s.id}>{s.name}</option>)}</select></Field></div>
          {isFootball && <div className="rounded-2xl border border-border p-4"><p className="font-black">Football format</p><p className="mb-3 text-xs text-muted-foreground">Sets players on the pitch, squad size, substitutions and match length. Choose Customise to change any rule.</p><FootballFormatPicker value={fmt} onChange={chooseFormat}/></div>}
          <div className="grid sm:grid-cols-2 gap-4"><Field label="Start date"><input type="date" className="mt-1 w-full rounded-xl border border-border bg-background p-3" value={form.start} onChange={(e)=>setForm({...form,start:e.target.value})}/></Field><Field label="End date"><input type="date" className="mt-1 w-full rounded-xl border border-border bg-background p-3" value={form.end} onChange={(e)=>setForm({...form,end:e.target.value})}/></Field></div>
          <div className="grid sm:grid-cols-3 gap-4"><Field label="City"><input className="mt-1 w-full rounded-xl border border-border bg-background p-3" value={form.city} onChange={(e)=>setForm({...form,city:e.target.value})}/></Field><Field label="State / region"><input className="mt-1 w-full rounded-xl border border-border bg-background p-3" value={form.state} onChange={(e)=>setForm({...form,state:e.target.value})}/></Field><Field label="Maximum teams / participants"><input type="number" min="2" className="mt-1 w-full rounded-xl border border-border bg-background p-3" value={form.max} onChange={(e)=>setForm({...form,max:e.target.value})} placeholder="Optional"/></Field></div>
          <Field label="Organiser WhatsApp number *"><input type="tel" required className="mt-1 w-full rounded-xl border border-border bg-background p-3" value={form.organizer_whatsapp || ""} onChange={e=>setForm({...form,organizer_whatsapp:e.target.value})} placeholder="0803 123 4567"/>{form.organizer_whatsapp && !whatsappOk ? <span role="alert" className="text-xs font-bold text-red-400">{COMPETITION_WHATSAPP_ERROR}</span> : <span className="text-xs text-muted-foreground">So we can contact you about this competition. Local numbers like 0803 123 4567 are fine.</span>}</Field>
          <Field label="Organizer"><input className="mt-1 w-full rounded-xl border border-border bg-background p-3" value={form.organizer} onChange={(e)=>setForm({...form,organizer:e.target.value})} placeholder="Organizer or governing body"/></Field>
          <Field label="Description"><textarea className="mt-1 w-full min-h-24 rounded-xl border border-border bg-background p-3" value={form.description} onChange={(e)=>setForm({...form,description:e.target.value})}/></Field>
        </div>}

        {step===2 && <div className="space-y-5"><div><h2 className="text-2xl font-black">How will the competition run?</h2><p className="text-sm text-muted-foreground">Start from a template, or choose the closest structure below. SKOR creates the stages behind it.</p></div>
          <div><p className="mb-2 text-xs font-black uppercase tracking-widest text-primary">Quick templates</p><div className="grid gap-2 sm:grid-cols-2">{TEMPLATES.map((t)=><button type="button" key={t.key} onClick={()=>pickTemplate(t)} className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition ${template===t.key?"border-primary bg-primary/[.08]":"border-border hover:border-primary/40"}`}><span className="text-2xl">{t.icon}</span><span className="min-w-0"><span className="block font-black">{t.name}{template===t.key&&<span className="ml-2 rounded-full bg-primary px-2 py-0.5 text-[10px] text-primary-foreground">PICKED</span>}</span><span className="block text-xs text-muted-foreground">{t.desc}</span></span></button>)}</div></div>
          <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Or choose a format</p><div className="grid md:grid-cols-2 gap-3">{formatOptions.map((x)=>{const Icon=x.icon,active=form.format===x.key;return <button type="button" key={x.key} onClick={()=>setForm({...form,format:x.key})} className={`text-left rounded-2xl border p-5 transition ${active?"border-primary bg-primary/[.07]":"border-border hover:border-primary/40"}`}><div className="flex items-start gap-3"><div className={`rounded-xl p-2 ${active?"bg-primary text-primary-foreground":"bg-muted"}`}><Icon size={20}/></div><div className="flex-1"><div className="flex justify-between gap-3"><h3 className="font-black">{x.name}</h3>{active&&<Check size={18} className="text-primary"/>}</div><p className="mt-1 text-sm text-muted-foreground">{x.desc}</p></div></div></button>})}</div><details className="rounded-xl border border-border p-4"><summary className="cursor-pointer text-sm font-bold">Advanced rule profile</summary><div className="mt-3"><select className="w-full rounded-xl border border-border bg-background p-3" value={form.rule} onChange={(e)=>setForm({...form,rule:e.target.value})}><option value="">Use SKOR sport default</option>{rules.map((r)=><option key={r.id} value={r.id}>{r.name} · {r.version}</option>)}</select></div></details></div>}

        {step===3 && <div className="space-y-5"><div><h2 className="text-2xl font-black">Final setup</h2><p className="text-sm text-muted-foreground">Only the decisions needed for {formatOptions.find((x)=>x.key===form.format)?.name || "this format"} are shown.</p></div>
          <div className="rounded-2xl border border-primary/20 bg-primary/[.04] p-5"><p className="text-xs font-black text-primary uppercase tracking-widest">SKOR will create</p><div className="mt-3 flex flex-wrap gap-2">{form.format==="group_knockout"&&<><span className="rounded-full bg-background border border-border px-3 py-2 text-sm">Group stage</span><ChevronRight size={18} className="mt-2"/><span className="rounded-full bg-background border border-border px-3 py-2 text-sm">Knockout stage</span></>}{form.format==="league_knockout"&&<><span className="rounded-full bg-background border border-border px-3 py-2 text-sm">League phase</span><ChevronRight size={18} className="mt-2"/><span className="rounded-full bg-background border border-border px-3 py-2 text-sm">Knockout stage</span></>}{form.format==="league_playoff"&&<><span className="rounded-full bg-background border border-border px-3 py-2 text-sm">League phase</span><ChevronRight size={18} className="mt-2"/><span className="rounded-full bg-background border border-border px-3 py-2 text-sm">Playoff</span></>}{["league","round_robin","knockout"].includes(form.format)&&<span className="rounded-full bg-background border border-border px-3 py-2 text-sm">{formatOptions.find((x)=>x.key===form.format)?.name}</span>}</div></div>
          {needsGroups&&<div className="grid sm:grid-cols-2 gap-4"><Field label="Number of groups"><input type="number" min="2" className="mt-1 w-full rounded-xl border border-border bg-background p-3" value={form.groupCount} onChange={(e)=>setForm({...form,groupCount:e.target.value})}/></Field><Field label="Teams qualifying from each group"><input type="number" min="1" className="mt-1 w-full rounded-xl border border-border bg-background p-3" value={form.qualifyPerGroup} onChange={(e)=>setForm({...form,qualifyPerGroup:e.target.value})}/></Field></div>}
          {needsPlayoff&&<Field label={form.format==="league_playoff"?"Teams entering playoff":"Teams entering knockout"}><input type="number" min="2" className="mt-1 w-full rounded-xl border border-border bg-background p-3" value={form.playoffTeams} onChange={(e)=>setForm({...form,playoffTeams:e.target.value})}/></Field>}
          {["round_robin","group_knockout","league","league_knockout","league_playoff"].includes(form.format)&&<Field label="Meetings between opponents"><select className="mt-1 w-full rounded-xl border border-border bg-background p-3" value={form.legs} onChange={(e)=>setForm({...form,legs:e.target.value})}><option value="1">Once</option><option value="2">Home and away</option></select></Field>}
          {["knockout","group_knockout","league_knockout","league_playoff"].includes(form.format)&&<label className="flex items-center gap-3 rounded-xl border border-border p-4"><input type="checkbox" checked={form.thirdPlace} onChange={(e)=>setForm({...form,thirdPlace:e.target.checked})}/><div><p className="font-bold text-sm">Third-place match</p><p className="text-xs text-muted-foreground">Add a bronze / third-place fixture after the semifinals.</p></div></label>}
          <div className="rounded-2xl border border-border p-4">
            <p className="font-black">Match rules</p><p className="text-xs text-muted-foreground">Used for the match clock, full time, the table and suspensions. You can change them later in Tournament Settings.</p>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {isFootball ? <div className="rounded-xl bg-muted/30 p-3 text-xs"><p className="text-muted-foreground">Format</p><p className="mt-1 font-black">{formatLabel(fmtRules)}</p><button type="button" onClick={()=>setStep(1)} className="mt-1 text-primary underline">Change</button></div> : <Field label="Players on the pitch"><select className="mt-1 w-full rounded-xl border border-border bg-background p-3" value={matchRules.players} onChange={(e)=>setMatchRules({...matchRules,players:Number(e.target.value)})}><option value={11}>11-a-side</option><option value={10}>10-a-side (9 + keeper)</option><option value={9}>9-a-side (8 + keeper)</option><option value={8}>8-a-side (7 + keeper)</option><option value={7}>7-a-side (6 + keeper)</option><option value={6}>6-a-side (5 + keeper)</option><option value={5}>5-a-side (4 + keeper)</option></select></Field>}
              <Field label="Minutes per half"><input type="number" min="5" max="60" className="mt-1 w-full rounded-xl border border-border bg-background p-3" value={matchRules.half_minutes} onChange={(e)=>setMatchRules({...matchRules,half_minutes:e.target.value})}/></Field>
              <div className="rounded-xl bg-muted/30 p-3 text-xs"><p className="text-muted-foreground">Full time at</p><p className="mt-1 text-lg font-black">{Number(matchRules.half_minutes||0)*Number(matchRules.periods||2)}'</p></div>
              <Field label="Ban after yellow cards"><input type="number" min="1" max="10" className="mt-1 w-full rounded-xl border border-border bg-background p-3" value={matchRules.yellow_ban_after} onChange={(e)=>setMatchRules({...matchRules,yellow_ban_after:e.target.value})}/></Field>
              <Field label="Points for a win"><input type="number" min="0" className="mt-1 w-full rounded-xl border border-border bg-background p-3" value={matchRules.win} onChange={(e)=>setMatchRules({...matchRules,win:e.target.value})}/></Field>
              <Field label="Points for a draw"><input type="number" min="0" className="mt-1 w-full rounded-xl border border-border bg-background p-3" value={matchRules.draw} onChange={(e)=>setMatchRules({...matchRules,draw:e.target.value})}/></Field>
              <Field label="Points for a loss"><input type="number" min="0" className="mt-1 w-full rounded-xl border border-border bg-background p-3" value={matchRules.loss} onChange={(e)=>setMatchRules({...matchRules,loss:e.target.value})}/></Field>
            </div>
            {["knockout","group_knockout","league_knockout","league_playoff"].includes(form.format)&&<label className="mt-3 flex items-center gap-3 rounded-xl border border-border p-3"><input type="checkbox" checked={!!matchRules.reset_yellows_before_ko} onChange={(e)=>setMatchRules({...matchRules,reset_yellows_before_ko:e.target.checked})}/><span><span className="block text-sm font-bold">Reset yellow cards before the knockout stage</span><span className="block text-xs text-muted-foreground">Group-stage yellows don't carry into the knockouts. Red-card bans still apply. Knockout draws go to penalties.</span></span></label>}
          </div>
          <div className="rounded-xl border border-border bg-muted/20 p-4 text-sm"><p className="font-black">After creation</p><p className="text-muted-foreground mt-1">You will land in the Competition Workspace to add teams, generate fixtures and open Match Centre. SKOR keeps previous stages visible as the competition progresses.</p></div>
        </div>}

        {msg&&<p role={msgIsError?"alert":"status"} className={`mt-5 rounded-xl border p-3 text-sm ${msgIsError?"border-red-500/40 bg-red-500/10 font-bold text-red-300":"border-border bg-muted/20 text-muted-foreground"}`}>{msg}</p>}
        {step===1&&step1Missing.length>0&&<p className="mt-5 text-xs text-muted-foreground">To continue, add {step1Missing.join(", ")}.</p>}
        <div className="mt-7 flex items-center justify-between gap-3"><button disabled={step===1||busy} onClick={()=>setStep((s)=>Math.max(1,s-1))} className="rounded-xl border border-border px-4 py-3 font-bold disabled:opacity-30 flex items-center gap-2"><ChevronLeft size={17}/> Back</button>{step<3?<button disabled={!canContinue} onClick={()=>setStep((s)=>Math.min(3,s+1))} className="rounded-xl bg-primary text-primary-foreground px-5 py-3 font-black disabled:opacity-40 flex items-center gap-2">Continue <ChevronRight size={17}/></button>:<button disabled={busy} onClick={create} className="rounded-xl bg-primary text-primary-foreground px-5 py-3 font-black flex items-center gap-2">{busy?"Creating…":"Create competition"}<ChevronRight size={17}/></button>}</div>
      </section>
      <div className="mt-4 text-xs text-muted-foreground flex items-center gap-2"><Trophy size={14} className="text-primary"/>{selected ? `${selected.name} · ${selected.engine_family || selected.engine_key || "SKOR engine"}` : "Your sport engine is attached automatically."}</div>
    </main>
  </div>;
}
