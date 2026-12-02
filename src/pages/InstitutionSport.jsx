import CommercialSponsorSlot from "@/components/sponsors/CommercialSponsorSlot";
import React, { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { ArrowLeft, CalendarDays, Loader2, Trophy, Users } from "lucide-react";
import GlobalSEO from "@/components/seo/GlobalSEO";
import {
  publicInstitution,
  publicInstitutionHistory,
  publicInstitutionSportAthletes,
} from "@/lib/institutionV1";

export default function InstitutionSport() {
  const params = useParams(),
    location = useLocation(),
    sportSlug = params.sportSlug,
    institutionSlug =
      params.institutionSlug || location.pathname.split("/").filter(Boolean)[0],
    [state, setState] = useState({ loading: true });
  useEffect(() => {
    let active = true;
    Promise.all([
      publicInstitution(institutionSlug),
      publicInstitutionHistory(institutionSlug),
      publicInstitutionSportAthletes(institutionSlug, sportSlug),
    ])
      .then(([data, history, athletes]) => {
        if (active) setState({ loading: false, data, history, athletes });
      })
      .catch((error) => {
        if (active) setState({ loading: false, error: error.message });
      });
    return () => {
      active = false;
    };
  }, [institutionSlug, sportSlug]);
  if (state.loading)
    return (
      <main className="grid min-h-screen place-items-center bg-[#07110D]">
        <Loader2 className="animate-spin text-[#BFFE00]" />
      </main>
    );
  const institution = state.data?.institution || {},
    sport = state.data?.sports?.find((x) => x.slug === sportSlug);
  if (state.error || !sport)
    return (
      <main className="grid min-h-screen place-items-center bg-[#07110D] p-6 text-center text-white">
        <div>
          <h1 className="text-2xl font-black">Sport page unavailable</h1>
          <Link
            to={`/${state.data?.routing?.public_slug || institutionSlug}`}
            className="mt-5 inline-block text-[#BFFE00]"
          >
            Return to Institution Sports
          </Link>
        </div>
      </main>
    );
  const short = institution.short_name || institution.name,
    base = `/${state.data.routing?.public_slug || institutionSlug}`;
  return (
    <main className="min-h-screen bg-[#F3F5F0] text-[#07110D]">
      <GlobalSEO
        title={`${short} ${sport.name} | Teams, Fixtures, Results & Athletes`}
        description={`${sport.name} at ${institution.name}, including public teams, competitions, fixtures, results, athletes and verified history.`}
      />
      <header className="bg-[#07110D] px-4 py-16 text-white sm:px-6">
        <div className="mx-auto max-w-7xl">
          <Link
            to={base}
            className="inline-flex items-center gap-2 text-sm text-white/55"
          >
            <ArrowLeft size={16} />
            {short} Sports
          </Link>
          <p className="mt-14 text-xs font-black uppercase tracking-[.22em] text-[#BFFE00]">
            {short} sport
          </p>
          <h1 className="mt-3 text-6xl font-black uppercase tracking-[-.06em] sm:text-8xl">
            {sport.name}
          </h1>
          <p className="mt-5 max-w-xl text-white/50">
            Teams, competitions, fixtures, athletes, statistics and verified
            history in one Institution context.
          </p>
        </div>
      </header>
      <nav className="border-b border-black/10 bg-white">
        <div className="mx-auto flex max-w-7xl gap-6 overflow-x-auto px-4 py-4 text-sm font-black sm:px-6">
          {[
            "Overview",
            "Teams",
            "Competitions",
            "Fixtures",
            "Results",
            "Athletes",
            "Stats",
            "Records",
            "News",
          ].map((x) => (
            <a key={x} href={`#${x.toLowerCase()}`} className="shrink-0">
              {x}
            </a>
          ))}
        </div>
      </nav>
      <div className="mx-auto max-w-7xl px-4 pt-14 sm:px-6">
        <section id="athletes" className="rounded-[2rem] bg-[#07110D] p-7 text-white">
          <div className="flex items-end justify-between gap-4">
            <div><p className="text-xs font-black uppercase tracking-[.2em] text-[#BFFE00]">Verified participation</p><h2 className="mt-2 text-3xl font-black">{state.athletes?.length || 0} {short} athletes</h2></div>
            <Users className="text-[#BFFE00]" />
          </div>
          {state.athletes?.length ? <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{state.athletes.map(a => <div key={a.sport_person_id || a.game_athlete_id} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[.04] p-3">{a.photo_url ? <img src={a.photo_url} alt={a.full_name} className="h-12 w-12 rounded-full object-cover"/> : <div className="grid h-12 w-12 place-items-center rounded-full bg-white/10 font-black text-[#BFFE00]">{String(a.full_name||'?').slice(0,1)}</div>}<div className="min-w-0"><p className="truncate font-black">{a.full_name}</p><p className="truncate text-xs text-white/45">{a.department || a.faculty || 'TASFUED'}{a.level ? ` • ${a.level}` : ''}</p></div></div>)}</div> : <p className="mt-6 text-sm text-white/45">No verified athlete participation has been connected to this sport yet.</p>}
        </section>
      </div>
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6"><CommercialSponsorSlot placementKey="institution_sport_inline" institutionId={institution.id} institutionSlug={state.data.routing?.public_slug || institutionSlug} sportSlug={sportSlug} /></div>
      <div className="mx-auto grid max-w-7xl gap-4 px-4 py-4 pb-14 sm:px-6 md:grid-cols-2">
        <Empty
          icon={CalendarDays}
          title="Fixtures and results"
          text="Match activity remains powered by the existing sport engine."
        />
        <Empty
          icon={Trophy}
          title="Statistics and records"
          text="Only verified sport-specific performance and approved records will appear."
        />
      </div>
    </main>
  );
}
function Empty({ icon: Icon, title, text }) {
  return (
    <section className="min-h-64 rounded-[2rem] bg-[#07110D] p-7 text-white">
      <Icon className="text-[#BFFE00]" />
      <h2 className="mt-16 text-2xl font-black">{title}</h2>
      <p className="mt-3 text-sm leading-6 text-white/45">{text}</p>
    </section>
  );
}
