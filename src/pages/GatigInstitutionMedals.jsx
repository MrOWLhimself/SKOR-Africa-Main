import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Trophy,
  User,
  Users,
  Activity,
  CalendarDays,
  Flag,
  Award,
  Newspaper,
  Image as ImageIcon,
} from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/lib/supabase";
import { usePageMeta } from "@/hooks/usePageMeta";

const GAME_SLUG = "gatig-2026";
const medalPosition = { gold: 1, silver: 2, bronze: 3 };
const medalGlyph = { gold: "🥇", silver: "🥈", bronze: "🥉" };
const done = [
  "completed",
  "ended",
  "finished",
  "full_time",
  "full-time",
  "closed",
];
export default function GatigInstitutionMedals({ overrideSlug }) {
  const { institutionSlug: routeSlug } = useParams(),
    institutionSlug = overrideSlug || routeSlug,
    navigate = useNavigate();
  const { data: game, isLoading: gameLoading } = useQuery({
    queryKey: ["gatig-school-hq-game"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("multi_sport_games")
        .select("id,name,short_name")
        .eq("slug", GAME_SLUG)
        .single();
      if (error) throw error;
      return data;
    },
  });
  const { data: institutions = [] } = useQuery({
    queryKey: ["gatig-school-hq-schools", game?.id],
    enabled: !!game?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("game_institutions")
        .select("*")
        .eq("game_id", game.id)
        .neq("status", "rejected")
        .order("name");
      if (error) throw error;
      return data || [];
    },
  });
  const institution = useMemo(
    () =>
      institutions.find(
        (i) =>
          String(i.registration_slug || "").toLowerCase() ===
            String(institutionSlug || "").toLowerCase() ||
          String(i.short_name || "").toLowerCase() ===
            String(institutionSlug || "").toLowerCase(),
      ),
    [institutions, institutionSlug],
  );
  const { data: medals = [], isLoading: medalsLoading } = useQuery({
    queryKey: ["gatig-school-hq-medals", institution?.id],
    enabled: !!institution?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("game_medals")
        .select(
          "*,game_sports(name,slug),game_events(title,event_date,result_text,category,stage)",
        )
        .eq("game_id", game.id)
        .eq("institution_id", institution.id)
        .eq("verification_status", "verified")
        .order("awarded_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });
  const { data: athletes = [] } = useQuery({
    queryKey: ["gatig-school-hq-athletes", institution?.id],
    enabled: !!institution?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("game_athletes")
        .select(
          "id,full_name,photo_url,gender,profile_id,sport_person_id,registration_status,accreditation_status",
        )
        .eq("game_id", game.id)
        .eq("institution_id", institution.id)
        .order("full_name");
      if (error) throw error;
      return data || [];
    },
  });
  const athletePersonIds = athletes
    .map((athlete) => athlete.sport_person_id)
    .filter(Boolean);
  const { data: athleteProfiles = [] } = useQuery({
    queryKey: [
      "gatig-school-hq-canonical-profiles",
      athletePersonIds.join(","),
    ],
    enabled: athletePersonIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("player_profiles")
        .select("id,public_slug,sport_person_id")
        .in("sport_person_id", athletePersonIds);
      if (error) throw error;
      return data || [];
    },
  });
  const { data: sportEntries = [] } = useQuery({
    queryKey: ["gatig-school-hq-sports", institution?.id],
    enabled: !!institution?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("game_institution_sport_entries")
        .select(
          "id,sport_id,status,male_entry,female_entry,mixed_entry,team_name,game_sports(name,slug)",
        )
        .eq("game_id", game.id)
        .eq("institution_id", institution.id);
      if (error) throw error;
      return data || [];
    },
  });
  const { data: events = [] } = useQuery({
    queryKey: ["gatig-school-hq-events", institution?.id],
    enabled: !!institution?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("game_events")
        .select(
          "id,event_date,start_time,title,stage,status,home_institution_id,away_institution_id,home_name,away_name,home_score,away_score,result_text,is_medal_event,game_sports(name,slug)",
        )
        .eq("game_id", game.id)
        .or(
          `home_institution_id.eq.${institution.id},away_institution_id.eq.${institution.id}`,
        )
        .order("event_date")
        .order("start_time");
      if (error) throw error;
      return data || [];
    },
    refetchInterval: 30000,
  });
  const { data: awards = [] } = useQuery({
    queryKey: ["gatig-school-hq-awards", institution?.id],
    enabled: !!institution?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("gatig_individual_awards_public")
        .select("*")
        .eq("game_id", game.id)
        .eq("institution_id", institution.id)
        .order("awarded_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });
  const { data: records = [] } = useQuery({
    queryKey: ["gatig-school-hq-records", institution?.id],
    enabled: !!institution?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sport_records")
        .select("*")
        .eq("record_scope", "game")
        .eq("scope_id", game.id)
        .eq("status", "active")
        .contains("metadata", { institution_id: institution.id });
      if (error) throw error;
      return data || [];
    },
  });
  const { data: news = [] } = useQuery({
    queryKey: ["gatig-school-hq-news", institution?.id],
    enabled: !!institution?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("blog_posts")
        .select("id,title,slug,published_at")
        .eq("game_id", game.id)
        .eq("gatig_institution_id", institution.id)
        .eq("status", "published")
        .order("published_at", { ascending: false })
        .limit(5);
      if (error) throw error;
      return data || [];
    },
  });
  const { data: media = [] } = useQuery({
    queryKey: ["gatig-school-hq-media", institution?.id],
    enabled: !!institution?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("media_assets")
        .select("id,url,thumbnail_url,caption,media_type,captured_at")
        .eq("game_id", game.id)
        .eq("gatig_institution_id", institution.id)
        .in("status", ["published", "active", "approved"])
        .order("captured_at", { ascending: false })
        .limit(8);
      if (error) throw error;
      return data || [];
    },
  });
  const athleticsEventIds = useMemo(
    () =>
      medals
        .filter((m) => m.game_sports?.slug === "athletics" && m.event_id)
        .map((m) => m.event_id),
    [medals],
  );
  const { data: athRounds = [] } = useQuery({
    queryKey: ["gatig-school-hq-ath-rounds", athleticsEventIds.join(",")],
    enabled: athleticsEventIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("game_athletics_rounds")
        .select("id,event_id,discipline_id")
        .in("event_id", athleticsEventIds);
      if (error) throw error;
      return data || [];
    },
  });
  const roundIds = athRounds.map((r) => r.id);
  const { data: athPerf = [] } = useQuery({
    queryKey: ["gatig-school-hq-ath-perf", roundIds.join(",")],
    enabled: roundIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("game_athletics_performances")
        .select("id,round_id,entry_id,position,performance,status_code")
        .in("round_id", roundIds)
        .in("position", [1, 2, 3]);
      if (error) throw error;
      return data || [];
    },
  });
  const entryIds = athPerf.map((p) => p.entry_id).filter(Boolean);
  const { data: athEntries = [] } = useQuery({
    queryKey: ["gatig-school-hq-ath-entries", entryIds.join(",")],
    enabled: entryIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("game_athletics_entries")
        .select("id,institution_id,participant_name")
        .in("id", entryIds);
      if (error) throw error;
      return data || [];
    },
  });
  const disciplineIds = [
    ...new Set(athRounds.map((r) => r.discipline_id).filter(Boolean)),
  ];
  const { data: athDisc = [] } = useQuery({
    queryKey: ["gatig-school-hq-ath-disc", disciplineIds.join(",")],
    enabled: disciplineIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("game_athletics_disciplines")
        .select("id,name,gender,measurement_unit")
        .in("id", disciplineIds);
      if (error) throw error;
      return data || [];
    },
  });
  const rows = useMemo(
    () =>
      medals.map((m) => {
        let athlete = m.athlete_name || null,
          performance = m.game_events?.result_text || null;
        if (m.game_sports?.slug === "athletics" && m.event_id) {
          const round = athRounds.find((r) => r.event_id === m.event_id);
          const perf = athPerf.find(
            (p) =>
              p.round_id === round?.id &&
              p.position === medalPosition[String(m.medal).toLowerCase()] &&
              athEntries.find((e) => e.id === p.entry_id)?.institution_id ===
                institution?.id,
          );
          const entry = athEntries.find((e) => e.id === perf?.entry_id),
            disc = athDisc.find((d) => d.id === round?.discipline_id);
          athlete = entry?.participant_name || athlete;
          performance = perf
            ? perf.status_code === "OK"
              ? `${perf.performance}${disc?.measurement_unit ? ` ${disc.measurement_unit}` : ""}`
              : perf.status_code
            : performance;
        }
        return { ...m, athlete, performance };
      }),
    [medals, athRounds, athPerf, athEntries, athDisc, institution?.id],
  );
  const totals = useMemo(
    () => ({
      gold: rows.filter((r) => String(r.medal).toLowerCase() === "gold").length,
      silver: rows.filter((r) => String(r.medal).toLowerCase() === "silver")
        .length,
      bronze: rows.filter((r) => String(r.medal).toLowerCase() === "bronze")
        .length,
      total: rows.length,
    }),
    [rows],
  );
  const finalsReached = events.filter(
    (e) =>
      /final/i.test(String(e.stage || "")) ||
      /final/i.test(String(e.title || "")),
  ).length;
  const grouped = useMemo(
    () =>
      rows.reduce((a, r) => {
        const k = r.game_sports?.name || "Other";
        (a[k] ||= []).push(r);
        return a;
      }, {}),
    [rows],
  );
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
  }).format(new Date());
  const upcoming = events
      .filter(
        (e) =>
          !done.includes(String(e.status || "").toLowerCase()) &&
          e.event_date >= today,
      )
      .slice(0, 5),
    recent = [...events]
      .filter((e) => done.includes(String(e.status || "").toLowerCase()))
      .reverse()
      .slice(0, 5);
  usePageMeta({
    title: institution
      ? `${institution.short_name || institution.name} at GATIG 2026 | SKOR Africa`
      : "GATIG Institution | SKOR Africa",
    description: institution
      ? `${institution.name} GATIG headquarters: medals, athletes, sports, schedule and results.`
      : "GATIG institution headquarters.",
    url: overrideSlug
      ? `https://skor.africa/${overrideSlug}/gatig`
      : `https://skor.africa/gatig/institution/${institutionSlug}`,
  });
  const canonicalAthletePath = (gameAthleteId) => {
    const gameAthlete = athletes.find(
      (athlete) => athlete.id === gameAthleteId,
    );
    const profile = athleteProfiles.find(
      (candidate) => candidate.sport_person_id === gameAthlete?.sport_person_id,
    );
    return profile ? `/athlete/${profile.public_slug || profile.id}` : null;
  };
  if (
    gameLoading ||
    medalsLoading ||
    (!institution && institutions.length === 0)
  )
    return (
      <div className="min-h-screen bg-[#07110D] text-white grid place-items-center">
        <div className="h-8 w-8 rounded-full border-2 border-white/10 border-t-[#F6B73C] animate-spin" />
      </div>
    );
  if (!institution)
    return (
      <div className="min-h-screen bg-[#07110D] text-white grid place-items-center px-4">
        <div className="text-center">
          <Trophy className="mx-auto text-[#F6B73C]" />
          <h1 className="mt-4 text-2xl font-black">Institution not found</h1>
          <button
            onClick={() => navigate("/gatig")}
            className="mt-5 rounded-xl bg-[#BFFE00] px-5 py-3 text-sm font-black text-[#07110D]"
          >
            Back to GATIG
          </button>
        </div>
      </div>
    );
  return (
    <div className="min-h-screen bg-[#07110D] text-white">
      <header className="border-b border-white/10 bg-[#0B2018]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-8">
          <button
            onClick={() => navigate("/gatig")}
            className="inline-flex items-center gap-2 text-sm text-white/45"
          >
            <ArrowLeft size={15} /> GATIG 2026
          </button>
          <div className="mt-7 flex items-center gap-4">
            {institution.logo_url ? (
              <img
                src={institution.logo_url}
                alt=""
                className="h-20 w-20 rounded-2xl bg-white object-contain p-2"
              />
            ) : (
              <div className="h-20 w-20 rounded-2xl bg-white/5 grid place-items-center font-black text-xl">
                {String(institution.short_name || institution.name).slice(0, 2)}
              </div>
            )}
            <div>
              <p className="text-[11px] font-black tracking-[.18em] text-[#F6B73C]">
                INSTITUTION HEADQUARTERS
              </p>
              <h1 className="mt-1 text-3xl sm:text-5xl font-black">
                {institution.short_name || institution.name}
              </h1>
              <p className="mt-1 text-sm text-white/45">{institution.name}</p>
            </div>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-8 space-y-8">
        <section className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
          <Stat label="Gold" value={totals.gold} icon="🥇" />
          <Stat label="Silver" value={totals.silver} icon="🥈" />
          <Stat label="Bronze" value={totals.bronze} icon="🥉" />
          <Stat label="Total Medals" value={totals.total} icon="🏅" />
          <Stat label="Athletes" value={athletes.length} icon="👥" />
          <Stat label="Sports" value={sportEntries.length} icon="🏆" />
          <Stat label="Awards" value={awards.length} icon="⭐" />
          <Stat label="Records" value={records.length} icon="📈" />
        </section>
        <section className="grid lg:grid-cols-[1fr_1fr] gap-5">
          <Panel title="Sports Entered" icon={Flag}>
            {sportEntries.length ? (
              <div className="grid sm:grid-cols-2 gap-2 p-4">
                {sportEntries.map((s) => (
                  <Link
                    key={s.id}
                    to={`/gatig/sport/${s.game_sports?.slug || ""}`}
                    className="rounded-xl border border-white/8 bg-black/15 p-3 hover:border-[#BFFE00]/25"
                  >
                    <p className="font-black">
                      {s.game_sports?.name || "Sport"}
                    </p>
                    <p className="mt-1 text-[10px] uppercase tracking-widest text-white/30">
                      {[
                        s.male_entry && "Male",
                        s.female_entry && "Female",
                        s.mixed_entry && "Mixed",
                      ]
                        .filter(Boolean)
                        .join(" • ") || s.status}
                    </p>
                  </Link>
                ))}
              </div>
            ) : (
              <Empty text="Sport entries have not been published yet." />
            )}
          </Panel>
          <Panel title="Upcoming for this school" icon={CalendarDays}>
            {upcoming.length ? (
              <div className="divide-y divide-white/8">
                {upcoming.map((e) => (
                  <GameRow key={e.id} e={e} />
                ))}
              </div>
            ) : (
              <Empty text="No upcoming event is currently scheduled." />
            )}
          </Panel>
        </section>
        <section>
          <div className="flex items-end justify-between gap-4 mb-4">
            <div>
              <p className="text-[10px] uppercase tracking-widest text-[#F6B73C] font-black">
                ATHLETE DELEGATION
              </p>
              <h2 className="text-2xl font-black">Registered Athletes</h2>
            </div>
            <Link
              to="/gatig/athletes"
              className="text-xs font-black text-[#BFFE00]"
            >
              Open Athlete Hub →
            </Link>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {athletes.slice(0, 12).map((a) => {
              const profile = athleteProfiles.find(
                (candidate) => candidate.sport_person_id === a.sport_person_id,
              );
              return (
                <Link
                  to={
                    profile
                      ? `/athlete/${profile.public_slug || profile.id}`
                      : `/gatig/athlete/${a.id}`
                  }
                  key={a.id}
                  className="rounded-2xl border border-white/10 bg-white/[.025] p-4 flex gap-3"
                >
                  {a.photo_url ? (
                    <img
                      src={a.photo_url}
                      alt=""
                      className="h-12 w-12 rounded-xl object-cover"
                    />
                  ) : (
                    <div className="h-12 w-12 rounded-xl bg-white/5 grid place-items-center">
                      <User size={18} className="text-white/25" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="font-black truncate">{a.full_name}</p>
                    <p className="text-xs text-white/35">
                      {a.gender || "Athlete"} •{" "}
                      {a.accreditation_status ||
                        a.registration_status ||
                        "registered"}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
        <section className="grid lg:grid-cols-3 gap-5">
          <Panel title="Individual Awards" icon={Award}>
            {awards.length ? (
              <div className="divide-y divide-white/8">
                {awards.slice(0, 8).map((a) => (
                  <div key={a.id} className="p-4">
                    <p className="text-[9px] uppercase tracking-widest font-black text-[#F6B73C]">
                      {a.sport_name || "GATIG"} • {a.award_scope}
                    </p>
                    <p className="mt-1 font-black">{a.award_label}</p>
                    <p className="text-xs text-white/35">
                      {a.athlete_id ? (
                        <Link
                          to={
                            canonicalAthletePath(a.athlete_id) ||
                            `/gatig/athlete/${a.athlete_id}`
                          }
                          className="hover:text-[#BFFE00]"
                        >
                          {a.athlete_name}
                        </Link>
                      ) : (
                        a.athlete_name || "Legacy athlete"
                      )}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <Empty text="No verified individual awards yet." />
            )}
          </Panel>
          <Panel title="Institution Records" icon={Trophy}>
            {records.length ? (
              <div className="divide-y divide-white/8">
                {records.map((r) => (
                  <div key={r.id} className="p-4">
                    <p className="font-black">{r.title}</p>
                    <p className="text-xl font-black text-[#BFFE00]">
                      {r.value_text || r.value_numeric} {r.unit || ""}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <Empty text="No current GATIG record linked to this institution." />
            )}
          </Panel>
          <Panel title="Competition Intelligence" icon={Activity}>
            <div className="grid grid-cols-2 gap-2 p-4">
              <Stat label="Finals reached" value={finalsReached} icon="🏁" />
              <Stat label="Completed" value={recent.length} icon="✅" />
            </div>
            <div className="px-4 pb-4 text-xs text-white/35">
              Historical institution performance will accumulate as future GATIG
              editions are archived.
            </div>
          </Panel>
        </section>
        <section className="grid lg:grid-cols-2 gap-5">
          <Panel title="Latest Stories" icon={Newspaper}>
            {news.length ? (
              <div className="divide-y divide-white/8">
                {news.map((n) => (
                  <Link
                    key={n.id}
                    to={`/newsroom/${n.slug}`}
                    className="block p-4 font-black hover:text-[#BFFE00]"
                  >
                    {n.title}
                  </Link>
                ))}
              </div>
            ) : (
              <Empty text="No entity-linked newsroom stories yet." />
            )}
          </Panel>
          <Panel title="Media" icon={ImageIcon}>
            {media.length ? (
              <div className="grid grid-cols-4 gap-2 p-4">
                {media.map((m) => (
                  <div
                    key={m.id}
                    className="aspect-square rounded-xl bg-white/5 overflow-hidden"
                  >
                    {(m.thumbnail_url || m.url) && (
                      <img
                        src={m.thumbnail_url || m.url}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <Empty text="No institution-linked GATIG media yet." />
            )}
          </Panel>
        </section>
        <section className="grid lg:grid-cols-[1fr_.8fr] gap-5">
          <div>
            {Object.entries(grouped).map(([sport, sportRows]) => (
              <section
                key={sport}
                className="mb-4 rounded-3xl border border-white/10 bg-white/[.025] overflow-hidden"
              >
                <div className="p-5 border-b border-white/8 flex items-center justify-between">
                  <div>
                    <p className="text-[10px] uppercase tracking-[.18em] font-black text-[#F6B73C]">
                      HOW THE MEDALS WERE WON
                    </p>
                    <h2 className="mt-1 text-xl font-black">{sport}</h2>
                  </div>
                  <span className="text-xs text-white/35">
                    {sportRows.length} medal{sportRows.length === 1 ? "" : "s"}
                  </span>
                </div>
                <div className="divide-y divide-white/8">
                  {sportRows.map((r) => (
                    <div
                      key={r.id}
                      className="p-4 sm:p-5 grid sm:grid-cols-[54px_1fr_auto] gap-4 items-center"
                    >
                      <div className="text-3xl">
                        {medalGlyph[String(r.medal).toLowerCase()] || "🏅"}
                      </div>
                      <div>
                        <p className="font-black">
                          {r.category || r.game_events?.title || "Medal event"}
                        </p>
                        <p className="mt-1 text-sm text-white/65">
                          {r.athlete ? (
                            <>
                              <User size={13} className="inline mr-1" />
                              {r.athlete}
                            </>
                          ) : r.team_name ? (
                            <>
                              <Users size={13} className="inline mr-1" />
                              {r.team_name}
                            </>
                          ) : (
                            "Institution medal"
                          )}
                        </p>
                        <p className="mt-1 text-xs text-white/35">
                          {r.game_events?.event_date || ""}
                          {r.game_events?.stage
                            ? ` • ${String(r.game_events.stage).replaceAll("_", " ")}`
                            : ""}
                        </p>
                      </div>
                      <div className="sm:text-right">
                        <p className="text-[10px] uppercase tracking-widest text-white/30">
                          Official result
                        </p>
                        <p className="mt-1 font-black text-[#F6B73C]">
                          {r.performance ||
                            r.game_events?.result_text ||
                            "Verified medal"}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
            {!rows.length && (
              <div className="rounded-3xl border border-white/10">
                <Empty text="No verified medals yet." />
              </div>
            )}
          </div>
          <Panel title="Recent Results" icon={Activity}>
            {recent.length ? (
              <div className="divide-y divide-white/8">
                {recent.map((e) => (
                  <GameRow key={e.id} e={e} />
                ))}
              </div>
            ) : (
              <Empty text="No completed results yet." />
            )}
          </Panel>
        </section>
      </main>
    </div>
  );
}
function Stat({ label, value, icon }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[.025] p-4">
      <div className="text-2xl">{icon}</div>
      <p className="mt-3 text-3xl font-black">{value}</p>
      <p className="text-[9px] uppercase tracking-widest text-white/30">
        {label}
      </p>
    </div>
  );
}
function Panel({ title, icon: Icon, children }) {
  return (
    <section className="rounded-3xl border border-white/10 bg-white/[.025] overflow-hidden">
      <div className="p-5 border-b border-white/8 flex gap-3 items-center">
        <Icon size={18} className="text-[#F6B73C]" />
        <h2 className="font-black text-lg">{title}</h2>
      </div>
      {children}
    </section>
  );
}
function Empty({ text }) {
  return <div className="p-7 text-center text-sm text-white/35">{text}</div>;
}
function GameRow({ e }) {
  return (
    <Link
      to={`/gatig/sport/${e.game_sports?.slug || ""}`}
      className="block p-4 hover:bg-white/[.02]"
    >
      <p className="text-[9px] uppercase tracking-widest font-black text-[#F6B73C]">
        {e.game_sports?.name || "GATIG"}
        {e.is_medal_event ? " • MEDAL EVENT" : ""}
      </p>
      <p className="mt-1 font-black">
        {e.home_name && e.away_name
          ? `${e.home_name} ${e.home_score ?? ""} – ${e.away_score ?? ""} ${e.away_name}`
          : e.title || "Event"}
      </p>
      <p className="mt-1 text-xs text-white/35">
        {e.event_date} • {e.start_time || "TBC"}
        {e.stage ? ` • ${String(e.stage).replaceAll("_", " ")}` : ""}
      </p>
    </Link>
  );
}
