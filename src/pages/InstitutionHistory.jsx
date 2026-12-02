import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CalendarDays,
  History,
  Loader2,
  Medal,
  ShieldCheck,
  Swords,
  Trophy,
  Users,
} from "lucide-react";
import GlobalSEO from "@/components/seo/GlobalSEO";
import {
  publicInstitutionH2H,
  publicInstitutionHistory,
  publicInstitutionLeaderboards,
  publicInstitutionRecords,
  resolvePublicInstitutionSlug,
} from "@/lib/institutionV1";

const tabs = [
  ["overview", "History", History],
  ["records", "Records", Trophy],
  ["leaders", "Leaderboards", Users],
  ["h2h", "Head-to-head", Swords],
  ["honours", "Honours", Medal],
];

export default function InstitutionHistory() {
  const params = useParams(),
    location = useLocation(),
    institutionSlug =
      params.institutionSlug || location.pathname.split("/").filter(Boolean)[0];
  const [state, setState] = useState({ loading: true });
  const [tab, setTab] = useState("overview");
  const [recordScope, setRecordScope] = useState("");
  useEffect(() => {
    (async () => {
      try {
        const [routing, history, records, h2h, leaders] = await Promise.all([
          resolvePublicInstitutionSlug(institutionSlug),
          publicInstitutionHistory(institutionSlug),
          publicInstitutionRecords(institutionSlug),
          publicInstitutionH2H(institutionSlug),
          publicInstitutionLeaderboards(institutionSlug),
        ]);
        setState({ loading: false, routing, history, records, h2h, leaders });
      } catch (e) {
        setState({ loading: false, error: e.message });
      }
    })();
  }, [institutionSlug]);
  const filteredRecords = useMemo(
    () =>
      recordScope
        ? state.records?.records?.filter((x) => x.scope_type === recordScope)
        : state.records?.records || [],
    [state.records, recordScope],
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
  const institution =
    state.history.institution || state.records.institution || {};
  const base = `/${state.routing?.public_slug || institutionSlug}`;
  return (
    <main className="min-h-screen bg-[#09100C] text-white">
      <GlobalSEO
        title={`${institution.name || "Institution"} sports history | SKOR Africa`}
        description={`Verified records, honours, head-to-head results and representation history for ${institution.name || "this Institution"} on SKOR Africa.`}
      />
      <header className="border-b border-white/10 bg-[radial-gradient(circle_at_top_right,rgba(191,254,0,.13),transparent_38%)]">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
          <Link
            to={base}
            className="inline-flex items-center gap-2 text-sm text-white/55 hover:text-white"
          >
            <ArrowLeft size={16} />
            Institution page
          </Link>
          <p className="mt-7 text-xs font-black uppercase tracking-[.18em] text-[#BFFE00]">
            SKOR-recorded sports archive
          </p>
          <h1 className="mt-2 text-4xl font-black sm:text-6xl">
            {institution.name}
          </h1>
          <p className="mt-3 max-w-2xl text-white/55">
            Verified results, permanent record succession and representation
            history. Coverage notes identify where the archive begins.
          </p>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6">
        <nav className="flex gap-2 overflow-x-auto pb-2">
          {tabs.map(([key, label, Icon]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-bold ${tab === key ? "bg-[#BFFE00] text-[#09100C]" : "border border-white/10 text-white/60"}`}
            >
              <Icon size={16} />
              {label}
            </button>
          ))}
        </nav>
        <div className="mt-7">
          {tab === "overview" && <Overview data={state.history} />}{" "}
          {tab === "records" && (
            <Records
              rows={filteredRecords}
              scope={recordScope}
              setScope={setRecordScope}
              coverage={state.records.coverage}
            />
          )}{" "}
          {tab === "leaders" && <Leaders data={state.leaders} />}{" "}
          {tab === "h2h" && <H2H rows={state.h2h} />}{" "}
          {tab === "honours" && <Honours data={state.history} />}
        </div>
      </div>
    </main>
  );
}

function Overview({ data }) {
  return (
    <div className="space-y-7">
      <section>
        <Title icon={ShieldCheck}>Representing the Institution</Title>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {data.external_representations?.length ? (
            data.external_representations.map((x) => (
              <article
                key={x.id}
                className="rounded-2xl border border-white/10 bg-white/[.035] p-5"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-black uppercase text-[#BFFE00]">
                      {x.edition_year || "Verified edition"}
                    </p>
                    <h3 className="mt-1 text-xl font-black">
                      {x.edition_name || x.competition_name}
                    </h3>
                  </div>
                  {x.public_path && (
                    <Link
                      to={x.public_path}
                      className="rounded-full border border-white/15 px-3 py-2 text-xs font-bold"
                    >
                      Open
                    </Link>
                  )}
                </div>
                <div className="mt-5 grid grid-cols-3 gap-2">
                  <Metric label="Athletes" value={x.athlete_count} />
                  <Metric label="Sports" value={x.sport_count} />
                  <Metric label="Events" value={x.event_count} />
                </div>
                <div className="mt-3 text-sm text-white/55">
                  Medals: {x.medals?.gold || 0} gold, {x.medals?.silver || 0}{" "}
                  silver, {x.medals?.bronze || 0} bronze
                </div>
              </article>
            ))
          ) : (
            <Empty text="No verified external representation has been published yet." />
          )}
        </div>
      </section>
      <Coverage rows={data.coverage} />
    </div>
  );
}
function Records({ rows, scope, setScope, coverage }) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Title icon={Trophy}>Record centre</Title>
        <select
          value={scope}
          onChange={(e) => setScope(e.target.value)}
          className="rounded-full border border-white/10 bg-[#101914] px-4 py-2 text-sm"
        >
          <option value="">All scopes</option>
          <option value="institution">Institution</option>
          <option value="sug">SUG</option>
          <option value="faculty">Faculty</option>
          <option value="department">Department</option>
          <option value="external">External</option>
        </select>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {rows.length ? (
          rows.map((x) => (
            <article
              key={x.id}
              className="rounded-2xl border border-white/10 bg-white/[.035] p-5"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="rounded-full bg-[#BFFE00]/10 px-3 py-1 text-[10px] font-black uppercase text-[#BFFE00]">
                  {x.status}
                </span>
                <span className="text-xs text-white/35">{x.scope_type}</span>
              </div>
              <h3 className="mt-4 text-xl font-black">
                {x.event_key.replaceAll("_", " ")}
              </h3>
              <p className="mt-2 text-3xl font-black text-[#BFFE00]">
                {x.performance_value}{" "}
                <span className="text-base">{x.performance_unit}</span>
              </p>
              <p className="mt-2 text-sm text-white/65">{x.holder_name}</p>
              <p className="mt-4 text-xs text-white/35">
                Established {new Date(x.established_at).toLocaleDateString()} ·{" "}
                {x.representation_context}
              </p>
            </article>
          ))
        ) : (
          <Empty text="No verified records match this filter." />
        )}
      </div>
      <Coverage rows={coverage} />
    </div>
  );
}
function H2H({ rows }) {
  return (
    <div>
      <Title icon={Swords}>Head-to-head</Title>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {rows.length ? (
          rows.map((x) => (
            <article
              key={x.id}
              className="rounded-2xl border border-white/10 bg-white/[.035] p-5"
            >
              <p className="text-xs font-black uppercase text-[#BFFE00]">
                {x.sport_name} · {x.entity_type}
              </p>
              <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
                <div>
                  <b>{x.entity_a_name || "Side A"}</b>
                  <div className="mt-2 text-3xl font-black">
                    {x.entity_a_wins}
                  </div>
                </div>
                <div className="text-xs text-white/35">
                  {x.meetings}
                  <br />
                  meetings
                </div>
                <div>
                  <b>{x.entity_b_name || "Side B"}</b>
                  <div className="mt-2 text-3xl font-black">
                    {x.entity_b_wins}
                  </div>
                </div>
              </div>
              <p className="mt-4 text-center text-xs text-white/40">
                {x.draws} draws · {x.entity_a_score} to {x.entity_b_score}{" "}
                {x.metric_unit}
              </p>
            </article>
          ))
        ) : (
          <Empty text="Head-to-head summaries will appear after verified meetings are recalculated." />
        )}
      </div>
    </div>
  );
}
function Leaders({ data }) {
  return (
    <div>
      <Title icon={Users}>Historical leaderboards</Title>
      <p className="mt-2 text-sm text-white/45">{data.methodology}</p>
      <div className="mt-4 overflow-hidden rounded-2xl border border-white/10">
        {data.rows?.length ? (
          data.rows.map((x, i) => (
            <div
              key={x.sport_person_id}
              className="flex items-center gap-4 border-b border-white/10 p-4 last:border-0"
            >
              <span className="w-7 text-center text-sm font-black text-[#BFFE00]">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <b>{x.full_name}</b>
                <p className="text-xs text-white/40">
                  {x.sport_name || "Institution sport"}
                </p>
              </div>
              <strong>
                {x.metric_value} {data.metric}
              </strong>
            </div>
          ))
        ) : (
          <Empty text="No verified Institution-scoped statistics are available for this leaderboard yet." />
        )}
      </div>
    </div>
  );
}
function Honours({ data }) {
  const rows = [...(data.honours || []), ...(data.milestones || [])];
  return (
    <div>
      <Title icon={Medal}>Honours and milestones</Title>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {rows.length ? (
          rows.map((x) => (
            <article
              key={x.id}
              className="rounded-2xl border border-white/10 bg-white/[.035] p-5"
            >
              <h3 className="font-black">{x.title}</h3>
              <p className="mt-2 text-sm text-white/50">
                {x.sport_name}
                {x.event_date
                  ? ` · ${new Date(x.event_date).toLocaleDateString()}`
                  : ""}
              </p>
            </article>
          ))
        ) : (
          <Empty text="No verified honours or milestones have been published yet." />
        )}
      </div>
    </div>
  );
}
function Coverage({ rows = [] }) {
  return (
    <section>
      <Title icon={CalendarDays}>Archive coverage</Title>
      <div className="mt-4 space-y-2">
        {rows.map((x, i) => (
          <div
            key={x.dataset_key || i}
            className="rounded-xl border border-white/10 bg-white/[.025] p-4 text-sm text-white/55"
          >
            {x.wording || x.public_wording}
          </div>
        ))}
      </div>
    </section>
  );
}
function Title({ icon: Icon, children }) {
  return (
    <h2 className="flex items-center gap-2 text-xl font-black">
      <Icon className="text-[#BFFE00]" size={20} />
      {children}
    </h2>
  );
}
function Metric({ label, value }) {
  return (
    <div className="rounded-xl bg-black/20 p-3">
      <div className="text-xl font-black">{value || 0}</div>
      <div className="text-[10px] text-white/35">{label}</div>
    </div>
  );
}
function Empty({ text }) {
  return (
    <div className="rounded-2xl border border-dashed border-white/10 p-6 text-sm text-white/40">
      {text}
    </div>
  );
}
