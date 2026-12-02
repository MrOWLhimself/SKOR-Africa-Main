import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  BarChart3,
  Building2,
  FileText,
  History,
  LayoutDashboard,
  Loader2,
  Newspaper,
  ShieldCheck,
  Trophy,
  Upload,
  Users,
} from "lucide-react";
import {
  bulkCreateInstitutionUnits,
  institutionCommand,
  institutionContext,
  institutionPhase3Command,
  uploadInstitutionLogo,
  institutionOfficeRoster,
  assignInstitutionOfficeByEmail,
  endInstitutionOfficeAppointment,
} from "@/lib/institutionV1";

const sections = [
  ["overview", "Overview", LayoutDashboard],
  ["structure", "Structure", Building2],
  ["sessions", "Academic sessions", FileText],
  ["offices", "Sports offices", ShieldCheck],
  ["sports", "Sports", Trophy],
  ["athletes", "Athletes", Users],
  ["teams", "Teams", ShieldCheck],
  ["competitions", "Competitions", Trophy],
  ["fixtures", "Fixtures and results", Trophy],
  ["history", "History and records", History],
  ["commercial", "Sponsorship", Trophy],
  ["social", "Social media", Users],
  ["reports", "Annual reports", FileText],
  ["reconciliation", "Identity reconciliation", Users],
  ["newsroom", "Newsroom", Newspaper],
  ["followers", "Followers", Users],
  ["analytics", "Analytics", BarChart3],
  ["audit", "Audit", FileText],
  ["settings", "Settings", ShieldCheck],
];
const modulePermission = {
  structure: ["unit.manage", "unit.read"],
  sessions: ["session.manage"],
  offices: ["office.manage", "appointment.manage", "appointment.read"],
  sports: ["sport.manage", "competition.manage"],
  athletes: [
    "athlete.read",
    "athlete.manage",
    "eligibility.read",
    "eligibility.manage",
  ],
  intelligence: ["intelligence.read", "intelligence.manage"],
  awards: ["awards.manage", "awards.nominate", "awards.result.manage"],
  selection: ["selection.read", "selection.manage"],
  teams: ["team.manage"],
  competitions: ["competition.manage", "competition.scope.manage"],
  fixtures: ["competition.manage", "competition.scope.manage"],
  history: ["history.read", "history.manage", "record.verify"],
  commercial: ["competition.manage", "analytics.read", "institution.manage"],
  social: ["news.manage", "institution.manage"],
  reports: ["history.read", "analytics.read", "institution.manage"],
  reconciliation: ["identity.reconcile"],
  newsroom: ["news.manage"],
  followers: ["analytics.read", "news.manage"],
  analytics: ["analytics.read", "audit.read"],
  audit: ["audit.read"],
  settings: ["institution.manage"],
};

export default function InstitutionCommand() {
  const { institutionSlug } = useParams();
  const [state, setState] = useState({ loading: true });
  const [tab, setTab] = useState("overview");
  const [importOpen, setImportOpen] = useState(false);
  const load = async () => {
    try {
      const ctx = await institutionContext(institutionSlug);
      const [data, phase3] = await Promise.all([
        institutionCommand(ctx.institution.id),
        institutionPhase3Command(ctx.institution.id).catch(() => ({})),
      ]);
      setState({ loading: false, ctx, phase3, ...data });
    } catch (e) {
      setState({ loading: false, error: e.message });
    }
  };
  useEffect(() => {
    load();
  }, [institutionSlug]);
  const allowed = useMemo(
    () =>
      new Set((state.capabilities || []).flatMap((x) => x.permissions || [])),
    [state.capabilities],
  );
  if (state.loading)
    return (
      <main className="grid min-h-screen place-items-center bg-[#09100C]">
        <Loader2 className="animate-spin text-[#BFFE00]" />
      </main>
    );
  if (state.error)
    return (
      <main className="min-h-screen bg-[#09100C] p-8 text-red-200">
        {state.error}
      </main>
    );
  const name = state.ctx.institution.sport_organizations.name;
  const readiness = state.readiness?.percentage || 0;
  const hasAny = (needs = []) =>
    allowed.has("*") || needs.some((p) => allowed.has(p));
  const visible = sections.filter(
    ([key]) => key === "overview" || hasAny(modulePermission[key]),
  );
  return (
    <main className="min-h-screen bg-[#09100C] text-white">
      <header className="border-b border-white/10">
        <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6">
          <p className="text-xs font-black tracking-[.18em] text-[#BFFE00]">
            INSTITUTION CONSOLE
          </p>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-3xl font-black sm:text-4xl">{name}</h1>
              <p className="mt-2 text-sm text-white/45">
                {state.ctx.session?.name || "No current academic session"}
              </p>
            </div>
            <Link
              to={`/institutions/${institutionSlug}`}
              className="rounded-full border border-white/15 px-4 py-2 text-sm font-bold"
            >
              View public page
            </Link>
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[220px_1fr]">
        <nav className="flex gap-2 overflow-x-auto lg:block lg:space-y-1">
          {visible.map(([key, label, Icon]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold lg:w-full ${tab === key ? "bg-[#BFFE00] text-[#09100C]" : "text-white/55 hover:bg-white/5 hover:text-white"}`}
            >
              <Icon size={16} />
              {label}
            </button>
          ))}
        </nav>
        <section className="min-w-0">
          {tab === "overview" && (
            <Overview state={state} readiness={readiness} />
          )}{" "}
          {tab === "structure" && (
            <Structure
              state={state}
              canManage={hasAny(["unit.manage"])}
              importOpen={importOpen}
              setImportOpen={setImportOpen}
              reload={load}
            />
          )}{" "}
          {tab === "sessions" && (
            <ListPanel
              title="Academic sessions"
              rows={
                state.ctx.session
                  ? [
                      [
                        state.ctx.session.name,
                        state.ctx.session.session_code,
                        "current",
                      ],
                    ]
                  : []
              }
            />
          )}{" "}
          {tab === "offices" && (
            <OfficeManager
              state={state}
              canManage={hasAny(["appointment.manage"])}
              reload={load}
            />
          )}{" "}
          {tab === "sports" && (
            <ListPanel
              title="Institution sports"
              rows={state.sports.map((x) => [
                x.platform_sports?.name,
                x.platform_sports?.category,
                x.status,
              ])}
            />
          )}{" "}
          {tab === "athletes" && (
            <ListPanel
              title="Athlete registry"
              rows={state.registrations.map((x) => [
                x.full_name,
                `${x.academic_level} · ${x.identity_resolution_status}`,
                x.claim_status,
              ])}
            />
          )}{" "}
          {tab === "teams" && (
            <ListPanel
              title="Institution teams"
              rows={state.teams.map((x) => [
                x.teams?.name,
                `${x.institution_units?.name || "Institution"} · ${x.platform_sports?.name || "Sport pending"}`,
                x.team_type || x.relationship_type,
              ])}
            />
          )}{" "}
          {tab === "competitions" && (
            <ListPanel
              title="Scoped competitions"
              action={
                <Link
                  className="rounded-full bg-[#BFFE00] px-4 py-2 text-xs font-black text-[#09100C]"
                  to={`/create/competition?institution=${institutionSlug}`}
                >
                  Create through SKOR Competition
                </Link>
              }
              rows={state.scopes.map((x) => [
                x.competitions?.name || x.tournaments?.name,
                x.representation_type.replaceAll("_", " "),
                x.competitions?.status || "linked",
              ])}
            />
          )}{" "}
          {tab === "fixtures" && (
            <Empty
              title="Fixtures and results"
              text="Institution competitions continue in the existing Competition Control Room and Match Centre."
            />
          )}{" "}
          {tab === "history" && <HistoryPanel data={state.phase3} />} {" "}
          {tab === "commercial" && <EcosystemPanel title="Institution sponsorship" text="Create sponsor inventory, manage bookings, record delivery and produce sponsor reports using SKOR’s existing commercial engine." links={[["Open Sponsor Command Centre","/sponsor-command"],["Public records",`/${institutionSlug}/records`]]} />} {" "}
          {tab === "social" && <EcosystemPanel title="Media and social" text="Institution stories stay inside the canonical SKOR Newsroom. Connected social publishing uses the existing social account and OAuth infrastructure where the provider integration is available." links={[["Open Newsroom","/newsroom"],["View institution news",`/${institutionSlug}/news`]]} />} {" "}
          {tab === "reports" && <EcosystemPanel title="Academic-session reporting" text="Generate the current institution sports report from competitions, teams, leadership, verified records and newsroom history. Previous sessions remain in the archive rather than being overwritten." links={[["Open annual sports report",`/${institutionSlug}/annual-report`],["Open sports archive",`/${institutionSlug}/history`]]} />}{" "}
          {tab === "reconciliation" && (
            <ListPanel
              title="Canonical identity reconciliation"
              rows={(state.phase3?.reconciliation || []).map((x) => [
                `${x.source_system} · ${x.source_entity_type}`,
                x.source_entity_id,
                x.resolution_status,
              ])}
            />
          )}{" "}
          {tab === "newsroom" && (
            <Empty
              title="Institution newsroom"
              text="Publish through the existing SKOR Newsroom, then assign the Institution or Unit owner."
            />
          )}{" "}
          {tab === "followers" && (
            <Metric
              label="Institution followers"
              value={state.analytics[0]?.follower_count || 0}
            />
          )}{" "}
          {tab === "analytics" && (
            <ListPanel
              title="Audience analytics"
              rows={state.analytics.map((x) => [
                x.metric_date,
                `${x.page_views} views · ${x.unique_visitors} visitors`,
                `${x.follower_count} followers`,
              ])}
            />
          )}{" "}
          {tab === "audit" && (
            <Empty
              title="Institution audit"
              text="Audit records are available only to appointments with audit.read permission."
            />
          )}{" "}
          {tab === "settings" && (
            <InstitutionSettings state={state} canManage={hasAny(["institution.manage"])} reload={load} />
          )}
        </section>
      </div>
    </main>
  );
}

function OfficeManager({ state, canManage, reload }) {
  const institutionId = state.ctx.institution.id;
  const [roster, setRoster] = useState([]);
  const [officeId, setOfficeId] = useState(state.offices?.[0]?.id || "");
  const [email, setEmail] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const loadRoster = async () => {
    try { setRoster(await institutionOfficeRoster(institutionId)); }
    catch (e) { setNotice(e.message || "Could not load office roster."); }
  };
  useEffect(() => { loadRoster(); }, [institutionId]);
  const active = roster.filter((x) => x.status === "active");
  const assign = async (e) => {
    e.preventDefault();
    if (!officeId || !email.trim()) return;
    setBusy(true); setNotice("");
    try {
      await assignInstitutionOfficeByEmail({
        institutionId, officeId, email: email.trim(),
        academicSessionId: state.ctx.session?.id || null, isPrimary: true, isPublic,
      });
      setEmail("");
      setNotice("Sports director assigned. Their access is limited to this office scope.");
      await Promise.all([loadRoster(), reload()]);
    } catch (e) { setNotice(e.message || "Appointment could not be created."); }
    finally { setBusy(false); }
  };
  const end = async (id) => {
    if (!window.confirm("End this sports director appointment?")) return;
    setBusy(true); setNotice("");
    try { await endInstitutionOfficeAppointment(institutionId, id, "Ended from Institution Console"); await Promise.all([loadRoster(), reload()]); }
    catch (e) { setNotice(e.message || "Appointment could not be ended."); }
    finally { setBusy(false); }
  };
  return <div className="space-y-5">
    <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[.035]">
      <div className="border-b border-white/10 px-5 py-4"><b>Sports leadership</b><p className="mt-1 text-xs text-white/40">University, SUG, College and Department directors use the same SKOR account, with access restricted to the office they hold.</p></div>
      <div className="divide-y divide-white/10">
        {active.length ? active.map((x) => <div key={x.appointment_id} className="flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-1"><div className="font-bold">{x.office_title}</div><div className="mt-1 text-xs text-white/40">{x.unit_name || "TASFUED"} · {x.email || x.user_id}</div></div>
          {x.is_public && <span className="rounded-full bg-[#BFFE00]/10 px-2.5 py-1 text-[10px] font-black uppercase text-[#BFFE00]">Public</span>}
          {canManage && <button disabled={busy} onClick={() => end(x.appointment_id)} className="rounded-full border border-red-400/25 px-3 py-1.5 text-xs font-bold text-red-200">End appointment</button>}
        </div>) : <div className="p-5 text-sm text-white/35">No directors have been assigned yet.</div>}
      </div>
    </section>
    {canManage && <form onSubmit={assign} className="rounded-2xl border border-white/10 bg-white/[.035] p-5">
      <h2 className="text-xl font-black">Assign sports director</h2>
      <p className="mt-2 text-sm text-white/45">The person must already have a SKOR account. Assigning a new primary director automatically closes the previous primary appointment for that office.</p>
      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        <label className="text-xs font-bold text-white/55">Office<select value={officeId} onChange={(e)=>setOfficeId(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-[#101713] p-3 text-sm text-white">{state.offices.map((o)=><option key={o.id} value={o.id}>{o.title} · {o.institution_units?.name || "TASFUED"}</option>)}</select></label>
        <label className="text-xs font-bold text-white/55">Director's SKOR email<input type="email" required value={email} onChange={(e)=>setEmail(e.target.value)} placeholder="name@example.com" className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white"/></label>
      </div>
      <label className="mt-4 flex items-center gap-2 text-sm text-white/55"><input type="checkbox" checked={isPublic} onChange={(e)=>setIsPublic(e.target.checked)}/> Show this appointment on the public Institution page</label>
      <button disabled={busy} className="mt-5 rounded-full bg-[#BFFE00] px-5 py-2.5 text-sm font-black text-[#09100C] disabled:opacity-50">{busy ? "Assigning..." : "Assign director"}</button>
      {notice && <p className="mt-3 text-xs text-white/60">{notice}</p>}
    </form>}
  </div>;
}

function HistoryPanel({ data = {} }) {
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Record events" value={data.records?.length || 0} />
        <Metric
          label="External representations"
          value={data.external_representations?.length || 0}
        />
        <Metric
          label="Recognition rules"
          value={data.recognition?.length || 0}
        />
        <Metric
          label="Reconciliation cases"
          value={data.reconciliation?.length || 0}
        />
      </div>
      <ListPanel
        title="Historical coverage"
        rows={(data.coverage || []).map((x) => [
          x.dataset_key,
          x.public_wording,
          x.completeness,
        ])}
      />
      <ListPanel
        title="Current and former records"
        rows={(data.records || []).map((x) => [
          x.event_key,
          `${x.performance_value} ${x.performance_unit} · ${x.scope_type}`,
          x.status,
        ])}
      />
    </div>
  );
}
function Overview({ state, readiness }) {
  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-white/10 bg-white/[.035] p-5">
        <div className="flex items-center justify-between">
          <b>Setup readiness</b>
          <strong className="text-2xl text-[#BFFE00]">{readiness}%</strong>
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full bg-[#BFFE00]"
            style={{ width: `${readiness}%` }}
          />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Units" value={state.ctx.units.length} />
        <Metric label="Athletes" value={state.registrations.length} />
        <Metric label="Teams" value={state.teams.length} />
        <Metric label="Competitions" value={state.scopes.length} />
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <ListPanel
          title="Active offices"
          rows={state.offices
            .filter((x) => x.status === "active")
            .map((x) => [
              x.title,
              x.institution_units?.name || "Institution",
              x.scope_type,
            ])}
        />
        <ListPanel
          title="Active sports"
          rows={state.sports.map((x) => [
            x.platform_sports?.name,
            x.platform_sports?.category,
            x.status,
          ])}
        />
      </div>
    </div>
  );
}
function Structure({ state, canManage, importOpen, setImportOpen, reload }) {
  return (
    <div className="space-y-4">
      <ListPanel
        title="Institution structure"
        action={
          canManage ? (
            <button
              onClick={() => setImportOpen(!importOpen)}
              className="rounded-full bg-[#BFFE00] px-4 py-2 text-xs font-black text-[#09100C]"
            >
              <Upload className="mr-1 inline" size={14} />
              Bulk import
            </button>
          ) : null
        }
        rows={state.ctx.units.map((x) => [
          x.name,
          x.unit_type,
          x.short_name || "",
        ])}
      />
      {importOpen && (
        <BulkImport institutionId={state.ctx.institution.id} onDone={reload} />
      )}
    </div>
  );
}
function BulkImport({ institutionId, onDone }) {
  const [text, setText] = useState(
    "unit_type,name,short_name,slug,parent_name\ncollege,College of Example,COE,college-of-example,\ndepartment,Example Department,ED,example-department,College of Example",
  );
  const [result, setResult] = useState();
  const submit = async () => {
    const lines = text.trim().split(/\r?\n/);
    const keys = lines
      .shift()
      .split(",")
      .map((x) => x.trim());
    const rows = lines.map((line) =>
      Object.fromEntries(line.split(",").map((x, i) => [keys[i], x.trim()])),
    );
    try {
      const r = await bulkCreateInstitutionUnits(institutionId, rows);
      setResult(r);
      onDone();
    } catch (e) {
      setResult({ error: e.message });
    }
  };
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[.035] p-5">
      <p className="text-sm text-white/55">
        Paste CSV with unit_type, name, short_name, slug and parent_name.
        Departments can name an existing College or Faculty as parent. Use unit_type college, faculty, department or sug.
      </p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="mt-4 min-h-44 w-full rounded-xl border border-white/10 bg-black/20 p-3 font-mono text-xs"
      />
      <button
        onClick={submit}
        className="mt-3 rounded-full bg-[#BFFE00] px-5 py-2.5 text-sm font-black text-[#09100C]"
      >
        Validate and import
      </button>
      {result && (
        <pre className="mt-3 overflow-auto text-xs text-white/60">
          {JSON.stringify(result, null, 2)}
        </pre>
      )}
    </div>
  );
}
function Metric({ label, value }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[.035] p-5">
      <div className="text-3xl font-black">{value}</div>
      <div className="mt-1 text-xs text-white/35">{label}</div>
    </div>
  );
}
function ListPanel({ title, rows = [], action }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[.035]">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
        <b>{title}</b>
        {action}
      </div>
      <div className="divide-y divide-white/10">
        {rows.length ? (
          rows.map((r, i) => (
            <div key={i} className="flex items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold">{r[0]}</div>
                <div className="mt-1 text-xs text-white/40">{r[1]}</div>
              </div>
              <span className="rounded-full bg-[#BFFE00]/10 px-2.5 py-1 text-[10px] font-black uppercase text-[#BFFE00]">
                {r[2]}
              </span>
            </div>
          ))
        ) : (
          <div className="p-5 text-sm text-white/35">No records yet.</div>
        )}
      </div>
    </section>
  );
}
function Empty({ title, text }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[.035] p-7">
      <h2 className="text-xl font-black">{title}</h2>
      <p className="mt-2 text-sm text-white/50">{text}</p>
    </div>
  );
}

function InstitutionSettings({ state, canManage, reload }) {
  const org=state.ctx.institution.sport_organizations;
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const upload=async(e)=>{
    const file=e.target.files?.[0];
    if(!file||!canManage)return;
    setBusy(true); setNotice("");
    try { await uploadInstitutionLogo(state.ctx.institution.id,file); setNotice("School logo updated."); await reload(); }
    catch(err){ setNotice(err.message||"Logo upload failed."); }
    finally { setBusy(false); e.target.value=""; }
  };
  return <div className="space-y-5">
    <section className="rounded-2xl border border-white/10 bg-white/[.035] p-5">
      <h2 className="text-xl font-black">Institution identity</h2>
      <p className="mt-2 text-sm text-white/45">The school logo is the canonical institution logo used on the public institution page and institution-linked sports surfaces.</p>
      <div className="mt-5 flex flex-wrap items-center gap-5">
        <div className="grid h-24 w-24 place-items-center overflow-hidden rounded-2xl border border-white/10 bg-white p-2">
          {org?.logo_url?<img src={org.logo_url} alt={`${org.name} logo`} className="max-h-full max-w-full object-contain"/>:<Building2 className="text-black/25" size={34}/>} 
        </div>
        <div>
          <p className="font-black">{org?.name}</p>
          <p className="mt-1 text-xs text-white/40">PNG, JPG, WEBP or SVG. Maximum 5MB.</p>
          {canManage?<label className={`mt-4 inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#BFFE00] px-4 py-2.5 text-xs font-black text-[#09100C] ${busy?'opacity-60':''}`}><Upload size={14}/>{busy?'Uploading...':'Upload school logo'}<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={upload} disabled={busy} className="hidden"/></label>:<p className="mt-3 text-xs text-white/35">You need institution.manage permission to change the logo.</p>}
          {notice&&<p className="mt-3 text-xs text-white/60">{notice}</p>}
        </div>
      </div>
    </section>
  </div>;
}

function EcosystemPanel({title,text,links=[]}){return <div className="rounded-2xl border border-white/10 bg-white/[.035] p-6"><h2 className="text-2xl font-black">{title}</h2><p className="mt-3 max-w-3xl text-sm leading-6 text-white/50">{text}</p><div className="mt-6 flex flex-wrap gap-3">{links.map(([label,to])=><Link key={to} to={to} className="rounded-full bg-[#BFFE00] px-4 py-2 text-xs font-black text-[#09100C]">{label}</Link>)}</div></div>}
