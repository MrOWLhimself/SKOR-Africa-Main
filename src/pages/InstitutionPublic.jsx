import React, { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import {
  ArrowRight,
  CalendarDays,
  ChevronRight,
  Loader2,
  Menu,
  Rss,
  Trophy,
  Users,
  X,
  ShieldCheck,
  Radio,
  Medal,
  Building2,
} from "lucide-react";
import GlobalSEO from "@/components/seo/GlobalSEO";
import PageNotFound from "@/lib/PageNotFound";
import AdSlot from "@/components/ads/AdSlot";
import CommercialSponsorSlot from "@/components/sponsors/CommercialSponsorSlot";
import {
  followInstitutionEntity,
  publicInstitution,
  publicInstitutionHierarchy,
  publicInstitutionHistory,
  publicInstitutionUnit,
} from "@/lib/institutionV1";
import {
  networkAthletes,
  networkResults,
  networkSchedule,
} from "@/lib/networkPhase6";

const nav = [
  "Home",
  "Sports",
  "Schedule",
  "Results",
  "Teams",
  "Athletes",
  "Competitions",
  "News",
];

export default function InstitutionPublic() {
  const params = useParams(),
    location = useLocation(),
    unitSlug = params.unitSlug,
    publicSection = params.publicSection,
    institutionSlug =
      params.institutionSlug || location.pathname.split("/").filter(Boolean)[0],
    [state, setState] = useState({ loading: true }),
    [following, setFollowing] = useState(false),
    [menu, setMenu] = useState(false);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [data, history, sectionData, hierarchy] = await Promise.all([
          unitSlug
            ? publicInstitutionUnit(institutionSlug, unitSlug)
            : publicInstitution(institutionSlug),
          unitSlug ? null : publicInstitutionHistory(institutionSlug),
          !unitSlug && publicSection === "schedule"
            ? networkSchedule({ institution: institutionSlug })
            : !unitSlug && publicSection === "results"
              ? networkResults({ institution: institutionSlug })
              : !unitSlug && publicSection === "athletes"
                ? networkAthletes({ institution: institutionSlug, limit: 50 })
                : null,
          publicInstitutionHierarchy(institutionSlug),
        ]);
        if (live) setState({ loading: false, data, history, sectionData, hierarchy });
      } catch (error) {
        if (live) setState({ loading: false, error: error.message });
      }
    })();
    return () => {
      live = false;
    };
  }, [institutionSlug, publicSection, unitSlug]);
  // Unknown slugs land on this catch-all route; keep that error page out of search indexes.
  useEffect(() => {
    if (!state.error) return;
    const robots = document.head.querySelector('meta[name="robots"]');
    if (robots) robots.setAttribute("content", "noindex,follow");
  }, [state.error]);
  if (state.loading)
    return (
      <main className="grid min-h-screen place-items-center bg-[#07110D]">
        <Loader2 className="animate-spin text-[#BFFE00]" />
      </main>
    );
  // An address that is not an institution is a normal "page not found", not a loading failure.
  if (state.error && /not found/i.test(state.error)) return <PageNotFound />;
  if (state.error)
    return (
      <main className="grid min-h-screen place-items-center bg-[#07110D] p-6 text-center text-white">
        <div>
          <h1 className="text-2xl font-black">
            This sports destination could not load.
          </h1>
          <button
            onClick={() => window.location.reload()}
            className="mt-5 rounded-full bg-[#BFFE00] px-5 py-3 font-black text-[#07110D]"
          >
            Try again
          </button>
        </div>
      </main>
    );
  const entity = unitSlug ? state.data.unit : state.data.institution,
    short = entity.short_name || entity.name,
    entityType = unitSlug ? "institution_unit" : "institution",
    publicSlug = state.data.routing?.public_slug || institutionSlug,
    base = `/${publicSlug}`;
  const follow = async () => {
    try {
      await followInstitutionEntity(entityType, entity.id, following);
      setFollowing(!following);
    } catch {
      window.location.href = "/login";
    }
  };
  if (unitSlug)
    return (
      <Unit
        entity={entity}
        data={state.data}
        slug={publicSlug}
        following={following}
        follow={follow}
        hierarchy={state.hierarchy}
      />
    );
  const sports = state.data.sports || [],
    units = state.hierarchy?.units || state.data.units || [],
    teams = state.data.teams || [],
    competitions = state.data.competitions || [],
    news = state.data.news || [],
    games = state.data.games || [],
    external = state.history?.external_representations || [],
    coverage = state.history?.coverage || [],
    colleges = units.filter((x) => x.unit_type === "college"),
    departments = units.filter((x) => x.unit_type === "department"),
    sugUnits = units.filter((x) => x.unit_type === "sug");
  if (publicSection)
    return (
      <InstitutionSectionPage
        activeSection={publicSection}
        base={base}
        entity={entity}
        follow={follow}
        following={following}
        menu={menu}
        setMenu={setMenu}
        sports={sports}
        units={units}
        teams={teams}
        competitions={competitions}
        news={news}
        games={games}
        sectionData={state.sectionData}
      />
    );
  return (
    <main className="min-h-screen overflow-x-hidden bg-[#F3F5F0] text-[#07110D]">
      <GlobalSEO />
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#07110D]/95 text-white backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-3 px-4 sm:px-6">
          <Brand entity={entity} base={base} />
          <nav className="ml-auto hidden gap-5 lg:flex">
            {nav.map((x) => (
              <Link
                key={x}
                to={x === "Home" ? base : `${base}/${x.toLowerCase()}`}
                className="text-xs font-black uppercase text-white/60 hover:text-white"
              >
                {x}
              </Link>
            ))}
            <Link
              to={`${base}/history`}
              className="text-xs font-black uppercase text-white/60"
            >
              More
            </Link>
          </nav>
          <button
            onClick={follow}
            className="ml-auto min-h-10 rounded-full bg-[#BFFE00] px-4 text-xs font-black text-[#07110D] lg:ml-3"
          >
            {following ? "Following" : `Follow ${short}`}
          </button>
          <button
            aria-label="Open navigation"
            onClick={() => setMenu(!menu)}
            className="grid h-11 w-11 place-items-center rounded-full border border-white/15 lg:hidden"
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
        {menu && (
          <div className="grid grid-cols-2 gap-2 border-t border-white/10 p-4 lg:hidden">
            {nav.map((x) => (
              <Link
                key={x}
                onClick={() => setMenu(false)}
                to={x === "Home" ? base : `${base}/${x.toLowerCase()}`}
                className="rounded-xl bg-white/5 p-3 text-sm font-bold"
              >
                {x}
              </Link>
            ))}
          </div>
        )}
      </header>
      <section className="relative overflow-hidden bg-[#050806] text-white">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_78%_22%,rgba(191,254,0,.18),transparent_28%),radial-gradient(circle_at_15%_90%,rgba(28,95,58,.42),transparent_34%),linear-gradient(120deg,#050806_0%,#08150e_54%,#0d2818_100%)]" />
        <div className="absolute inset-0 opacity-[.12] [background-image:linear-gradient(rgba(255,255,255,.12)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.12)_1px,transparent_1px)] [background-size:72px_72px]" />
        {entity.logo_url && <img src={entity.logo_url} alt="" aria-hidden="true" className="pointer-events-none absolute -right-20 top-20 w-[520px] opacity-[.055] grayscale sm:w-[700px]"/>}
        <div className="relative mx-auto max-w-[1440px] px-4 pb-10 pt-12 sm:px-6 sm:pb-14 sm:pt-20">
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-black uppercase tracking-[.18em] text-white/50">
            <span className="rounded-full border border-[#BFFE00]/30 bg-[#BFFE00]/10 px-3 py-2 text-[#BFFE00]">Official institution hub</span>
            <span className="rounded-full border border-white/10 px-3 py-2">Verified on SKOR Africa</span>
          </div>
          <div className="mt-10 grid items-end gap-10 lg:grid-cols-[1.15fr_.85fr] lg:gap-16">
            <div>
              <p className="text-xs font-black uppercase tracking-[.32em] text-[#BFFE00]">{entity.name}</p>
              <h1 className="mt-5 max-w-5xl text-[clamp(3.4rem,8vw,7.8rem)] font-black uppercase leading-[.82] tracking-[-.065em]">
                The home of<br/><span className="text-[#BFFE00]">{short} sport.</span>
              </h1>
              <p className="mt-7 max-w-2xl text-base leading-7 text-white/58 sm:text-lg">Fixtures, results, teams, athletes, competitions, records and campus sports leadership, documented in one official destination.</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link to={`${base}/competitions`} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#BFFE00] px-6 text-sm font-black text-[#07110D]">Explore competitions <ArrowRight size={16}/></Link>
                <Link to={`${base}/schedule`} className="inline-flex min-h-12 items-center gap-2 rounded-full border border-white/20 bg-white/[.04] px-6 text-sm font-black">View fixtures <CalendarDays size={16}/></Link>
                <Link to={`${base}/register`} className="inline-flex min-h-12 items-center rounded-full border border-white/20 px-6 text-sm font-black text-white/75">Register athlete</Link>
              </div>
            </div>
            <div className="rounded-[2rem] border border-white/10 bg-white/[.055] p-5 shadow-2xl shadow-black/30 backdrop-blur-xl sm:p-7">
              <div className="flex items-center justify-between border-b border-white/10 pb-5">
                <div><p className="text-[10px] font-black uppercase tracking-[.2em] text-[#BFFE00]">Institution snapshot</p><p className="mt-1 text-sm text-white/45">Live SKOR structure</p></div>
                {entity.logo_url && <div className="grid h-16 w-16 place-items-center rounded-2xl bg-white p-2"><img src={entity.logo_url} alt={`${entity.name} logo`} className="max-h-full max-w-full object-contain"/></div>}
              </div>
              <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-white/10 mt-5">
                <HeroMetric value={colleges.length} label="Colleges" icon={Building2}/>
                <HeroMetric value={departments.length} label="Departments" icon={Users}/>
                <HeroMetric value={teams.length} label="Teams" icon={ShieldCheck}/>
                <HeroMetric value={competitions.length} label="Competitions" icon={Trophy}/>
              </div>
              <div className="mt-5 flex items-center justify-between rounded-2xl bg-black/25 px-4 py-4">
                <div><p className="text-[10px] font-black uppercase tracking-widest text-white/35">Current coverage</p><p className="mt-1 text-sm font-black">Institution sports network</p></div>
                <span className="flex items-center gap-2 text-xs font-black text-[#BFFE00]"><span className="h-2 w-2 rounded-full bg-[#BFFE00] shadow-[0_0_14px_#BFFE00]"/> LIVE</span>
              </div>
            </div>
          </div>
        </div>
        <div className="relative border-t border-white/10 bg-black/20">
          <div className="mx-auto flex max-w-[1440px] gap-2 overflow-x-auto px-4 py-3 sm:px-6">
            {[['Competitions',`${base}/competitions`,Trophy],['Fixtures',`${base}/schedule`,CalendarDays],['Results',`${base}/results`,Medal],['Athletes',`${base}/athletes`,Users],['Newsroom',`${base}/news`,Rss],['Directors',`${base}/directors`,ShieldCheck]].map(([label,to,Icon])=><Link key={label} to={to} className="flex min-w-max items-center gap-2 rounded-full border border-white/10 bg-white/[.04] px-4 py-2.5 text-xs font-black text-white/65 transition hover:border-[#BFFE00]/40 hover:text-white"><Icon size={14}/>{label}</Link>)}
          </div>
        </div>
      </section>
      <div className="mx-auto max-w-[1440px] px-4 py-4 sm:px-6"><CommercialSponsorSlot placementKey="institution_home_hero" institutionId={entity.id} institutionSlug={publicSlug}/></div>
      <section className="border-b border-black/10 bg-[#F3F5F0]">
        <div className="mx-auto grid max-w-[1440px] gap-4 px-4 py-6 sm:px-6 lg:grid-cols-[1.3fr_.7fr]">
          <div className="rounded-[1.75rem] bg-white p-5 shadow-[0_10px_40px_rgba(7,17,13,.06)] sm:p-6">
            <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-full bg-[#07110D] text-[#BFFE00]"><Radio size={18}/></span><div><p className="text-[10px] font-black uppercase tracking-[.2em] text-[#52705D]">Match centre</p><h2 className="font-black">{short} live and latest</h2></div><Link to={`${base}/results`} className="ml-auto text-xs font-black">All results →</Link></div>
            <p className="mt-5 rounded-2xl bg-[#F3F5F0] px-4 py-5 text-sm text-black/45">Live fixtures and latest official results appear here automatically from the SKOR match engine.</p>
          </div>
          <div className="rounded-[1.75rem] bg-[#BFFE00] p-6 text-[#07110D]">
            <p className="text-[10px] font-black uppercase tracking-[.2em]">Sports administration</p><h2 className="mt-3 text-2xl font-black leading-tight">Meet the people running {short} sport.</h2><Link to={`${base}/directors`} className="mt-6 inline-flex items-center gap-2 text-sm font-black">View directors <ArrowRight size={15}/></Link>
          </div>
        </div>
      </section>
      {games.length > 0 && (
        <section className="border-b border-black/10 bg-[#07110D] text-white">
          <div className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6">
            <p className="text-[10px] font-black uppercase tracking-[.2em] text-[#BFFE00]">Inter-institution Games</p>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {games.map((game) => (
                <Link key={game.id} to={game.public_path || `/${game.slug}`} className="rounded-2xl border border-white/10 bg-white/[.04] p-6 hover:border-[#BFFE00]/40">
                  <p className="text-xs font-black uppercase text-[#BFFE00]">{game.status || 'Games participation'}</p>
                  <h2 className="mt-2 text-2xl font-black">{game.name}</h2>
                  <p className="mt-2 text-sm text-white/45">{[game.start_date, game.end_date].filter(Boolean).join(' to ')}</p>
                  <span className="mt-5 inline-flex items-center gap-2 text-sm font-black">Open Games record <ArrowRight size={15}/></span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}
      <div className="mx-auto max-w-[1440px] space-y-20 px-4 py-16 sm:px-6 sm:py-24">
        <Section
          id="sports"
          kicker="Compete across campus"
          title={`${short} sports`}
        >
          <div className="flex snap-x gap-4 overflow-x-auto pb-3">
            {sports.map((sport, i) => (
              <Link
                key={sport.id}
                to={`${base}/sports/${sport.slug}`}
                className="group min-h-72 min-w-[78vw] snap-start rounded-[2rem] bg-[#07110D] p-6 text-white sm:min-w-[330px]"
              >
                <div className="flex h-full flex-col justify-between">
                  <span className="text-xs font-black uppercase tracking-widest text-[#BFFE00]">
                    {sport.category}
                  </span>
                  <div>
                    <span className="text-7xl font-black text-white/10">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <h3 className="mt-2 text-3xl font-black uppercase">
                      {sport.name}
                    </h3>
                    <p className="mt-2 text-sm text-white/45">
                      Fixtures, athletes, results and history
                    </p>
                    <ArrowRight className="mt-5 transition group-hover:translate-x-2" />
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </Section>
        <section
          id="competitions"
          className="grid gap-6 lg:grid-cols-[1.15fr_.85fr]"
        >
          <div className="rounded-[2.5rem] bg-[#BFFE00] p-8 sm:p-11">
            <p className="text-xs font-black uppercase tracking-widest">
              Featured competition
            </p>
            <h2 className="mt-8 text-5xl font-black uppercase leading-[.9] tracking-[-.05em] sm:text-7xl">
              Campus competition lives here.
            </h2>
            <p className="mt-6 max-w-xl text-sm text-black/60">
              Official competitions appear after publication through the normal
              SKOR Competition system.
            </p>
            {competitions.length ? (
              <Link
                to={competitions[0].public_path || `/competition/${competitions[0].slug || competitions[0].id}`}
                className="mt-8 inline-flex rounded-full bg-[#07110D] px-6 py-3 font-black text-white"
              >
                {competitions[0].name}
              </Link>
            ) : (
              <p className="mt-8 text-sm font-black">
                No public competition currently published
              </p>
            )}
          </div>
          <div
            id="athletes"
            className="flex min-h-[430px] flex-col justify-between rounded-[2.5rem] bg-[#183526] p-8 text-white"
          >
            <div>
              <p className="text-xs font-black uppercase tracking-widest text-[#BFFE00]">
                Athletes
              </p>
              <h2 className="mt-4 text-4xl font-black uppercase leading-none">
                The people carrying {short} sport.
              </h2>
            </div>
            {external[0] ? (
              <div>
                <div className="text-7xl font-black text-[#BFFE00]">
                  {external[0].athlete_count}
                </div>
                <p className="mt-2 text-sm text-white/55">
                  canonical athletes linked through{" "}
                  {external[0].competition_name}
                </p>
                <Link
                  to={external[0].public_path}
                  className="mt-5 inline-flex items-center gap-2 font-black"
                >
                  Discover athletes <ArrowRight size={16} />
                </Link>
              </div>
            ) : (
              <Empty text="Athlete spotlight awaits verified data." />
            )}
          </div>
        </section>
        <Section id="results" kicker="Matchday" title="Live and latest">
          <div className="grid gap-4 md:grid-cols-2">
            <EmptyCard
              icon={Trophy}
              title={`No ${short} sport is live right now.`}
              text="Published results will appear here automatically."
            />
            <EmptyCard
              icon={CalendarDays}
              title="No upcoming fixture currently published."
              text="Fixtures continue to use the existing Sports Engine schedule."
            />
          </div>
        </Section>
        {external.length > 0 && (
          <section className="overflow-hidden rounded-[2.75rem] bg-[#07110D] text-white">
            <div className="grid lg:grid-cols-2">
              <div className="p-8 sm:p-12">
                <p className="text-xs font-black uppercase tracking-widest text-[#BFFE00]">
                  Representing {short}
                </p>
                <h2 className="mt-5 text-5xl font-black uppercase leading-[.9] tracking-[-.05em] sm:text-7xl">
                  Beyond campus.
                  <br />
                  One university.
                </h2>
              </div>
              <div className="bg-white/[.045] p-8 sm:p-12">
                {external.map((x) => (
                  <article key={x.id}>
                    <p className="text-xs font-black uppercase text-[#BFFE00]">
                      {x.competition_name}
                    </p>
                    <h3 className="mt-2 text-3xl font-black">
                      {x.edition_name}
                    </h3>
                    <div className="mt-8 grid grid-cols-3 gap-2">
                      <Metric value={x.athlete_count} label="Athletes" />
                      <Metric value={x.sport_count} label="Sports" />
                      <Metric value={x.event_count} label="Events" />
                    </div>
                    <Link
                      to={x.public_path}
                      className="mt-7 inline-flex items-center gap-2 font-black text-[#BFFE00]"
                    >
                      Explore {short} at GATIG <ArrowRight size={16} />
                    </Link>
                  </article>
                ))}
              </div>
            </div>
          </section>
        )}
        <Section kicker={`${short} structure`} title={`${colleges.length} colleges. ${departments.length} sports departments.`}>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {colleges.map((college) => {
              const childDepartments = departments.filter((department) => department.parent_unit_id === college.id);
              const childIds = new Set(childDepartments.map((department) => department.id));
              const teamCount = teams.filter((team) => childIds.has(team.unit_id)).length;
              return (
                <Link key={college.id} to={`${base}/colleges/${college.slug}`} className="group rounded-[2rem] border border-black/10 bg-white p-6 transition hover:-translate-y-1 hover:border-[#9ACB00]">
                  <div className="flex items-start justify-between gap-4">
                    <div className="grid h-12 w-12 place-items-center rounded-2xl bg-[#07110D] text-sm font-black text-[#BFFE00]">{String(childDepartments.length).padStart(2,"0")}</div>
                    <ArrowRight className="transition group-hover:translate-x-1" size={20}/>
                  </div>
                  <p className="mt-8 text-[10px] font-black uppercase tracking-[.2em] text-[#52705D]">College</p>
                  <h3 className="mt-2 text-2xl font-black leading-tight">{college.name}</h3>
                  <p className="mt-4 text-sm text-black/45">{childDepartments.length} departments · {teamCount} SKOR teams</p>
                </Link>
              );
            })}
          </div>
        </Section>
        <section className="grid gap-8 lg:grid-cols-2">
          <Section kicker="Sports administration" title="One hierarchy. Clear responsibility.">
            <div className="space-y-3">
              {[
                ["University", "University Sports Director", `${base}`],
                ["Student Union", "SUG Sports Director", `${base}/sug`],
                ["College", `${colleges.length} College Sports Director offices`, `${base}/colleges`],
                ["Department", `${departments.length} Department Sports Director offices`, `${base}/departments`],
              ].map(([scope,name,to]) => (
                <Link key={scope} to={to} className="flex min-h-20 items-center justify-between rounded-2xl bg-[#07110D] px-5 text-white">
                  <div><p className="text-[10px] font-black uppercase text-[#BFFE00]">{scope}</p><b>{name}</b></div><ChevronRight/>
                </Link>
              ))}
            </div>
          </Section>
          <Section kicker="Verified history" title="Records and legacy">
            <div className="rounded-[2rem] bg-white p-7">
              <h3 className="text-xl font-black">
                Official record recognition has not yet been published.
              </h3>
              <p className="mt-3 text-sm text-black/50">
                {coverage[0]?.wording ||
                  "Structured coverage will be labelled when available."}
              </p>
              <Link
                to={`${base}/history`}
                className="mt-6 inline-flex items-center gap-2 font-black"
              >
                Open sports history <ArrowRight size={16} />
              </Link>
            </div>
          </Section>
          <Section kicker="Campus structure" title="Student Union, colleges/faculties and departments">
            <div className="space-y-3">
              {[
                { type: "Student Union", name: `${short} SUG Sports`, to: `${base}/sug`, detail: "Student Union sports, leadership and competitions" },
                { type: "College / Faculty", name: "Colleges and Faculties", to: `${base}/colleges`, detail: "College and faculty sports communities" },
                { type: "Department", name: "Departments", to: `${base}/departments`, detail: `${units.filter((x) => x.unit_type === "department").length} departmental sports communities` },
              ].map((x) => (
                <Link
                  key={x.type}
                  to={x.to}
                  className="flex min-h-20 items-center justify-between rounded-2xl bg-[#07110D] px-5 text-white"
                >
                  <div>
                    <p className="text-[10px] font-black uppercase text-[#BFFE00]">
                      {x.type}
                    </p>
                  <b>{x.name}</b>
                    <span className="ml-2 text-xs text-white/35">{x.detail}</span>
                  </div>
                  <ChevronRight />
                </Link>
              ))}
            </div>
          </Section>
        </section>
        <AdSlot placement={`institution_${publicSlug}_home`} format="leaderboard" className="mx-auto" />
        <Section
          id="news"
          kicker={`Latest from ${short} sports`}
          title="Campus stories"
        >
          {news.length ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {news.map((x) => (
                <Link
                  key={x.id}
                  to={`/news/${x.slug}`}
                  className="flex min-h-56 items-end rounded-[2rem] bg-[#07110D] p-6 text-2xl font-black text-white"
                >
                  {x.title}
                </Link>
              ))}
            </div>
          ) : (
            <EmptyCard
              icon={Rss}
              title={`The ${short} Sports newsroom is ready.`}
              text="Official reports, athlete stories and announcements will appear after publication."
            />
          )}
        </Section>
        <section className="rounded-[2.75rem] bg-[#BFFE00] p-10 text-center sm:p-16">
          <p className="text-xs font-black uppercase tracking-widest">
            Follow {short} sports
          </p>
          <h2 className="mx-auto mt-4 max-w-4xl text-5xl font-black uppercase leading-[.9] tracking-[-.05em] sm:text-7xl">
            Every fixture. Every athlete. Every story.
          </h2>
          <button
            onClick={follow}
            className="mt-8 rounded-full bg-[#07110D] px-7 py-4 font-black text-white"
          >
            {following ? `Following ${short}` : `Follow ${short}`}
          </button>
        </section>
      </div>
      <footer className="bg-[#07110D] px-4 py-10 text-white">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4">
          <Brand entity={entity} />
          <p className="text-xs text-white/40">
            A SKOR Africa Institution sports destination
          </p>
        </div>
      </footer>
    </main>
  );
}

function Brand({ entity, base = "/" }) {
  return (
    <Link to={base} className="flex min-w-0 items-center gap-3">
      {entity.logo_url ? <div className="grid h-10 w-10 place-items-center overflow-hidden rounded-xl bg-white p-1"><img src={entity.logo_url} alt={`${entity.name} logo`} className="max-h-full max-w-full object-contain"/></div> : <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#BFFE00] text-xs font-black text-[#07110D]">{(entity.short_name || "IN").slice(0, 3)}</div>}
      <div>
        <p className="text-sm font-black uppercase">
          {entity.short_name || entity.name} Sports
        </p>
        <p className="text-[9px] uppercase tracking-widest text-white/40">
          Powered by SKOR Africa
        </p>
      </div>
    </Link>
  );
}

function InstitutionSectionPage({
  activeSection,
  base,
  entity,
  follow,
  following,
  menu,
  setMenu,
  sports,
  units,
  teams,
  competitions,
  news,
  games = [],
  sectionData,
}) {
  const short = entity.short_name || entity.name;
  const title =
    {
      sports: `${short} sports`,
      schedule: `${short} schedule`,
      results: `${short} results`,
      teams: `${short} teams`,
      athletes: `${short} athletes`,
      competitions: `${short} competitions`,
      news: `${short} sports news`,
      faculties: `${short} faculties`,
      departments: `${short} departments`,
      colleges: `${short} colleges`,
      sug: `${short} Student Union sports`,
    }[activeSection] || `${short} sports`;
  const description = {
    sports: "Every active sport, connected to the central SKOR Sports Engine.",
    schedule:
      "Upcoming and active fixtures published through SKOR competitions.",
    results:
      "Official published results from SKOR competitions and multi-sport events.",
    teams:
      "Canonical Institution teams linked to their permanent SKOR team pages.",
    athletes: "Public athlete profiles connected to this Institution context.",
    competitions:
      "Competitions governed by this Institution through the normal SKOR competition system.",
    news: "Reports, athlete stories and official updates from the Institution newsroom.",
    faculties: "Faculty sporting identities within the Institution structure.",
    departments:
      "Department sporting identities within the Institution structure.",
    colleges: "College sporting communities and the Faculties within them.",
    sug: "Student Union sports, leadership and competitions.",
  }[activeSection];
  const eventRows = sectionData?.items || [];
  const unitType = activeSection === "colleges" ? "college" : activeSection === "faculties" ? "faculty" : "department";
  const relevantUnits = units.filter((unit) => unit.unit_type === unitType);
  const colleges = units.filter((unit) => unit.unit_type === "college");
  const faculties = units.filter((unit) => unit.unit_type === "faculty");
  const departments = units.filter((unit) => unit.unit_type === "department");
  const facultyBlock = (faculty) => (
    <article key={faculty.id} className="rounded-2xl border border-black/10 bg-white p-5">
      <Link to={`${base}/faculties/${faculty.slug}`} className="flex items-center justify-between gap-3">
        <div><p className="text-[10px] font-black uppercase text-[#52705D]">Faculty</p><h3 className="font-black">{faculty.name}</h3></div><ChevronRight size={18}/>
      </Link>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {departments.filter((department) => department.parent_unit_id === faculty.id).map((department) => (
          <Link key={department.id} to={`${base}/departments/${department.slug}`} className="rounded-xl bg-[#F3F5F0] px-4 py-3 text-sm font-bold hover:bg-[#BFFE00]">{department.name}</Link>
        ))}
      </div>
    </article>
  );

  return (
    <main className="min-h-screen bg-[#F3F5F0] text-[#07110D]">
      <GlobalSEO />
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#07110D]/95 text-white backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-3 px-4 sm:px-6">
          <Brand entity={entity} base={base} />
          <nav className="ml-auto hidden gap-5 lg:flex">
            {nav.map((item) => {
              const key = item.toLowerCase();
              return (
                <Link
                  key={item}
                  to={item === "Home" ? base : `${base}/${key}`}
                  className={`text-xs font-black uppercase ${activeSection === key ? "text-[#BFFE00]" : "text-white/60 hover:text-white"}`}
                >
                  {item}
                </Link>
              );
            })}
            <Link
              to={`${base}/history`}
              className="text-xs font-black uppercase text-white/60"
            >
              More
            </Link>
          </nav>
          <button
            onClick={follow}
            className="ml-auto min-h-10 rounded-full bg-[#BFFE00] px-4 text-xs font-black text-[#07110D] lg:ml-3"
          >
            {following ? "Following" : `Follow ${short}`}
          </button>
          <button
            aria-label="Open navigation"
            onClick={() => setMenu(!menu)}
            className="grid h-11 w-11 place-items-center rounded-full border border-white/15 lg:hidden"
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
        {menu && (
          <div className="grid grid-cols-2 gap-2 border-t border-white/10 p-4 lg:hidden">
            {nav.map((item) => (
              <Link
                key={item}
                onClick={() => setMenu(false)}
                to={item === "Home" ? base : `${base}/${item.toLowerCase()}`}
                className="rounded-xl bg-white/5 p-3 text-sm font-bold"
              >
                {item}
              </Link>
            ))}
          </div>
        )}
      </header><div className="mx-auto max-w-7xl px-4 py-4 sm:px-6"><CommercialSponsorSlot placementKey="institution_section_inline" institutionId={entity.id} institutionSlug={base.split("/").filter(Boolean)[0]}/></div>

      <section className="bg-[#07110D] text-white">
        <div className="mx-auto max-w-[1440px] px-4 py-16 sm:px-6 sm:py-24">
          <p className="text-xs font-black uppercase tracking-[.24em] text-[#BFFE00]">
            {short} Sports
          </p>
          <h1 className="mt-4 text-5xl font-black uppercase leading-[.9] tracking-[-.05em] sm:text-7xl">
            {title}
          </h1>
          <p className="mt-5 max-w-2xl text-white/55">{description}</p>
        </div>
      </section>

      <div className="mx-auto max-w-[1440px] px-4 py-12 sm:px-6 sm:py-16">
        {activeSection === "sports" && (
          <CardGrid>
            {sports.map((sport) => (
              <Link
                key={sport.id}
                to={`${base}/sports/${sport.slug}`}
                className="group min-h-64 rounded-[2rem] bg-[#07110D] p-7 text-white"
              >
                <p className="text-xs font-black uppercase tracking-widest text-[#BFFE00]">
                  {sport.category || "Institution sport"}
                </p>
                <h2 className="mt-20 text-3xl font-black uppercase">
                  {sport.name}
                </h2>
                <p className="mt-2 text-sm text-white/45">
                  Fixtures, teams, athletes, results and records
                </p>
                <ArrowRight className="mt-5 transition group-hover:translate-x-2" />
              </Link>
            ))}
          </CardGrid>
        )}

        {(activeSection === "schedule" || activeSection === "results") && (
          <div className="space-y-3">
            {eventRows.map((event, index) => (
              <Link
                key={event.source_id || event.match_id || index}
                to={event.source_type === "match" && (event.source_id || event.match_id)
                  ? `/matches/${encodeURIComponent(event.source_id || event.match_id)}`
                  : event.public_path || "#"}
                className="grid gap-3 rounded-2xl border border-black/10 bg-white p-5 sm:grid-cols-[130px_1fr_auto] sm:items-center"
              >
                <div>
                  <p className="text-xs font-black uppercase text-[#52705D]">
                    {event.sport_name || event.sport_slug || "Sport"}
                  </p>
                  <p className="mt-1 text-xs text-black/40">
                    {event.event_date || event.match_date}{" "}
                    {event.start_time || ""}
                  </p>
                </div>
                <div>
                  <h2 className="font-black">
                    {event.home_team_name || "Event"}{" "}
                    {event.away_team_name ? `vs ${event.away_team_name}` : ""}
                  </h2>
                  <p className="mt-1 text-xs text-black/45">
                    {event.competition_name}
                  </p>
                </div>
                <div className="sm:text-right">
                  <p className="text-2xl font-black">
                    {event.home_score ?? "-"} : {event.away_score ?? "-"}
                  </p>
                  <p className="text-xs capitalize text-black/40">
                    {event.status}
                  </p>
                </div>
              </Link>
            ))}
            {!eventRows.length && (
              <SectionEmpty
                text={`No ${activeSection === "results" ? "published results" : "fixtures"} are available for ${short} yet.`}
              />
            )}
          </div>
        )}

        {activeSection === "teams" && (
          <CardGrid>
            {teams.map((team) => (
              <Link
                key={team.id}
                to={team.public_path || `/teams/${team.id}`}
                className="rounded-[2rem] bg-white p-6"
              >
                <p className="text-xs font-black uppercase text-[#52705D]">
                  {[team.sport_name, team.unit_type]
                    .filter(Boolean)
                    .join(" · ") || "Institution team"}
                </p>
                <h2 className="mt-8 text-2xl font-black">{team.name}</h2>
                <p className="mt-2 text-sm text-black/45">
                  {team.unit_name || short}
                </p>
              </Link>
            ))}
            {!teams.length && (
              <SectionEmpty
                text={`No public teams are linked to ${short} yet.`}
              />
            )}
          </CardGrid>
        )}

        {activeSection === "athletes" && (
          <CardGrid>
            {eventRows.map((athlete) => (
              <Link
                key={athlete.sport_person_id}
                to={`/athlete/${athlete.public_slug || athlete.sport_person_id}`}
                className="rounded-[2rem] bg-white p-6"
              >
                <div className="grid h-16 w-16 place-items-center overflow-hidden rounded-2xl bg-[#07110D] text-xl font-black text-[#BFFE00]">
                  {athlete.photo_url ? (
                    <img
                      src={athlete.photo_url}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    athlete.full_name?.slice(0, 2)
                  )}
                </div>
                <h2 className="mt-6 text-2xl font-black">
                  {athlete.full_name}
                </h2>
                <p className="mt-2 text-sm text-black/45">
                  {[athlete.sport_name, athlete.primary_position]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </Link>
            ))}
            {!eventRows.length && (
              <SectionEmpty
                text={`No public academic athlete profiles are linked to ${short} yet.`}
              />
            )}
          </CardGrid>
        )}

        {activeSection === "competitions" && (
          <CardGrid>
            {competitions.map((competition) => (
              <Link
                key={competition.id}
                to={
                  competition.public_path || `/competition/${competition.slug}`
                }
                className="min-h-56 rounded-[2rem] bg-[#BFFE00] p-7"
              >
                <p className="text-xs font-black uppercase">
                  {competition.organizer_label || "Institution organiser"}
                </p>
                <h2 className="mt-16 text-3xl font-black uppercase">
                  {competition.name}
                </h2>
                <p className="mt-2 text-sm text-black/55">
                  Open the canonical SKOR competition page
                </p>
              </Link>
            ))}
            {!competitions.length && (
              <SectionEmpty
                text={`No public competitions are scoped to ${short} yet.`}
              />
            )}
          </CardGrid>
        )}

        {activeSection === "news" && (
          <CardGrid>
            {news.map((story) => (
              <Link
                key={story.id}
                to={story.public_path || `/news/${story.slug}`}
                className="overflow-hidden rounded-[2rem] bg-white"
              >
                {story.cover_image_url && (
                  <img
                    src={story.cover_image_url}
                    alt=""
                    className="aspect-[16/9] w-full object-cover"
                  />
                )}
                <div className="p-6">
                  <p className="text-xs font-black uppercase text-[#52705D]">
                    {story.published_at
                      ? new Date(story.published_at).toLocaleDateString()
                      : `${short} Sports`}
                  </p>
                  <h2 className="mt-3 text-2xl font-black">{story.title}</h2>
                  <p className="mt-3 text-sm text-black/45">{story.excerpt}</p>
                </div>
              </Link>
            ))}
            {!news.length && (
              <SectionEmpty
                text={`No ${short} newsroom stories have been published yet.`}
              />
            )}
          </CardGrid>
        )}

        {activeSection === "sug" && (
          <div className="grid gap-5 lg:grid-cols-2">
            {units.filter((unit) => unit.unit_type === "sug").map((unit) => (
              <Link key={unit.id} to={`${base}/sug/${unit.slug}`} className="rounded-[2rem] bg-[#07110D] p-7 text-white">
                <p className="text-xs font-black uppercase tracking-widest text-[#BFFE00]">Student Union</p>
                <h2 className="mt-16 text-3xl font-black uppercase">{unit.name}</h2>
                <p className="mt-2 text-sm text-white/45">Leadership, sports, news and activities</p>
              </Link>
            ))}
            <Link to={`${base}/sug-games`} className="rounded-[2rem] bg-[#BFFE00] p-7">
              <p className="text-xs font-black uppercase tracking-widest">Annual multi-sport festival</p>
              <h2 className="mt-16 text-3xl font-black uppercase">{short} SUG Games</h2>
              <p className="mt-2 text-sm text-black/55">Open the dedicated Games destination</p>
            </Link>
          </div>
        )}

        {activeSection === "colleges" && (
          <div className="space-y-8">
            {colleges.map((college) => (
              <section key={college.id} className="rounded-[2rem] bg-[#07110D] p-5 text-white sm:p-7">
                <Link to={`${base}/colleges/${college.slug}`} className="flex items-center justify-between gap-3">
                  <div><p className="text-[10px] font-black uppercase text-[#BFFE00]">College</p><h2 className="text-2xl font-black">{college.name}</h2></div><ChevronRight/>
                </Link>
                <div className="mt-5 grid gap-4 text-[#07110D] lg:grid-cols-2">{faculties.filter((faculty) => faculty.parent_unit_id === college.id).map(facultyBlock)}</div>
              </section>
            ))}
            <section><p className="mb-4 text-xs font-black uppercase tracking-widest text-[#52705D]">Independent Faculties</p><div className="grid gap-4 lg:grid-cols-2">{faculties.filter((faculty) => !faculty.parent_unit_id).map(facultyBlock)}</div></section>
          </div>
        )}

        {(activeSection === "faculties" || activeSection === "departments") && (
          <CardGrid>
            {relevantUnits.map((unit) => (
              <Link
                key={unit.id}
                to={`${base}/${activeSection}/${unit.slug}`}
                className="rounded-[2rem] bg-[#07110D] p-7 text-white"
              >
                <p className="text-xs font-black uppercase text-[#BFFE00]">
                  {unit.unit_type}
                </p>
                <h2 className="mt-16 text-3xl font-black">{unit.name}</h2>
              </Link>
            ))}
            {!relevantUnits.length && (
              <SectionEmpty
                text={`No public ${activeSection} are available yet.`}
              />
            )}
          </CardGrid>
        )}
      </div>
    </main>
  );
}

function CardGrid({ children }) {
  return (
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{children}</div>
  );
}

function SectionEmpty({ text }) {
  return (
    <div className="col-span-full rounded-[2rem] border border-dashed border-black/15 bg-white p-10 text-center text-sm text-black/45">
      {text}
    </div>
  );
}
function Section({ id, kicker, title, children }) {
  return (
    <section id={id}>
      <p className="text-xs font-black uppercase tracking-[.2em] text-[#52705D]">
        {kicker}
      </p>
      <h2 className="mt-3 text-4xl font-black uppercase leading-none tracking-[-.045em] sm:text-6xl">
        {title}
      </h2>
      <div className="mt-8">{children}</div>
    </section>
  );
}
function HeroMetric({ value, label, icon: Icon }) {
  return <div className="bg-[#0A120D] p-5 sm:p-6"><div className="flex items-center justify-between"><span className="text-3xl font-black sm:text-4xl">{value}</span><Icon size={18} className="text-[#BFFE00]"/></div><p className="mt-2 text-[10px] font-black uppercase tracking-[.18em] text-white/35">{label}</p></div>;
}

function InstitutionStat({ value, label }) {
  return <div className="px-5 py-6 sm:px-7"><div className="text-3xl font-black sm:text-4xl">{value}</div><div className="mt-1 text-[10px] font-black uppercase tracking-[.18em] text-black/40">{label}</div></div>;
}

function Metric({ value, label }) {
  return (
    <div>
      <div className="text-4xl font-black text-[#BFFE00] sm:text-5xl">
        {value ?? 0}
      </div>
      <div className="mt-1 text-[10px] uppercase text-white/40">{label}</div>
    </div>
  );
}
function EmptyCard({ icon: Icon, title, text }) {
  return (
    <div className="min-h-64 rounded-[2rem] bg-[#07110D] p-7 text-white">
      <Icon className="text-[#BFFE00]" />
      <h3 className="mt-16 text-2xl font-black">{title}</h3>
      <p className="mt-3 text-sm text-white/45">{text}</p>
    </div>
  );
}
function Empty({ text }) {
  return <p className="text-sm text-white/45">{text}</p>;
}
function Unit({ entity, data, slug, following, follow, hierarchy }) {
  const directors = (hierarchy?.directors || []).filter((x) => x.unit_id === entity.id);
  const teams = data.teams || [];
  const competitions = data.competitions || [];
  const children = data.children || [];
  const parent = (hierarchy?.units || []).find((x) => x.id === entity.parent_unit_id);
  const typeLabel = entity.unit_type === "department" ? "Department" : entity.unit_type === "college" ? "College" : entity.unit_type === "faculty" ? "Faculty" : "Student Union";
  const base = `/${slug}`;
  const childPath = (child) => `${base}/${child.unit_type === "faculty" ? "faculties" : child.unit_type === "department" ? "departments" : "colleges"}/${child.slug}`;

  return (
    <main className="min-h-screen bg-[#F3F5F0] text-[#07110D]">
      <GlobalSEO />
      <header className="bg-[#07110D] px-4 py-14 text-white sm:py-20">
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-white/45">
            <Link to={base} className="hover:text-white">{slug.toUpperCase()} Sports</Link>
            {parent && <><span>/</span><span>{parent.name}</span></>}
          </div>
          <div className="mt-10 grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end">
            <div>
              <p className="text-xs font-black uppercase tracking-[.22em] text-[#BFFE00]">{typeLabel} sports</p>
              <h1 className="mt-3 max-w-5xl text-5xl font-black uppercase leading-[.9] tracking-[-.045em] sm:text-7xl">{entity.name}</h1>
              {parent && <p className="mt-4 text-sm text-white/45">{parent.name}</p>}
            </div>
            <button onClick={follow} className="rounded-full bg-[#BFFE00] px-6 py-3 font-black text-[#07110D]">{following ? "Following" : `Follow ${entity.short_name || typeLabel}`}</button>
          </div>
          <div className="mt-10 grid grid-cols-2 overflow-hidden rounded-2xl bg-white text-[#07110D] sm:max-w-2xl sm:grid-cols-4">
            <InstitutionStat value={teams.length} label="Teams" />
            <InstitutionStat value={competitions.length} label="Competitions" />
            <InstitutionStat value={children.length} label="Units" />
            <InstitutionStat value={directors.length} label="Directors" />
          </div>
        </div>
      </header><div className="mx-auto max-w-7xl px-4 py-4 sm:px-6"><CommercialSponsorSlot placementKey="institution_section_inline" institutionId={data.institution?.id || null} institutionSlug={slug} unitId={entity.id}/></div>

      <div className="mx-auto max-w-7xl space-y-14 px-4 py-14">
        <section>
          <p className="text-xs font-black uppercase tracking-[.2em] text-[#52705D]">Sports leadership</p>
          <h2 className="mt-2 text-3xl font-black uppercase">{typeLabel} Sports Director</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {directors.length ? directors.map((d) => (
              <article key={d.sport_person_id || d.office_title} className="rounded-[2rem] bg-white p-7">
                <div className="flex items-center gap-4">
                  {d.photo_url ? <img src={d.photo_url} alt="" className="h-16 w-16 rounded-2xl object-cover" /> : <div className="grid h-16 w-16 place-items-center rounded-2xl bg-[#07110D] font-black text-[#BFFE00]">{d.display_name?.slice(0,2) || "DR"}</div>}
                  <div><h3 className="text-xl font-black">{d.display_name || "Director profile pending"}</h3><p className="text-sm text-black/45">{d.office_title}</p></div>
                </div>
              </article>
            )) : <EmptyCard icon={Users} title={`${typeLabel} Sports Director`} text="The office exists. The appointed director profile can be connected from the Institution Console." />}
          </div>
        </section>

        {children.length > 0 && <section>
          <p className="text-xs font-black uppercase tracking-[.2em] text-[#52705D]">Structure</p>
          <h2 className="mt-2 text-3xl font-black uppercase">Sports units</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{children.map((child) => <Link key={child.id} to={childPath(child)} className="group rounded-[2rem] bg-white p-7"><p className="text-xs font-black uppercase text-[#52705D]">{child.unit_type}</p><h3 className="mt-10 text-2xl font-black">{child.name}</h3><span className="mt-5 inline-flex items-center gap-2 text-sm font-black">Open sports page <ArrowRight size={15} className="transition group-hover:translate-x-1" /></span></Link>)}</div>
        </section>}

        <section>
          <p className="text-xs font-black uppercase tracking-[.2em] text-[#52705D]">Teams</p>
          <h2 className="mt-2 text-3xl font-black uppercase">Canonical SKOR teams</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {teams.length ? teams.map((team) => <Link key={team.id} to={team.public_path || `/teams/${team.id}`} className="rounded-[2rem] bg-[#07110D] p-7 text-white"><p className="text-xs font-black uppercase text-[#BFFE00]">{team.sport_name || "Football"}</p><h3 className="mt-12 text-2xl font-black">{team.name}</h3><p className="mt-2 text-sm text-white/40">Players, fixtures, results and statistics</p></Link>) : <SectionEmpty text={`No public teams are linked to ${entity.name} yet.`} />}
          </div>
        </section>

        <section>
          <p className="text-xs font-black uppercase tracking-[.2em] text-[#52705D]">Competitions</p>
          <h2 className="mt-2 text-3xl font-black uppercase">Where this unit competes</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {competitions.length ? competitions.map((competition) => <Link key={competition.id} to={competition.public_path || `/competition/${competition.slug}`} className="rounded-[2rem] bg-[#BFFE00] p-7"><p className="text-xs font-black uppercase">Competition</p><h3 className="mt-12 text-2xl font-black uppercase">{competition.name}</h3><p className="mt-3 text-sm text-black/55">Fixtures, results, standings and player records</p></Link>) : <SectionEmpty text={`No competitions are directly scoped to ${entity.name} yet.`} />}
          </div>
        </section>

        {entity.unit_type === "department" && <section className="rounded-[2.5rem] bg-white p-7 sm:p-10"><p className="text-xs font-black uppercase tracking-[.2em] text-[#52705D]">Department record</p><h2 className="mt-3 text-4xl font-black uppercase">One identity across every competition</h2><p className="mt-4 max-w-3xl text-sm leading-6 text-black/50">The department page uses the existing SKOR team identity. Player profiles, fixtures, results and statistics remain attached to the canonical team and competition records instead of being copied into the Institution system.</p><div className="mt-6 flex flex-wrap gap-3"><Link to={`${base}/records`} className="rounded-full bg-[#07110D] px-5 py-3 text-sm font-black text-white">Institution records</Link><Link to={`${base}/leaderboards`} className="rounded-full bg-[#BFFE00] px-5 py-3 text-sm font-black">Rankings & leaderboards</Link></div></section>}
      </div>
    </main>
  );
}
